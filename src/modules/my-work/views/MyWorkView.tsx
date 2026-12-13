"use client";

import React, { useState, useEffect, useMemo } from "react";
import {
  UserCheck,
  RefreshCw,
  AlertCircle,
  Loader2,
  Circle,
  Folder,
  Calendar,
  ListChecks,
  LayoutGrid,
  ChevronRight,
} from "lucide-react";
import { TaskStatus } from "@prisma/client";
import { KanbanBoard } from "@/components/kanban/KanbanBoard";
import { BacklogTask } from "@/components/SharedBacklog";
import { formatGeorgianDateShort } from "@/lib/dateUtils";
import { renderTextWithLinks } from "@/lib/rich-text";

interface ApiSubtaskItem {
  id: string;
  title: string;
  status: string;
  deadline?: string | null;
  assignments?: { user: { id: string; name: string } }[];
}

interface MyWorkApiTask {
  id: string;
  taskNumber: number;
  title: string;
  project?: { id: string; name: string; color?: string | null } | null;
  subtasks?: ApiSubtaskItem[];
  stages?: {
    id: string;
    subtasks?: ApiSubtaskItem[];
  }[];
}

interface MyWorkData {
  groups: {
    needsAttention: MyWorkApiTask[];
    inProgress: MyWorkApiTask[];
    waiting: MyWorkApiTask[];
    planned: MyWorkApiTask[];
    paused: MyWorkApiTask[];
    blocked: MyWorkApiTask[];
    completed: MyWorkApiTask[];
  };
  counts: {
    total: number;
    needsAttention: number;
    inProgress: number;
    waiting: number;
    planned: number;
    paused: number;
    blocked: number;
    completed: number;
  };
}

interface GroupedSubtasks {
  taskId: string;
  taskNumber: number;
  taskTitle: string;
  projectName?: string | null;
  projectColor?: string | null;
  subtasks: {
    id: string;
    title: string;
    deadline?: string | null;
  }[];
}

interface MyWorkDashboardProps {
  onSelectTask: (taskId: string) => void;
  selectedTaskId?: string | null;
  currentUserId: string;
  refreshKey?: number;
  tasks?: BacklogTask[];
  projects?: { id: string; name: string; color?: string | null }[];
  users?: { id: string; name: string; avatarUrl?: string | null }[];
  isAdmin?: boolean;
  externalSearchQuery?: string;
  onOpenNewTask?: (defaultProjectId?: string) => void;
  onEditTask?: (task: BacklogTask) => void;
  onStatusChange?: (taskId: string, newStatus: TaskStatus) => Promise<void>;
  onDeleteTask?: (taskId: string) => Promise<void>;
  onNavigateToTimeline?: () => void;
}

export function MyWorkDashboard({
  onSelectTask,
  selectedTaskId = null,
  currentUserId,
  refreshKey = 0,
  tasks = [],
  projects = [],
  users = [],
  isAdmin = false,
  externalSearchQuery = "",
  onOpenNewTask,
  onEditTask,
  onStatusChange,
  onDeleteTask,
  onNavigateToTimeline,
}: MyWorkDashboardProps) {
  const [data, setData] = useState<MyWorkData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [localCounter, setLocalCounter] = useState(0);
  const [activeSection, setActiveSection] = useState<"board" | "subtasks">("board");
  const [completingSubtaskId, setCompletingSubtaskId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    fetch("/api/my-work")
      .then((res) => {
        if (!res.ok) throw new Error("ჩემი სამუშაოების ჩატვირთვა ვერ მოხერხდა");
        return res.json();
      })
      .then((d: MyWorkData) => {
        if (active) {
          setData(d);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (active) setError((err as Error).message);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, [refreshKey, localCounter]);

  const handleRefresh = () => {
    setIsLoading(true);
    setLocalCounter((c) => c + 1);
  };

  const myTaskIds = useMemo(() => {
    if (!data?.groups) return new Set<string>();
    const ids = new Set<string>();
    Object.values(data.groups).forEach((list) => {
      list.forEach((item) => ids.add(item.id));
    });
    return ids;
  }, [data]);

  const myTasks = useMemo(() => {
    if (tasks.length > 0) {
      return tasks.filter((t) => myTaskIds.has(t.id));
    }
    if (!data?.groups) return [];
    const map = new Map<string, BacklogTask>();
    Object.values(data.groups).forEach((list) => {
      (list as unknown as BacklogTask[]).forEach((t) => map.set(t.id, t));
    });
    return Array.from(map.values());
  }, [tasks, myTaskIds, data]);

  // Group pending subtasks assigned specifically to the current user by parent task
  const { subtaskGroups, totalSubtasksCount, mySubtasksCountByTaskId } = useMemo(() => {
    if (!data?.groups) {
      return {
        subtaskGroups: [] as GroupedSubtasks[],
        totalSubtasksCount: 0,
        mySubtasksCountByTaskId: {} as Record<string, number>,
      };
    }

    const seenTasks = new Set<string>();
    const seenSubtasks = new Set<string>();
    const groups: GroupedSubtasks[] = [];
    const countMap: Record<string, number> = {};
    let total = 0;

    Object.values(data.groups).forEach((list) => {
      list.forEach((t) => {
        if (seenTasks.has(t.id)) return;
        seenTasks.add(t.id);

        const allSubtasks = [
          ...(t.subtasks || []),
          ...(t.stages || []).flatMap((s) => s.subtasks || []),
        ];

        const mine: GroupedSubtasks["subtasks"] = [];
        for (const st of allSubtasks) {
          if (!st?.id || seenSubtasks.has(st.id)) continue;
          if (st.status === "DONE" || st.status === "CANCELLED") continue;
          const isMine = (st.assignments || []).some(
            (a) => a.user?.id === currentUserId
          );
          if (!isMine) continue;
          seenSubtasks.add(st.id);
          mine.push({
            id: st.id,
            title: st.title,
            deadline: st.deadline,
          });
        }

        if (mine.length > 0) {
          countMap[t.id] = mine.length;
          total += mine.length;
          groups.push({
            taskId: t.id,
            taskNumber: t.taskNumber,
            taskTitle: t.title,
            projectName: t.project?.name || null,
            projectColor: t.project?.color || null,
            subtasks: mine,
          });
        }
      });
    });

    return {
      subtaskGroups: groups,
      totalSubtasksCount: total,
      mySubtasksCountByTaskId: countMap,
    };
  }, [data, currentUserId]);

  const handleCompleteSubtask = async (subtaskId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (completingSubtaskId) return;
    setCompletingSubtaskId(subtaskId);
    try {
      const res = await fetch(`/api/subtasks/${subtaskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "DONE" }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || "ქვე-დავალების დასრულება ვერ მოხერხდა");
      }
      setLocalCounter((c) => c + 1);
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setCompletingSubtaskId(null);
    }
  };

  const handleBoardStatusChange = async (taskId: string, newStatus: TaskStatus) => {
    if (onStatusChange) {
      await onStatusChange(taskId, newStatus);
    } else {
      await fetch(`/api/tasks/${taskId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
    }
    setLocalCounter((c) => c + 1);
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-[#F8F7F4] overflow-hidden min-h-0">
      {/* Compact 1-Row Top Bar */}
      <div className="px-3 sm:px-4 lg:px-5 pt-3 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2.5 bg-white px-3.5 py-2.5 rounded-2xl border border-stone-200/90 shadow-2xs">
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-xl bg-orange-600 text-white flex items-center justify-center shadow-xs shrink-0">
                <UserCheck size={16} />
              </div>
              <h1 className="text-sm sm:text-base font-black text-stone-900 tracking-tight">
                ჩემი სამუშაოები
              </h1>
            </div>

            {/* Clean 2-Tab Switcher: Board vs Subtasks */}
            <div className="flex items-center bg-stone-100 p-0.5 rounded-xl text-xs font-bold">
              <button
                type="button"
                onClick={() => setActiveSection("board")}
                className={`px-3 py-1 rounded-lg flex items-center gap-1.5 transition-all cursor-pointer ${
                  activeSection === "board"
                    ? "bg-white text-stone-900 shadow-2xs"
                    : "text-stone-500 hover:text-stone-800"
                }`}
              >
                <LayoutGrid size={13} />
                <span>დაფა</span>
                <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-stone-100 text-stone-700">
                  {myTasks.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveSection("subtasks")}
                className={`px-3 py-1 rounded-lg flex items-center gap-1.5 transition-all cursor-pointer ${
                  activeSection === "subtasks"
                    ? "bg-white text-blue-700 shadow-2xs"
                    : "text-stone-500 hover:text-stone-800"
                }`}
              >
                <ListChecks size={13} />
                <span>ქვე-დავალებები</span>
                <span
                  className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                    totalSubtasksCount > 0
                      ? "bg-blue-600 text-white"
                      : "bg-stone-200 text-stone-600"
                  }`}
                >
                  {totalSubtasksCount}
                </span>
              </button>
            </div>
          </div>

          <button
            onClick={handleRefresh}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-stone-50 border border-stone-200 hover:bg-stone-100 rounded-xl text-xs font-bold text-stone-700 shadow-2xs cursor-pointer transition-colors"
          >
            <RefreshCw size={13} className={isLoading ? "animate-spin" : ""} />
            <span className="hidden sm:inline">განახლება</span>
          </button>
        </div>

        {error && (
          <div className="mt-2 p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-2xl text-xs font-semibold flex items-center gap-2">
            <AlertCircle size={15} />
            <span>{error}</span>
          </div>
        )}
      </div>

      {isLoading && !data ? (
        <div className="flex-1 flex flex-col items-center justify-center p-12 text-stone-400 gap-3">
          <Loader2 size={28} className="animate-spin text-orange-600" />
          <span className="text-xs font-medium">იტვირთება თქვენი დავალებები...</span>
        </div>
      ) : activeSection === "board" ? (
        <KanbanBoard
          tasks={myTasks}
          onSelectTask={onSelectTask}
          selectedTaskId={selectedTaskId}
          onOpenNewTask={onOpenNewTask || (() => {})}
          onEditTask={onEditTask || (() => {})}
          onStatusChange={handleBoardStatusChange}
          onDeleteTask={onDeleteTask}
          projects={projects}
          users={users}
          isAdmin={isAdmin}
          externalSearchQuery={externalSearchQuery}
          isQAView={false}
          mySubtasksCountByTaskId={mySubtasksCountByTaskId}
          onNavigateToTimeline={onNavigateToTimeline}
        />
      ) : (
        /* Clean Grouped Subtasks Tab */
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 lg:p-5 space-y-3">
          {subtaskGroups.length === 0 ? (
            <div className="p-12 text-center bg-white rounded-2xl border border-stone-200/80 text-stone-400 text-xs space-y-1.5">
              <ListChecks size={28} className="mx-auto text-stone-300" />
              <div className="font-bold text-stone-600">
                თქვენზე მონიშნული შეუსრულებელი ქვე-დავალებები არ არის
              </div>
            </div>
          ) : (
            <div className="space-y-3 max-w-4xl mx-auto">
              {subtaskGroups.map((group) => (
                <div
                  key={group.taskId}
                  className="bg-white rounded-2xl border border-stone-200/90 shadow-2xs overflow-hidden"
                >
                  {/* Group Header: Parent Task + Project (shown once!) */}
                  <div
                    onClick={() => onSelectTask(group.taskId)}
                    className="px-4 py-3 bg-stone-50/80 hover:bg-stone-100/70 border-b border-stone-200/70 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                      {group.projectName && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-stone-200/80 text-[11px] font-semibold text-stone-700 shrink-0">
                          <Folder
                            size={11}
                            fill="currentColor"
                            style={{ color: group.projectColor || "#EA580C" }}
                            className="shrink-0"
                          />
                          <span>{group.projectName}</span>
                        </span>
                      )}
                      <span className="font-mono text-[11px] font-black text-stone-500 shrink-0">
                        #{group.taskNumber}
                      </span>
                      <span className="text-xs sm:text-sm font-extrabold text-stone-900 truncate">
                        {group.taskTitle}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 text-xs font-bold text-orange-600">
                      <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[10px]">
                        {group.subtasks.length} ქვე-დავ.
                      </span>
                      <ChevronRight size={14} />
                    </div>
                  </div>

                  {/* Group Items */}
                  <div className="divide-y divide-stone-100">
                    {group.subtasks.map((st) => (
                      <div
                        key={st.id}
                        onClick={() => onSelectTask(group.taskId)}
                        className="px-4 py-2.5 hover:bg-stone-50/70 flex items-center justify-between gap-3 text-xs cursor-pointer transition-colors"
                      >
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <button
                            type="button"
                            disabled={completingSubtaskId === st.id}
                            onClick={(e) => handleCompleteSubtask(st.id, e)}
                            className="mt-0.5 text-stone-400 hover:text-emerald-600 transition-colors shrink-0 cursor-pointer disabled:opacity-50"
                            title="შესრულებულად მონიშვნა"
                          >
                            {completingSubtaskId === st.id ? (
                              <Loader2 size={16} className="animate-spin text-emerald-600" />
                            ) : (
                              <Circle size={16} />
                            )}
                          </button>
                          <span className="font-medium text-stone-800 leading-relaxed min-w-0 break-words">
                            {renderTextWithLinks(st.title)}
                          </span>
                        </div>

                        {st.deadline && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-stone-500 shrink-0">
                            <Calendar size={11} className="text-stone-400" />
                            {formatGeorgianDateShort(st.deadline)}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
