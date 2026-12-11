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
  ChevronDown,
  ChevronUp,
  ListChecks,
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

interface MyAssignedSubtask {
  id: string;
  title: string;
  deadline?: string | null;
  taskId: string;
  taskNumber: number;
  taskTitle: string;
  projectName?: string | null;
  projectColor?: string | null;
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
  const [isSubtasksExpanded, setIsSubtasksExpanded] = useState(true);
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

  // Distinct pending subtasks assigned specifically to the current user
  const myAssignedSubtasks = useMemo<MyAssignedSubtask[]>(() => {
    if (!data?.groups) return [];
    const seenTasks = new Set<string>();
    const seenSubtasks = new Set<string>();
    const result: MyAssignedSubtask[] = [];

    Object.values(data.groups).forEach((list) => {
      list.forEach((t) => {
        if (seenTasks.has(t.id)) return;
        seenTasks.add(t.id);

        const allSubtasks = [
          ...(t.subtasks || []),
          ...(t.stages || []).flatMap((s) => s.subtasks || []),
        ];

        for (const st of allSubtasks) {
          if (!st?.id || seenSubtasks.has(st.id)) continue;
          if (st.status === "DONE" || st.status === "CANCELLED") continue;
          const isMine = (st.assignments || []).some(
            (a) => a.user?.id === currentUserId
          );
          if (!isMine) continue;
          seenSubtasks.add(st.id);
          result.push({
            id: st.id,
            title: st.title,
            deadline: st.deadline,
            taskId: t.id,
            taskNumber: t.taskNumber,
            taskTitle: t.title,
            projectName: t.project?.name || null,
            projectColor: t.project?.color || null,
          });
        }
      });
    });

    return result;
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
      {/* Compact Header Banner */}
      <div className="px-3 sm:px-4 lg:px-5 pt-3 sm:pt-4 space-y-2.5 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-3.5 sm:p-4 rounded-2xl border border-stone-200/90 shadow-2xs">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-orange-600 text-white flex items-center justify-center shadow-xs shrink-0">
              <UserCheck size={18} />
            </div>
            <div>
              <h1 className="text-sm sm:text-base font-black text-stone-900 tracking-tight">
                ჩემი სამუშაოები (My Work)
              </h1>
              <p className="text-[11px] sm:text-xs text-stone-500 font-medium">
                თქვენზე მინიჭებული დავალებები — Kanban დაფა (სულ: {myTasks.length})
              </p>
            </div>
          </div>

          <button
            onClick={handleRefresh}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-stone-50 border border-stone-200 hover:bg-stone-100 rounded-xl text-xs font-bold text-stone-700 shadow-2xs cursor-pointer transition-colors"
          >
            <RefreshCw size={13} className={isLoading ? "animate-spin" : ""} />
            <span>განახლება</span>
          </button>
        </div>

        {/* Variant A: Separate Compact Assigned Subtasks Section */}
        {myAssignedSubtasks.length > 0 && (
          <div className="bg-white rounded-2xl border border-blue-200/80 shadow-2xs overflow-hidden">
            <button
              type="button"
              onClick={() => setIsSubtasksExpanded((prev) => !prev)}
              className="w-full px-4 py-2.5 bg-blue-50/50 hover:bg-blue-50/80 flex items-center justify-between gap-2 text-xs font-extrabold text-stone-800 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <ListChecks size={15} className="text-blue-600 shrink-0" />
                <span>ჩემზე მონიშნული ქვე-დავალებები</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-blue-600 text-white">
                  {myAssignedSubtasks.length}
                </span>
              </div>
              {isSubtasksExpanded ? (
                <ChevronUp size={15} className="text-stone-500 shrink-0" />
              ) : (
                <ChevronDown size={15} className="text-stone-500 shrink-0" />
              )}
            </button>

            {isSubtasksExpanded && (
              <div className="divide-y divide-stone-100 max-h-48 overflow-y-auto">
                {myAssignedSubtasks.map((st) => (
                  <div
                    key={st.id}
                    onClick={() => onSelectTask(st.taskId)}
                    className="px-4 py-2 hover:bg-stone-50/80 flex items-center justify-between gap-3 text-xs cursor-pointer transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <button
                        type="button"
                        disabled={completingSubtaskId === st.id}
                        onClick={(e) => handleCompleteSubtask(st.id, e)}
                        className="text-stone-400 hover:text-emerald-600 transition-colors shrink-0 cursor-pointer disabled:opacity-50"
                        title="შესრულებულად მონიშვნა"
                      >
                        {completingSubtaskId === st.id ? (
                          <Loader2 size={15} className="animate-spin text-emerald-600" />
                        ) : (
                          <Circle size={15} />
                        )}
                      </button>
                      <span className="font-semibold text-stone-900 min-w-0 break-words">
                        {renderTextWithLinks(st.title)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
                      {st.projectName && (
                        <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-stone-100 text-[10px] font-semibold text-stone-700 max-w-[140px]">
                          <Folder
                            size={10}
                            fill="currentColor"
                            style={{ color: st.projectColor || "#EA580C" }}
                            className="shrink-0"
                          />
                          <span className="truncate">{st.projectName}</span>
                        </span>
                      )}
                      <span className="px-2 py-0.5 rounded-md bg-stone-100 text-[10px] font-bold text-stone-600 max-w-[160px] truncate">
                        #{st.taskNumber} {st.taskTitle}
                      </span>
                      {st.deadline && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-stone-500">
                          <Calendar size={10} className="text-stone-400" />
                          {formatGeorgianDateShort(st.deadline)}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {error && (
          <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-2xl text-xs font-semibold flex items-center gap-2">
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
      ) : (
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
          onNavigateToTimeline={onNavigateToTimeline}
        />
      )}
    </div>
  );
}
