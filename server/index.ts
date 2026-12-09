import "dotenv/config";
import express, { type Request, Response, NextFunction } from "express";
import compression from "compression";
import cors from "cors";
import { registerRoutes } from "./routes";
import { setupVite, serveStatic } from "./vite";
import { db } from "./storage";
import { isPostgres, dbInfo } from "./core/config/database";
import { seedAcademicTerms } from "./seed/seed-terms";
import { seedLessonNoteTemplates } from "./seed/seed-lesson-note-templates";
import { validateEnvironment } from "./core/config/env-validation";
import fs from "fs/promises";
import { performanceMonitor } from "./infrastructure/monitoring/performance-monitor";
import { databaseOptimizer } from "./infrastructure/monitoring/database-optimization";

// Validate environment variables at startup - fail fast in production if critical vars missing
const isProduction = process.env.NODE_ENV === 'production';
validateEnvironment(isProduction);

const app = express();

// Trust proxy - CRITICAL for Render deployment (enables secure cookies behind reverse proxy)
app.set('trust proxy', 1);

// Lightweight uptime-monitor endpoint (no DB, minimal bandwidth)
app.get('/ping', (_req, res) => {
  res.status(200).type('text/plain').send('OK');
});

// CORS configuration for Vercel frontend and localhost
const allowedOrigins = (process.env.NODE_ENV === 'development'
  ? [
    'http://localhost:5173',
    'http://localhost:5000',
    'http://127.0.0.1:5173',
    'http://127.0.0.1:5000',
    /^https:\/\/.*\.vercel\.app$/
  ]
  : [
    process.env.FRONTEND_URL,
    /^https:\/\/.*\.vercel\.app$/,  // All Vercel deployments (production + preview)
    /^https:\/\/.*\.render\.com$/,
    /^https:\/\/.*\.onrender\.com$/,
    ...(process.env.FRONTEND_URL ? [process.env.FRONTEND_URL.replace(/\/$/, '')] : [])
  ].filter(Boolean)) as (string | RegExp)[];

const corsOptions = {
  origin: (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
    // Allow requests with no origin (like mobile apps, curl, Postman)
    if (!origin) {
      return callback(null, true);
    }
    // Normalize origin by removing port for comparison
    const originWithoutPort = origin.replace(/:\d+$/, '');

    // Check if origin matches any allowed pattern
    const isAllowed = allowedOrigins.some(allowed => {
      if (typeof allowed === 'string') {
        const allowedWithoutPort = allowed.replace(/:\d+$/, '');
        return origin === allowed ||
          origin === allowed.replace(/\/$/, '') ||
          originWithoutPort === allowedWithoutPort ||
          originWithoutPort === allowedWithoutPort.replace(/\/$/, '');
      }
      return allowed.test(origin) || allowed.test(originWithoutPort);
    });

    if (isAllowed) {
      callback(null, true);
    } else {
      // Log rejected origins to help debug CORS issues
      callback(new Error(`Origin ${origin} not allowed by CORS`));
    }
  },
  credentials: true,
  optionsSuccessStatus: 200,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  exposedHeaders: ['Set-Cookie']
};

app.use(cors(corsOptions));

// Enable gzip compression for all responses - MUST be first middleware
app.use(compression({
  level: 6, // Compression level (0-9, 6 is balanced for speed vs compression)
  threshold: 1024, // Only compress responses larger than 1KB
  filter: (req, res) => {
    // Don't compress responses with 'x-no-compression' header
    if (req.headers['x-no-compression']) {
      return false;
    }
    // Never compress SSE streams — compression buffers chunks and breaks
    // real-time streaming (tokens arrive all at once at the end instead of
    // progressively). The flush() calls in the SSE handler are not enough
    // when gzip is active because gzip has its own internal buffer.
    if (res.getHeader('Content-Type') === 'text/event-stream') {
      return false;
    }
    // Use compression for all other responses
    return compression.filter(req, res);
  }
}));

// Request timeout middleware (10 mins for dev/replit, 60s for production)
// Admin maintenance endpoints (/api/admin/repair-*, /api/admin/sync-*, /api/admin/force-resync-*)
// get 8 minutes via their own per-router req.setTimeout call in maintenance.routes.ts.
// We carve them out here so the 60 s callback never fires for those routes even if the
// per-router override is applied after this middleware runs.
const ADMIN_MAINTENANCE_PATHS = [
  '/api/admin/repair-profile-completion',
  '/api/admin/repair-report-cards',
  '/api/admin/report-cards/generate-missing',
  '/api/admin/sync-all-missing-exam-scores',
  '/api/admin/sync-missing-test-scores',
  '/api/admin/force-resync-all-exams',
  '/api/admin/force-resync-test-scores',
  '/api/admin/recalculate-all-report-cards',
];
app.use((req, res, next) => {
  const isDev = process.env.NODE_ENV !== 'production';
  const isMaintenanceRoute = ADMIN_MAINTENANCE_PATHS.some(p => req.path.startsWith(p));
  const isBulkUploadRoute =
    req.path === '/api/exam-questions/bulk' ||
    req.path === '/api/question-bank/items/bulk-csv' ||
    /^\/api\/exams\/\d+\/questions\/csv$/.test(req.path);
  const timeout = isMaintenanceRoute || isBulkUploadRoute ? 8 * 60 * 1000 : (isDev ? 600000 : 60000);
  req.setTimeout(timeout, () => {
    if (!res.headersSent) res.status(408).json({ message: 'Request timeout' });
  });
  res.setTimeout(timeout, () => {
    if (!res.headersSent) res.status(408).json({ message: 'Response timeout' });
  });
  next();
});

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: false, limit: '10mb' }));

// Serve uploaded files as static assets from server/uploads
app.use('/uploads', express.static('server/uploads'));

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;
  const isProduction = process.env.NODE_ENV === 'production';
  let capturedJsonResponse: Record<string, any> | undefined = undefined;

  if (req.method === 'GET' && path.startsWith('/api/')) {
    res.setHeader('Cache-Control', 'no-store');
  }

  // Only capture response body in development for debugging
  if (!isProduction) {
    const originalResJson = res.json;
    res.json = function (bodyJson, ...args) {
      capturedJsonResponse = bodyJson;
      return originalResJson.apply(res, [bodyJson, ...args]);
    };
  }
  res.on("finish", () => {
    const duration = Date.now() - start;

    // Record request in performance monitor (for API endpoints)
    if (path.startsWith("/api")) {
      performanceMonitor.recordRequest(req.method, req.route?.path || path, duration, res.statusCode);
    }

    // ENHANCED: Log ALL 4xx errors to help debug (not just API)
    if (res.statusCode >= 400 && res.statusCode < 500) {
      console.log(`❌ 4xx ERROR: ${req.method} ${req.originalUrl || path} - Status ${res.statusCode} - Referer: ${req.get('referer') || 'none'}`);
    }

    if (path.startsWith("/api")) {
      let logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;

      // Only log response body in development and redact sensitive fields
      if (!isProduction && capturedJsonResponse) {
        const sanitizedResponse = sanitizeLogData(capturedJsonResponse);
        logLine += ` :: ${JSON.stringify(sanitizedResponse)}`;
      }

      if (logLine.length > 80) {
        logLine = logLine.slice(0, 79) + "…";
      }
      console.log(logLine);
    }
  });

  next();
});

// Sanitize sensitive data from logs
function sanitizeLogData(data: any): any {
  if (Array.isArray(data)) {
    return data.map(item => sanitizeLogData(item));
  }
  if (data && typeof data === 'object') {
    const sanitized = { ...data };

    // Redact common sensitive fields
    const sensitiveFields = ['password', 'token', 'jwt', 'secret', 'key', 'auth', 'session'];

    for (const field of sensitiveFields) {
      if (field in sanitized) {
        sanitized[field] = '[REDACTED]';
      }
    }

    // Recursively sanitize nested objects
    for (const key in sanitized) {
      if (sanitized[key] && typeof sanitized[key] === 'object') {
        sanitized[key] = sanitizeLogData(sanitized[key]);
      }
    }

    return sanitized;
  }
  return data;
}
(async () => {
  // Database Note: production schema changes are applied by the idempotent startup migrations below;
  // drizzle-kit push is for local development only and is not part of the deploy command.
  if (isPostgres) {
    console.log(`✅ Using ${dbInfo.type.toUpperCase()} database (startup migrations enabled)`);
  } else {
    console.log(`✅ Using ${dbInfo.type.toUpperCase()} database at ${dbInfo.connectionString} (startup migrations enabled)`);
  }
  // Seed academic terms if they don't exist
  try {
    console.log("Seeding academic terms if needed...");
    await seedAcademicTerms();
    console.log("✅ Academic terms seeding completed successfully");
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    console.log(`⚠️ Academic terms seeding failed: ${errorMessage}`);
  }
  // Seed lesson note library templates
  try {
    await seedLessonNoteTemplates();
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    console.log(`⚠️ Lesson note templates seeding failed: ${errorMessage}`);
  }
  // Seed system settings if they don't exist
  try {
    console.log("Seeding system settings if needed...");
    const { seedSystemSettings } = await import("./seed/seed-system-settings");
    await seedSystemSettings();
    console.log("✅ System settings seeding completed successfully");
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    console.log(`⚠️ System settings seeding failed: ${errorMessage}`);
  }
  // Seed core roles first
  try {
    console.log("Creating core roles...");
    const { seedRoles } = await import("./seed/seed-roles");
    await seedRoles();
    console.log("✅ Roles seeding completed successfully");
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    console.log(`⚠️ Roles seeding failed: ${errorMessage}`);
  }
  // Seed test user accounts for all 5 roles
  try {
    console.log("Creating test user accounts for all roles...");
    const { seedTestUsers } = await import("./seed/seed-test-users");
    await seedTestUsers();
    console.log("✅ Test users seeding completed successfully");
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    console.log(`⚠️ Test users seeding failed: ${errorMessage}`);
  }
  // Apply incremental DB migrations (safe ALTER TABLE ... ADD COLUMN IF NOT EXISTS)
  try {
    const { getPgPool } = await import("./db");
    const pool = getPgPool();
    if (pool) {
      await pool.query(`
        ALTER TABLE system_settings
        ADD COLUMN IF NOT EXISTS academic_auto_detect BOOLEAN NOT NULL DEFAULT TRUE;
        ALTER TABLE exams DROP COLUMN IF EXISTS instant_feedback;
      `);
      console.log('✅ DB migration: academic_auto_detect column ensured; instant_feedback removed');
    }
  } catch (err: any) {
    console.log(`⚠️ DB migration warning: ${err.message}`);
  }
  // Replace legacy random temporary-password formats with the shared default
  // so every newly-created account receives the same known temp password.
  try {
    const { getPgPool } = await import("./db");
    const pool = getPgPool();
    if (pool) {
      await pool.query(`
        UPDATE system_settings
        SET temp_password_format = COALESCE(
          NULLIF(regexp_replace(COALESCE(school_name, ''), '[^A-Za-z0-9]', '', 'g'), ''),
          'TreasureHomeSchool'
        )
        WHERE temp_password_format IS NULL
          OR temp_password_format = 'THS@{year}#{random4}'
          OR temp_password_format LIKE '%{year}%'
          OR temp_password_format LIKE '%{random4}%';
      `);
      console.log('✅ DB migration: temporary password format set to shared default');
    }
  } catch (err: any) {
    console.error(`❌ DB migration failed: ${err.message}`);
  }
  try {
    const { getPgPool } = await import("./db");
    const pool = getPgPool();
    if (pool) {
      await pool.query(`ALTER TABLE exam_results ADD COLUMN IF NOT EXISTS result_released_at timestamp;`);
      console.log('✅ DB migration: exam_results.result_released_at ensured');
    }
  } catch (err: any) {
    console.error(`❌ DB migration failed: ${err.message}`);
  }
  try {
    const { getPgPool } = await import("./db");
    const pool = getPgPool();
    if (pool) {
      await pool.query(`
        ALTER TABLE system_settings ADD COLUMN IF NOT EXISTS min_password_length integer NOT NULL DEFAULT 8;
        ALTER TABLE system_settings ADD COLUMN IF NOT EXISTS require_password_numbers boolean NOT NULL DEFAULT true;
        ALTER TABLE system_settings ADD COLUMN IF NOT EXISTS require_password_letters boolean NOT NULL DEFAULT true;
        ALTER TABLE system_settings ADD COLUMN IF NOT EXISTS require_password_special boolean NOT NULL DEFAULT true;
        ALTER TABLE system_settings ADD COLUMN IF NOT EXISTS max_failed_login_attempts integer NOT NULL DEFAULT 5;
        ALTER TABLE system_settings ADD COLUMN IF NOT EXISTS enable_lock_account boolean NOT NULL DEFAULT true;
        ALTER TABLE system_settings ADD COLUMN IF NOT EXISTS lockout_duration integer NOT NULL DEFAULT 15;
        ALTER TABLE system_settings ADD COLUMN IF NOT EXISTS password_reset_expiry integer NOT NULL DEFAULT 30;
        ALTER TABLE system_settings ADD COLUMN IF NOT EXISTS invalidate_old_password_on_reset boolean NOT NULL DEFAULT true;
        ALTER TABLE system_settings ADD COLUMN IF NOT EXISTS enable_two_factor boolean NOT NULL DEFAULT false;
        ALTER TABLE system_settings ADD COLUMN IF NOT EXISTS two_factor_target varchar(20) NOT NULL DEFAULT 'admins';
        ALTER TABLE system_settings ADD COLUMN IF NOT EXISTS logout_on_password_change boolean NOT NULL DEFAULT true;
      `);
      console.log('✅ DB migration: security policy columns ensured');
    }
  } catch (err: any) {
    console.error(`❌ DB migration failed: ${err.message}`);
  }
  // Additive multi-guardian support. students.parent_id stays the primary
  // guardian; additional guardians live in student_guardians.
  try {
    const { getPgPool } = await import("./db");
    const pool = getPgPool();
    if (pool) {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS student_guardians (
          id serial PRIMARY KEY,
          parent_id varchar(36) NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          student_id varchar(36) NOT NULL REFERENCES students(id) ON DELETE CASCADE,
          relationship varchar(50) NOT NULL DEFAULT 'guardian',
          created_at timestamp NOT NULL DEFAULT now()
        );
        CREATE UNIQUE INDEX IF NOT EXISTS student_guardians_parent_student_idx ON student_guardians(parent_id, student_id);
        CREATE INDEX IF NOT EXISTS student_guardians_parent_idx ON student_guardians(parent_id);
        CREATE INDEX IF NOT EXISTS student_guardians_student_idx ON student_guardians(student_id);
        INSERT INTO student_guardians (parent_id, student_id)
        SELECT parent_id, id FROM students WHERE parent_id IS NOT NULL
        ON CONFLICT (parent_id, student_id) DO NOTHING;
      `);
      console.log('✅ DB migration: student_guardians ensured and backfilled');
    }
  } catch (err: any) {
    console.error(`❌ DB migration failed: ${err.message}`);
  }
  // Apply promotion-reversal schema (idempotent): reversal snapshot columns,
  // promotion_audit table and the widened transition unique index.
  try {
    const { getPgPool } = await import("./db");
    const pool = getPgPool();
    if (pool) {
      await pool.query(`
        ALTER TABLE promotion_batches ADD COLUMN IF NOT EXISTS reversal_status varchar(20) NOT NULL DEFAULT 'not_reversed';
        ALTER TABLE promotion_batches ADD COLUMN IF NOT EXISTS reversed_at timestamp;
        ALTER TABLE promotion_batches ADD COLUMN IF NOT EXISTS reversed_by varchar(36) REFERENCES users(id) ON DELETE SET NULL;
        ALTER TABLE promotion_batches ADD COLUMN IF NOT EXISTS reversal_reason text;
        ALTER TABLE promotion_records ADD COLUMN IF NOT EXISTS dest_enrollment_id integer;
        ALTER TABLE promotion_records ADD COLUMN IF NOT EXISTS prev_enrollment_status varchar(20);
        ALTER TABLE promotion_records ADD COLUMN IF NOT EXISTS prev_user_status varchar(20);
        ALTER TABLE promotion_records ADD COLUMN IF NOT EXISTS reversal_status varchar(20) NOT NULL DEFAULT 'not_reversed';
        ALTER TABLE promotion_records ADD COLUMN IF NOT EXISTS reversed_at timestamp;
        ALTER TABLE promotion_records ADD COLUMN IF NOT EXISTS reversal_blocked_reason text;
        CREATE TABLE IF NOT EXISTS promotion_audit (
          id serial PRIMARY KEY,
          batch_id integer NOT NULL REFERENCES promotion_batches(id) ON DELETE CASCADE,
          record_id integer REFERENCES promotion_records(id) ON DELETE SET NULL,
          student_id varchar(36) REFERENCES students(id) ON DELETE SET NULL,
          event_type varchar(30) NOT NULL,
          previous_outcome varchar(20),
          new_outcome varchar(20),
          previous_to_class_id integer REFERENCES classes(id) ON DELETE SET NULL,
          new_to_class_id integer REFERENCES classes(id) ON DELETE SET NULL,
          reason text,
          details text,
          performed_by varchar(36) REFERENCES users(id) ON DELETE SET NULL,
          performed_at timestamp NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS promotion_audit_batch_idx ON promotion_audit(batch_id);
        CREATE INDEX IF NOT EXISTS promotion_audit_record_idx ON promotion_audit(record_id);
        CREATE INDEX IF NOT EXISTS promotion_audit_performed_at_idx ON promotion_audit(performed_at);
        DROP INDEX IF EXISTS promotion_batches_transition_unique_idx;
        CREATE UNIQUE INDEX IF NOT EXISTS promotion_batches_transition_unique_idx ON promotion_batches(source_session_id, destination_session_id) WHERE status NOT IN ('failed', 'reversed');
      `);
      console.log('✅ DB migration: promotion reversal schema ensured');
    }
  } catch (err: any) {
    console.log(`⚠️ DB migration warning: ${err.message}`);
  }
  
  // MIGRATION 001: Add term/session scoping to class_subject_mappings
  // Prevents retroactive changes to historical report cards when admins modify subject assignments
  try {
    const { getPgPool } = await import("./db");
    const pool = getPgPool();
    if (pool) {
      const { runMigration001 } = await import("./migrations/001-add-term-scoping-to-class-subject-mappings");
      const result = await runMigration001(pool);
      
      if (result.success) {
        console.log(`✅ ${result.message}`);
        if (result.verification) {
          console.log(`   Pre-migration: ${result.verification.preCheck.totalMappings} mappings, current term: ${result.verification.preCheck.currentTermId}`);
          console.log(`   Post-migration: ${result.verification.postCheck.totalMappings} total, ${result.verification.postCheck.mappingsWithTerm} with term, ${result.verification.postCheck.historicalMappingsCreated} historical snapshots created`);
        }
      } else {
        console.error(`❌ Migration 001 failed: ${result.error}`);
        if (result.error === 'NO_CURRENT_TERM') {
          console.error('   Please ensure at least one academic term exists and is marked as current before starting the server.');
          if (isProduction) {
            process.exit(1); // Fail fast in production
          }
        }
      }
    }
  } catch (err: any) {
    console.error(`❌ Migration 001 failed: ${err.message}`);
    if (isProduction) {
      process.exit(1); // Fail fast in production
    }
  }
  // Seed default WAEC/NECO grading boundaries
  try {
    console.log("Seeding default grading boundaries...");
    const { seedGradingBoundaries } = await import("./seed/seed-grading-boundaries");
    await seedGradingBoundaries();
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    console.log(`⚠️ Grading boundaries seeding failed: ${errorMessage}`);
  }
  // Seed curriculum templates
  try {
    const { seedCurriculumTemplates } = await import("./seed/seed-curriculum-templates");
    await seedCurriculumTemplates();
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    console.log(`⚠️ Curriculum templates seeding failed: ${errorMessage}`);
  }
  // Gap-fill: add any missing Nigerian curriculum templates
  try {
    const { seedCurriculumGapFill } = await import("./seed/seed-curriculum-gap-fill");
    const result = await seedCurriculumGapFill();
    result.report.forEach((line) => console.log(line));
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    console.log(`⚠️ Curriculum gap-fill seeding failed: ${errorMessage}`);
  }
  // Gap-fill Part 2: Primary & JSS language subjects
  try {
    const { seedCurriculumGapFill2 } = await import("./seed/seed-curriculum-gap-fill-2");
    const result2 = await seedCurriculumGapFill2();
    result2.report.forEach((line) => console.log(line));
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    console.log(`⚠️ Curriculum gap-fill Part 2 seeding failed: ${errorMessage}`);
  }
  // Gap-fill Part 3: SS Yoruba, Igbo, Hausa, Islamic Studies
  try {
    const { seedCurriculumGapFill3 } = await import("./seed/seed-curriculum-gap-fill-3");
    const result3 = await seedCurriculumGapFill3();
    result3.report.forEach((line) => console.log(line));
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    console.log(`⚠️ Curriculum gap-fill Part 3 seeding failed: ${errorMessage}`);
  }

  // Local File Storage Setup
  try {
    console.log("Initializing local file storage...");
    await fs.mkdir('server/uploads/profiles', { recursive: true });
    await fs.mkdir('server/uploads/homepage', { recursive: true });
    await fs.mkdir('server/uploads/gallery', { recursive: true });
    await fs.mkdir('server/uploads/study-resources', { recursive: true });
    await fs.mkdir('server/uploads/general', { recursive: true });
    await fs.mkdir('server/uploads/csv', { recursive: true });
    await fs.mkdir('server/uploads/lesson-images', { recursive: true });
    console.log("✅ Local file storage initialized in server/uploads/");
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    console.error(`❌ File storage initialization error: ${errorMessage}`);
    if (isProduction) {
      process.exit(1);
    }
  }
  // IMMEDIATE SECURITY BLOCK: Block dangerous maintenance routes
  app.all(["/api/update-demo-users", "/api/test-update"], (req, res) => {
    console.log(`🚨 BLOCKED dangerous route: ${req.method} ${req.path}`);
    res.status(410).json({ message: "Gone - Route disabled for security" });
  });

  const server = await registerRoutes(app);

  // Pre-warm cache for frequently accessed data to avoid cold cache delays
  try {
    console.log("Pre-warming cache for classes, subjects, and homepage content...");
    const { performanceCache, PerformanceCache } = await import("./performance-cache");
    const { storage } = await import("./storage");

    // Pre-load frequently accessed data into cache
    const [classes, subjects, homepage, announcements] = await Promise.all([
      storage.getAllClasses(true),
      storage.getSubjects(),
      storage.getHomePageContent(),
      storage.getAnnouncements()
    ]);

    // Populate cache
    performanceCache.set(PerformanceCache.keys.activeClasses(), classes, PerformanceCache.TTL.MEDIUM);
    performanceCache.set(PerformanceCache.keys.subjects(), subjects, PerformanceCache.TTL.MEDIUM);
    performanceCache.set(PerformanceCache.keys.homepageContent(), homepage, PerformanceCache.TTL.MEDIUM);
    performanceCache.set(PerformanceCache.keys.announcements(), announcements, PerformanceCache.TTL.SHORT);

    console.log(`✅ Cache pre-warmed: ${classes.length} classes, ${subjects.length} subjects`);
  } catch (error) {
    console.log(`⚠️ Cache pre-warming failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }

  // Initialize Socket.IO for realtime features
  try {
    console.log("Initializing Socket.IO Realtime Service...");
    const { realtimeService } = await import("./realtime-service");
    realtimeService.initialize(server);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    console.error(`❌ Socket.IO initialization error: ${errorMessage}`);
  }

  // Initialize performance monitoring and create database indexes
  try {
    console.log("Initializing Performance Monitoring...");
    performanceMonitor.start();
    console.log("✅ Performance monitoring started");

    // Create performance indexes in background (non-blocking)
    databaseOptimizer.createPerformanceIndexes().then(result => {
      console.log(`✅ Database indexes: ${result.created.length} created/verified, ${result.errors.length} errors`);
      if (result.errors.length > 0) {
        console.log(`   Index errors: ${result.errors.slice(0, 3).join(', ')}${result.errors.length > 3 ? '...' : ''}`);
      }
    }).catch(err => {
      console.log(`⚠️ Database index creation skipped: ${err.message}`);
    });
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    console.log(`⚠️ Performance monitoring initialization warning: ${errorMessage}`);
  }

  // Initialize scheduled job for automatic cleanup of expired deleted users
  try {
    const cron = await import('node-cron');
    const { storage } = await import('./storage');

    // Run daily at 2:00 AM - cleanup expired deleted users
    cron.default.schedule('0 2 * * *', async () => {
      try {
        console.log('🔄 Running scheduled cleanup of expired deleted users...');
        const settings = await storage.getSystemSettings();
        const retentionDays = settings?.deletedUserRetentionDays ?? 30;

        const result = await storage.permanentlyDeleteExpiredUsers(retentionDays);

        if (result.deleted > 0) {
          console.log(`✅ Cleanup completed: ${result.deleted} expired deleted users permanently removed`);
          // Log to audit
          await storage.createAuditLog({
            userId: 'system',
            action: 'expired_users_cleanup',
            entityType: 'system',
            entityId: 'scheduled_cleanup',
            reason: `Scheduled cleanup: ${result.deleted} expired deleted users permanently removed`,
          });
        } else {
          console.log('✅ No expired deleted users to cleanup');
        }

        if (result.errors.length > 0) {
          console.log(`⚠️ Cleanup errors: ${result.errors.join(', ')}`);
        }
      } catch (error: any) {
        console.error('❌ Scheduled cleanup error:', error.message);
      }
    });

    console.log('✅ Scheduled cleanup job initialized (runs daily at 2:00 AM)');

    // Run every 5 minutes - retry failed exam-to-report-card syncs
    const { reliableSyncService } = await import('./services/reliable-sync-service');
    cron.default.schedule('*/5 * * * *', async () => {
      try {
        const result = await reliableSyncService.retryFailedSyncs();
        if (result.processed > 0) {
          console.log(`🔄 Sync retry: ${result.succeeded} succeeded, ${result.failed} failed out of ${result.processed} processed`);
        }
      } catch (error: any) {
        console.error('❌ Sync retry job error:', error.message);
      }
    });
    console.log('✅ Sync retry job initialized (runs every 5 minutes)');

    // Run daily at midnight - auto-transition term statuses based on dates
    const { checkAndTransitionIfEnabled } = await import('./modules/academic-calendar');
    cron.default.schedule('0 0 * * *', async () => {
      try {
        console.log('🗓️ Running academic calendar term transition check...');
        const result = await checkAndTransitionIfEnabled();
        if (result.activated.length > 0 || result.completed.length > 0) {
          console.log(`✅ Term transitions: ${result.activated.length} activated, ${result.completed.length} completed`);
        }
        if (result.errors.length > 0) {
          console.log(`⚠️ Term transition errors: ${result.errors.join(', ')}`);
        }
      } catch (error: any) {
        console.error('❌ Term transition job error:', error.message);
      }
    });
    // Also run on startup — respects the academicAutoDetect setting
    checkAndTransitionIfEnabled().catch((err: any) => console.error('❌ Startup term transition error:', err.message));
    console.log('✅ Academic calendar cron initialized (runs daily at midnight)');

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    console.log(`⚠️ Scheduled jobs initialization warning: ${errorMessage}`);
  }

  // Multer error handling middleware - must come before general error handler
  app.use((err: any, req: Request, res: Response, next: NextFunction) => {
    if (err.name === 'MulterError' || err.message?.includes('Only image files') || err.message?.includes('Only document files') || err.message?.includes('Only CSV files')) {
      console.log(`MULTER ERROR: ${req.method} ${req.path} - ${err.message}`, {
        body: req.body,
        file: req.file ? "File present" : "File missing"
      });

      let status = 400;
      let message = err.message;

      if (err.code === 'LIMIT_FILE_SIZE') {
        message = 'File size exceeds the maximum allowed limit';
      } else if (err.code === 'LIMIT_UNEXPECTED_FILE') {
        message = 'Unexpected file field';
      }
      return res.status(status).json({ message });
    }
    next(err);
  });

  // General error handling middleware
  app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    const message = err.message || "Internal Server Error";

    // Always log the full error server-side
    console.error(`ERROR: ${req.method} ${req.path} - ${message}`);
    if (err.stack && process.env.NODE_ENV !== 'production') {
      console.error(err.stack);
    }

    if (!res.headersSent) {
      // In production, never expose internal error messages for 5xx errors
      const responseMessage = (process.env.NODE_ENV === 'production' && status >= 500)
        ? "Internal Server Error"
        : message;

      res.status(status).json({ message: responseMessage });
    }
  });

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes

  if (app.get("env") === "development") {
    // Serve Vite dev server when NODE_ENV=development
    await setupVite(app, server);
  } else {
    // Serve static frontend in production
    // This is critical for Render when FRONTEND_URL is not set or for single-server deployments
    serveStatic(app);
  }
  // ALWAYS serve the app on the port specified in the environment variable PORT
  // Other ports are firewalled. Default to 5000 if not specified.
  // this serves both the API and the client.
  // It is the only port that is not firewalled.
  const port = parseInt(process.env.PORT || '5000', 10);
  server.listen({
    port,
    host: "0.0.0.0",
  }, () => {
    console.log(`serving on port ${port}`);
  });
})();