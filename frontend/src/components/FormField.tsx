import React, { useEffect, useRef, useState } from "react";
import { AlertCircle, Eye, EyeOff } from "lucide-react";
import type { FormFieldProps } from "../design/component-contracts";
import { cx } from "./utils";

/**
 * Accessible form field wrapper associating native <label htmlFor>, hint, and inline alert error.
 */
export const FormField: React.FC<FormFieldProps> = ({
  id,
  label,
  hint,
  error,
  required = false,
  children
}) => {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  const enhancedChild = React.isValidElement<Record<string, unknown>>(children)
    ? React.cloneElement(children, {
        id: children.props.id ?? id,
        "aria-invalid": error ? "true" : children.props["aria-invalid"],
        "aria-describedby": describedBy ?? children.props["aria-describedby"]
      })
    : children;

  return (
    <div className={cx("gt-field", Boolean(error) && "gt-field--error")}>
      <label className="gt-field__label" htmlFor={id}>
        <span>{label}</span>
        {required ? (
          <span className="gt-field__req" aria-hidden="true">
            *
          </span>
        ) : null}
      </label>

      <div className="gt-field__control">{enhancedChild}</div>

      {hint ? (
        <p id={hintId} className="gt-field__hint">
          {hint}
        </p>
      ) : null}

      {error ? (
        <p id={errorId} className="gt-field__error" role="alert">
          <AlertCircle size={14} aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
};

export interface PasswordFieldProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> {
  id: string;
}

export const PasswordField: React.FC<PasswordFieldProps> = ({ id, className, ...rest }) => {
  const [visible, setVisible] = useState(false);

  return (
    <div className="gt-password-wrap">
      <input
        id={id}
        type={visible ? "text" : "password"}
        className={cx("gt-input", className)}
        {...rest}
      />
      <button
        type="button"
        className="gt-password-toggle"
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
        onClick={() => setVisible((prev) => !prev)}
      >
        {visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
      </button>
    </div>
  );
};

export type FormErrorEntry = string | { fieldId?: string; message: string };

export interface InlineErrorSummaryProps {
  errors: FormErrorEntry[];
  title?: string;
  requestId?: string | null;
  focusOnError?: boolean;
}

/**
 * Accessible form error summary focusing automatically on submit failure so keyboard
 * and screen-reader users can jump directly to each invalid field.
 */
export const InlineErrorSummary: React.FC<InlineErrorSummaryProps> = ({
  errors,
  title = "Please review the highlighted issues before continuing.",
  requestId,
  focusOnError = true
}) => {
  const summaryRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (focusOnError && errors.length > 0) {
      summaryRef.current?.focus();
    }
  }, [errors, focusOnError]);

  if (!errors || errors.length === 0) return null;

  return (
    <div
      ref={summaryRef}
      tabIndex={-1}
      role="alert"
      aria-live="assertive"
      className="gt-error-summary"
    >
      <p className="gt-error-summary__title">
        <AlertCircle size={18} aria-hidden="true" />
        <span>{title}</span>
      </p>
      <ul className="gt-error-summary__list">
        {errors.map((entry, idx) => {
          const item = typeof entry === "string" ? { message: entry } : entry;
          return (
            <li key={`${item.fieldId ?? "err"}-${idx}`}>
              {item.fieldId ? (
                <a className="gt-error-summary__link" href={`#${item.fieldId}`}>
                  {item.message}
                </a>
              ) : (
                <span>{item.message}</span>
              )}
            </li>
          );
        })}
      </ul>
      {requestId ? (
        <p className="gt-small">
          Request ID: <code className="gt-mono">{requestId}</code>
        </p>
      ) : null}
    </div>
  );
};
