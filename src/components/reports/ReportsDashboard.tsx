"use client";

import React, { useState, useMemo } from "react";
import {
  CheckCircle2,
  Clock,
  AlertCircle,
  Folder,
  Users,
  ShieldCheck,
  Download,
  BarChart3,
  History,
  ListChecks,
  ChevronRight,
  X,
} from "lucide-react";
import { TaskType, TaskStatus, Department } from "@prisma/client";
import { BacklogTask } from "@/components/SharedBacklog";
import { isTaskOverdue } from "@/lib/dateUtils";
import { isTbilisiToday, formatTbilisiDateTime } from "@/lib/date";
import { TASK_STATUS_LABELS } from "@/lib/labels";

interface ProjectOption {
  id: string;
  name: string;
  color?: string | null;
}

interface UserOption {
  id: string;
  name: string;
  avatarUrl?: string | null;
}

interface ReportsDashboardProps {
  tasks: BacklogTask[];
  projects: ProjectOption[];
  users: UserOption[];
  onSelectTask?: (taskId: string) => void;
  onInspectUser?: (userId: string) => void;
}

type Timeframe = "7D" | "30D" | "90D" | "ALL";
type ReportTab = "overview" | "projects" | "qa";

const GEORGIAN_MONTHS = [
  "იანვარი",
  "თებერვალი",
  "მარტი",
  "აპრილი",
  "მაისი",
  "ივნისი",
  "ივლისი",
  "აგვისტო",
  "სექტემბერი",
  "ოქტომბერი",
  "ნოემბერი",
  "დეკემბერი",
];

function formatGeorgianDate(dateStr: string | null | undefined): string {
  if (!dateStr) return "";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return "";
  return `${d.getDate()} ${GEORGIAN_MONTHS[d.getMonth()]}`;
}

interface SubtaskExtended {
  id: string;
  title?: string;
  status: string;
  deadline?: string | null;
  completedAt?: string | null;
  completedById?: string | null;
  completedBy?: { id: string; name: string } | null;
  assignments?: { user?: { id: string; name: string } | null }[];
}

export function ReportsDashboard({
  tasks,
  projects,
  users,
  onSelectTask,
  onInspectUser,
}: ReportsDashboardProps) {
  const [activeTab, setActiveTab] = useState<ReportTab>("overview");
  const [timeframe, setTimeframe] = useState<Timeframe>("ALL");
  const [selectedProject, setSelectedProject] = useState<string>("ALL");
  const [selectedUser, setSelectedUser] = useState<string>("ALL");
  const [showEmptyProjects, setShowEmptyProjects] = useState(false);
  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    return `${y}-${m}`;
  });

  // Dynamically generate available month options
  const availableMonths = useMemo(() => {
    const monthsSet = new Set<string>();
    const now = new Date();
    const currentY = now.getFullYear();
    const currentM = now.getMonth();

    for (let i = -6; i <= 2; i++) {
      const d = new Date(currentY, currentM + i, 1);
      monthsSet.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
    }

    tasks.forEach((t) => {
      [t.createdAt, t.startDate, t.deadline, t.completedAt].forEach((dateStr) => {
        if (dateStr) {
          const d = new Date(dateStr);
          if (!isNaN(d.getTime())) {
            monthsSet.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
          }
        }
      });
    });

    const currentKey = `${currentY}-${String(currentM + 1).padStart(2, "0")}`;
    return Array.from(monthsSet)
      .sort()
      .reverse()
      .map((key) => {
        const [yStr, mStr] = key.split("-");
        const year = parseInt(yStr, 10);
        const monthIdx = parseInt(mStr, 10) - 1;
        const monthName = GEORGIAN_MONTHS[monthIdx] || "";
        return {
          key,
          label: `${monthName} ${year}${key === currentKey ? " (მიმდინარე თვე)" : ""}`,
        };
      });
  }, [tasks]);

  const monthBounds = useMemo(() => {
    if (selectedMonth === "ALL") return null;
    const [yStr, mStr] = selectedMonth.split("-");
    const year = parseInt(yStr, 10);
    const monthIndex = parseInt(mStr, 10) - 1;
    return {
      start: new Date(year, monthIndex, 1, 0, 0, 0, 0),
      end: new Date(year, monthIndex + 1, 0, 23, 59, 59, 999),
    };
  }, [selectedMonth]);

  const cutoffDate = useMemo(() => {
    if (timeframe === "ALL") return null;
    const d = new Date();
    if (timeframe === "7D") d.setDate(d.getDate() - 7);
    else if (timeframe === "30D") d.setDate(d.getDate() - 30);
    else if (timeframe === "90D") d.setDate(d.getDate() - 90);
    return d;
  }, [timeframe]);

  const isWithinPeriod = useMemo(() => {
    return (dateStr?: string | null) => {
      if (!monthBounds && !cutoffDate) return true;
      if (!dateStr) return false;
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return false;
      if (monthBounds) return d >= monthBounds.start && d <= monthBounds.end;
      if (cutoffDate) return d >= cutoffDate;
      return true;
    };
  }, [monthBounds, cutoffDate]);

  const taskHasUser = (t: BacklogTask, userId: string) =>
    (t.assignments || []).some((a) => a.user?.id === userId) ||
    (t.stages || []).some((s) => {
      const stageAssignees =
        (s as { assignments?: { user?: { id: string } }[] }).assignments || [];
      return stageAssignees.some((a) => a.user?.id === userId);
    });

  // Base non-QA tasks filtered by Project (used for accurate completed subtasks and user stats)
  const regularTasksInProject = useMemo(() => {
    return tasks.filter((t) => {
      if (t.status === TaskStatus.CANCELLED) return false;
      if (t.department === Department.QA || t.type === TaskType.QA) return false;
      if (selectedProject !== "ALL" && t.projectId !== selectedProject) return false;
      return true;
    });
  }, [tasks, selectedProject]);

  // Regular tasks filtered by selectedUser + period
  const filteredTasks = useMemo(() => {
    return regularTasksInProject.filter((t) => {
      if (selectedUser !== "ALL" && !taskHasUser(t, selectedUser)) {
        return false;
      }
      if (t.status === TaskStatus.DONE) {
        return isWithinPeriod(t.completedAt || t.deadline || t.createdAt);
      }
      // Active/unfinished tasks are always relevant unless strictly created after selected month
      if (monthBounds && t.createdAt) {
        return new Date(t.createdAt) <= monthBounds.end;
      }
      return true;
    });
  }, [regularTasksInProject, selectedUser, isWithinPeriod, monthBounds]);

  // QA Pages & Test Runs
  const qaAnalytics = useMemo(() => {
    const qaPages = tasks.filter((t) => {
      if (t.status === TaskStatus.CANCELLED) return false;
      const isQa = t.department === Department.QA || t.type === TaskType.QA;
      if (!isQa) return false;
      if (selectedProject !== "ALL" && t.projectId !== selectedProject) return false;
      return true;
    });

    const totalBlocks = qaPages.reduce((acc, p) => acc + (p.subtasks?.length || 0), 0);
    const activeTestingCount = qaPages.filter((p) => p.status === TaskStatus.IN_PROGRESS).length;

    interface QaRunItem {
      id: string;
      taskId: string;
      taskNumber: number;
      taskTitle: string;
      projectName: string;
      actorId: string;
      actorName: string;
      createdAt: string;
      verdict: string;
      passedCount: number;
      failedCount: number;
      totalCount: number;
    }

    const runs: QaRunItem[] = [];
    for (const p of qaPages) {
      for (const ev of p.auditEvents || []) {
        if (ev.action !== "TEST_RUN_RECORDED") continue;
        if (selectedUser !== "ALL" && ev.actor.id !== selectedUser) continue;
        if (!isWithinPeriod(ev.createdAt)) continue;

        const nv = ev.newValues || {};
        runs.push({
          id: ev.id,
          taskId: p.id,
          taskNumber: p.taskNumber,
          taskTitle: p.title,
          projectName: p.project?.name || "",
          actorId: ev.actor.id,
          actorName: ev.actor.name,
          createdAt: ev.createdAt,
          verdict: String(nv.status || "PASSED"),
          passedCount: Number(nv.passedCount || 0),
          failedCount: Number(nv.failedCount || 0),
          totalCount: Number(nv.totalCount || 0),
        });
      }
    }

    runs.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    const passedRuns = runs.filter((r) => r.verdict === "PASSED").length;
    const failedRuns = runs.filter((r) => r.verdict === "FAILED").length;
    const passRate = runs.length > 0 ? Math.round((passedRuns / runs.length) * 100) : 100;

    const testerMap = new Map<
      string,
      { id: string; name: string; total: number; passed: number; failed: number }
    >();
    for (const r of runs) {
      const existing = testerMap.get(r.actorId) || {
        id: r.actorId,
        name: r.actorName,
        total: 0,
        passed: 0,
        failed: 0,
      };
      existing.total += 1;
      if (r.verdict === "PASSED") existing.passed += 1;
      else existing.failed += 1;
      testerMap.set(r.actorId, existing);
    }

    return {
      qaPagesCount: qaPages.length,
      totalBlocks,
      activeTestingCount,
      runs,
      totalRuns: runs.length,
      passedRuns,
      failedRuns,
      passRate,
      runsByTester: Array.from(testerMap.values()).sort((a, b) => b.total - a.total),
    };
  }, [tasks, selectedProject, selectedUser, isWithinPeriod]);

  // Per-User Stats + Drill-down Lists (always computed across all users in selected project/period)
  const userStats = useMemo(() => {
    return users
      .map((u) => {
        const uTasksAll = regularTasksInProject.filter((t) => taskHasUser(t, u.id));
        const completedTasksList = uTasksAll.filter(
          (t) =>
            t.status === TaskStatus.DONE &&
            isWithinPeriod(t.completedAt || t.deadline || t.createdAt)
        );
        const activeTasksList = uTasksAll.filter((t) => t.status !== TaskStatus.DONE);
        const inProgress = activeTasksList.filter(
          (t) => t.status === TaskStatus.IN_PROGRESS
        ).length;
        const overdue = activeTasksList.filter((t) =>
          isTaskOverdue(t.deadline, t.status)
        ).length;

        // Completed subtasks across ALL regular tasks in selected project
        const seenSubIds = new Set<string>();
        const completedSubtasksList: {
          id: string;
          title: string;
          completedAt?: string | null;
          taskId: string;
          taskNumber: number;
          taskTitle: string;
          projectName?: string | null;
          projectColor?: string | null;
        }[] = [];

        for (const t of regularTasksInProject) {
          const allTaskSubs = [
            ...(t.subtasks || []),
            ...(t.stages || []).flatMap((s) => s.subtasks || []),
          ] as SubtaskExtended[];

          for (const st of allTaskSubs) {
            if (!st?.id || seenSubIds.has(st.id)) continue;
            seenSubIds.add(st.id);
            if (st.status !== "DONE") continue;

            const isCompletedByUser =
              st.completedById === u.id ||
              st.completedBy?.id === u.id ||
              (st.assignments || []).some((a) => a.user?.id === u.id);

            const doneDate = st.completedAt || t.completedAt || t.createdAt;
            if (isCompletedByUser && isWithinPeriod(doneDate)) {
              completedSubtasksList.push({
                id: st.id,
                title: st.title || "ქვე-დავალება",
                completedAt: st.completedAt || t.completedAt || null,
                taskId: t.id,
                taskNumber: t.taskNumber,
                taskTitle: t.title,
                projectName: t.project?.name || null,
                projectColor: t.project?.color || null,
              });
            }
          }
        }

        const withDeadline = completedTasksList.filter((t) => Boolean(t.deadline));
        const onTime = withDeadline.filter(
          (t) => !t.completedAt || !t.deadline || new Date(t.completedAt) <= new Date(t.deadline)
        ).length;
        const evalCount = withDeadline.length + overdue;
        const onTimePct = evalCount > 0 ? Math.round((onTime / evalCount) * 100) : 100;

        const userQaRuns = qaAnalytics.runs.filter((r) => r.actorId === u.id);

        return {
          id: u.id,
          name: u.name,
          avatarUrl: u.avatarUrl,
          completed: completedTasksList.length,
          completedSubtasks: completedSubtasksList.length,
          inProgress,
          activeTotal: activeTasksList.length,
          overdue,
          onTimePct,
          qaRunsCount: userQaRuns.length,
          completedTasksList,
          completedSubtasksList,
          activeTasksList,
          userQaRuns,
        };
      })
      .sort(
        (a, b) =>
          b.completed + b.completedSubtasks - (a.completed + a.completedSubtasks) ||
          b.completed - a.completed ||
          b.inProgress - a.inProgress ||
          b.qaRunsCount - a.qaRunsCount
      );
  }, [users, regularTasksInProject, isWithinPeriod, qaAnalytics.runs]);

  const selectedUserDetail = useMemo(
    () => (selectedUser === "ALL" ? null : userStats.find((u) => u.id === selectedUser) || null),
    [selectedUser, userStats]
  );

  // Clean 4 KPI metrics
  const metrics = useMemo(() => {
    const completedTasksList = filteredTasks.filter((t) => t.status === TaskStatus.DONE);
    const completed = completedTasksList.length;

    const completedSubtasks =
      selectedUserDetail !== null
        ? selectedUserDetail.completedSubtasks
        : userStats.reduce((acc, u) => acc + u.completedSubtasks, 0);

    const completedToday = completedTasksList.filter(
      (t) => t.completedAt && isTbilisiToday(t.completedAt)
    ).length;

    const cycleDaysArr = completedTasksList
      .map((t) => {
        if (!t.completedAt) return null;
        const startStr = t.startDate || t.createdAt;
        if (!startStr) return null;
        const diffMs = new Date(t.completedAt).getTime() - new Date(startStr).getTime();
        return diffMs < 0 ? 0 : diffMs / (1000 * 60 * 60 * 24);
      })
      .filter((v): v is number => v !== null);

    const avgCycleDays =
      cycleDaysArr.length > 0
        ? (cycleDaysArr.reduce((a, b) => a + b, 0) / cycleDaysArr.length).toFixed(1)
        : null;

    const activeOnly = filteredTasks.filter((t) => t.status === TaskStatus.IN_PROGRESS).length;
    const todo = filteredTasks.filter(
      (t) => t.status === TaskStatus.BACKLOG || t.status === TaskStatus.PLANNED
    ).length;
    const paused = filteredTasks.filter((t) => t.status === TaskStatus.PAUSED).length;
    const blocked = filteredTasks.filter((t) => t.status === TaskStatus.BLOCKED).length;

    const overdueTasksList = filteredTasks.filter((t) => isTaskOverdue(t.deadline, t.status));
    const overdue = overdueTasksList.length;

    const now = new Date();
    const inSevenDays = new Date();
    inSevenDays.setDate(now.getDate() + 7);
    const dueSoonTasksList = filteredTasks.filter((t) => {
      if (t.status === TaskStatus.DONE || t.status === TaskStatus.CANCELLED || !t.deadline) {
        return false;
      }
      const d = new Date(t.deadline);
      return !isTaskOverdue(t.deadline, t.status) && d >= now && d <= inSevenDays;
    });

    const completedWithDeadline = completedTasksList.filter((t) => Boolean(t.deadline));
    const onTimeCompleted = completedWithDeadline.filter((t) => {
      if (!t.completedAt || !t.deadline) return true;
      return new Date(t.completedAt) <= new Date(t.deadline);
    }).length;
    const evalDenom = completedWithDeadline.length + overdue;
    const onTimeRate = evalDenom > 0 ? Math.round((onTimeCompleted / evalDenom) * 100) : 100;

    return {
      completed,
      completedSubtasks,
      completedToday,
      avgCycleDays,
      activeOnly,
      todo,
      paused,
      blocked,
      overdue,
      onTimeRate,
      overdueTasksList,
      dueSoonTasksList,
    };
  }, [filteredTasks, selectedUserDetail, userStats]);

  // Project Breakdown
  const projectStats = useMemo(() => {
    return projects
      .map((p) => {
        const pTasks = filteredTasks.filter((t) => t.projectId === p.id);
        const total = pTasks.length;
        const completed = pTasks.filter((t) => t.status === TaskStatus.DONE).length;
        const inProgress = pTasks.filter((t) => t.status === TaskStatus.IN_PROGRESS).length;
        const overdue = pTasks.filter((t) => isTaskOverdue(t.deadline, t.status)).length;
        const progress = total > 0 ? Math.round((completed / total) * 100) : 0;
        const qaCount = tasks.filter(
          (t) =>
            t.projectId === p.id &&
            t.status !== TaskStatus.CANCELLED &&
            (t.department === Department.QA || t.type === TaskType.QA)
        ).length;

        return {
          id: p.id,
          name: p.name,
          color: p.color || "#ea580c",
          total,
          completed,
          inProgress,
          overdue,
          progress,
          qaCount,
        };
      })
      .sort((a, b) => b.total + b.qaCount - (a.total + a.qaCount));
  }, [projects, filteredTasks, tasks]);

  const visibleProjectStats = useMemo(
    () =>
      showEmptyProjects
        ? projectStats
        : projectStats.filter((p) => p.total > 0 || p.qaCount > 0),
    [projectStats, showEmptyProjects]
  );

  // CSV Export
  const handleExportCsv = () => {
    const escapeCell = (val: string | number | null | undefined) => {
      const str = String(val ?? "").replace(/"/g, '""');
      return `"${str}"`;
    };

    const headers = [
      "ID",
      "სათაური",
      "პროექტი",
      "სტატუსი",
      "პასუხისმგებელი",
      "დედლაინი",
      "დასრულდა",
      "პროგრესი",
      "ვადაგადაცილებული",
    ];

    const rows = filteredTasks.map((t) => [
      `#${t.taskNumber}`,
      t.title,
      t.project?.name || "",
      TASK_STATUS_LABELS[t.status]?.label || t.status,
      (t.assignments || []).map((a) => a.user?.name).filter(Boolean).join(", "),
      t.deadline ? formatGeorgianDate(t.deadline) : "უდედლაინო",
      t.completedAt ? formatGeorgianDate(t.completedAt) : "",
      `${t.progress}%`,
      isTaskOverdue(t.deadline, t.status) ? "დიახ" : "არა",
    ]);

    const csvContent =
      "\uFEFF" + [headers, ...rows].map((row) => row.map(escapeCell).join(",")).join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `team-workspace-report-${selectedMonth}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 space-y-5 max-w-7xl mx-auto animate-in fade-in duration-200">
      {/* 1. Header & Unified Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 bg-white p-4 sm:p-5 rounded-2xl border border-stone-200/90 shadow-2xs">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-lg sm:text-xl font-black text-stone-900 tracking-tight">
              რეპორტები და ანალიტიკა
            </h1>
            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-orange-100 text-orange-800 border border-orange-200">
              ანგარიშები
            </span>
          </div>
          <p className="text-xs text-stone-500 mt-1">
            შესრულებული ტასკები, ქვე-დავალებები, თანამშრომლის დეტალური ჩაშლა და ვადების კონტროლი
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center bg-stone-100 rounded-xl p-1">
            {(
              [
                { id: "7D", label: "7 დღე" },
                { id: "30D", label: "30 დღე" },
                { id: "90D", label: "კვარტალი" },
                { id: "ALL", label: "სულ" },
              ] as const
            ).map((t) => {
              const active =
                t.id === "ALL"
                  ? timeframe === "ALL" && selectedMonth === "ALL"
                  : timeframe === t.id && selectedMonth === "ALL";
              return (
                <button
                  key={t.id}
                  onClick={() => {
                    setTimeframe(t.id);
                    setSelectedMonth("ALL");
                  }}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    active ? "bg-stone-900 text-white shadow-2xs" : "text-stone-600 hover:text-stone-900"
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          <select
            value={selectedMonth}
            onChange={(e) => {
              setSelectedMonth(e.target.value);
              if (e.target.value !== "ALL") setTimeframe("ALL");
            }}
            className="px-3 py-1.5 bg-white border border-stone-200 rounded-xl text-xs font-bold text-stone-700 focus:outline-none cursor-pointer shadow-2xs"
          >
            <option value="ALL">ყველა თვე</option>
            {availableMonths.map((m) => (
              <option key={m.key} value={m.key}>
                {m.label}
              </option>
            ))}
          </select>

          <select
            value={selectedProject}
            onChange={(e) => setSelectedProject(e.target.value)}
            className="px-3 py-1.5 bg-white border border-stone-200 rounded-xl text-xs font-semibold text-stone-700 focus:outline-none cursor-pointer shadow-2xs max-w-[200px]"
          >
            <option value="ALL">ყველა პროექტი</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>

          <select
            value={selectedUser}
            onChange={(e) => setSelectedUser(e.target.value)}
            className="px-3 py-1.5 bg-white border border-stone-200 rounded-xl text-xs font-semibold text-stone-700 focus:outline-none cursor-pointer shadow-2xs"
          >
            <option value="ALL">ყველა თანამშრომელი</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleExportCsv}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-stone-200 hover:bg-stone-50 text-stone-800 rounded-xl text-xs font-bold shadow-2xs cursor-pointer transition-colors"
            title="Excel (CSV) ექსპორტი"
          >
            <Download size={14} className="text-stone-500" />
            <span>CSV</span>
          </button>
        </div>
      </div>

      {/* 2. Clean 3-Tab Navigation */}
      <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-stone-200/90 shadow-2xs w-fit">
        <button
          type="button"
          onClick={() => setActiveTab("overview")}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
            activeTab === "overview"
              ? "bg-stone-900 text-white shadow-2xs"
              : "text-stone-600 hover:text-stone-900 hover:bg-stone-50"
          }`}
        >
          <BarChart3 size={14} />
          <span>მთავარი შეჯამება</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("projects")}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
            activeTab === "projects"
              ? "bg-stone-900 text-white shadow-2xs"
              : "text-stone-600 hover:text-stone-900 hover:bg-stone-50"
          }`}
        >
          <Folder size={14} />
          <span>პროექტები</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab("qa")}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
            activeTab === "qa"
              ? "bg-emerald-600 text-white shadow-2xs"
              : "text-stone-600 hover:text-stone-900 hover:bg-stone-50"
          }`}
        >
          <History size={14} />
          <span>QA ტესტირება ({qaAnalytics.totalRuns})</span>
        </button>
      </div>

      {/* ========================================================= */}
      {/* TAB 1: OVERVIEW                                           */}
      {/* ========================================================= */}
      {activeTab === "overview" && (
        <div className="space-y-5">
          {/* 4 Clean KPI Cards (Zero duplication) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-white rounded-2xl border border-stone-200/90 shadow-2xs">
              <div className="flex items-center justify-between text-stone-500 text-xs font-semibold mb-1.5">
                <span>შესრულებული</span>
                <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <CheckCircle2 size={16} />
                </div>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-black text-stone-900">{metrics.completed}</span>
                <span className="text-xs font-bold text-stone-500">ტასკი</span>
                <span className="text-stone-300">+</span>
                <span className="text-lg font-black text-blue-700">{metrics.completedSubtasks}</span>
                <span className="text-xs font-bold text-blue-600">ქვე-დავ.</span>
              </div>
              <div className="text-[11px] text-stone-500 mt-1">
                დღეს დასრულდა: <strong className="text-emerald-700">{metrics.completedToday}</strong>
              </div>
            </div>

            <div className="p-4 bg-white rounded-2xl border border-stone-200/90 shadow-2xs">
              <div className="flex items-center justify-between text-stone-500 text-xs font-semibold mb-1.5">
                <span>მიმდინარე სამუშაო</span>
                <div className="w-8 h-8 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Clock size={16} />
                </div>
              </div>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-black text-stone-900">{metrics.activeOnly}</span>
                <span className="text-xs font-bold text-stone-500">პროცესში</span>
              </div>
              <div className="text-[11px] text-stone-500 mt-1">
                რიგში (TBD / To Do): <strong>{metrics.todo}</strong>
              </div>
            </div>

            <div className="p-4 bg-white rounded-2xl border border-stone-200/90 shadow-2xs">
              <div className="flex items-center justify-between text-stone-500 text-xs font-semibold mb-1.5">
                <span>რისკი / შეფერხება</span>
                <div className="w-8 h-8 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center">
                  <AlertCircle size={16} />
                </div>
              </div>
              <div className="flex items-baseline gap-2">
                <span
                  className={`text-2xl font-black ${
                    metrics.overdue > 0 ? "text-rose-600" : "text-stone-900"
                  }`}
                >
                  {metrics.overdue}
                </span>
                <span className="text-xs font-bold text-stone-500">გადაცილებული</span>
              </div>
              <div className="text-[11px] text-stone-500 mt-1">
                შეჩერებული / დაბლოკილი: <strong>{metrics.paused + metrics.blocked}</strong>
              </div>
            </div>

            <div className="p-4 bg-white rounded-2xl border border-stone-200/90 shadow-2xs">
              <div className="flex items-center justify-between text-stone-500 text-xs font-semibold mb-1.5">
                <span>ვადების დაცვა</span>
                <div
                  className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                    metrics.onTimeRate >= 80
                      ? "bg-emerald-50 text-emerald-600"
                      : metrics.onTimeRate >= 50
                      ? "bg-amber-50 text-amber-600"
                      : "bg-rose-50 text-rose-600"
                  }`}
                >
                  <ShieldCheck size={16} />
                </div>
              </div>
              <div className="text-2xl font-black text-stone-900">{metrics.onTimeRate}%</div>
              <div className="text-[11px] text-stone-500 mt-1">
                საშუალო ციკლი:{" "}
                <strong>
                  {metrics.avgCycleDays !== null ? `${metrics.avgCycleDays} დღე` : "—"}
                </strong>
              </div>
            </div>
          </div>

          {/* Team Leaderboard (Clickable for Drill-Down) */}
          <div className="p-5 bg-white rounded-2xl border border-stone-200/90 shadow-2xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-black text-stone-900 tracking-tight flex items-center gap-2">
                  <Users size={16} className="text-emerald-600" />
                  <span>ვინ რამდენი ტასკი და ქვე-დავალება შეასრულა</span>
                </h3>
                <p className="text-[11px] text-stone-500 mt-0.5">
                  დააკლიკეთ თანამშრომელზე, რომ ნახოთ კონკრეტულად რა დავალებები შეასრულა
                </p>
              </div>
              {selectedUserDetail && (
                <button
                  type="button"
                  onClick={() => setSelectedUser("ALL")}
                  className="px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <X size={13} />
                  <span>ყველას ჩვენება</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {userStats.map((u) => {
                const isSelected = selectedUser === u.id;
                return (
                  <div
                    key={u.id}
                    onClick={() => setSelectedUser(isSelected ? "ALL" : u.id)}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-3 cursor-pointer transition-all ${
                      isSelected
                        ? "bg-orange-50/70 border-orange-400 ring-1 ring-orange-200"
                        : "bg-stone-50/70 border-stone-200/70 hover:bg-stone-100/70"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-full bg-stone-200 border border-white flex items-center justify-center text-xs font-extrabold text-stone-700 shrink-0 shadow-2xs">
                        {u.name.charAt(0)}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-stone-900 truncate">{u.name}</div>
                        <div className="text-[10px] text-stone-500 flex items-center gap-1.5 flex-wrap">
                          <span>{u.inProgress} მიმდინარე</span>
                          {u.overdue > 0 && (
                            <>
                              <span>•</span>
                              <span className="text-rose-600 font-bold">
                                {u.overdue} გადაცილ.
                              </span>
                            </>
                          )}
                          {u.qaRunsCount > 0 && (
                            <>
                              <span>•</span>
                              <span className="text-emerald-700 font-semibold">
                                {u.qaRunsCount} QA
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <div
                        className={`px-2 py-1 rounded-lg text-[11px] font-black border ${
                          u.completed > 0
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-white text-stone-500 border-stone-200"
                        }`}
                        title="შესრულებული მთავარი ტასკები"
                      >
                        {u.completed} <span className="font-semibold text-[9px]">ტასკი</span>
                      </div>
                      <div
                        className={`px-2 py-1 rounded-lg text-[11px] font-black border ${
                          u.completedSubtasks > 0
                            ? "bg-blue-50 text-blue-700 border-blue-200"
                            : "bg-white text-stone-400 border-stone-200"
                        }`}
                        title="შესრულებული ქვე-დავალებები"
                      >
                        {u.completedSubtasks}{" "}
                        <span className="font-semibold text-[9px]">ქვე-დავ.</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Selected Employee Drill-Down Detail Panel */}
            {selectedUserDetail && (
              <div className="mt-4 pt-4 border-t border-stone-200 space-y-4 animate-in fade-in duration-150">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-black text-stone-900">
                      {selectedUserDetail.name} — დეტალური ჩაშლა
                    </span>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-stone-100 text-stone-700">
                      ვადების დაცვა: {selectedUserDetail.onTimePct}%
                    </span>
                  </div>
                  {onInspectUser && (
                    <button
                      type="button"
                      onClick={() => onInspectUser(selectedUserDetail.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-orange-50 text-stone-700 hover:text-orange-700 border border-stone-200 hover:border-orange-200 text-xs font-bold transition-colors cursor-pointer"
                    >
                      <History size={13} />
                      <span>სრული ისტორია</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {/* 1. Completed Main Tasks */}
                  <div className="p-3.5 rounded-xl bg-emerald-50/30 border border-emerald-200/70 space-y-2">
                    <div className="text-xs font-black text-emerald-900 flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <CheckCircle2 size={14} className="text-emerald-600" />
                        <span>შესრულებული ტასკები</span>
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px]">
                        {selectedUserDetail.completedTasksList.length}
                      </span>
                    </div>

                    {selectedUserDetail.completedTasksList.length === 0 ? (
                      <div className="py-4 text-center text-[11px] text-stone-400">
                        ამ პერიოდში დასრულებული ტასკები არ არის
                      </div>
                    ) : (
                      <div className="space-y-1.5 max-h-60 overflow-y-auto">
                        {selectedUserDetail.completedTasksList.map((t) => {
                          const isLate =
                            t.deadline &&
                            t.completedAt &&
                            new Date(t.completedAt) > new Date(t.deadline);
                          return (
                            <div
                              key={t.id}
                              onClick={() => onSelectTask && onSelectTask(t.id)}
                              className="p-2 bg-white hover:bg-emerald-50/40 rounded-lg border border-stone-200/80 flex items-center justify-between gap-2 text-xs cursor-pointer"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="font-mono text-[10px] font-bold text-stone-400 shrink-0">
                                  #{t.taskNumber}
                                </span>
                                {t.project && (
                                  <Folder
                                    size={11}
                                    fill="currentColor"
                                    style={{ color: t.project.color || "#EA580C" }}
                                    className="shrink-0"
                                  />
                                )}
                                <span className="font-semibold text-stone-900 truncate">
                                  {t.title}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {t.completedAt && (
                                  <span className="text-[10px] text-stone-500">
                                    {formatGeorgianDate(t.completedAt)}
                                  </span>
                                )}
                                <span
                                  className={`text-[9px] font-bold px-1.5 py-0.5 rounded ${
                                    isLate
                                      ? "bg-amber-100 text-amber-800"
                                      : "bg-emerald-100 text-emerald-800"
                                  }`}
                                >
                                  {isLate ? "დაგვიანებით" : "დროულად"}
                                </span>
                                <ChevronRight size={12} className="text-stone-400" />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* 2. Completed Subtasks */}
                  <div className="p-3.5 rounded-xl bg-blue-50/30 border border-blue-200/70 space-y-2">
                    <div className="text-xs font-black text-blue-900 flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <ListChecks size={14} className="text-blue-600" />
                        <span>შესრულებული ქვე-დავალებები</span>
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[10px]">
                        {selectedUserDetail.completedSubtasksList.length}
                      </span>
                    </div>

                    {selectedUserDetail.completedSubtasksList.length === 0 ? (
                      <div className="py-4 text-center text-[11px] text-stone-400">
                        ამ პერიოდში დასრულებული ქვე-დავალებები არ არის
                      </div>
                    ) : (
                      <div className="space-y-1.5 max-h-60 overflow-y-auto">
                        {selectedUserDetail.completedSubtasksList.map((st) => (
                          <div
                            key={st.id}
                            onClick={() => onSelectTask && onSelectTask(st.taskId)}
                            className="p-2 bg-white hover:bg-blue-50/40 rounded-lg border border-stone-200/80 flex items-center justify-between gap-2 text-xs cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-stone-900 truncate">
                                {st.title}
                              </div>
                              <div className="text-[10px] text-stone-500 flex items-center gap-1.5 truncate">
                                <span className="font-mono font-bold">#{st.taskNumber}</span>
                                <span className="truncate">{st.taskTitle}</span>
                              </div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0 text-[10px] text-stone-500">
                              {st.completedAt && <span>{formatGeorgianDate(st.completedAt)}</span>}
                              <ChevronRight size={12} className="text-stone-400" />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* 3. Active / In-Progress Tasks */}
                  <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200/80 space-y-2">
                    <div className="text-xs font-black text-stone-900 flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <Clock size={14} className="text-orange-600" />
                        <span>მიმდინარე / დაგეგმილი ტასკები</span>
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-stone-200 text-stone-800 text-[10px]">
                        {selectedUserDetail.activeTasksList.length}
                      </span>
                    </div>

                    {selectedUserDetail.activeTasksList.length === 0 ? (
                      <div className="py-4 text-center text-[11px] text-stone-400">
                        აქტიური ტასკები არ აქვს
                      </div>
                    ) : (
                      <div className="space-y-1.5 max-h-56 overflow-y-auto">
                        {selectedUserDetail.activeTasksList.map((t) => (
                          <div
                            key={t.id}
                            onClick={() => onSelectTask && onSelectTask(t.id)}
                            className="p-2 bg-white hover:bg-stone-100/70 rounded-lg border border-stone-200/80 flex items-center justify-between gap-2 text-xs cursor-pointer"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-mono text-[10px] font-bold text-stone-400 shrink-0">
                                #{t.taskNumber}
                              </span>
                              <span className="font-semibold text-stone-900 truncate">
                                {t.title}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-stone-100 text-stone-700">
                                {TASK_STATUS_LABELS[t.status]?.label || t.status}
                              </span>
                              {t.deadline && (
                                <span
                                  className={`text-[10px] font-bold ${
                                    isTaskOverdue(t.deadline, t.status)
                                      ? "text-rose-600"
                                      : "text-stone-500"
                                  }`}
                                >
                                  {formatGeorgianDate(t.deadline)}
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* 4. QA Runs */}
                  <div className="p-3.5 rounded-xl bg-teal-50/30 border border-teal-200/70 space-y-2">
                    <div className="text-xs font-black text-teal-900 flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <History size={14} className="text-teal-600" />
                        <span>ჩატარებული QA ტესტები</span>
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-teal-100 text-teal-800 text-[10px]">
                        {selectedUserDetail.userQaRuns.length}
                      </span>
                    </div>

                    {selectedUserDetail.userQaRuns.length === 0 ? (
                      <div className="py-4 text-center text-[11px] text-stone-400">
                        ამ პერიოდში QA ტესტები არ ჩაუტარებია
                      </div>
                    ) : (
                      <div className="space-y-1.5 max-h-56 overflow-y-auto">
                        {selectedUserDetail.userQaRuns.map((r) => (
                          <div
                            key={r.id}
                            onClick={() => onSelectTask && onSelectTask(r.taskId)}
                            className="p-2 bg-white hover:bg-teal-50/40 rounded-lg border border-stone-200/80 flex items-center justify-between gap-2 text-xs cursor-pointer"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-black shrink-0 ${
                                  r.verdict === "PASSED"
                                    ? "bg-emerald-100 text-emerald-800"
                                    : "bg-rose-100 text-rose-800"
                                }`}
                              >
                                {r.verdict === "PASSED" ? "✓ გაიარა" : "✕ ჩავარდა"}
                              </span>
                              <span className="font-semibold text-stone-900 truncate">
                                {r.taskTitle}
                              </span>
                            </div>
                            <span className="text-[10px] text-stone-500 shrink-0">
                              {r.passedCount}/{r.totalCount} · {formatTbilisiDateTime(r.createdAt)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Attention List: Overdue + Due Soon */}
          {(metrics.overdue > 0 || metrics.dueSoonTasksList.length > 0) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {metrics.overdue > 0 && (
                <div className="p-4 bg-white rounded-2xl border border-rose-200 shadow-2xs space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-black text-rose-800 uppercase tracking-wider flex items-center gap-1.5">
                      <AlertCircle size={14} className="text-rose-600" />
                      <span>გადაცილებული ტასკები ({metrics.overdue})</span>
                    </h3>
                  </div>
                  <div className="space-y-1.5 max-h-60 overflow-y-auto">
                    {metrics.overdueTasksList.map((t) => (
                      <div
                        key={t.id}
                        onClick={() => onSelectTask && onSelectTask(t.id)}
                        className="flex items-center justify-between p-2 rounded-xl bg-rose-50/50 hover:bg-rose-50 border border-rose-100 cursor-pointer text-xs gap-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono text-rose-400 font-bold shrink-0">
                            #{t.taskNumber}
                          </span>
                          <span className="font-bold text-stone-900 truncate">{t.title}</span>
                        </div>
                        <span className="text-[10px] font-bold text-rose-700 bg-rose-100 px-2 py-0.5 rounded shrink-0">
                          {formatGeorgianDate(t.deadline)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {metrics.dueSoonTasksList.length > 0 && (
                <div className="p-4 bg-white rounded-2xl border border-amber-200 shadow-2xs space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-black text-amber-800 uppercase tracking-wider flex items-center gap-1.5">
                      <Clock size={14} className="text-amber-600" />
                      <span>უახლოეს 7 დღეში ({metrics.dueSoonTasksList.length})</span>
                    </h3>
                  </div>
                  <div className="space-y-1.5 max-h-60 overflow-y-auto">
                    {metrics.dueSoonTasksList.map((t) => (
                      <div
                        key={t.id}
                        onClick={() => onSelectTask && onSelectTask(t.id)}
                        className="flex items-center justify-between p-2 rounded-xl bg-amber-50/40 hover:bg-amber-50 border border-amber-100 cursor-pointer text-xs gap-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono text-stone-400 font-bold shrink-0">
                            #{t.taskNumber}
                          </span>
                          <span className="font-bold text-stone-900 truncate">{t.title}</span>
                        </div>
                        <span className="text-[10px] font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded shrink-0">
                          {formatGeorgianDate(t.deadline)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 2: PROJECTS                                           */}
      {/* ========================================================= */}
      {activeTab === "projects" && (
        <div className="p-5 bg-white rounded-2xl border border-stone-200/90 shadow-2xs space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-black text-stone-900 tracking-tight flex items-center gap-2">
              <Folder size={16} className="text-orange-600" />
              <span>პროექტების ანგარიში ({visibleProjectStats.length})</span>
            </h3>
            <label className="flex items-center gap-2 text-xs font-semibold text-stone-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={showEmptyProjects}
                onChange={(e) => setShowEmptyProjects(e.target.checked)}
                className="rounded border-stone-300"
              />
              <span>ცარიელი პროექტების ჩვენებაც</span>
            </label>
          </div>

          {visibleProjectStats.length === 0 ? (
            <div className="py-10 text-center text-xs text-stone-400">
              ამ პერიოდში პროექტებზე ტასკები არ მოიძებნა
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {visibleProjectStats.map((p) => (
                <div
                  key={p.id}
                  onClick={() => setSelectedProject(selectedProject === p.id ? "ALL" : p.id)}
                  className={`p-3.5 rounded-xl border space-y-2 cursor-pointer transition-colors ${
                    selectedProject === p.id
                      ? "bg-orange-50/60 border-orange-300"
                      : "bg-stone-50/70 border-stone-200/70 hover:bg-stone-100/70"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Folder
                        size={14}
                        fill="currentColor"
                        style={{ color: p.color }}
                        className="shrink-0"
                      />
                      <span className="text-xs font-extrabold text-stone-900 truncate">
                        {p.name}
                      </span>
                    </div>
                    <span className="text-xs font-black text-stone-800 shrink-0">
                      {p.progress}%
                    </span>
                  </div>

                  <div className="w-full h-1.5 bg-stone-200 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${p.progress}%`, backgroundColor: p.color }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-stone-600 font-medium flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <span>სულ: <strong>{p.total}</strong></span>
                      <span>•</span>
                      <span className="text-emerald-700">დასრ.: <strong>{p.completed}</strong></span>
                      <span>•</span>
                      <span className="text-blue-700">მიმდ.: <strong>{p.inProgress}</strong></span>
                      {p.overdue > 0 && (
                        <>
                          <span>•</span>
                          <span className="text-rose-600 font-bold">ვადაგ.: {p.overdue}</span>
                        </>
                      )}
                    </div>
                    {p.qaCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                        QA: {p.qaCount} გვ.
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ========================================================= */}
      {/* TAB 3: QA TESTING                                         */}
      {/* ========================================================= */}
      {activeTab === "qa" && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-white rounded-2xl border border-stone-200/90 shadow-2xs">
              <div className="text-xs font-semibold text-stone-500 mb-1">QA გვერდები / ბლოკები</div>
              <div className="text-2xl font-black text-stone-900">{qaAnalytics.qaPagesCount}</div>
              <div className="text-[11px] text-stone-500 mt-1">
                {qaAnalytics.totalBlocks} შესამოწმებელი ბლოკი
              </div>
            </div>

            <div className="p-4 bg-white rounded-2xl border border-stone-200/90 shadow-2xs">
              <div className="text-xs font-semibold text-stone-500 mb-1">ჩატარებული ტესტები</div>
              <div className="text-2xl font-black text-blue-700">{qaAnalytics.totalRuns}</div>
              <div className="text-[11px] text-stone-500 mt-1">
                {qaAnalytics.activeTestingCount} მიმდინარეობს ამ წუთას
              </div>
            </div>

            <div className="p-4 bg-white rounded-2xl border border-stone-200/90 shadow-2xs">
              <div className="text-xs font-semibold text-stone-500 mb-1">წარმატების მაჩვენებელი</div>
              <div className="text-2xl font-black text-emerald-700">{qaAnalytics.passRate}%</div>
              <div className="text-[11px] text-stone-500 mt-1">
                <span className="text-emerald-700 font-bold">{qaAnalytics.passedRuns} გაიარა</span> •{" "}
                <span className="text-rose-600 font-bold">{qaAnalytics.failedRuns} ჩავარდა</span>
              </div>
            </div>

            <div className="p-4 bg-white rounded-2xl border border-stone-200/90 shadow-2xs">
              <div className="text-xs font-semibold text-stone-500 mb-1">აქტიური ტესტერები</div>
              <div className="text-2xl font-black text-stone-900">
                {qaAnalytics.runsByTester.length}
              </div>
              <div className="text-[11px] text-stone-500 mt-1">მონაწილე პერიოდში</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="p-5 bg-white rounded-2xl border border-stone-200/90 shadow-2xs">
              <h3 className="text-sm font-black text-stone-900 mb-3 flex items-center gap-2">
                <Users size={15} className="text-emerald-600" />
                <span>ტესტერების აქტივობა</span>
              </h3>
              <div className="space-y-2.5">
                {qaAnalytics.runsByTester.length === 0 ? (
                  <div className="py-6 text-center text-xs text-stone-400">
                    ამ პერიოდში ტესტები არ ჩატარებულა
                  </div>
                ) : (
                  qaAnalytics.runsByTester.map((t) => (
                    <div
                      key={t.id}
                      className="p-2.5 rounded-xl bg-stone-50 border border-stone-200/70 flex items-center justify-between text-xs"
                    >
                      <span className="font-bold text-stone-900 truncate">{t.name}</span>
                      <div className="flex items-center gap-2 shrink-0 font-bold text-[11px]">
                        <span className="text-emerald-700">✓ {t.passed}</span>
                        <span className="text-rose-600">✕ {t.failed}</span>
                        <span className="px-2 py-0.5 rounded bg-stone-200/80 text-stone-800">
                          სულ {t.total}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="lg:col-span-2 p-5 bg-white rounded-2xl border border-stone-200/90 shadow-2xs">
              <h3 className="text-sm font-black text-stone-900 mb-3 flex items-center gap-2">
                <History size={15} className="text-blue-600" />
                <span>ბოლო ჩატარებული ტესტების რეესტრი</span>
              </h3>
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {qaAnalytics.runs.length === 0 ? (
                  <div className="py-8 text-center text-xs text-stone-400">
                    ჩატარებული ტესტები არ მოიძებნა
                  </div>
                ) : (
                  qaAnalytics.runs.map((r) => (
                    <div
                      key={r.id}
                      onClick={() => onSelectTask && onSelectTask(r.taskId)}
                      className="p-3 rounded-xl bg-stone-50/70 hover:bg-stone-100/70 border border-stone-200/70 flex flex-wrap items-center justify-between gap-2 text-xs cursor-pointer transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border shrink-0 ${
                            r.verdict === "PASSED"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : "bg-rose-50 text-rose-700 border-rose-200"
                          }`}
                        >
                          {r.verdict === "PASSED" ? "✓ გაიარა" : "✕ ჩავარდა"}
                        </span>
                        <span className="font-bold text-stone-900 truncate">{r.taskTitle}</span>
                        {r.projectName && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-white border border-stone-200 text-stone-600 shrink-0">
                            {r.projectName}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-stone-500 shrink-0">
                        <span className="font-bold text-stone-800">{r.actorName}</span>
                        <span>•</span>
                        <span>
                          {r.passedCount}/{r.totalCount} ბლოკი
                        </span>
                        <span>•</span>
                        <span>{formatTbilisiDateTime(r.createdAt)}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
