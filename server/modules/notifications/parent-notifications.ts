import { and, eq, gte } from 'drizzle-orm';
import { db, schema } from '../../storage/helpers';
import { storage } from '../../storage';

const DEDUPE_WINDOW_MS = 10 * 60 * 1000;

async function createParentNotificationIfNew(input: {
  parentId: string;
  type: string;
  title: string;
  message: string;
  relatedEntityType: string;
  relatedEntityId: string;
}) {
  const since = new Date(Date.now() - DEDUPE_WINDOW_MS);
  const recent = await db
    .select({ id: schema.notifications.id })
    .from(schema.notifications)
    .where(and(
      eq(schema.notifications.userId, input.parentId),
      eq(schema.notifications.type, input.type),
      eq(schema.notifications.relatedEntityType, input.relatedEntityType),
      eq(schema.notifications.relatedEntityId, input.relatedEntityId),
      gte(schema.notifications.createdAt, since),
    ))
    .limit(1);
  if (recent.length > 0) return false;

  await storage.createNotification({
    userId: input.parentId,
    type: input.type,
    title: input.title,
    message: input.message,
    relatedEntityType: input.relatedEntityType,
    relatedEntityId: input.relatedEntityId,
    isRead: false,
  });
  return true;
}

export async function notifyParentsOfReportCardPublish(
  reportCardId: number | string,
  studentId?: string,
): Promise<string[]> {
  const [reportCard] = await db
    .select()
    .from(schema.reportCards)
    .where(eq(schema.reportCards.id, Number(reportCardId)))
    .limit(1);
  const resolvedStudentId = studentId || reportCard?.studentId;
  if (!resolvedStudentId) return [];

  const parentIds = await storage.getParentIdsForStudent(resolvedStudentId);
  if (parentIds.length === 0) return [];

  const studentUser = await storage.getUser(resolvedStudentId).catch(() => null);
  const studentName = studentUser
    ? `${studentUser.firstName || ''} ${studentUser.lastName || ''}`.trim()
    : 'your child';
  const term = reportCard?.termId
    ? await storage.getAcademicTerm(reportCard.termId).catch(() => null)
    : null;
  const termLabel = term ? ` for ${term.name}${term.year ? ` ${term.year}` : ''}` : '';

  await Promise.all(parentIds.map((parentId) => createParentNotificationIfNew({
    parentId,
    type: 'report_card_published',
    title: 'Report card published',
    message: `A report card${termLabel} has been published for ${studentName || 'your child'}.`,
    relatedEntityType: 'report_card',
    relatedEntityId: String(reportCardId),
  }).catch(() => false)));

  return parentIds;
}

export async function notifyParentsOfExamResultRelease(input: {
  resultId: number | string;
  studentId: string;
  examId?: number | null;
  percentage?: number | null;
}): Promise<string[]> {
  const parentIds = await storage.getParentIdsForStudent(input.studentId);
  if (parentIds.length === 0) return [];

  const studentUser = await storage.getUser(input.studentId).catch(() => null);
  const studentName = studentUser
    ? `${studentUser.firstName || ''} ${studentUser.lastName || ''}`.trim()
    : 'your child';
  const exam = input.examId
    ? await storage.getExamById(input.examId).catch(() => null)
    : null;
  const examLabel = exam?.name ? ` for ${exam.name}` : '';
  const scoreLabel = typeof input.percentage === 'number' ? ` (${input.percentage}%)` : '';

  await Promise.all(parentIds.map((parentId) => createParentNotificationIfNew({
    parentId,
    type: 'exam_result_released',
    title: 'Exam result released',
    message: `An exam result${examLabel} has been released for ${studentName || 'your child'}${scoreLabel}.`,
    relatedEntityType: 'exam_result',
    relatedEntityId: String(input.resultId),
  }).catch(() => false)));

  return parentIds;
}
