import React, { useEffect, useRef } from "react";

export interface OtpCodeInputProps {
  id?: string;
  value: string;
  onChange: (nextValue: string) => void;
  onComplete?: (completedCode: string) => void;
  length?: number;
  disabled?: boolean;
  hasError?: boolean;
  autoFocus?: boolean;
  ariaLabel?: string;
}

/**
 * Accessible 6-digit tactile OTP input with paste distribution,
 * keyboard navigation (Backspace/Arrows/Home/End), Web OTP autofill,
 * and automatic completion callback.
 */
export const OtpCodeInput: React.FC<OtpCodeInputProps> = ({
  id = "otp-code",
  value,
  onChange,
  onComplete,
  length = 6,
  disabled = false,
  hasError = false,
  autoFocus = false,
  ariaLabel = "6-digit verification code"
}) => {
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const lastCompletedRef = useRef<string>("");

  const digits = Array.from({ length }, (_, idx) => value[idx] || "");

  useEffect(() => {
    if (autoFocus && !disabled) {
      inputRefs.current[0]?.focus();
    }
  }, [autoFocus, disabled]);

  useEffect(() => {
    if (value.length < length) {
      lastCompletedRef.current = "";
    }
  }, [value, length]);

  const emitChange = (nextDigits: string[]) => {
    const joined = nextDigits.join("").replace(/\D/g, "").slice(0, length);
    onChange(joined);
    if (joined.length === length && onComplete && lastCompletedRef.current !== joined) {
      lastCompletedRef.current = joined;
      onComplete(joined);
    }
  };

  const handleDigitInput = (index: number, raw: string) => {
    const cleaned = raw.replace(/\D/g, "");
    if (!cleaned) {
      const next = [...digits];
      next[index] = "";
      emitChange(next);
      return;
    }

    // Handle full paste or SMS/Mail autofill arriving in onChange
    if (cleaned.length > 1) {
      const next: string[] = Array.from({ length }, (_, i) => {
        if (cleaned.length >= length) {
          return cleaned[i] ?? "";
        }
        const offset = i - index;
        if (offset >= 0 && offset < cleaned.length) {
          return cleaned[offset] ?? "";
        }
        return digits[i] ?? "";
      });
      emitChange(next);
      const focusIdx = Math.min(length - 1, cleaned.length >= length ? length - 1 : index + cleaned.length);
      inputRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...digits];
    next[index] = cleaned[0] ?? "";
    emitChange(next);
    if (index < length - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace") {
      if (digits[index]) {
        const next = [...digits];
        next[index] = "";
        emitChange(next);
      } else if (index > 0) {
        const next = [...digits];
        next[index - 1] = "";
        emitChange(next);
        inputRefs.current[index - 1]?.focus();
      }
      e.preventDefault();
      return;
    }
    if (e.key === "ArrowLeft" && index > 0) {
      e.preventDefault();
      inputRefs.current[index - 1]?.focus();
    } else if (e.key === "ArrowRight" && index < length - 1) {
      e.preventDefault();
      inputRefs.current[index + 1]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      inputRefs.current[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      inputRefs.current[length - 1]?.focus();
    }
  };

  const handlePaste = (index: number, e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "");
    if (!pasted) return;
    e.preventDefault();
    handleDigitInput(index, pasted);
  };

  return (
    <div className="gt-otp-group" role="group" aria-label={ariaLabel}>
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(el) => {
            inputRefs.current[index] = el;
          }}
          id={index === 0 ? id : `${id}-${index}`}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={index === 0 ? "one-time-code" : "off"}
          maxLength={length}
          aria-label={`Digit ${index + 1} of ${length}`}
          aria-invalid={hasError ? "true" : undefined}
          className={`gt-otp-slot ${digit ? "gt-otp-slot--filled" : ""} ${hasError ? "gt-otp-slot--error" : ""}`}
          value={digit}
          disabled={disabled}
          onChange={(e) => handleDigitInput(index, e.target.value)}
          onKeyDown={(e) => handleKeyDown(index, e)}
          onPaste={(e) => handlePaste(index, e)}
          onFocus={(e) => e.currentTarget.select()}
        />
      ))}
    </div>
  );
};
