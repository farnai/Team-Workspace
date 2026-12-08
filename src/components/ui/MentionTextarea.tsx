"use client";

import React, { useState, useRef, useMemo } from "react";

export interface MentionUserOption {
  id: string;
  name: string;
  email?: string;
}

interface MentionTextareaProps {
  value: string;
  onChange: (value: string) => void;
  users: MentionUserOption[];
  rows?: number;
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
}

export function MentionTextarea({
  value,
  onChange,
  users,
  rows = 3,
  placeholder,
  className = "",
  autoFocus = false,
}: MentionTextareaProps) {
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionStartIdx, setMentionStartIdx] = useState<number | null>(null);
  const [mentionActiveIdx, setMentionActiveIdx] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const filteredUsers = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        (u.email && u.email.toLowerCase().includes(q))
    );
  }, [users, mentionQuery]);

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    const cursor = e.target.selectionStart ?? val.length;
    onChange(val);

    const beforeCursor = val.slice(0, cursor);
    const match = beforeCursor.match(/(?:^|\s)@([^\s@]*)$/);
    if (match) {
      const atPos = beforeCursor.lastIndexOf("@");
      setMentionQuery(match[1]);
      setMentionStartIdx(atPos);
      setMentionActiveIdx(0);
    } else {
      setMentionQuery(null);
      setMentionStartIdx(null);
    }
  };

  const insertMention = (userName: string) => {
    const el = textareaRef.current;
    const cursor = el?.selectionStart ?? value.length;

    if (mentionStartIdx !== null && mentionStartIdx >= 0) {
      const before = value.slice(0, mentionStartIdx);
      const after = value.slice(cursor);
      const inserted = `@${userName} `;
      const nextText = `${before}${inserted}${after}`;
      onChange(nextText);
      setMentionQuery(null);
      setMentionStartIdx(null);

      requestAnimationFrame(() => {
        if (el) {
          const nextPos = before.length + inserted.length;
          el.focus();
          el.setSelectionRange(nextPos, nextPos);
        }
      });
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (mentionQuery === null || filteredUsers.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setMentionActiveIdx((prev) => (prev + 1) % filteredUsers.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setMentionActiveIdx(
        (prev) => (prev - 1 + filteredUsers.length) % filteredUsers.length
      );
    } else if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      const targetUser = filteredUsers[mentionActiveIdx];
      if (targetUser) insertMention(targetUser.name);
    } else if (e.key === "Escape") {
      setMentionQuery(null);
      setMentionStartIdx(null);
    }
  };

  return (
    <div className="relative">
      <textarea
        ref={textareaRef}
        rows={rows}
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        autoFocus={autoFocus}
        className={className}
      />

      {mentionQuery !== null && filteredUsers.length > 0 && (
        <div className="absolute left-0 right-0 top-full mt-1 z-40 bg-white border border-stone-200 rounded-xl shadow-lg p-1 max-h-56 overflow-y-auto">
          <div className="text-[10px] font-bold text-stone-400 px-2 py-1">
            აირჩიეთ მომხმარებელი (@{mentionQuery}):
          </div>
          {filteredUsers.map((u, idx) => (
            <button
              key={u.id}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                insertMention(u.name);
              }}
              className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-2 cursor-pointer transition-colors ${
                idx === mentionActiveIdx
                  ? "bg-orange-100 text-orange-800"
                  : "hover:bg-orange-50 text-stone-700"
              }`}
            >
              <span className="w-5 h-5 rounded-full bg-orange-600 text-white text-[9px] flex items-center justify-center font-bold shrink-0">
                {u.name.charAt(0)}
              </span>
              <span className="truncate">{u.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
