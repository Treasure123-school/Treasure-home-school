/** Auto-split from routes.ts — parents-portal (orig lines 5311-5832). See git history. */
import * as schema from '@shared/schema.pg';
import type { Express } from 'express';
import { BCRYPT_ROUNDS } from '../routes/upload-config';
import { invalidateVisibilityCache } from '../exam-visibility';
import { ROLES, authenticateUser, authorizeRoles } from '../routes/middleware';
import { resolveDesignatedPrincipal } from '../routes/report-helpers';
import { db, storage } from '../storage';
import { generateParentUsername } from '../username-generator';
import { students } from '@shared/schema.pg';
import bcrypt from 'bcrypt';
import { randomUUID } from 'crypto';
import { and, desc, eq, inArray } from 'drizzle-orm';

function parentDbErrorMessage(error: any, fallback: string): string {
  const code = error?.cause?.code || error?.code;
  const raw = String(error?.message || '');
  if (code === '23505' || /duplicate key|unique constraint/i.test(raw)) {
    return 'A user with that email or generated username already exists. Please check the email and try again.';
  }
  if (code === '23503' || /foreign key/i.test(raw)) {
    return 'One of the selected students no longer exists. Refresh the page and try again.';
  }
  if (code === '42P01' || /student_guardians|parent_profiles/i.test(raw)) {
    return 'Parent database setup is not ready. Please restart the server so migrations can run, then try again.';
  }
  return fallback;
}

export async function registerParentsPortalRoutes(app: Express) {

  const syncParentLinkedStudents = async (parentId: string) => {
    const children = await storage.getStudentsByParentId(parentId);
    await storage.updateParentProfile(parentId, {
      linkedStudents: JSON.stringify(children.map((c: any) => c.id)),
    });
  };

  const linkStudentToParent = async (parentId: string, studentId: string) => {
    const [student] = await db
      .select({ id: students.id, parentId: students.parentId })
      .from(students)
      .where(eq(students.id, studentId))
      .limit(1);
    if (!student) {
      return { ok: false as const, message: 'Student not found' };
    }
    if (!student.parentId) {
      await storage.updateStudent(studentId, { studentPatch: { parentId } });
    }
    await db
      .insert(schema.studentGuardians)
      .values({ parentId, studentId })
      .onConflictDoNothing();
    invalidateVisibilityCache({ studentId });
    await syncParentLinkedStudents(parentId);
    return { ok: true as const, wasPrimary: student.parentId === parentId };
  };

  const unlinkStudentFromParent = async (parentId: string, studentId: string) => {
    const [student] = await db
      .select({ id: students.id, parentId: students.parentId })
      .from(students)
      .where(eq(students.id, studentId))
      .limit(1);
    if (!student) {
      return { ok: false as const, message: 'Student not found' };
    }

    await db
      .delete(schema.studentGuardians)
      .where(and(
        eq(schema.studentGuardians.parentId, parentId),
        eq(schema.studentGuardians.studentId, studentId),
      ));

    if (student.parentId === parentId) {
      const [nextGuardian] = await db
        .select({ parentId: schema.studentGuardians.parentId })
        .from(schema.studentGuardians)
        .where(eq(schema.studentGuardians.studentId, studentId))
        .limit(1);
      await storage.updateStudent(studentId, {
        studentPatch: { parentId: nextGuardian?.parentId ?? null },
      });
      if (nextGuardian?.parentId) {
        await syncParentLinkedStudents(nextGuardian.parentId);
      }
    }

    invalidateVisibilityCache({ studentId });
    await syncParentLinkedStudents(parentId);
    return { ok: true as const };
  };

  // File storage already initialized in server/index.ts

  app.get('/api/auth/me', authenticateUser, async (req, res) => {
    try {
      const user = req.user;
      if (!user) {
        return res.status(401).json({ message: 'User not found' });
      }
      // Fetch full user details from database to check isActive status
      const fullUser = await storage.getUser(user.id);
      if (!fullUser || !fullUser.isActive) {
        return res.status(403).json({ message: 'Account is inactive' });
      }
      const { passwordHash, ...userWithoutPassword } = fullUser;
      res.json(userWithoutPassword);
    } catch (error) {
      res.status(500).json({ message: 'Internal server error' });
    }
  });

  // Parent-child linking endpoint
  // ── Parent Management Endpoints (Admin) ─────────────────────────────────────

  // List all parents enriched with linked students
  app.get('/api/parents', authenticateUser, authorizeRoles(ROLES.ADMIN), async (req, res) => {
    try {
      const parentRole = await storage.getRoleByName('Parent');
      if (!parentRole) return res.status(500).json({ message: 'Parent role not found' });

      const parentUsers = await storage.getUsersByRole(parentRole.id);
      const [allStudents, allClasses, allUsers] = await Promise.all([
        storage.getAllStudents(),
        storage.getAllClasses(),
        storage.getAllUsers(),
      ]);
      let allGuardians: any[] = [];
      try {
        allGuardians = await db.select().from(schema.studentGuardians);
      } catch (guardianError) {
        console.warn('[PARENTS] student_guardians unavailable; using primary parent links only:', guardianError);
      }

      const userMap: Record<string, any> = {};
      allUsers.forEach((u: any) => { userMap[u.id] = u; });
      const classMap: Record<number, any> = {};
      allClasses.forEach((c: any) => { classMap[c.id] = c; });
      const studentMap: Record<string, any> = {};
      allStudents.forEach((s: any) => { studentMap[s.id] = s; });

      const parents = parentUsers.map((parent: any) => {
        const linkedIds = new Set<string>(
          allStudents.filter((s: any) => s.parentId === parent.id).map((s: any) => s.id),
        );
        allGuardians
          .filter((g: any) => g.parentId === parent.id)
          .forEach((g: any) => linkedIds.add(g.studentId));

        const linkedStudents = Array.from(linkedIds)
          .map((sid) => {
            const s = studentMap[sid];
            if (!s) return null;
            const su = userMap[s.id];
            const cls = classMap[s.classId];
            return {
              id: s.id,
              admissionNumber: s.admissionNumber,
              firstName: su?.firstName ?? '',
              lastName: su?.lastName ?? '',
              username: su?.username ?? '',
              className: cls?.name ?? '',
              classId: s.classId,
              isPrimary: s.parentId === parent.id,
            };
          })
          .filter((s: any): s is NonNullable<typeof s> => Boolean(s));
        const { passwordHash: _, ...safeParent } = parent;
        return { ...safeParent, linkedStudents };
      });

      res.json(parents);
    } catch (error: any) {
      console.error('[PARENTS] Fetch parents failed:', error);
      res.status(500).json({
        message: parentDbErrorMessage(error, 'Could not load parents. Please refresh and try again.'),
      });
    }
  });

  // Student autocomplete search for parent linking
  app.get('/api/students/search', authenticateUser, authorizeRoles(ROLES.ADMIN, ROLES.TEACHER), async (req, res) => {
    try {
      const q = (req.query.q as string || '').toLowerCase().trim();
      if (!q || q.length < 1) return res.json([]);

      const [allStudents, allUsers, allClasses] = await Promise.all([
        storage.getAllStudents(),
        storage.getAllUsers(),
        storage.getAllClasses(),
      ]);

      const userMap: Record<string, any> = {};
      allUsers.forEach((u: any) => { userMap[u.id] = u; });
      const classMap: Record<number, any> = {};
      allClasses.forEach((c: any) => { classMap[c.id] = c; });

      const results = allStudents
        .map((s: any) => {
          const u = userMap[s.id];
          if (!u) return null;
          return {
            id: s.id,
            admissionNumber: s.admissionNumber ?? '',
            firstName: u.firstName ?? '',
            lastName: u.lastName ?? '',
            username: u.username ?? '',
            className: classMap[s.classId]?.name ?? '',
            classId: s.classId,
            parentId: s.parentId,
          };
        })
        .filter((s: any): s is NonNullable<typeof s> => {
          if (!s) return false;
          const fullName = `${s.firstName} ${s.lastName}`.toLowerCase();
          return (
            fullName.includes(q) ||
            s.username.toLowerCase().includes(q) ||
            s.admissionNumber.toLowerCase().includes(q)
          );
        })
        .slice(0, 15);

      res.json(results);
    } catch (error: any) {
      res.status(500).json({ message: error.message || 'Failed to search students' });
    }
  });

  // Create a new parent
  app.post('/api/parents', authenticateUser, authorizeRoles(ROLES.ADMIN), async (req, res) => {
    let createdParentId: string | null = null;
    const originalParents = new Map<string, string | null>();

    try {
      const { firstName, lastName, email, phone, gender, studentIds = [] } = req.body;
      if (!firstName || !lastName) {
        return res.status(400).json({ message: 'First name and last name are required' });
      }

      const parentRole = await storage.getRoleByName('Parent');
      if (!parentRole) return res.status(500).json({ message: 'Parent role not found' });

      const uniqueStudentIds: string[] = Array.from(new Set<string>(
        Array.isArray(studentIds) ? studentIds.filter((id: unknown): id is string => typeof id === 'string' && id.length > 0) : [],
      ));
      if (uniqueStudentIds.length > 0) {
        const foundStudents = await db
          .select({ id: students.id, parentId: students.parentId })
          .from(students)
          .where(inArray(students.id, uniqueStudentIds));
        if (foundStudents.length !== uniqueStudentIds.length) {
          return res.status(400).json({ message: 'One or more selected students were not found' });
        }
        for (const student of foundStudents) {
          originalParents.set(student.id, student.parentId ?? null);
        }
      }

      const { generateParentUsername, generateTempPassword } = await import('../username-generator');
      const username = await generateParentUsername();
      const plainPassword = await generateTempPassword();
      const passwordHash = await bcrypt.hash(plainPassword, BCRYPT_ROUNDS);

      const newUser = await storage.createUser({
        id: crypto.randomUUID(),
        firstName: String(firstName).trim(),
        lastName: String(lastName).trim(),
        // users.email is NOT NULL; the parent form allows email to be optional.
        email: (typeof email === 'string' ? email.trim() : '') || `${username.toLowerCase()}@parent.local`,
        phone: phone || null,
        gender: gender || null,
        username,
        passwordHash,
        roleId: parentRole.id,
        isActive: true,
        status: 'active',
        mustChangePassword: true,
      } as any);
      createdParentId = newUser.id;

      // Create parent profile
      await storage.createParentProfile({
        userId: newUser.id,
        linkedStudents: JSON.stringify(uniqueStudentIds),
        occupation: null,
        contactPreference: null,
      });

      // Link each student. Existing guardians are preserved; the new parent
      // becomes a co-guardian when the student already has a primary parent.
      for (const sid of uniqueStudentIds) {
        await linkStudentToParent(newUser.id, sid);
      }

      const { passwordHash: _, ...safeUser } = newUser;
      res.status(201).json({
        user: safeUser,
        credentials: { username, password: plainPassword },
      });
    } catch (error: any) {
      if (createdParentId) {
        try {
          for (const [studentId, originalParentId] of originalParents) {
            const [current] = await db
              .select({ parentId: students.parentId })
              .from(students)
              .where(eq(students.id, studentId))
              .limit(1);
            if (current?.parentId === createdParentId) {
              await storage.updateStudent(studentId, { studentPatch: { parentId: originalParentId } });
            }
          }
          await db.delete(schema.users).where(eq(schema.users.id, createdParentId));
        } catch (cleanupError) {
          console.error('[PARENTS] Failed to roll back parent creation:', cleanupError);
        }
      }

      console.error('[PARENTS] Create parent failed:', error);
      const code = error?.cause?.code || error?.code;
      const status = code === '23505' ? 409 : code === '23503' ? 400 : code === '42P01' ? 503 : 500;
      res.status(status).json({
        message: parentDbErrorMessage(error, 'Could not create the parent account. Please try again.'),
      });
    }
  });

  // Update parent info
  app.put('/api/parents/:id', authenticateUser, authorizeRoles(ROLES.ADMIN), async (req, res) => {
    try {
      const { id } = req.params;
      const { firstName, lastName, email, phone, gender } = req.body;

      const existing = await storage.getUser(id);
      if (!existing) return res.status(404).json({ message: 'Parent not found' });

      const updated = await storage.updateUser(id, {
        firstName,
        lastName,
        email: typeof email === 'string' && email.trim() ? email.trim() : existing.email,
        phone,
        gender,
      });
      if (!updated) return res.status(404).json({ message: 'Parent not found' });

      const { passwordHash: _, ...safe } = updated;
      res.json(safe);
    } catch (error: any) {
      console.error('[PARENTS] Update parent failed:', error);
      res.status(500).json({
        message: parentDbErrorMessage(error, 'Could not update the parent. Please try again.'),
      });
    }
  });

  // Link additional students to an existing parent
  app.post('/api/parents/:id/link-students', authenticateUser, authorizeRoles(ROLES.ADMIN), async (req, res) => {
    try {
      const parentId = req.params.id;
      const { studentIds } = req.body;
      if (!Array.isArray(studentIds) || studentIds.length === 0) {
        return res.status(400).json({ message: 'studentIds array is required' });
      }

      const uniqueStudentIds: string[] = Array.from(new Set<string>(
        studentIds.filter((id: unknown): id is string => typeof id === 'string' && id.length > 0),
      ));
      const parent = await storage.getUser(parentId);
      if (!parent || parent.roleId !== (await storage.getRoleByName('Parent'))?.id) {
        return res.status(404).json({ message: 'Parent not found' });
      }
      const foundStudents = await db
        .select({ id: students.id })
        .from(students)
        .where(inArray(students.id, uniqueStudentIds));
      if (foundStudents.length !== uniqueStudentIds.length) {
        return res.status(400).json({ message: 'One or more selected students were not found' });
      }

      for (const sid of uniqueStudentIds) {
        await linkStudentToParent(parentId, sid);
      }

      res.json({ message: `Linked ${uniqueStudentIds.length} student(s) successfully` });
    } catch (error: any) {
      console.error('[PARENTS] Link students failed:', error);
      res.status(500).json({
        message: parentDbErrorMessage(error, 'Could not link the selected students. Please try again.'),
      });
    }
  });

  // Unlink a student from a parent
  app.delete('/api/parents/:id/unlink/:studentId', authenticateUser, authorizeRoles(ROLES.ADMIN), async (req, res) => {
    try {
      const { id: parentId, studentId } = req.params;
      const result = await unlinkStudentFromParent(parentId, studentId);
      if (!result.ok) {
        return res.status(404).json({ message: result.message });
      }

      res.json({ message: 'Student unlinked successfully' });
    } catch (error: any) {
      console.error('[PARENTS] Unlink student failed:', error);
      res.status(500).json({
        message: parentDbErrorMessage(error, 'Could not unlink the student. Please try again.'),
      });
    }
  });

  // ─────────────────────────────────────────────────────────────────────────────

  app.get('/api/parents/children/:parentId', authenticateUser, async (req, res) => {
    try {
      const parentId = req.params.parentId;
      const user = req.user;

      // Security: Only allow parents to access their own children or admins
      if (user?.roleId !== ROLES.PARENT && user?.roleId !== ROLES.ADMIN && user?.id !== parentId) {
        return res.status(403).json({ message: 'Unauthorized access to parent records' });
      }
      const children = await storage.getStudentsByParentId(parentId);
      res.json(children);
    } catch (error) {
      res.status(500).json({ message: 'Failed to fetch children records' });
    }
  });

  // ═══════════════════════════════════════════════════════
  // PARENT PORTAL API ROUTES
  // ═══════════════════════════════════════════════════════

  // GET /api/parent/children - Parent's own children (convenience, no ID needed)
  app.get('/api/parent/children', authenticateUser, authorizeRoles(ROLES.PARENT, ROLES.ADMIN), async (req, res) => {
    try {
      const parentId = req.user!.id;
      const students = await storage.getStudentsByParentId(parentId);
      // Enrich with user info (name, etc.)
      const enriched = await Promise.all(students.map(async (s: any) => {
        const userInfo = await storage.getUser(s.id);
        let className = null;
        if (s.classId) {
          const cls = await storage.getClass(s.classId);
          className = cls?.name ?? null;
        }
        return {
          id: s.id,
          admissionNumber: s.admissionNumber,
          classId: s.classId,
          className,
          department: s.department,
          admissionDate: s.admissionDate,
          firstName: userInfo?.firstName ?? '',
          lastName: userInfo?.lastName ?? '',
          email: userInfo?.email ?? '',
          profileImageUrl: userInfo?.profileImageUrl ?? null,
        };
      }));
      res.json(enriched);
    } catch (error) {
      res.status(500).json({ message: 'Failed to fetch children' });
    }
  });

  // GET /api/parent/overview - Aggregate performance for every linked child
  app.get('/api/parent/overview', authenticateUser, authorizeRoles(ROLES.PARENT, ROLES.ADMIN), async (req, res) => {
    try {
      const parentId = req.user!.id;
      const students = await storage.getStudentsByParentId(parentId);

      const overview = await Promise.all(students.map(async (s: any) => {
        const [userInfo, classInfo, rawResults, attendance, publishedReports] = await Promise.all([
          storage.getUser(s.id),
          s.classId ? storage.getClass(s.classId) : Promise.resolve(null),
          storage.getExamResultsByStudent(s.id),
          storage.getAttendanceByStudent(s.id),
          db.select({ id: schema.reportCards.id })
            .from(schema.reportCards)
            .where(and(
              eq(schema.reportCards.studentId, s.id),
              eq(schema.reportCards.status, 'published'),
            )),
        ]);

        const releasedResults = [];
        for (const result of rawResults as any[]) {
          const exam = result.examId ? await storage.getExamById(result.examId) : null;
          const autoGradingEnabled = (exam as any)?.autoGradingEnabled !== false;
          if (!result.resultReleasedAt && !autoGradingEnabled) continue;
          const score = result.score ?? result.marksObtained ?? 0;
          const maxScore = result.maxScore ?? exam?.totalMarks ?? 100;
          const percentage = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;
          let subjectName = '';
          if (exam?.subjectId) {
            const subject = await storage.getSubject(exam.subjectId);
            subjectName = subject?.name ?? '';
          }
          releasedResults.push({
            id: result.id,
            examName: exam?.name ?? 'Exam',
            subjectName,
            percentage,
            grade: result.grade ?? null,
            examDate: exam?.date ?? null,
            sortDate: new Date(exam?.date || result.updatedAt || result.createdAt || 0).getTime(),
          });
        }

        releasedResults.sort((a, b) => b.sortDate - a.sortDate);
        const averagePercentage = releasedResults.length > 0
          ? Math.round(releasedResults.reduce((sum, r) => sum + r.percentage, 0) / releasedResults.length)
          : 0;
        const total = attendance.length;
        const present = attendance.filter((r: any) => r.status === 'Present').length;
        const late = attendance.filter((r: any) => r.status === 'Late').length;

        return {
          id: s.id,
          firstName: userInfo?.firstName ?? '',
          lastName: userInfo?.lastName ?? '',
          admissionNumber: s.admissionNumber,
          classId: s.classId,
          className: classInfo?.name ?? null,
          averagePercentage,
          resultsCount: releasedResults.length,
          reportCardCount: publishedReports.length,
          attendanceRate: total > 0 ? Math.round(((present + late) / total) * 100) : 0,
          attendanceTotal: total,
          latestResult: releasedResults[0] ?? null,
        };
      }));

      res.json(overview);
    } catch (error) {
      res.status(500).json({ message: 'Failed to fetch parent overview' });
    }
  });

  // GET /api/parent/child-reports/:childId - Report cards for a specific child
  app.get('/api/parent/child-reports/:childId', authenticateUser, authorizeRoles(ROLES.PARENT, ROLES.ADMIN), async (req, res) => {
    try {
      const parentId = req.user!.id;
      const { childId } = req.params;
      // Verify ownership
      const children = await storage.getStudentsByParentId(parentId);
      const isOwner = (req.user!.roleId === ROLES.ADMIN) ||
        children.some((c: any) => c.id === childId);
      if (!isOwner) return res.status(403).json({ message: 'Access denied' });

      const termId = req.query.termId ? Number(req.query.termId) : null;
      const reportCardFilters = [
        eq(schema.reportCards.studentId, childId),
        eq(schema.reportCards.status, 'published'),
      ];
      if (Number.isFinite(termId)) {
        reportCardFilters.push(eq(schema.reportCards.termId, termId as number));
      }
      const reportCards = await db.select()
        .from(schema.reportCards)
        .where(and(...reportCardFilters))
        .orderBy(desc(schema.reportCards.createdAt));

      const userInfo = await storage.getUser(childId);
      const student = children.find((c: any) => c.id === childId) || await storage.getStudent(childId);
      let className = null;
      if (student?.classId) {
        const cls = await storage.getClass(student.classId);
        className = cls?.name ?? null;
      }

      // Pre-fetch principal signature + name for all report cards using designated principal
      const { principalName: parentPrincipalName, principalSignatureUrl: parentPrincipalSignatureUrl } =
        await resolveDesignatedPrincipal(db, storage);
      const parentPrincipalSignature: string | null = parentPrincipalSignatureUrl;

      const enriched = await Promise.all(reportCards.map(async (rc: any) => {
        const items = await db.select().from(schema.reportCardItems)
          .where(eq(schema.reportCardItems.reportCardId, rc.id));
        const term = rc.termId ? await storage.getAcademicTerm(rc.termId) : null;
        const enrichedItems = await Promise.all(items.map(async (item: any) => {
          let subjectName = 'Unknown';
          if (item.subjectId) {
            const subj = await storage.getSubject(item.subjectId);
            subjectName = subj?.name ?? 'Unknown';
          }
          // Normalize scores: use testScore as primary (matches admin view), falling back to testWeightedScore
          // Use || so that a stored 0 in weighted fields falls back to the raw score
          const testScore = item.testScore || item.testWeightedScore || 0;
          const testWeightedScore = item.testWeightedScore || item.testScore || 0;
          const examScore = item.examScore || item.examWeightedScore || 0;
          const examWeightedScore = item.examWeightedScore || item.examScore || 0;
          return { ...item, subjectName, testScore, testWeightedScore, examScore, examWeightedScore };
        }));

        // Resolve teacher signature + name
        let teacherSignatureUrl = rc.teacherSignatureUrl || null;
        let teacherName = '';
        if (rc.classId) {
          const rcClass = await storage.getClass(rc.classId);
          if (rcClass?.classTeacherId) {
            if (!teacherSignatureUrl) {
              const teacherProf = await storage.getTeacherProfile(rcClass.classTeacherId);
              if (teacherProf?.signatureUrl) teacherSignatureUrl = teacherProf.signatureUrl;
            }
            const teacherUser = await storage.getUser(rcClass.classTeacherId);
            if (teacherUser) {
              teacherName = `${teacherUser.firstName || ''} ${teacherUser.lastName || ''}`.trim();
            }
          }
        }

        // Resolve principal signature: stored value or pre-fetched admin signature
        const principalSignatureUrl = rc.principalSignatureUrl || parentPrincipalSignature || null;

        // Fetch affective / psychomotor skills
        const skills = await storage.getReportCardSkills(rc.id);

        return {
          ...rc,
          studentName: userInfo ? `${userInfo.firstName} ${userInfo.lastName}` : 'Unknown',
          admissionNumber: (student as any)?.admissionNumber || null,
          studentPhoto: userInfo?.profileImageUrl || null,
          dateOfBirth: userInfo?.dateOfBirth || null,
          gender: userInfo?.gender || null,
          className,
          academicSession: term?.year ?? '',
          termName: term?.name ?? 'Unknown Term',
          termYear: term?.year ?? '',
          position: rc.position || 0,
          totalStudentsInClass: rc.totalStudentsInClass || 0,
          items: enrichedItems,
          teacherSignatureUrl,
          teacherSignedAt: rc.teacherSignedAt ? new Date(rc.teacherSignedAt).toISOString() : null,
          teacherSignedBy: rc.teacherSignedBy || null,
          teacherName,
          principalSignatureUrl,
          principalSignedAt: rc.principalSignedAt ? new Date(rc.principalSignedAt).toISOString() : null,
          principalSignedBy: rc.principalSignedBy || null,
          principalName: parentPrincipalName,
          affectiveTraits: {
            punctuality: skills?.punctuality || 0,
            neatness: skills?.neatness || 0,
            attentiveness: skills?.attentiveness || 0,
            teamwork: skills?.teamwork || 0,
            leadership: skills?.leadership || 0,
            assignments: skills?.assignments || 0,
            classParticipation: skills?.classParticipation || 0,
            honesty: skills?.honesty || 0,
            politeness: skills?.politeness || 0,
            selfControl: skills?.selfControl || 0,
            obedience: skills?.obedience || 0,
            reliability: skills?.reliability || 0,
            senseOfResponsibility: skills?.senseOfResponsibility || 0,
            relationshipWithOthers: skills?.relationshipWithOthers || 0,
          },
          psychomotorSkills: {
            sports: skills?.sports || 0,
            handwriting: skills?.handwriting || 0,
            musicalSkills: skills?.musicalSkills || 0,
            creativity: skills?.creativity || 0,
            handlingOfTools: skills?.handlingOfTools || 0,
            drawingPainting: skills?.drawingPainting || 0,
            publicSpeaking: skills?.publicSpeaking || 0,
            speechFluency: skills?.speechFluency || 0,
          },
          attendance: {
            timesSchoolOpened: 0,
            timesPresent: 0,
            timesAbsent: 0,
            attendancePercentage: 0,
          },
        };
      }));
      res.json(enriched);
    } catch (error) {
      res.status(500).json({ message: 'Failed to fetch child report cards' });
    }
  });

  // GET /api/parent/attendance/:childId - Attendance records for a specific child
  app.get('/api/parent/attendance/:childId', authenticateUser, authorizeRoles(ROLES.PARENT, ROLES.ADMIN), async (req, res) => {
    try {
      const parentId = req.user!.id;
      const { childId } = req.params;
      const children = await storage.getStudentsByParentId(parentId);
      const isOwner = (req.user!.roleId === ROLES.ADMIN) ||
        children.some((c: any) => c.id === childId);
      if (!isOwner) return res.status(403).json({ message: 'Access denied' });

      const records = await storage.getAttendanceByStudent(childId);
      const total = records.length;
      const present = records.filter((r: any) => r.status === 'Present').length;
      const absent = records.filter((r: any) => r.status === 'Absent').length;
      const late = records.filter((r: any) => r.status === 'Late').length;
      const excused = records.filter((r: any) => r.status === 'Excused').length;
      const rate = total > 0 ? Math.round(((present + late) / total) * 100) : 0;

      res.json({ records, summary: { total, present, absent, late, excused, rate } });
    } catch (error) {
      res.status(500).json({ message: 'Failed to fetch attendance' });
    }
  });

  // GET /api/parent/grades/:childId - Exam results for a specific child
  app.get('/api/parent/grades/:childId', authenticateUser, authorizeRoles(ROLES.PARENT, ROLES.ADMIN), async (req, res) => {
    try {
      const parentId = req.user!.id;
      const { childId } = req.params;
      const children = await storage.getStudentsByParentId(parentId);
      const isOwner = (req.user!.roleId === ROLES.ADMIN) ||
        children.some((c: any) => c.id === childId);
      if (!isOwner) return res.status(403).json({ message: 'Access denied' });

      const results = await storage.getExamResultsByStudent(childId);
      const enriched = (await Promise.all(results.map(async (r: any) => {
        let examName = 'Unknown Exam';
        let subjectName = 'Unknown';
        let examDate = null;
        let examType = 'exam';
        let termId: number | null = null;
        let termName: string | null = null;
        let termYear: string | null = null;
        let autoGradingEnabled = true;
        if (r.examId) {
          const exam = await storage.getExamById(r.examId);
          if (exam) {
            examName = exam.name;
            examDate = exam.date;
            examType = exam.examType ?? 'exam';
            autoGradingEnabled = (exam as any).autoGradingEnabled !== false;
            if (exam.subjectId) {
              const subj = await storage.getSubject(exam.subjectId!);
              subjectName = subj?.name ?? 'Unknown';
            }
            if (exam.termId) {
              termId = exam.termId;
              const term = await storage.getAcademicTerm(exam.termId!);
              if (term) {
                termName = term.name ?? null;
                termYear = (term as any).year ?? null;
              }
            }
          }
        }
        const score = r.score ?? r.marksObtained ?? 0;
        const maxScore = r.maxScore ?? 100;
        const percentage = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;
        return { ...r, examName, subjectName, examDate, examType, score, maxScore, percentage, termId, termName, termYear, autoGradingEnabled };
      }))).filter((r: any) => Boolean(r.resultReleasedAt) || r.autoGradingEnabled);
      res.json(enriched);
    } catch (error) {
      res.status(500).json({ message: 'Failed to fetch grades' });
    }
  });

  // GET /api/parent/profile - Parent's own profile
  app.get('/api/parent/profile', authenticateUser, authorizeRoles(ROLES.PARENT), async (req, res) => {
    try {
      const userId = req.user!.id;
      const user = await storage.getUser(userId);
      const profile = await storage.getParentProfile(userId);
      res.json({ user, profile });
    } catch (error) {
      res.status(500).json({ message: 'Failed to fetch profile' });
    }
  });

  // PUT /api/parent/profile - Update parent's own profile
  app.put('/api/parent/profile', authenticateUser, authorizeRoles(ROLES.PARENT), async (req, res) => {
    try {
      const userId = req.user!.id;
      const { firstName, lastName, phone, address } = req.body;
      await storage.updateUser(userId, { firstName, lastName, phone });
      const user = await storage.getUser(userId);
      const profile = await storage.getParentProfile(userId);
      res.json({ user, profile });
    } catch (error) {
      res.status(500).json({ message: 'Failed to update profile' });
    }
  });

  // Notification API endpoints
}
