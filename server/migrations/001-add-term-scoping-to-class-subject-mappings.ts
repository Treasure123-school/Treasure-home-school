/**
 * Migration 001: Add term/session scoping to class_subject_mappings
 * 
 * PURPOSE: Prevent retroactive changes to historical report cards when admins
 * modify subject assignments in the current term.
 * 
 * SAFETY:
 * - Idempotent (can be run multiple times safely)
 * - Backward compatible (existing data preserved)
 * - Non-destructive (no data loss)
 * - Pre/post verification included
 * 
 * WHAT IT DOES:
 * 1. Adds session_id and term_id columns to class_subject_mappings (nullable)
 * 2. Backfills current term to all existing mappings
 * 3. Snapshots historical mappings for each past term that has report cards
 * 4. Updates unique constraint to include term_id
 * 5. Creates indexes for performance
 */

import { Pool } from 'pg';

interface MigrationResult {
  success: boolean;
  message: string;
  verification?: {
    preCheck: { totalMappings: number; currentTermId: number | null };
    postCheck: { 
      totalMappings: number; 
      mappingsWithTerm: number;
      mappingsWithoutTerm: number;
      historicalMappingsCreated: number;
    };
  };
  error?: string;
}

export async function runMigration001(pool: Pool): Promise<MigrationResult> {
  const client = await pool.connect();
  
  try {
    console.log('\n=== Migration 001: Add term scoping to class_subject_mappings ===\n');
    
    // ========== PRE-MIGRATION VERIFICATION ==========
    console.log('📊 Pre-migration verification...');
    
    const preCheckResult = await client.query(`
      SELECT 
        (SELECT COUNT(*) FROM class_subject_mappings) as total_mappings,
        (SELECT id FROM academic_terms WHERE is_current = true LIMIT 1) as current_term_id
    `);
    
    const { total_mappings, current_term_id } = preCheckResult.rows[0];
    
    console.log(`   ✓ Current mappings: ${total_mappings}`);
    console.log(`   ✓ Current term ID: ${current_term_id || 'NONE'}`);
    
    if (!current_term_id) {
      return {
        success: false,
        message: 'No current term found. Please ensure at least one academic term exists and is marked as current.',
        error: 'NO_CURRENT_TERM'
      };
    }
    
    // Check if migration already applied
    const columnCheckResult = await client.query(`
      SELECT column_name 
      FROM information_schema.columns 
      WHERE table_name = 'class_subject_mappings' 
        AND column_name IN ('term_id', 'session_id')
    `);
    
    const existingColumns = columnCheckResult.rows.map(r => r.column_name);
    
    if (existingColumns.includes('term_id') && existingColumns.includes('session_id')) {
      console.log('⚠️  Migration already applied (columns exist). Running verification only...');
      
      const verifyResult = await client.query(`
        SELECT 
          COUNT(*) as total,
          COUNT(term_id) as with_term,
          COUNT(*) - COUNT(term_id) as without_term
        FROM class_subject_mappings
      `);
      
      const { total, with_term, without_term } = verifyResult.rows[0];
      
      return {
        success: true,
        message: 'Migration already applied',
        verification: {
          preCheck: { totalMappings: parseInt(total_mappings), currentTermId: current_term_id },
          postCheck: {
            totalMappings: parseInt(total),
            mappingsWithTerm: parseInt(with_term),
            mappingsWithoutTerm: parseInt(without_term),
            historicalMappingsCreated: 0
          }
        }
      };
    }
    
    // ========== BEGIN MIGRATION TRANSACTION ==========
    console.log('\n🔄 Starting migration transaction...\n');
    
    await client.query('BEGIN');
    
    // Step 1: Add new columns (nullable initially for safety)
    console.log('Step 1: Adding session_id and term_id columns...');
    await client.query(`
      ALTER TABLE class_subject_mappings 
        ADD COLUMN IF NOT EXISTS session_id INTEGER REFERENCES academic_sessions(id) ON DELETE CASCADE,
        ADD COLUMN IF NOT EXISTS term_id INTEGER REFERENCES academic_terms(id) ON DELETE CASCADE
    `);
    console.log('   ✓ Columns added');
    
    // Step 2: Create indexes for performance
    console.log('\nStep 2: Creating indexes...');
    await client.query(`
      CREATE INDEX IF NOT EXISTS class_subject_mappings_term_idx 
        ON class_subject_mappings(term_id);
      CREATE INDEX IF NOT EXISTS class_subject_mappings_session_idx 
        ON class_subject_mappings(session_id);
    `);
    console.log('   ✓ Indexes created');
    
    // Step 3: Backfill current term to existing mappings
    console.log('\nStep 3: Backfilling current term to existing mappings...');
    const backfillResult = await client.query(`
      UPDATE class_subject_mappings
      SET 
        term_id = $1,
        session_id = (SELECT session_id FROM academic_terms WHERE id = $1)
      WHERE term_id IS NULL
      RETURNING id
    `, [current_term_id]);
    
    console.log(`   ✓ Backfilled ${backfillResult.rowCount} mappings with current term`);
    
    // Step 4: Snapshot historical mappings for past terms with report cards
    console.log('\nStep 4: Creating historical snapshots for past terms...');
    const historicalResult = await client.query(`
      INSERT INTO class_subject_mappings (class_id, subject_id, department, is_compulsory, session_id, term_id, created_at)
      SELECT DISTINCT
        csm.class_id,
        csm.subject_id,
        csm.department,
        csm.is_compulsory,
        at.session_id,
        rc.term_id,
        MIN(rc.created_at) as created_at
      FROM report_cards rc
      INNER JOIN class_subject_mappings csm ON rc.class_id = csm.class_id
      INNER JOIN academic_terms at ON rc.term_id = at.id
      WHERE rc.term_id != $1
        AND NOT EXISTS (
          SELECT 1 FROM class_subject_mappings csm2
          WHERE csm2.class_id = csm.class_id
            AND csm2.subject_id = csm.subject_id
            AND COALESCE(csm2.department, '') = COALESCE(csm.department, '')
            AND csm2.term_id = rc.term_id
        )
      GROUP BY csm.class_id, csm.subject_id, csm.department, csm.is_compulsory, at.session_id, rc.term_id
      ON CONFLICT DO NOTHING
      RETURNING id
    `, [current_term_id]);
    
    let historicalCount = historicalResult.rowCount || 0;
    console.log(`   ✓ Created ${historicalCount} historical snapshots from current mappings`);

    // Step 4b: Ensure any subject already present on historical report cards has a mapping for that term.
    // This preserves historical report card integrity even if current mappings no longer include that subject.
    console.log('\nStep 4b: Preserving subjects already used in historical report cards...');
    const preserveResult = await client.query(`
      INSERT INTO class_subject_mappings (class_id, subject_id, department, is_compulsory, session_id, term_id, created_at)
      SELECT DISTINCT
        rc.class_id,
        rci.subject_id,
        NULL::varchar as department,
        false as is_compulsory,
        at.session_id,
        rc.term_id,
        MIN(rc.created_at) as created_at
      FROM report_cards rc
      INNER JOIN report_card_items rci ON rci.report_card_id = rc.id
      INNER JOIN academic_terms at ON at.id = rc.term_id
      WHERE rc.term_id != $1
        AND NOT EXISTS (
          SELECT 1 FROM class_subject_mappings csm2
          WHERE csm2.class_id = rc.class_id
            AND csm2.subject_id = rci.subject_id
            AND csm2.term_id = rc.term_id
        )
      GROUP BY rc.class_id, rci.subject_id, at.session_id, rc.term_id
      ON CONFLICT DO NOTHING
      RETURNING id
    `, [current_term_id]);

    const preservedCount = preserveResult.rowCount || 0;
    historicalCount += preservedCount;
    console.log(`   ✓ Preserved ${preservedCount} historical subject mappings from existing report cards`);
    
    // Step 5: Update unique constraint to include term_id
    console.log('\nStep 5: Updating unique constraint...');
    await client.query(`
      DROP INDEX IF EXISTS class_subject_mappings_unique_idx
    `);
    await client.query(`
      CREATE UNIQUE INDEX class_subject_mappings_unique_idx 
        ON class_subject_mappings(
          class_id, 
          subject_id, 
          COALESCE(department, ''), 
          COALESCE(term_id, 0)
        )
    `);
    console.log('   ✓ Unique constraint updated');
    
    // ========== POST-MIGRATION VERIFICATION ==========
    console.log('\n📊 Post-migration verification...');
    
    const postCheckResult = await client.query(`
      SELECT 
        COUNT(*) as total_mappings,
        COUNT(term_id) as mappings_with_term,
        COUNT(*) - COUNT(term_id) as mappings_without_term
      FROM class_subject_mappings
    `);
    
    const { total_mappings: totalAfter, mappings_with_term, mappings_without_term } = postCheckResult.rows[0];
    
    console.log(`   ✓ Total mappings: ${totalAfter}`);
    console.log(`   ✓ Mappings with term: ${mappings_with_term}`);
    console.log(`   ✓ Mappings without term: ${mappings_without_term}`);
    console.log(`   ✓ Historical snapshots: ${historicalCount}`);
    
    // Validation checks
    if (parseInt(mappings_without_term) > 0) {
      throw new Error(`Validation failed: ${mappings_without_term} mappings still have NULL term_id`);
    }
    
    if (parseInt(mappings_with_term) < parseInt(total_mappings)) {
      console.warn(`⚠️  Warning: Expected ${total_mappings} mappings with term, got ${mappings_with_term}`);
    }
    
    // ========== COMMIT TRANSACTION ==========
    await client.query('COMMIT');
    console.log('\n✅ Migration completed successfully!\n');
    
    return {
      success: true,
      message: 'Migration completed successfully',
      verification: {
        preCheck: {
          totalMappings: parseInt(total_mappings),
          currentTermId: current_term_id
        },
        postCheck: {
          totalMappings: parseInt(totalAfter),
          mappingsWithTerm: parseInt(mappings_with_term),
          mappingsWithoutTerm: parseInt(mappings_without_term),
          historicalMappingsCreated: historicalCount
        }
      }
    };
    
  } catch (error: any) {
    // Rollback on error
    await client.query('ROLLBACK');
    console.error('\n❌ Migration failed:', error.message);
    
    return {
      success: false,
      message: 'Migration failed',
      error: error.message
    };
  } finally {
    client.release();
  }
}
