"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import Image from "next/image";
import { Logo } from "@/components/ui/Logo";
import {
  Search,
  ChevronLeft,
  ChevronRight,
  Plus,
  Bell,
  LogOut,
  Shield,
  Menu,
  X,
  KeyRound,
  Loader2,
  CheckCircle2,
} from "lucide-react";
import { formatGeorgianDateShort, getDateRelativeLabel, getTbilisiTodayDate } from "@/lib/dateUtils";

export interface HeaderNotification {
  id: string;
  taskId?: string | null;
  title: string;
  message: string;
  isRead: boolean;
  createdAt?: string;
}

export interface SearchableTaskItem {
  id: string;
  taskNumber: number;
  title: string;
  description?: string | null;
  type: string;
  department?: string;
  status: string;
  project?: { name: string } | null;
  assignments?: { user?: { name: string } | null }[];
}

interface HeaderProps {
  currentUser: {
    id: string;
    name: string;
    email: string;
    role: "ADMIN" | "USER";
    avatarUrl?: string | null;
  } | null;
  onOpenNewTask: () => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  tasks?: SearchableTaskItem[];
  currentDate: Date;
  onDateChange: (newDate: Date) => void;
  onLogout: () => void;
  notifications: HeaderNotification[];
  unreadCount: number;
  onSelectTask?: (taskId: string) => void;
  onRefreshNotifications?: () => void;
  onToggleMobileSidebar?: () => void;
}

export function Header({
  currentUser,
  onOpenNewTask,
  searchQuery,
  onSearchChange,
  tasks = [],
  currentDate,
  onDateChange,
  onLogout,
  notifications,
  unreadCount,
  onSelectTask,
  onRefreshNotifications,
  onToggleMobileSidebar,
}: HeaderProps) {
  const [showNotifications, setShowNotifications] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
        setIsSearchOpen(true);
      } else if (e.key === "Escape") {
        setIsSearchOpen(false);
      }
    };
    const onClickOutside = (e: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(e.target as Node)
      ) {
        setIsSearchOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onClickOutside);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onClickOutside);
    };
  }, []);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    const normalizedNum = q.replace(/^#/, "");
    return tasks
      .filter((t) => {
        if (t.status === "CANCELLED") return false;
        const matchTitle = t.title.toLowerCase().includes(q);
        const matchNum = String(t.taskNumber).includes(normalizedNum);
        const matchDesc = t.description?.toLowerCase().includes(q);
        const matchProject = t.project?.name.toLowerCase().includes(q);
        const matchUser = (t.assignments || []).some((a) =>
          a.user?.name.toLowerCase().includes(q)
        );
        return matchTitle || matchNum || matchDesc || matchProject || matchUser;
      })
      .slice(0, 8);
  }, [tasks, searchQuery]);

  const handleNotificationClick = async (n: HeaderNotification) => {
    if (!n.isRead) {
      try {
        await fetch(`/api/notifications/${n.id}`, { method: "PATCH" });
        if (onRefreshNotifications) onRefreshNotifications();
      } catch (err) {
        console.error("Failed to mark notification as read", err);
      }
    }
    if (n.taskId && onSelectTask) {
      onSelectTask(n.taskId);
      setShowNotifications(false);
    }
  };

  const handleMarkAllAsRead = async () => {
    try {
      await fetch("/api/notifications", { method: "POST" });
      if (onRefreshNotifications) onRefreshNotifications();
    } catch (err) {
      console.error("Failed to mark all notifications as read", err);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(false);

    if (newPassword.length < 6) {
      setPasswordError("ახალი პაროლი უნდა იყოს მინიმუმ 6 სიმბოლო");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("ახალი პაროლები არ ემთხვევა");
      return;
    }

    try {
      setIsChangingPassword(true);
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "პაროლის შეცვლა ვერ მოხერხდა");
      }

      setPasswordSuccess(true);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setTimeout(() => {
        setShowPasswordModal(false);
        setPasswordSuccess(false);
      }, 1200);
    } catch (err: unknown) {
      setPasswordError((err as Error).message);
    } finally {
      setIsChangingPassword(false);
    }
  };

  const handlePrevDay = () => {
    const d = new Date(currentDate);
    d.setDate(d.getDate() - 1);
    onDateChange(d);
  };

  const handleNextDay = () => {
    const d = new Date(currentDate);
    d.setDate(d.getDate() + 1);
    onDateChange(d);
  };

  const handleToday = () => {
    onDateChange(getTbilisiTodayDate());
  };

  const relativeDayLabel = getDateRelativeLabel(currentDate) || "დღე";

  return (
    <header className="h-16 border-b border-stone-200/80 bg-white px-4 sm:px-6 flex items-center justify-between sticky top-0 z-30 shadow-xs shrink-0">
      {/* Left: Brand Logo & Mobile Menu Toggle */}
      <div className="flex items-center gap-3 sm:gap-8">
        {onToggleMobileSidebar && (
          <button
            onClick={onToggleMobileSidebar}
            className="p-1.5 -ml-1 text-stone-600 hover:text-stone-900 rounded-lg md:hidden cursor-pointer"
            title="მენიუს გახსნა"
          >
            <Menu size={20} />
          </button>
        )}
        <div className="flex items-center gap-2.5 cursor-pointer" onClick={handleToday}>
          <Logo size={32} priority />
          <span className="text-[17px] font-bold tracking-tight text-stone-900">
            Team Workspace
          </span>
        </div>

        {/* Date Navigator */}
        <div className="flex items-center gap-1 bg-stone-100/80 hover:bg-stone-100 px-1.5 py-1 rounded-full text-xs font-medium text-stone-700 transition-colors whitespace-nowrap shrink-0">
          <button
            onClick={handlePrevDay}
            className="p-1 hover:bg-white rounded-full transition-colors text-stone-500 hover:text-stone-900 cursor-pointer"
            title="წინა დღე"
          >
            <ChevronLeft size={14} />
          </button>
          <button
            onClick={handleToday}
            className="px-2 py-0.5 hover:text-orange-600 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            title="მიმდინარე დღეზე დაბრუნება"
          >
            <span className="font-semibold text-stone-900">{relativeDayLabel}</span>
            <span className="text-stone-400 hidden sm:inline">•</span>
            <span className="hidden sm:inline">
              {formatGeorgianDateShort(currentDate)}, {currentDate.getFullYear()}
            </span>
          </button>
          <button
            onClick={handleNextDay}
            className="p-1 hover:bg-white rounded-full transition-colors text-stone-500 hover:text-stone-900 cursor-pointer"
            title="შემდეგი დღე"
          >
            <ChevronRight size={14} />
          </button>
        </div>
      </div>

      {/* Center: Global Search */}
      <div ref={searchContainerRef} className="flex-1 max-w-md mx-8 relative">
        <div className="relative flex items-center">
          <Search size={16} className="absolute left-3.5 text-stone-400" />
          <input
            ref={searchInputRef}
            id="global-search-input"
            type="text"
            value={searchQuery}
            onFocus={() => setIsSearchOpen(true)}
            onChange={(e) => {
              onSearchChange(e.target.value);
              setIsSearchOpen(true);
            }}
            placeholder="ძებნა (ტასკი, ადამიანი, ID...)"
            className="w-full pl-9 pr-14 py-2 bg-stone-50/80 border border-stone-200/90 rounded-full text-xs placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-all"
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => {
                onSearchChange("");
                searchInputRef.current?.focus();
              }}
              className="absolute right-3 p-0.5 text-stone-400 hover:text-stone-700 rounded-full cursor-pointer"
              title="გასუფთავება"
            >
              <X size={14} />
            </button>
          ) : (
            <kbd className="absolute right-3 px-1.5 py-0.5 text-[10px] font-semibold text-stone-400 bg-white border border-stone-200 rounded shadow-2xs pointer-events-none">
              Ctrl K
            </kbd>
          )}
        </div>

        {/* Live Global Search Dropdown */}
        {isSearchOpen && searchQuery.trim().length > 0 && (
          <div className="absolute left-0 right-0 top-full mt-2 bg-white border border-stone-200 rounded-2xl shadow-2xl z-50 overflow-hidden animate-in fade-in duration-100">
            {searchResults.length === 0 ? (
              <div className="px-4 py-5 text-center text-xs text-stone-400">
                შედეგები ვერ მოიძებნა („{searchQuery.trim()}“)
              </div>
            ) : (
              <div className="divide-y divide-stone-100 max-h-80 overflow-y-auto">
                {searchResults.map((t) => {
                  const isQa = t.department === "QA" || t.type === "QA";
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        if (onSelectTask) onSelectTask(t.id);
                        setIsSearchOpen(false);
                      }}
                      className="w-full px-3.5 py-2.5 text-left hover:bg-orange-50/60 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`text-[10px] font-black font-mono px-1.5 py-0.5 rounded shrink-0 ${
                            isQa
                              ? "bg-stone-700 text-white"
                              : "bg-orange-50 text-orange-700 border border-orange-200/70"
                          }`}
                        >
                          {isQa ? "QA" : `#${t.taskNumber}`}
                        </span>
                        <span className="text-xs font-bold text-stone-900 truncate">
                          {t.title}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 text-[10px] text-stone-400">
                        {t.project?.name && (
                          <span className="px-1.5 py-0.5 rounded bg-stone-100 text-stone-600 font-semibold">
                            {t.project.name}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right Controls */}
      <div className="flex items-center gap-3">
        {/* + ახალი ტასკი Button */}
        <button
          onClick={() => onOpenNewTask()}
          className="flex items-center gap-1.5 px-4 py-2 bg-orange-600 hover:bg-orange-700 text-white text-xs font-semibold rounded-full shadow-xs hover:shadow transition-all cursor-pointer"
        >
          <Plus size={15} strokeWidth={2.5} />
          <span>ახალი ტასკი</span>
        </button>

        {/* Notifications Icon */}
        <div className="relative">
          <button
            onClick={() => setShowNotifications(!showNotifications)}
            className="w-9 h-9 rounded-full hover:bg-stone-100 flex items-center justify-center text-stone-600 transition-colors relative cursor-pointer"
            title="შეტყობინებები"
          >
            <Bell size={18} />
            {unreadCount > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-orange-600 ring-2 ring-white" />
            )}
          </button>

          {/* Notifications Dropdown */}
          {showNotifications && (
            <div className="absolute right-0 mt-2 w-80 bg-white rounded-2xl shadow-xl border border-stone-200/80 py-2 z-50 animate-in fade-in zoom-in-95 duration-100">
              <div className="px-4 py-2 border-b border-stone-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-stone-900">შეტყობინებები</span>
                  {unreadCount > 0 && (
                    <span className="px-2 py-0.5 text-[10px] bg-orange-100 text-orange-700 font-semibold rounded-full">
                      {unreadCount} ახალი
                    </span>
                  )}
                </div>
                {unreadCount > 0 && (
                  <button
                    onClick={handleMarkAllAsRead}
                    className="text-[11px] text-orange-600 hover:text-orange-700 font-medium transition-colors"
                  >
                    ყველას წაკითხვა
                  </button>
                )}
              </div>
              <div className="max-h-72 overflow-y-auto divide-y divide-stone-100/60">
                {(!notifications || notifications.length === 0) ? (
                  <div className="p-6 text-center text-xs text-stone-400">
                    შეტყობინებები არ არის
                  </div>
                ) : (
                  (notifications || []).map((n) => (
                    <div
                      key={n.id}
                      onClick={() => handleNotificationClick(n)}
                      className={`px-4 py-3 hover:bg-stone-50 transition-colors cursor-pointer ${
                        !n.isRead ? "bg-orange-50/40" : ""
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-stone-900">{n.title}</span>
                        {!n.isRead && (
                          <span className="w-1.5 h-1.5 rounded-full bg-orange-600 shrink-0" />
                        )}
                      </div>
                      <div className="text-[11px] text-stone-600 mt-0.5 leading-relaxed">{n.message}</div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        {/* User Profile Pill */}
        {currentUser ? (
          <div className="relative">
            <button
              onClick={() => setShowProfileMenu(!showProfileMenu)}
              className="flex items-center gap-2 pl-2 pr-3 py-1 hover:bg-stone-100 rounded-full transition-colors cursor-pointer"
            >
              <div className="w-8 h-8 rounded-full overflow-hidden bg-orange-100 ring-2 ring-stone-200/80 flex items-center justify-center text-orange-700 font-bold text-xs">
                {currentUser.avatarUrl ? (
                  <Image
                    src={currentUser.avatarUrl}
                    alt={currentUser.name}
                    width={32}
                    height={32}
                    className="w-full h-full object-cover"
                    unoptimized
                  />
                ) : (
                  currentUser.name.charAt(0)
                )}
              </div>
              <div className="text-left hidden sm:block">
                <div className="text-xs font-bold text-stone-900 leading-tight">
                  {currentUser.name}
                </div>
                <div className="text-[10px] text-stone-400 font-medium">
                  {currentUser.role === "ADMIN" ? "Admin" : "User"}
                </div>
              </div>
            </button>

            {/* Profile Dropdown */}
            {showProfileMenu && (
              <div className="absolute right-0 mt-2 w-48 bg-white rounded-2xl shadow-xl border border-stone-200/80 py-2 z-50">
                <div className="px-4 py-2 border-b border-stone-100">
                  <div className="text-xs font-bold text-stone-900">{currentUser.name}</div>
                  <div className="text-[11px] text-stone-400 truncate">{currentUser.email}</div>
                  <div className="mt-1 inline-flex items-center gap-1 px-1.5 py-0.5 bg-stone-100 text-stone-600 rounded text-[10px] font-medium">
                    <Shield size={10} />
                    {currentUser.role}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setShowProfileMenu(false);
                    setPasswordError(null);
                    setPasswordSuccess(false);
                    setShowPasswordModal(true);
                  }}
                  className="w-full text-left px-4 py-2 text-xs text-stone-700 hover:bg-stone-50 flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <KeyRound size={14} className="text-stone-500" />
                  <span>პაროლის შეცვლა</span>
                </button>
                <button
                  onClick={onLogout}
                  className="w-full text-left px-4 py-2 text-xs text-rose-600 hover:bg-rose-50 flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <LogOut size={14} />
                  <span>გამოსვლა</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          <a
            href="/login"
            className="px-3.5 py-1.5 bg-stone-100 hover:bg-stone-200 rounded-full text-xs font-semibold text-stone-800 transition-colors"
          >
            შესვლა
          </a>
        )}
      </div>

      {/* Change Password Modal */}
      {showPasswordModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-900/40 backdrop-blur-2xs animate-in fade-in duration-150"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !isChangingPassword) {
              setShowPasswordModal(false);
            }
          }}
        >
          <div className="w-full max-w-sm bg-white rounded-2xl shadow-2xl border border-stone-200 overflow-hidden">
            <div className="px-5 py-3.5 border-b border-stone-100 flex items-center justify-between bg-stone-50/70">
              <div className="flex items-center gap-2">
                <KeyRound size={16} className="text-orange-600" />
                <h3 className="text-sm font-extrabold text-stone-900">პაროლის შეცვლა</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPasswordModal(false)}
                className="p-1 text-stone-400 hover:text-stone-700 rounded-lg hover:bg-stone-100 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleChangePassword} className="p-5 space-y-3.5 text-xs">
              {passwordError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl font-semibold">
                  {passwordError}
                </div>
              )}
              {passwordSuccess && (
                <div className="p-2.5 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded-xl font-semibold flex items-center gap-1.5">
                  <CheckCircle2 size={14} />
                  <span>პაროლი წარმატებით შეიცვალა</span>
                </div>
              )}

              <div>
                <label className="block font-bold text-stone-700 mb-1">
                  მიმდინარე პაროლი
                </label>
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                  autoFocus
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                />
              </div>

              <div>
                <label className="block font-bold text-stone-700 mb-1">
                  ახალი პაროლი (მინ. 6 სიმბოლო)
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  minLength={6}
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                />
              </div>

              <div>
                <label className="block font-bold text-stone-700 mb-1">
                  ახალი პაროლის დადასტურება
                </label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  minLength={6}
                  className="w-full px-3 py-2 bg-stone-50 border border-stone-200 rounded-xl text-stone-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPasswordModal(false)}
                  disabled={isChangingPassword}
                  className="px-3 py-1.5 border border-stone-200 text-stone-600 rounded-xl font-semibold hover:bg-stone-50 cursor-pointer"
                >
                  გაუქმება
                </button>
                <button
                  type="submit"
                  disabled={isChangingPassword}
                  className="px-4 py-1.5 bg-orange-600 hover:bg-orange-700 text-white rounded-xl font-bold flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  {isChangingPassword && <Loader2 size={13} className="animate-spin" />}
                  <span>{isChangingPassword ? "ინახება..." : "შენახვა"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </header>
  );
}
