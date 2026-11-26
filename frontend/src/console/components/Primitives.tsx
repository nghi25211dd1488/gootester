import React, { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, Check, CheckCircle2, Copy, Info, Loader2, TriangleAlert, X } from "lucide-react";
import type { BadgeTone } from "../lib/format";
import type { DayCalendarItem } from "../lib/types";

/* ==========================================================================
   Toast Context
   ========================================================================== */
export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  tone?: "info" | "success" | "danger";
}

interface ToastContextValue {
  pushToast: (toast: Omit<ToastItem, "id">) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (toast: Omit<ToastItem, "id">) => {
      const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
      window.setTimeout(() => dismiss(id), 4500);
    },
    [dismiss]
  );

  const value = useMemo(() => ({ pushToast }), [pushToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="c-toast-region" aria-live="polite" aria-atomic="false">
        {toasts.map((t) => (
          <div key={t.id} className="c-toast" data-tone={t.tone || "info"} role="status">
            {t.tone === "success" ? (
              <CheckCircle2 size={17} aria-hidden="true" />
            ) : t.tone === "danger" ? (
              <AlertCircle size={17} aria-hidden="true" />
            ) : (
              <Info size={17} aria-hidden="true" />
            )}
            <div className="c-alert-body">
              <p className="c-alert-title">{t.title}</p>
              {t.description ? <p className="c-subtle">{t.description}</p> : null}
            </div>
            <button
              type="button"
              className="c-icon-btn"
              aria-label="Dismiss notification"
              onClick={() => dismiss(t.id)}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
};

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return {
      pushToast: () => {
        // safe no-op outside provider
      }
    };
  }
  return ctx;
}

/* ==========================================================================
   Button & ButtonLink
   ========================================================================== */
export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

function buildBtnClass(variant: ButtonVariant, size: ButtonSize, block?: boolean, className?: string): string {
  const parts = ["c-btn", `c-btn-${variant}`];
  if (size === "sm") parts.push("c-btn-sm");
  if (size === "lg") parts.push("c-btn-lg");
  if (block) parts.push("c-btn-block");
  if (className) parts.push(className);
  return parts.join(" ");
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  block?: boolean;
}

export const Button: React.FC<ButtonProps> = ({
  variant = "secondary",
  size = "md",
  loading = false,
  block = false,
  disabled,
  className,
  children,
  type = "button",
  ...rest
}) => (
  <button
    type={type}
    disabled={disabled || loading}
    className={buildBtnClass(variant, size, block, className)}
    {...rest}
  >
    {loading ? <Loader2 size={15} className="c-spin" aria-hidden="true" /> : null}
    {children}
  </button>
);

export interface ButtonLinkProps {
  to: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
  className?: string;
  children: React.ReactNode;
  onClick?: () => void;
}

export const ButtonLink: React.FC<ButtonLinkProps> = ({
  to,
  variant = "secondary",
  size = "md",
  block = false,
  className,
  children,
  onClick
}) => (
  <Link to={to} onClick={onClick} className={buildBtnClass(variant, size, block, className)}>
    {children}
  </Link>
);

/* ==========================================================================
   Card
   ========================================================================== */
export interface CardProps {
  subtle?: boolean;
  tight?: boolean;
  className?: string;
  children: React.ReactNode;
}

export const Card: React.FC<CardProps> = ({ subtle, tight, className, children }) => {
  const cls = ["c-card", subtle ? "c-card-subtle" : "", tight ? "c-card-tight" : "", className || ""]
    .filter(Boolean)
    .join(" ");
  return <section className={cls}>{children}</section>;
};

/* ==========================================================================
   StatusBadge
   ========================================================================== */
export const StatusBadge: React.FC<{ label: string; tone?: BadgeTone }> = ({ label, tone = "neutral" }) => (
  <span className="c-badge" data-tone={tone}>
    <span className="c-badge-dot" aria-hidden="true" />
    {label}
  </span>
);

/* ==========================================================================
   Alert
   ========================================================================== */
export interface AlertProps {
  tone?: "info" | "success" | "warning" | "danger";
  title?: string;
  children?: React.ReactNode;
  requestId?: string;
  onDismiss?: () => void;
}

export const Alert: React.FC<AlertProps> = ({ tone = "info", title, children, requestId, onDismiss }) => {
  const Icon =
    tone === "success" ? CheckCircle2 : tone === "warning" ? TriangleAlert : tone === "danger" ? AlertCircle : Info;
  return (
    <div className="c-alert" data-tone={tone} role={tone === "danger" ? "alert" : "status"}>
      <Icon size={17} aria-hidden="true" />
      <div className="c-alert-body">
        {title ? <p className="c-alert-title">{title}</p> : null}
        {children ? <div className="c-alert-desc">{children}</div> : null}
        {requestId ? <p className="c-subtle">Ref: {requestId}</p> : null}
      </div>
      {onDismiss ? (
        <button type="button" className="c-icon-btn" aria-label="Dismiss message" onClick={onDismiss}>
          <X size={14} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
};

/* ==========================================================================
   FormField (accessible id, aria-describedby, aria-invalid)
   ========================================================================== */
export interface FormFieldProps {
  label: string;
  htmlFor?: string;
  hint?: string;
  error?: string | null;
  rightMeta?: React.ReactNode;
  children: (fieldProps: {
    id: string;
    "aria-describedby"?: string;
    "aria-invalid"?: boolean;
  }) => React.ReactNode;
}

export const FormField: React.FC<FormFieldProps> = ({ label, htmlFor, hint, error, rightMeta, children }) => {
  const autoId = useId();
  const id = htmlFor || autoId;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-err` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(" ") || undefined;

  return (
    <div className="c-field">
      <label className="c-label" htmlFor={id}>
        <span>{label}</span>
        {rightMeta ? <span className="c-subtle">{rightMeta}</span> : null}
      </label>
      {children({
        id,
        "aria-describedby": describedBy,
        "aria-invalid": Boolean(error) || undefined
      })}
      {error ? (
        <span id={errorId} className="c-error-text" role="alert">
          {error}
        </span>
      ) : null}
      {hint ? (
        <span id={hintId} className="c-hint">
          {hint}
        </span>
      ) : null}
    </div>
  );
};

/* ==========================================================================
   CopyBox
   ========================================================================== */
export const CopyBox: React.FC<{ value: string; label?: string; copyLabel?: string }> = ({
  value,
  label,
  copyLabel = "Copy"
}) => {
  const [copied, setCopied] = useState(false);
  const { pushToast } = useToast();

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      pushToast({ title: label ? `${label} copied` : "Copied to clipboard", tone: "success" });
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      pushToast({ title: "Copy failed", description: "Select and copy the text manually.", tone: "danger" });
    }
  };

  return (
    <div className="c-copybox">
      <code className="c-copybox-code">{value}</code>
      <Button size="sm" variant="secondary" onClick={handleCopy} aria-label={label ? `Copy ${label}` : "Copy"}>
        {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
        {copied ? "Copied" : copyLabel}
      </Button>
    </div>
  );
};

/* ==========================================================================
   ProgressBar (Native HTML <progress> — zero inline styles)
   ========================================================================== */
export const ProgressBar: React.FC<{ value: number; max?: number; label: string }> = ({
  value,
  max = 100,
  label
}) => {
  const safeVal = Math.max(0, Math.min(max, Number.isFinite(value) ? value : 0));
  return <progress className="c-progress" value={safeVal} max={max} aria-label={label} />;
};

/* ==========================================================================
   DayCalendar (14/21-day visual activity calendar)
   ========================================================================== */
export const DayCalendar: React.FC<{ days: DayCalendarItem[]; targetDays?: number }> = ({ days, targetDays = 14 }) => {
  const list: DayCalendarItem[] =
    days.length > 0
      ? days
      : Array.from({ length: targetDays }, (_, idx) => ({
          day_index: idx + 1,
          date_utc: "",
          state: "pending",
          human_checkins_count: null,
          qa_runs_count: null,
          source: "upcoming"
        }));

  return (
    <div>
      <div className="c-cal-grid" role="list" aria-label={`${list.length}-day testing calendar`}>
        {list.map((d) => {
          const isIsoDate = typeof d.date_utc === "string" && /^\d{4}-\d{2}-\d{2}/.test(d.date_utc);
          const shortDate = isIsoDate
            ? d.date_utc.slice(5, 10)
            : d.state === "observed"
              ? "Done"
              : d.state === "partial"
                ? "Partial"
                : d.state === "missed"
                  ? "Gap"
                  : "Pending";
          const stateLabel =
            d.state === "observed"
              ? "Active day recorded"
              : d.state === "partial"
                ? "Partial activity"
                : d.state === "missed"
                  ? "Gap detected"
                  : "Upcoming";
          return (
            <div
              key={d.day_index}
              role="listitem"
              className="c-cal-cell"
              data-state={d.state}
              title={`Day ${d.day_index}${isIsoDate ? ` (${d.date_utc})` : ""}: ${stateLabel}`}
            >
              <span className="c-cal-day">Day {d.day_index}</span>
              <span className="c-cal-date">{shortDate}</span>
            </div>
          );
        })}
      </div>
      <div className="c-cal-legend" aria-hidden="true">
        <span className="c-cal-legend-item">
          <span className="c-cal-swatch" data-state="observed" /> Verified day
        </span>
        <span className="c-cal-legend-item">
          <span className="c-cal-swatch" data-state="partial" /> Partial
        </span>
        <span className="c-cal-legend-item">
          <span className="c-cal-swatch" data-state="missed" /> Gap
        </span>
        <span className="c-cal-legend-item">
          <span className="c-cal-swatch" data-state="pending" /> Upcoming
        </span>
      </div>
    </div>
  );
};

/* ==========================================================================
   EmptyState & Skeleton
   ========================================================================== */
export const EmptyState: React.FC<{
  icon?: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
  secondaryAction?: React.ReactNode;
}> = ({ icon, title, description, action, secondaryAction }) => (
  <div className="c-empty">
    {icon ? <div className="c-empty-icon">{icon}</div> : null}
    <h2 className="c-section-title">{title}</h2>
    <p className="c-muted">{description}</p>
    {action || secondaryAction ? (
      <div className="c-row">
        {action}
        {secondaryAction}
      </div>
    ) : null}
  </div>
);

export const Skeleton: React.FC<{ variant?: "line" | "short" | "title" | "card" }> = ({ variant = "line" }) => (
  <div className={`c-skeleton c-skeleton-${variant}`} aria-hidden="true" />
);

/* ==========================================================================
   Modal & Drawer (Escape + Backdrop Click + Accessible Dialog)
   ========================================================================== */
export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  wide?: boolean;
  children: React.ReactNode;
}> = ({ open, onClose, title, wide, children }) => {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    dialogRef.current?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="c-overlay"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) onCloseRef.current();
      }}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={wide ? "c-modal c-modal-wide" : "c-modal"}
      >
        <div className="c-card-head">
          <h2 id={titleId} className="c-section-title">
            {title}
          </h2>
          <button type="button" className="c-icon-btn" aria-label="Close dialog" onClick={() => onCloseRef.current()}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

export const Drawer: React.FC<{
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}> = ({ open, onClose, title, children }) => {
  const titleId = useId();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    panelRef.current?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="c-drawer-overlay"
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) onCloseRef.current();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="c-drawer"
      >
        <div className="c-drawer-head">
          <h2 id={titleId} className="c-section-title">
            {title}
          </h2>
          <button type="button" className="c-icon-btn" aria-label="Close panel" onClick={() => onCloseRef.current()}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <div className="c-drawer-body">{children}</div>
      </div>
    </div>
  );
};
