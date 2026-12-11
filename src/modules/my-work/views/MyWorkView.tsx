"use client";

import React, { useState, useEffect, useMemo } from "react";
import { UserCheck, RefreshCw, AlertCircle, Loader2 } from "lucide-react";
import { TaskStatus } from "@prisma/client";
import { KanbanBoard } from "@/components/kanban/KanbanBoard";
import { BacklogTask } from "@/components/SharedBacklog";

interface MyWorkApiGroupItem {
  id: string;
}

interface MyWorkData {
  groups: {
    needsAttention: MyWorkApiGroupItem[];
    inProgress: MyWorkApiGroupItem[];
    waiting: MyWorkApiGroupItem[];
    planned: MyWorkApiGroupItem[];
    paused: MyWorkApiGroupItem[];
    blocked: MyWorkApiGroupItem[];
    completed: MyWorkApiGroupItem[];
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
      <div className="px-3 sm:px-4 lg:px-5 pt-3 sm:pt-4 shrink-0">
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
