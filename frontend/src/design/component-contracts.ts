import type React from "react";
import type { SemanticTone } from "./tokens";
import type { UserProfile } from "../api/types";

export interface BrandMarkProps {
  variant?: "light" | "dark" | "mark-only";
  size?: "sm" | "md" | "lg";
  decorative?: boolean;
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "destructive" | "ghost";
  size?: "sm" | "md" | "lg";
  loading?: boolean;
  fullWidth?: boolean;
}

export interface StatusChipProps {
  status: string;
  label?: string;
  tone?: SemanticTone;
  provenance?: string;
}

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  title?: string;
  subtitle?: string;
  actions?: React.ReactNode;
  padding?: "sm" | "md" | "lg";
  muted?: boolean;
}

export interface StatCardProps {
  label: string;
  value: string | number | null | undefined;
  status?: string;
  unit?: string;
  denominator?: string;
  asOf?: string;
  hint?: string;
  tone?: SemanticTone;
}

export interface DualCounterCardProps {
  title: string;
  subtitle?: string;
  leftLabel: string;
  leftValue: number | null | undefined;
  leftDenominator?: number | null;
  leftSource: string;
  rightLabel: string;
  rightValue: number | null | undefined;
  rightDenominator?: number | null;
  rightSource: string;
  footnote?: string;
}

export interface StepItem {
  id: string;
  label: string;
  description?: string;
  status: "complete" | "current" | "pending" | "blocked";
  href?: string;
}

export interface StepTrackerProps {
  steps: StepItem[];
  orientation?: "horizontal" | "vertical";
  ariaLabel?: string;
}

export interface AlertBannerProps {
  tone: "info" | "success" | "warning" | "error";
  title?: string;
  message: string;
  requestId?: string | null;
  action?: React.ReactNode;
  onDismiss?: () => void;
}

export interface TabItem {
  id: string;
  label: string;
  href?: string;
  badge?: string | number;
}

export interface TabsProps {
  tabs: TabItem[];
  activeId: string;
  onSelect?: (id: string) => void;
  ariaLabel?: string;
}

export interface DataTableColumn<T> {
  key: string;
  header: string;
  render: (row: T) => React.ReactNode;
  sortable?: boolean;
  align?: "left" | "right";
}

export interface DataTableProps<T> {
  caption: string;
  columns: DataTableColumn<T>[];
  rows: T[];
  rowKey: (row: T, index: number) => string;
  isLoading?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: React.ReactNode;
  sortKey?: string;
  sortDir?: "asc" | "desc";
  onSort?: (key: string) => void;
  pagination?: {
    offset: number;
    limit: number;
    total: number | null;
    hasNext: boolean;
    onPrev: () => void;
    onNext: () => void;
  };
}

export interface ModalProps {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  destructive?: boolean;
}

export interface DrawerProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}

export interface CopyBlockProps {
  label: string;
  value: string;
  oneTimeSecret?: boolean;
  onDismissSecret?: () => void;
  hint?: string;
}

export interface FormFieldProps {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
}

export interface EmptyStateProps {
  title: string;
  description: string;
  illustration?: "apps" | "feedback" | "orders" | "devices" | "support" | "alerts" | "report" | "error";
  action?: React.ReactNode;
}

export interface PublicHeaderProps {
  user?: UserProfile | null;
  currentPath?: string;
}

export interface AuthShellStep {
  label: string;
  status: "complete" | "current" | "pending";
}

export interface AuthShellProps {
  title: string;
  subtitle?: string;
  badge?: string;
  icon?: React.ReactNode;
  steps?: AuthShellStep[];
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export interface CustomerShellProps {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  breadcrumbs?: Array<{ label: string; href?: string }>;
  children: React.ReactNode;
}

export interface AdminShellProps {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  breadcrumbs?: Array<{ label: string; href?: string }>;
  children: React.ReactNode;
}
