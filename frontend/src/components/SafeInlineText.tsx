import React from "react";

const CODE_SPAN_RE = /`([^`\n]+)`/g;
const INLINE_TOKEN_RE = /`([^`\n]+)`|\*\*((?:[^*\n]|\*(?!\*))+?)\*\*/g;

function renderCodeSpansOnly(input: string, keyPrefix: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  let lastIndex = 0;
  let idx = 0;
  CODE_SPAN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = CODE_SPAN_RE.exec(input)) !== null) {
    if (match.index > lastIndex) {
      out.push(input.slice(lastIndex, match.index));
    }
    out.push(
      <code key={`${keyPrefix}-c-${idx++}`} className="gt-inline-code">
        {match[1]}
      </code>
    );
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < input.length) {
    out.push(input.slice(lastIndex));
  }
  return out;
}

export function renderSafeInlineText(text: string | null | undefined): React.ReactNode {
  if (!text) return null;
  if (!text.includes("**") && !text.includes("`")) {
    return text;
  }

  const out: React.ReactNode[] = [];
  let lastIndex = 0;
  let idx = 0;
  INLINE_TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = INLINE_TOKEN_RE.exec(text)) !== null) {
    if (match.index > lastIndex) {
      out.push(text.slice(lastIndex, match.index));
    }
    if (match[1] !== undefined) {
      out.push(
        <code key={`code-${idx++}`} className="gt-inline-code">
          {match[1]}
        </code>
      );
    } else if (match[2] !== undefined) {
      const inner = match[2];
      out.push(
        <strong key={`strong-${idx++}`}>
          {inner.includes("`") ? renderCodeSpansOnly(inner, `sb-${idx}`) : inner}
        </strong>
      );
    }
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    out.push(text.slice(lastIndex));
  }

  return out;
}

export interface SafeInlineTextProps {
  text: string | null | undefined;
}

/**
 * CSP-safe pure-React inline Markdown renderer for **bold** and `code`.
 * Never uses dangerouslySetInnerHTML or inline style attributes; any HTML tags
 * inside text remain strictly escaped as literal text nodes by React.
 */
export const SafeInlineText: React.FC<SafeInlineTextProps> = ({ text }) => {
  return <>{renderSafeInlineText(text)}</>;
};
