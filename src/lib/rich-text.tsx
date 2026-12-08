import React from "react";

const URL_REGEX = /(https?:\/\/[^\s<>"']+)/g;
const TRAILING_PUNCTUATION_REGEX = /[.,;:!?)]+$/;

function splitTrailingPunctuation(url: string): { cleanUrl: string; trailing: string } {
  const match = url.match(TRAILING_PUNCTUATION_REGEX);
  if (!match) return { cleanUrl: url, trailing: "" };
  const trailing = match[0];
  return {
    cleanUrl: url.slice(0, url.length - trailing.length),
    trailing,
  };
}

export function renderTextWithLinks(text: string): React.ReactNode {
  const parts = text.split(URL_REGEX);
  return (
    <span className="whitespace-pre-wrap break-words">
      {parts.map((part, i) => {
        if (/^https?:\/\//i.test(part)) {
          const { cleanUrl, trailing } = splitTrailingPunctuation(part);
          return (
            <React.Fragment key={i}>
              <a
                href={cleanUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="text-blue-600 hover:text-blue-800 underline underline-offset-2 break-all"
              >
                {cleanUrl}
              </a>
              {trailing}
            </React.Fragment>
          );
        }
        return <React.Fragment key={i}>{part}</React.Fragment>;
      })}
    </span>
  );
}

export function renderTextWithLinksAndMentions(
  text: string,
  users: { name: string }[]
): React.ReactNode {
  const escapedNames = [...users]
    .map((u) => u.name.trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));

  const mentionRegex =
    escapedNames.length > 0
      ? new RegExp(`(@(?:${escapedNames.join("|")})|@[a-zA-Z0-9_\\u10D0-\\u10FA]+)`, "g")
      : /(@[a-zA-Z0-9_\u10D0-\u10FA]+)/g;

  const urlParts = text.split(URL_REGEX);

  return (
    <span className="whitespace-pre-wrap break-words">
      {urlParts.map((segment, segIdx) => {
        if (/^https?:\/\//i.test(segment)) {
          const { cleanUrl, trailing } = splitTrailingPunctuation(segment);
          return (
            <React.Fragment key={`url-${segIdx}`}>
              <a
                href={cleanUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="text-blue-600 hover:text-blue-800 underline underline-offset-2 break-all"
              >
                {cleanUrl}
              </a>
              {trailing}
            </React.Fragment>
          );
        }

        const mentionParts = segment.split(mentionRegex);
        return (
          <React.Fragment key={`seg-${segIdx}`}>
            {mentionParts.map((part, i) => {
              if (part.startsWith("@")) {
                return (
                  <span
                    key={`m-${segIdx}-${i}`}
                    className="inline-block px-1.5 py-0.5 rounded-md bg-orange-100 text-orange-800 font-bold text-[11px] mx-0.5"
                  >
                    {part}
                  </span>
                );
              }
              return <React.Fragment key={`t-${segIdx}-${i}`}>{part}</React.Fragment>;
            })}
          </React.Fragment>
        );
      })}
    </span>
  );
}
