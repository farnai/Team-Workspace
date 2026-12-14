"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
import Image from "next/image";
import {
  X,
  History,
  Search,
  RefreshCw,
  AlertTriangle,
  Sparkles,
  Trash2,
  CheckCircle2,
  Clock,
  MessageSquare,
  Layers,
  Folder,
  Calendar,
  ListTree,
  Loader2,
  ClipboardCheck,
  ArrowRight,
  ExternalLink,
} from "lucide-react";
import { AuditAction, Role } from "@prisma/client";
import { formatTbilisiDateTime, GEORGIAN_MONTHS_SHORT } from "@/lib/date";
import { TASK_STATUS_LABELS } from "@/lib/labels";

interface UserActivityDrawerProps {
  userId: string | null;
  onClose: () => void;
  onSelectTask?: (taskId: string) => void;
}

type PeriodOption = "today" | "7d" | "30d" | "all";
type CategoryOption = "ALL" | "CREATED_DELETED" | "STATUS" | "SUBTASKS" | "COMMUNICATION" | "QA";
type ViewMode = "days" | "tasks";

interface ActivityEvent {
  id: string;
  taskId?: string | null;
  actorId: string;
  action: AuditAction;
  entityType: string;
  entityId: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  oldValues?: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  newValues?: any;
  reason?: string | null;
  createdAt: string;
  duplicateCount?: number;
  task?: {
    id: string;
    taskNumber: number;
    title: string;
    type: string;
    status: string;
    project?: {
      id: string;
      name: string;
      color?: string | null;
    } | null;
  } | null;
}

interface DuplicateTitleGroup {
  normalizedTitle: string;
  title: string;
  count: number;
  events: Array<{
    eventId: string;
    taskId: string | null;
    taskNumber: number | null;
    createdAt: string;
    isDeleted: boolean;
  }>;
}

interface UserActivityResponse {
  user: {
    id: string;
    name: string;
    email: string;
    role: Role;
    department?: string | null;
    avatarUrl?: string | null;
    isActive: boolean;
    lastSeenAt?: string | null;
  };
  period: PeriodOption;
  summary: {
    totalActions: number;
    tasksCreated: number;
    tasksDeleted: number;
    tasksCompleted: number;
    subtasksCompleted: number;
    statusChanges: number;
    deadlineChanges: number;
    commentsAndUpdates: number;
    qaActions: number;
  };
  duplicateTitles: DuplicateTitleGroup[];
  events: ActivityEvent[];
}

const ACTION_LABELS: Record<AuditAction, { label: string; badgeClass: string }> = {
  TASK_CREATED: { label: "ტასკი შექმნა", badgeClass: "bg-blue-50 text-blue-700 border-blue-200" },
  TASK_UPDATED: { label: "ტასკი დაარედაქტირა", badgeClass: "bg-stone-100 text-stone-700 border-stone-200" },
  TASK_DELETED: { label: "ტასკი წაშალა", badgeClass: "bg-rose-50 text-rose-700 border-rose-200" },
  TASK_ASSIGNED: { label: "შემსრულებელი მიანიჭა", badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  TASK_UNASSIGNED: { label: "შემსრულებელი მოხსნა", badgeClass: "bg-amber-50 text-amber-700 border-amber-200" },
  STAGE_CREATED: { label: "ეტაპი დაამატა", badgeClass: "bg-blue-50 text-blue-700 border-blue-200" },
  STAGE_REORDERED: { label: "ეტაპები გადაალაგა", badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  STAGE_COMPLETED: { label: "ეტაპი დაასრულა", badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  STAGE_DELETED: { label: "ეტაპი წაშალა", badgeClass: "bg-rose-50 text-rose-700 border-rose-200" },
  SUBTASK_CREATED: { label: "ქვე-დავალება დაამატა", badgeClass: "bg-blue-50 text-blue-700 border-blue-200" },
  SUBTASK_COMPLETED: { label: "ქვე-დავალება დაასრულა", badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  SUBTASK_REOPENED: { label: "ქვე-დავალება გახსნა", badgeClass: "bg-amber-50 text-amber-700 border-amber-200" },
  SUBTASK_DELETED: { label: "ქვე-დავალება წაშალა", badgeClass: "bg-rose-50 text-rose-700 border-rose-200" },
  STATUS_CHANGED: { label: "სტატუსი შეცვალა", badgeClass: "bg-orange-50 text-orange-700 border-orange-200" },
  WORK_PAUSED: { label: "მუშაობა დააპაუზა", badgeClass: "bg-amber-50 text-amber-700 border-amber-200" },
  WORK_RESUMED: { label: "მუშაობა განაახლა", badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  DEADLINE_CHANGED: { label: "ვადა შეცვალა", badgeClass: "bg-purple-50 text-purple-700 border-purple-200" },
  SCHEDULE_CHANGED: { label: "განრიგი შეცვალა", badgeClass: "bg-purple-50 text-purple-700 border-purple-200" },
  PRIORITY_CHANGED: { label: "პრიორიტეტი შეცვალა", badgeClass: "bg-amber-50 text-amber-700 border-amber-200" },
  ATTACHMENT_ADDED: { label: "ფაილი ატვირთა", badgeClass: "bg-sky-50 text-sky-700 border-sky-200" },
  ATTACHMENT_REMOVED: { label: "ფაილი წაშალა", badgeClass: "bg-rose-50 text-rose-700 border-rose-200" },
  COMMENT_ADDED: { label: "კომენტარი დაწერა", badgeClass: "bg-sky-50 text-sky-700 border-sky-200" },
  COMMENT_DELETED: { label: "კომენტარი წაშალა", badgeClass: "bg-rose-50 text-rose-700 border-rose-200" },
  DAILY_UPDATE_ADDED: { label: "დღიური განახლება", badgeClass: "bg-teal-50 text-teal-700 border-teal-200" },
  USER_CREATED: { label: "მომხმარებელი შექმნა", badgeClass: "bg-blue-50 text-blue-700 border-blue-200" },
  USER_STATUS_CHANGED: { label: "მომხმარებლის სტატუსი", badgeClass: "bg-amber-50 text-amber-700 border-amber-200" },
  CALENDAR_UPDATED: { label: "კალენდარი განაახლა", badgeClass: "bg-stone-100 text-stone-700 border-stone-200" },
  DEPARTMENT_CHANGED: { label: "გუნდი შეცვალა", badgeClass: "bg-purple-50 text-purple-700 border-purple-200" },
  USER_DELETED: { label: "მომხმარებელი წაშალა", badgeClass: "bg-rose-50 text-rose-700 border-rose-200" },
  TEST_CASE_CREATED: { label: "QA ტესტი შექმნა", badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  TEST_CASE_UPDATED: { label: "QA ტესტი განაახლა", badgeClass: "bg-stone-100 text-stone-700 border-stone-200" },
  TEST_CASE_DELETED: { label: "QA ტესტი წაშალა", badgeClass: "bg-rose-50 text-rose-700 border-rose-200" },
  TEST_RUN_RECORDED: { label: "QA შემოწმება ჩაატარა", badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200" },
};

function getTbilisiDateKey(dateStr: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tbilisi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(dateStr));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function getTbilisiTime(dateStr: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Tbilisi",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date(dateStr));
  const h = parts.find((p) => p.type === "hour")?.value ?? "00";
  const m = parts.find((p) => p.type === "minute")?.value ?? "00";
  return `${h === "24" ? "00" : h}:${m}`;
}

function formatDayHeading(dayKey: string): string {
  const todayKey = getTbilisiDateKey(new Date().toISOString());
  const yesterdayDate = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const yesterdayKey = getTbilisiDateKey(yesterdayDate.toISOString());

  if (dayKey === todayKey) return "დღეს";
  if (dayKey === yesterdayKey) return "გუშინ";

  const [y, m, d] = dayKey.split("-").map(Number);
  const monthLabel = GEORGIAN_MONTHS_SHORT[(m || 1) - 1] ?? String(m);
  return `${String(d).padStart(2, "0")} ${monthLabel}, ${y}`;
}

function formatStatusLabel(status: unknown): string {
  if (typeof status !== "string") return "";
  return TASK_STATUS_LABELS[status as keyof typeof TASK_STATUS_LABELS]?.label || status;
}

function getEventTaskTitle(ev: ActivityEvent): string {
  if (ev.task?.title) return ev.task.title;
  if (ev.newValues && typeof ev.newValues === "object" && typeof ev.newValues.title === "string") {
    return ev.newValues.title;
  }
  if (ev.oldValues && typeof ev.oldValues === "object" && typeof ev.oldValues.title === "string") {
    return ev.oldValues.title;
  }
  return ev.entityType === "USER" ? "მომხმარებლის მართვა" : "სისტემური მოქმედება";
}

function getEventTaskNumber(ev: ActivityEvent): number | null {
  if (ev.task?.taskNumber) return ev.task.taskNumber;
  if (ev.oldValues && typeof ev.oldValues === "object" && typeof ev.oldValues.taskNumber === "number") {
    return ev.oldValues.taskNumber;
  }
  return null;
}

export function UserActivityDrawer({ userId, onClose, onSelectTask }: UserActivityDrawerProps) {
  const [data, setData] = useState<UserActivityResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [period, setPeriod] = useState<PeriodOption>("30d");
  const [category, setCategory] = useState<CategoryOption>("ALL");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("days");
  const [showDuplicatesPanel, setShowDuplicatesPanel] = useState(true);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 250);
    return () => clearTimeout(t);
  }, [search]);

  const fetchActivity = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        period,
        category,
        ...(debouncedSearch.trim() ? { search: debouncedSearch.trim() } : {}),
      });
      const res = await fetch(`/api/audit/user/${userId}?${qs.toString()}`);
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || "მომხმარებლის ისტორიის ჩატვირთვა ვერ მოხერხდა");
      }
      const json = (await res.json()) as UserActivityResponse;
      setData(json);
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [userId, period, category, debouncedSearch]);

  useEffect(() => {
    if (userId) {
      fetchActivity();
    } else {
      setData(null);
    }
  }, [userId, fetchActivity]);

  useEffect(() => {
    if (!userId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [userId, onClose]);

  const groupedByDay = useMemo(() => {
    if (!data?.events) return [];
    const map = new Map<string, ActivityEvent[]>();
    for (const ev of data.events) {
      const dayKey = getTbilisiDateKey(ev.createdAt);
      const list = map.get(dayKey);
      if (list) list.push(ev);
      else map.set(dayKey, [ev]);
    }
    return Array.from(map.entries()).map(([dayKey, events]) => ({
      dayKey,
      label: formatDayHeading(dayKey),
      events,
    }));
  }, [data?.events]);

  const groupedByTask = useMemo(() => {
    if (!data?.events) return [];
    const map = new Map<
      string,
      {
        key: string;
        taskId: string | null;
        taskNumber: number | null;
        title: string;
        isDeleted: boolean;
        projectName?: string | null;
        projectColor?: string | null;
        events: ActivityEvent[];
      }
    >();

    for (const ev of data.events) {
      const taskNumber = getEventTaskNumber(ev);
      const title = getEventTaskTitle(ev);
      const isDeleted = Boolean(ev.taskId && !ev.task) || ev.action === AuditAction.TASK_DELETED;
      const key = ev.taskId
        ? `task:${ev.taskId}`
        : ev.entityType === "TASK"
        ? `deleted:${ev.entityId}`
        : `other:${title}`;

      const existing = map.get(key);
      if (existing) {
        existing.events.push(ev);
        if (isDeleted) existing.isDeleted = true;
      } else {
        map.set(key, {
          key,
          taskId: ev.task?.id ?? null,
          taskNumber,
          title,
          isDeleted,
          projectName: ev.task?.project?.name ?? null,
          projectColor: ev.task?.project?.color ?? null,
          events: [ev],
        });
      }
    }

    return Array.from(map.values());
  }, [data?.events]);

  if (!userId) return null;

  const handleOpenTask = (taskId?: string | null) => {
    if (!taskId || !onSelectTask) return;
    onSelectTask(taskId);
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-stone-900/40 backdrop-blur-[1px]">
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <aside className="relative z-10 w-full max-w-3xl bg-[#F8F7F4] h-full shadow-2xl border-l border-stone-200 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-white border-b border-stone-200 px-4 sm:px-6 py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {data?.user?.avatarUrl ? (
              <Image
                src={data.user.avatarUrl}
                alt={data.user.name}
                width={42}
                height={42}
                className="w-10 h-10 rounded-full object-cover border border-stone-200 shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded-full bg-orange-100 text-orange-700 font-black text-base flex items-center justify-center border border-orange-200 shrink-0">
                {data?.user?.name?.charAt(0) || <History size={18} />}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-black text-stone-900 truncate">
                  {data?.user?.name || "მომხმარებლის ისტორია"}
                </h2>
                {data?.user?.role && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-stone-100 text-stone-700 border border-stone-200">
                    {data.user.role === "ADMIN" ? "ადმინი" : "წევრი"}
                  </span>
                )}
                {data?.user && !data.user.isActive && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                    დეაქტივირებული
                  </span>
                )}
              </div>
              <div className="text-xs text-stone-500 flex items-center gap-2 flex-wrap mt-0.5">
                {data?.user?.email && <span className="truncate">{data.user.email}</span>}
                {data?.user?.lastSeenAt && (
                  <span>• ბოლო აქტივობა: {formatTbilisiDateTime(data.user.lastSeenAt)}</span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={fetchActivity}
              disabled={loading}
              className="p-2 rounded-xl bg-stone-50 hover:bg-stone-100 border border-stone-200 text-stone-600 transition-colors cursor-pointer disabled:opacity-50"
              title="განახლება"
            >
              <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-stone-50 hover:bg-stone-100 border border-stone-200 text-stone-600 transition-colors cursor-pointer"
              title="დახურვა"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs font-semibold">
              {error}
            </div>
          )}

          {/* Summary Cards */}
          {data?.summary && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="bg-white rounded-xl border border-stone-200/90 p-3">
                <div className="text-[11px] font-semibold text-stone-500 flex items-center gap-1.5">
                  <History size={13} className="text-orange-600" />
                  <span>სულ მოქმედება</span>
                </div>
                <div className="text-xl font-black text-stone-900 mt-1">
                  {data.summary.totalActions}
                </div>
              </div>

              <div className="bg-white rounded-xl border border-stone-200/90 p-3">
                <div className="text-[11px] font-semibold text-stone-500 flex items-center gap-1.5">
                  <Sparkles size={13} className="text-blue-600" />
                  <span>შექმნილი / წაშლილი</span>
                </div>
                <div className="text-xl font-black text-stone-900 mt-1 flex items-baseline gap-1.5">
                  <span>{data.summary.tasksCreated}</span>
                  {data.summary.tasksDeleted > 0 && (
                    <span className="text-xs font-bold text-rose-600">
                      ({data.summary.tasksDeleted} წაშლ.)
                    </span>
                  )}
                </div>
              </div>

              <div className="bg-white rounded-xl border border-stone-200/90 p-3">
                <div className="text-[11px] font-semibold text-stone-500 flex items-center gap-1.5">
                  <CheckCircle2 size={13} className="text-emerald-600" />
                  <span>დასრულებული</span>
                </div>
                <div className="text-xl font-black text-stone-900 mt-1 flex items-baseline gap-1.5">
                  <span>{data.summary.tasksCompleted}</span>
                  <span className="text-[11px] font-semibold text-stone-500">
                    ტასკი • {data.summary.subtasksCompleted} ქვე-დავ.
                  </span>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-stone-200/90 p-3">
                <div className="text-[11px] font-semibold text-stone-500 flex items-center gap-1.5">
                  <MessageSquare size={13} className="text-sky-600" />
                  <span>სტატუსი / კომენტ.</span>
                </div>
                <div className="text-xl font-black text-stone-900 mt-1 flex items-baseline gap-1.5">
                  <span>{data.summary.statusChanges + data.summary.deadlineChanges}</span>
                  <span className="text-[11px] font-semibold text-stone-500">
                    ცვლ. • {data.summary.commentsAndUpdates} კომ.
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Duplicate Task Creation Alert */}
          {data?.duplicateTitles && data.duplicateTitles.length > 0 && (
            <div className="bg-amber-50/90 border border-amber-200 rounded-2xl overflow-hidden">
              <button
                type="button"
                onClick={() => setShowDuplicatesPanel((v) => !v)}
                className="w-full px-4 py-2.5 flex items-center justify-between text-left cursor-pointer"
              >
                <div className="flex items-center gap-2 text-xs font-extrabold text-amber-900">
                  <AlertTriangle size={15} className="text-amber-600 shrink-0" />
                  <span>
                    ერთი და იგივე სათაურით რამდენჯერმე შექმნილი ტასკები ({data.duplicateTitles.length})
                  </span>
                </div>
                <span className="text-[11px] font-bold text-amber-700">
                  {showDuplicatesPanel ? "დამალვა" : "ნახვა"}
                </span>
              </button>

              {showDuplicatesPanel && (
                <div className="px-4 pb-3 space-y-2 border-t border-amber-200/70 pt-2.5">
                  {data.duplicateTitles.map((dup) => (
                    <div
                      key={dup.normalizedTitle}
                      className="bg-white/90 rounded-xl border border-amber-200/80 px-3 py-2 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-stone-900 truncate">{dup.title}</span>
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-black text-[10px] shrink-0">
                          ×{dup.count} შექმნა
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {dup.events.map((ev) => (
                          <button
                            key={ev.eventId}
                            type="button"
                            disabled={!ev.taskId || ev.isDeleted}
                            onClick={() => handleOpenTask(ev.taskId)}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-semibold ${
                              ev.isDeleted
                                ? "bg-rose-50 text-rose-700 border-rose-200 cursor-default"
                                : "bg-stone-50 hover:bg-orange-50 text-stone-700 hover:text-orange-700 border-stone-200 cursor-pointer"
                            }`}
                          >
                            <span>{ev.taskNumber ? `#${ev.taskNumber}` : "წაშლილი"}</span>
                            <span className="text-[10px] opacity-75">
                              ({formatTbilisiDateTime(ev.createdAt)})
                            </span>
                            {ev.isDeleted ? (
                              <span className="text-[10px] font-bold">• წაშლილია</span>
                            ) : (
                              <ExternalLink size={10} />
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Filters Bar */}
          <div className="bg-white rounded-2xl border border-stone-200/90 p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              {/* Period switcher */}
              <div className="flex items-center bg-stone-100 p-0.5 rounded-xl text-xs font-bold">
                {(
                  [
                    { id: "today", label: "დღეს" },
                    { id: "7d", label: "7 დღე" },
                    { id: "30d", label: "30 დღე" },
                    { id: "all", label: "სულ" },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPeriod(p.id)}
                    className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                      period === p.id
                        ? "bg-white text-stone-900 shadow-2xs"
                        : "text-stone-500 hover:text-stone-800"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>

              {/* View Mode Switcher */}
              <div className="flex items-center bg-stone-100 p-0.5 rounded-xl text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setViewMode("days")}
                  className={`px-2.5 py-1 rounded-lg flex items-center gap-1 transition-all cursor-pointer ${
                    viewMode === "days"
                      ? "bg-white text-orange-700 shadow-2xs"
                      : "text-stone-500 hover:text-stone-800"
                  }`}
                >
                  <Calendar size={12} />
                  <span>დღეებით</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("tasks")}
                  className={`px-2.5 py-1 rounded-lg flex items-center gap-1 transition-all cursor-pointer ${
                    viewMode === "tasks"
                      ? "bg-white text-orange-700 shadow-2xs"
                      : "text-stone-500 hover:text-stone-800"
                  }`}
                >
                  <ListTree size={12} />
                  <span>ტასკებით</span>
                </button>
              </div>
            </div>

            {/* Category chips + Search */}
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="flex flex-wrap items-center gap-1.5 flex-1">
                {(
                  [
                    { id: "ALL", label: "ყველა" },
                    { id: "CREATED_DELETED", label: "შექმნა / წაშლა" },
                    { id: "STATUS", label: "სტატუსები" },
                    { id: "SUBTASKS", label: "ქვე-დავალებები" },
                    { id: "COMMUNICATION", label: "კომენტარები" },
                    { id: "QA", label: "QA" },
                  ] as const
                ).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategory(cat.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                      category === cat.id
                        ? "bg-orange-600 text-white border-orange-600"
                        : "bg-stone-50 text-stone-600 border-stone-200 hover:bg-stone-100"
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>

              <div className="relative sm:w-52 shrink-0">
                <Search
                  size={13}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-stone-400"
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="ძებნა (#ID, სათაური)..."
                  className="w-full pl-8 pr-3 py-1.5 bg-stone-50 border border-stone-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-400"
                />
              </div>
            </div>
          </div>

          {/* Content */}
          {loading && !data ? (
            <div className="py-16 flex flex-col items-center justify-center text-stone-400 gap-2">
              <Loader2 size={24} className="animate-spin text-orange-600" />
              <span className="text-xs font-medium">ისტორია იტვირთება...</span>
            </div>
          ) : !data || data.events.length === 0 ? (
            <div className="bg-white rounded-2xl border border-stone-200/80 p-10 text-center text-stone-400 space-y-1.5">
              <History size={26} className="mx-auto text-stone-300" />
              <div className="text-xs font-bold text-stone-600">
                არჩეულ პერიოდში მოქმედებები არ მოიძებნა
              </div>
            </div>
          ) : viewMode === "days" ? (
            <div className="space-y-4">
              {groupedByDay.map((group) => (
                <div
                  key={group.dayKey}
                  className="bg-white rounded-2xl border border-stone-200/90 overflow-hidden shadow-2xs"
                >
                  <div className="px-4 py-2 bg-stone-50 border-b border-stone-200/70 flex items-center justify-between">
                    <span className="text-xs font-black text-stone-800">{group.label}</span>
                    <span className="text-[11px] font-bold text-stone-500">
                      {group.events.length} მოქმედება
                    </span>
                  </div>

                  <div className="divide-y divide-stone-100">
                    {group.events.map((ev) => {
                      const meta = ACTION_LABELS[ev.action] ?? {
                        label: ev.action,
                        badgeClass: "bg-stone-100 text-stone-700 border-stone-200",
                      };
                      const taskTitle = getEventTaskTitle(ev);
                      const taskNumber = getEventTaskNumber(ev);
                      const isDeleted =
                        Boolean(ev.taskId && !ev.task) || ev.action === AuditAction.TASK_DELETED;
                      const oldStatus = ev.oldValues?.status;
                      const newStatus = ev.newValues?.status;

                      return (
                        <div
                          key={ev.id}
                          className="px-4 py-2.5 hover:bg-stone-50/70 transition-colors flex flex-col gap-1"
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2 flex-wrap min-w-0">
                              <span className="font-mono text-[11px] font-bold text-stone-400 shrink-0">
                                {getTbilisiTime(ev.createdAt)}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${meta.badgeClass}`}
                              >
                                {meta.label}
                              </span>
                              {ev.duplicateCount && ev.duplicateCount >= 2 && (
                                <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-black">
                                  დუბლიკატი ×{ev.duplicateCount}
                                </span>
                              )}
                            </div>

                            {ev.task?.project && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-stone-50 border border-stone-200/80 text-[10px] font-semibold text-stone-600 shrink-0">
                                <Folder
                                  size={10}
                                  fill="currentColor"
                                  style={{ color: ev.task.project.color || "#EA580C" }}
                                />
                                <span>{ev.task.project.name}</span>
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2 flex-wrap text-xs">
                            {ev.task?.id ? (
                              <button
                                type="button"
                                onClick={() => handleOpenTask(ev.task?.id)}
                                className="inline-flex items-center gap-1.5 font-bold text-stone-900 hover:text-orange-600 transition-colors cursor-pointer text-left"
                              >
                                {taskNumber && (
                                  <span className="font-mono text-[11px] text-stone-500">
                                    #{taskNumber}
                                  </span>
                                )}
                                <span>{taskTitle}</span>
                                <ExternalLink size={11} className="text-stone-400 shrink-0" />
                              </button>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 font-bold text-stone-700">
                                {taskNumber && (
                                  <span className="font-mono text-[11px] text-stone-400">
                                    #{taskNumber}
                                  </span>
                                )}
                                <span className={isDeleted ? "line-through text-stone-500" : ""}>
                                  {taskTitle}
                                </span>
                                {isDeleted && (
                                  <span className="px-1.5 py-0.2 rounded bg-rose-50 text-rose-600 border border-rose-200 text-[10px] font-bold">
                                    წაშლილია
                                  </span>
                                )}
                              </span>
                            )}
                          </div>

                          {(ev.action === AuditAction.STATUS_CHANGED && oldStatus && newStatus) ? (
                            <div className="flex items-center gap-1.5 text-[11px] text-stone-600">
                              <span className="px-1.5 py-0.5 rounded bg-stone-100 font-semibold">
                                {formatStatusLabel(oldStatus)}
                              </span>
                              <ArrowRight size={11} className="text-stone-400" />
                              <span className="px-1.5 py-0.5 rounded bg-orange-50 text-orange-700 font-bold">
                                {formatStatusLabel(newStatus)}
                              </span>
                            </div>
                          ) : ev.reason ? (
                            <div className="text-[11px] text-stone-500 leading-relaxed">
                              {ev.reason}
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            /* Task-grouped view */
            <div className="space-y-3">
              {groupedByTask.map((group) => (
                <div
                  key={group.key}
                  className="bg-white rounded-2xl border border-stone-200/90 overflow-hidden shadow-2xs"
                >
                  <div
                    onClick={() => handleOpenTask(group.taskId)}
                    className={`px-4 py-2.5 bg-stone-50/90 border-b border-stone-200/70 flex items-center justify-between gap-2 ${
                      group.taskId ? "hover:bg-stone-100/70 cursor-pointer" : ""
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                      {group.projectName && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-stone-200/80 text-[10px] font-semibold text-stone-700 shrink-0">
                          <Folder
                            size={10}
                            fill="currentColor"
                            style={{ color: group.projectColor || "#EA580C" }}
                          />
                          <span>{group.projectName}</span>
                        </span>
                      )}
                      {group.taskNumber && (
                        <span className="font-mono text-[11px] font-black text-stone-500">
                          #{group.taskNumber}
                        </span>
                      )}
                      <span
                        className={`text-xs font-extrabold truncate ${
                          group.isDeleted ? "line-through text-stone-500" : "text-stone-900"
                        }`}
                      >
                        {group.title}
                      </span>
                      {group.isDeleted && (
                        <span className="px-1.5 py-0.2 rounded bg-rose-50 text-rose-600 border border-rose-200 text-[10px] font-bold">
                          წაშლილია
                        </span>
                      )}
                    </div>

                    <span className="px-2 py-0.5 rounded-full bg-stone-200/70 text-stone-700 text-[10px] font-black shrink-0">
                      {group.events.length} მოქმედება
                    </span>
                  </div>

                  <div className="divide-y divide-stone-100">
                    {group.events.map((ev) => {
                      const meta = ACTION_LABELS[ev.action] ?? {
                        label: ev.action,
                        badgeClass: "bg-stone-100 text-stone-700 border-stone-200",
                      };
                      return (
                        <div
                          key={ev.id}
                          className="px-4 py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-wrap">
                            <span
                              className={`px-2 py-0.5 rounded-md border text-[10px] font-bold shrink-0 ${meta.badgeClass}`}
                            >
                              {meta.label}
                            </span>
                            {ev.reason && (
                              <span className="text-[11px] text-stone-600 truncate">
                                {ev.reason}
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] font-mono text-stone-400 shrink-0">
                            {formatTbilisiDateTime(ev.createdAt)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
