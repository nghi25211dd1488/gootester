import React, { useEffect, useId, useRef } from "react";
import { X } from "lucide-react";
import type { DrawerProps } from "../design/component-contracts";
import { IconButton } from "./Button";
import { cx, getFocusableElements, handleFocusTrapKeyDown } from "./utils";

export interface ExtendedDrawerProps extends DrawerProps {
  side?: "left" | "right";
  theme?: "light" | "dark";
}

/**
 * Accessible slide-over Drawer with focus trap, Escape-to-close, and focus restoration.
 * Used for responsive mobile navigation drawers and admin detail panels.
 */
export const Drawer: React.FC<ExtendedDrawerProps> = ({
  open,
  title,
  onClose,
  children,
  side = "right",
  theme = "light"
}) => {
  const titleId = useId();
  const drawerRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;

    const focusables = getFocusableElements(drawerRef.current);
    if (focusables.length > 0) {
      focusables[0]?.focus();
    } else {
      drawerRef.current?.focus();
    }

    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onCloseRef.current();
      }
    };

    document.addEventListener("keydown", handleGlobalKeyDown);
    return () => {
      document.removeEventListener("keydown", handleGlobalKeyDown);
      previousFocusRef.current?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className={cx("gt-drawer-backdrop", side === "left" && "gt-drawer-backdrop--left")}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cx("gt-drawer", theme === "dark" && "gt-drawer--dark")}
        onKeyDown={(e) => handleFocusTrapKeyDown(e, drawerRef.current)}
      >
        <div className="gt-drawer__header">
          <h2 id={titleId} className="gt-drawer__title">
            {title}
          </h2>
          <IconButton
            label={`Close ${title}`}
            icon={<X size={18} aria-hidden="true" />}
            onClick={onClose}
          />
        </div>
        <div className="gt-drawer__body">{children}</div>
      </div>
    </div>
  );
};
