import React from "react";
import type { ButtonProps } from "../design/component-contracts";
import { cx } from "./utils";

/**
 * Accessible native <button> primitive with Electric Lime primary, Charcoal-outlined secondary,
 * red destructive (never lime), and ghost variants. Enforces 44px default touch target and
 * prevents double-submission while loading.
 */
export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = "primary",
    size = "md",
    loading = false,
    fullWidth = false,
    disabled = false,
    type = "button",
    className,
    children,
    onClick,
    ...rest
  },
  ref
) {
  const isDisabled = disabled || loading;

  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    if (isDisabled) {
      event.preventDefault();
      return;
    }
    onClick?.(event);
  };

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      aria-disabled={isDisabled || undefined}
      className={cx(
        "gt-btn",
        `gt-btn--${variant}`,
        size !== "md" && `gt-btn--${size}`,
        fullWidth && "gt-btn--full",
        className
      )}
      onClick={handleClick}
      {...rest}
    >
      {loading ? <span className="gt-spinner" aria-hidden="true" /> : null}
      <span>{children}</span>
    </button>
  );
});

export interface IconButtonProps extends Omit<ButtonProps, "children"> {
  label: string;
  icon: React.ReactNode;
}

export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, icon, variant = "ghost", size = "md", className, ...rest },
  ref
) {
  return (
    <Button
      ref={ref}
      variant={variant}
      size={size}
      aria-label={label}
      title={label}
      className={cx("gt-btn--icon", className)}
      {...rest}
    >
      {icon}
    </Button>
  );
});
