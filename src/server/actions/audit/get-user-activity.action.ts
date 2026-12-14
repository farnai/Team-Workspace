import 'server-only';
import { AuditAction } from '@prisma/client';
import { requireUser } from '@/server/auth/session';
import { NotFoundError } from '@/server/http/errors';
import { auditRepository } from '@/server/repositories/audit.repository';
import { userRepository } from '@/server/repositories/user.repository';
import { getTbilisiTodayString } from '@/lib/date';

export type UserActivityPeriod = 'today' | '7d' | '30d' | 'all' | 'custom';
export type UserActivityCategory =
  | 'ALL'
  | 'CREATED_DELETED'
  | 'STATUS'
  | 'SUBTASKS'
  | 'COMMUNICATION'
  | 'QA';

export interface GetUserActivityInput {
  userId: string;
  period?: string | null;
  category?: string | null;
  search?: string | null;
  startDate?: string | null;
  endDate?: string | null;
}

const CATEGORY_ACTIONS: Record<Exclude<UserActivityCategory, 'ALL'>, AuditAction[]> = {
  CREATED_DELETED: [AuditAction.TASK_CREATED, AuditAction.TASK_DELETED, AuditAction.TASK_UPDATED],
  STATUS: [
    AuditAction.STATUS_CHANGED,
    AuditAction.WORK_PAUSED,
    AuditAction.WORK_RESUMED,
    AuditAction.DEADLINE_CHANGED,
    AuditAction.SCHEDULE_CHANGED,
    AuditAction.PRIORITY_CHANGED,
    AuditAction.TASK_ASSIGNED,
    AuditAction.TASK_UNASSIGNED,
  ],
  SUBTASKS: [
    AuditAction.SUBTASK_CREATED,
    AuditAction.SUBTASK_COMPLETED,
    AuditAction.SUBTASK_REOPENED,
    AuditAction.SUBTASK_DELETED,
    AuditAction.STAGE_CREATED,
    AuditAction.STAGE_COMPLETED,
    AuditAction.STAGE_REORDERED,
    AuditAction.STAGE_DELETED,
  ],
  COMMUNICATION: [
    AuditAction.COMMENT_ADDED,
    AuditAction.COMMENT_DELETED,
    AuditAction.DAILY_UPDATE_ADDED,
    AuditAction.ATTACHMENT_ADDED,
    AuditAction.ATTACHMENT_REMOVED,
  ],
  QA: [
    AuditAction.TEST_CASE_CREATED,
    AuditAction.TEST_CASE_UPDATED,
    AuditAction.TEST_CASE_DELETED,
    AuditAction.TEST_RUN_RECORDED,
  ],
};

function resolveDateBounds(
  period: UserActivityPeriod,
  customStart?: string | null,
  customEnd?: string | null
): { startDate?: Date; endDate?: Date } {
  const todayStr = getTbilisiTodayString();
  const [ty, tm, td] = todayStr.split('-').map(Number);
  const tbilisiOffsetMs = 4 * 60 * 60 * 1000;
  const startOfTodayUtc = new Date(Date.UTC(ty, tm - 1, td, 0, 0, 0, 0) - tbilisiOffsetMs);
  const endOfTodayUtc = new Date(Date.UTC(ty, tm - 1, td, 23, 59, 59, 999) - tbilisiOffsetMs);

  if (period === 'today') {
    return { startDate: startOfTodayUtc, endDate: endOfTodayUtc };
  }
  if (period === '7d') {
    return {
      startDate: new Date(startOfTodayUtc.getTime() - 6 * 24 * 60 * 60 * 1000),
      endDate: endOfTodayUtc,
    };
  }
  if (period === '30d') {
    return {
      startDate: new Date(startOfTodayUtc.getTime() - 29 * 24 * 60 * 60 * 1000),
      endDate: endOfTodayUtc,
    };
  }
  if (period === 'custom' && (customStart || customEnd)) {
    const bounds: { startDate?: Date; endDate?: Date } = {};
    if (customStart) {
      const [sy, sm, sd] = customStart.split('-').map(Number);
      if (sy && sm && sd) {
        bounds.startDate = new Date(Date.UTC(sy, sm - 1, sd, 0, 0, 0, 0) - tbilisiOffsetMs);
      }
    }
    if (customEnd) {
      const [ey, em, ed] = customEnd.split('-').map(Number);
      if (ey && em && ed) {
        bounds.endDate = new Date(Date.UTC(ey, em - 1, ed, 23, 59, 59, 999) - tbilisiOffsetMs);
      }
    }
    return bounds;
  }

  return {};
}

function extractTitleFromValues(val: unknown): string | null {
  if (!val || typeof val !== 'object') return null;
  const title = (val as Record<string, unknown>).title;
  return typeof title === 'string' && title.trim() ? title.trim() : null;
}

export async function getUserActivityAction(input: GetUserActivityInput) {
  const authUser = await requireUser();
  const targetUser = await userRepository.findById(input.userId);

  if (!targetUser || targetUser.isDeleted) {
    throw new NotFoundError('მომხმარებელი ვერ მოიძებნა');
  }

  const period = (['today', '7d', '30d', 'all', 'custom'].includes(input.period || '')
    ? input.period
    : '30d') as UserActivityPeriod;

  const category = (Object.keys(CATEGORY_ACTIONS).includes(input.category || '')
    ? input.category
    : 'ALL') as UserActivityCategory;

  const { startDate, endDate } = resolveDateBounds(period, input.startDate, input.endDate);
  const excludeUserEntities = authUser.role !== 'ADMIN';

  // Fetch all events in the period (unfiltered by category/search) to build accurate summary & duplicate detection
  const allPeriodEvents = await auditRepository.findUserAuditHistory({
    actorId: targetUser.id,
    excludeUserEntities,
    startDate,
    endDate,
    take: 500,
  });

  // Compute summary metrics across the selected period
  let tasksCreated = 0;
  let tasksDeleted = 0;
  let tasksCompleted = 0;
  let subtasksCompleted = 0;
  let statusChanges = 0;
  let deadlineChanges = 0;
  let commentsAndUpdates = 0;
  let qaActions = 0;

  const createdTitleGroups = new Map<
    string,
    {
      title: string;
      count: number;
      events: Array<{
        eventId: string;
        taskId: string | null;
        taskNumber: number | null;
        createdAt: Date;
        isDeleted: boolean;
      }>;
    }
  >();

  // Track deleted taskIds so we can mark duplicate entries as deleted if applicable
  const deletedTaskIds = new Set<string>();
  for (const ev of allPeriodEvents) {
    if (ev.action === AuditAction.TASK_DELETED && ev.taskId) {
      deletedTaskIds.add(ev.taskId);
    }
  }

  for (const ev of allPeriodEvents) {
    switch (ev.action) {
      case AuditAction.TASK_CREATED: {
        tasksCreated++;
        const rawTitle = ev.task?.title || extractTitleFromValues(ev.newValues);
        if (rawTitle) {
          const norm = rawTitle.toLowerCase().replace(/\s+/g, ' ').trim();
          const existing = createdTitleGroups.get(norm);
          const entry = {
            eventId: ev.id,
            taskId: ev.taskId ?? null,
            taskNumber: ev.task?.taskNumber ?? null,
            createdAt: ev.createdAt,
            isDeleted: !ev.task || (ev.taskId ? deletedTaskIds.has(ev.taskId) : false),
          };
          if (existing) {
            existing.count += 1;
            existing.events.push(entry);
          } else {
            createdTitleGroups.set(norm, {
              title: rawTitle,
              count: 1,
              events: [entry],
            });
          }
        }
        break;
      }
      case AuditAction.TASK_DELETED:
        tasksDeleted++;
        break;
      case AuditAction.STATUS_CHANGED: {
        statusChanges++;
        const nextStatus =
          ev.newValues && typeof ev.newValues === 'object'
            ? (ev.newValues as Record<string, unknown>).status
            : null;
        if (nextStatus === 'DONE') {
          tasksCompleted++;
        }
        break;
      }
      case AuditAction.SUBTASK_COMPLETED:
        subtasksCompleted++;
        break;
      case AuditAction.DEADLINE_CHANGED:
        deadlineChanges++;
        break;
      case AuditAction.COMMENT_ADDED:
      case AuditAction.DAILY_UPDATE_ADDED:
        commentsAndUpdates++;
        break;
      case AuditAction.TEST_CASE_CREATED:
      case AuditAction.TEST_CASE_UPDATED:
      case AuditAction.TEST_CASE_DELETED:
      case AuditAction.TEST_RUN_RECORDED:
        qaActions++;
        break;
      default:
        break;
    }
  }

  const duplicateTitles = Array.from(createdTitleGroups.entries())
    .filter(([, group]) => group.count >= 2)
    .map(([normalizedTitle, group]) => ({
      normalizedTitle,
      title: group.title,
      count: group.count,
      events: group.events,
    }))
    .sort((a, b) => b.count - a.count);

  const duplicateTitleSet = new Set(duplicateTitles.map((d) => d.normalizedTitle));

  // Filter events by category and search in memory (already fetched up to 500 for this user+period)
  const allowedActions =
    category !== 'ALL' ? new Set(CATEGORY_ACTIONS[category]) : null;
  const searchNorm = input.search?.trim().toLowerCase() ?? '';
  const searchNum = /^\d+$/.test(searchNorm.replace(/^#/, ''))
    ? parseInt(searchNorm.replace(/^#/, ''), 10)
    : null;

  const filteredEvents = allPeriodEvents
    .filter((ev) => {
      if (allowedActions && !allowedActions.has(ev.action)) return false;
      if (searchNorm) {
        const title =
          ev.task?.title ||
          extractTitleFromValues(ev.newValues) ||
          extractTitleFromValues(ev.oldValues) ||
          '';
        const reason = ev.reason || '';
        const matchesTitle = title.toLowerCase().includes(searchNorm);
        const matchesReason = reason.toLowerCase().includes(searchNorm);
        const matchesNum = searchNum !== null && ev.task?.taskNumber === searchNum;
        if (!matchesTitle && !matchesReason && !matchesNum) return false;
      }
      return true;
    })
    .map((ev) => {
      const createdTitle =
        ev.action === AuditAction.TASK_CREATED
          ? ev.task?.title || extractTitleFromValues(ev.newValues)
          : null;
      const normCreated = createdTitle
        ? createdTitle.toLowerCase().replace(/\s+/g, ' ').trim()
        : null;
      const duplicateInfo =
        normCreated && duplicateTitleSet.has(normCreated)
          ? duplicateTitles.find((d) => d.normalizedTitle === normCreated) ?? null
          : null;

      return {
        ...ev,
        duplicateCount: duplicateInfo ? duplicateInfo.count : 0,
      };
    });

  return {
    user: {
      id: targetUser.id,
      name: targetUser.name,
      email: targetUser.email,
      role: targetUser.role,
      department: targetUser.department,
      avatarUrl: targetUser.avatarUrl,
      isActive: targetUser.isActive,
      lastSeenAt: targetUser.lastSeenAt,
    },
    period,
    summary: {
      totalActions: allPeriodEvents.length,
      tasksCreated,
      tasksDeleted,
      tasksCompleted,
      subtasksCompleted,
      statusChanges,
      deadlineChanges,
      commentsAndUpdates,
      qaActions,
    },
    duplicateTitles,
    events: filteredEvents,
  };
}
