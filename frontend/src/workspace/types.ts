import { z } from "zod";

export const SUPPORTED_WORKSPACE_SCHEMA_VERSION = 1;

export type WorkspaceTheme = "dark" | "light" | "system";
export type WorkspaceLocale = "en" | "vi" | "ja";

export type WorkspaceThreadKind = "account_guide" | "campaign" | "support";

export type WorkspaceAuthorKind =
  | "system"
  | "assistant"
  | "customer"
  | "support_agent"
  | "client";

export type WorkspaceMessageKind =
  | "welcome"
  | "guidance"
  | "user_text"
  | "plan_picker"
  | "checkout_review"
  | "payment_status"
  | "entitlement_ready"
  | "connect_form"
  | "setup_checklist"
  | "upload_status"
  | "qa_run"
  | "testing_progress"
  | "gallery"
  | "feedback"
  | "report_ready"
  | "support_reply"
  | "support_status"
  | "error_recovery"
  | "confirmation"
  | "unknown"
  | "order_receipt"
  | "action_result"
  | "offline_notice"
  | "file_preview";

export const KNOWN_MESSAGE_KINDS: ReadonlySet<string> = new Set<WorkspaceMessageKind>([
  "welcome",
  "guidance",
  "user_text",
  "plan_picker",
  "checkout_review",
  "payment_status",
  "entitlement_ready",
  "connect_form",
  "setup_checklist",
  "upload_status",
  "qa_run",
  "testing_progress",
  "gallery",
  "feedback",
  "report_ready",
  "support_reply",
  "support_status",
  "error_recovery",
  "confirmation",
  "unknown",
  "order_receipt",
  "action_result",
  "offline_notice",
  "file_preview"
]);

export type WorkspaceScreenId =
  | "S01" | "S02" | "S03" | "S04" | "S05" | "S06" | "S07" | "S08"
  | "S09" | "S10" | "S11" | "S12" | "S13" | "S14" | "S15" | "S16"
  | "S17" | "S18" | "S19" | "S20" | "S21" | "S22" | "S23" | "S24"
  | "S25" | "S26" | "S27" | "S28" | "S29" | "S30" | "S31" | "S32";

export interface WorkspaceActionDescriptor {
  id: string;
  action_type: string;
  entity_kind: string;
  entity_id: string | null;
  expected_revision: number;
  expires_at: string | null;
  label: string;
  confirmation: "none" | "explicit" | "step_up";
  enabled_hint: boolean;
}

export interface WorkspaceMessageEnvelope {
  id: string;
  thread_id: string;
  seq: number;
  kind: WorkspaceMessageKind;
  author_kind: WorkspaceAuthorKind;
  created_at: string;
  schema_version: number;
  template_key?: string;
  safe_text: string;
  payload: Record<string, unknown>;
  revision: number;
  source_event_id: string | null;
  supersedes_id: string | null;
  actions: WorkspaceActionDescriptor[];
  /** Client-only transient UI state (never sent to server) */
  client_pending?: boolean;
  client_failed?: boolean;
  client_message_id?: string;
  original_kind?: string;
  original_schema_version?: number;
}

export interface WorkspaceThread {
  id: string;
  kind: WorkspaceThreadKind;
  scope_id: string;
  title: string;
  subtitle: string;
  status_label: string;
  revision: number;
  last_seq: number;
  last_read_seq: number;
  unread_count: number;
  muted: boolean;
  last_activity_at: string;
  created_at: string;
  updated_at: string;
}

export interface WorkspacePreferences {
  theme: WorkspaceTheme;
  reduced_motion: boolean;
  inspector_open: boolean;
  sidebar_pins: string[];
  ai_opt_in: boolean;
  revision: number;
  updated_at: string;
}

export interface WorkspaceFeatureFlags {
  v13_workspace_enabled: boolean;
  mode?: "off" | "canary" | "on";
  cohort?: string;
  canary_pct?: number;
  ai_adapter_enabled: boolean;
  schema_ready: boolean;
  config_error: boolean;
  fallback_mode: "workspace" | "classic";
}

export interface WorkspaceNextAction {
  priority: number;
  screen_id: WorkspaceScreenId;
  kind: string;
  label: string;
  action_id: string | null;
  action_type: string | null;
  entity_kind?: string;
  entity_id?: string | null;
  available_entitlement_ids?: string[];
  ambiguous_selection_required?: boolean;
  thread_id: string | null;
  route: string;
  upsell: boolean;
}

export interface WorkspaceWatermark {
  cursor: number;
  earliest_cursor: number;
  snapshot_version: number;
}

export interface WorkspaceBootstrapResponse {
  ok: true;
  status?: number;
  as_of: string;
  schema_version: number;
  flags: WorkspaceFeatureFlags;
  preferences: WorkspacePreferences;
  threads: WorkspaceThread[];
  draft_ids?: string[];
  active_thread_id: string | null;
  initial_messages: WorkspaceMessageEnvelope[];
  next_action: WorkspaceNextAction;
  watermark: WorkspaceWatermark;
  counts: {
    active_apps: number;
    action_required: number;
    available_plans: number;
  } | null;
  partial: boolean;
  degraded_sources: string[];
}

export interface WorkspaceThreadsListResponse {
  ok: true;
  as_of: string;
  schema_version: number;
  threads: WorkspaceThread[];
  has_more: boolean;
  next_cursor: string | null;
}

export interface WorkspaceThreadMessagesResponse {
  ok: true;
  as_of: string;
  schema_version: number;
  thread_id: string;
  thread_revision: number;
  last_seq: number;
  total_count: number;
  has_more: boolean;
  next_before_seq: number | null;
  next_after_seq: number | null;
  messages: WorkspaceMessageEnvelope[];
}

export interface WorkspacePostMessageResponse {
  ok: true;
  idempotent_replay?: boolean;
  intent?: string;
  ai_assisted?: boolean;
  message: WorkspaceMessageEnvelope;
  assistant_reply: WorkspaceMessageEnvelope | null;
  support_reply_recorded?: boolean;
}

export interface WorkspaceEventItem {
  cursor: number;
  id: string;
  thread_id: string | null;
  source_kind: string;
  source_id: string;
  source_revision: number;
  event_type: string;
  payload: Record<string, unknown>;
  created_at: string;
}

export interface WorkspaceEventsResponse {
  ok: true;
  as_of: string;
  schema_version: number;
  snapshot_version: number;
  after: number;
  next_cursor: number;
  earliest_cursor: number;
  latest_cursor: number;
  has_more: boolean;
  partial: boolean;
  degraded_sources: string[];
  events: WorkspaceEventItem[];
}

export interface WorkspaceActionPreviewResponse {
  ok: true;
  as_of: string;
  schema_version: number;
  preview: {
    action_id: string;
    action_type: string;
    entity_kind: string;
    entity_id: string | null;
    current_revision: number;
    eligible: boolean;
    block_reason: string | null;
    confirmation_mode: "none" | "explicit" | "step_up";
    confirmation_required: boolean;
    confirmation_nonce: string | null;
    preview_receipt_id: string | null;
    expires_at: string | null;
    expected_revision: number;
    [key: string]: unknown;
  };
}

export interface WorkspaceActionReceipt {
  id: string;
  thread_id: string | null;
  action_id: string;
  action_type: string;
  entity_kind: string;
  entity_id: string | null;
  request_key: string;
  state:
    | "offered"
    | "editing"
    | "review"
    | "submitted"
    | "pending_external"
    | "succeeded"
    | "rejected"
    | "failed"
    | "needs_review"
    | "expired"
    | "cancelled"
    | "reconciling";
  expected_revision: number;
  confirmation_mode: string;
  result: Record<string, unknown> | null;
  error_code: string | null;
  error_message: string | null;
  expires_at: string | null;
  revision: number;
  created_at: string;
  updated_at: string;
}

export interface WorkspaceActionExecuteResponse {
  ok: boolean;
  idempotent_replay?: boolean;
  code?: string;
  message?: string;
  receipt: WorkspaceActionReceipt;
  result: Record<string, unknown> | null;
  projection_degraded?: boolean;
}

export interface WorkspaceDraft {
  id: string;
  thread_id: string | null;
  draft_type:
    | "connect_app"
    | "setup_manual"
    | "support_ticket"
    | "support_reply"
    | "checkout_review"
    | "composer_note"
    | "retest_request"
    | "refund_request"
    | "webhook_config";
  safe_fields: Record<string, unknown>;
  revision: number;
  expires_at: string;
  updated_at: string;
}

export interface WorkspaceSearchResponse {
  ok: true;
  as_of: string;
  schema_version: number;
  query: string;
  results: {
    threads: Array<{
      id: string;
      kind: WorkspaceThreadKind;
      scope_id: string;
      title: string;
      subtitle: string;
      status_label: string;
    }>;
    messages: Array<{
      id: string;
      thread_id: string;
      seq: number;
      kind: string;
      author_kind: string;
      snippet: string;
      created_at: string;
    }>;
    campaigns: Array<{
      id: string;
      app_name: string;
      app_package: string;
      status: string;
      delivery_state: string;
    }>;
    orders: Array<{
      id: string;
      plan_tier: string;
      lifecycle_state: string;
      status: string;
      amount_cents: number;
      currency: string;
      created_at: string;
    }>;
    support_tickets: Array<{
      id: string;
      subject: string;
      category: string;
      state: string;
      updated_at: string;
    }>;
  };
}

export type InspectorTabKind =
  | "overview"
  | "plan_compare"
  | "owned_plans"
  | "billing"
  | "order_detail"
  | "campaign_results"
  | "campaign_gallery"
  | "campaign_feedback"
  | "campaign_report"
  | "campaign_production"
  | "campaign_retest"
  | "campaign_upload"
  | "campaign_settings"
  | "support_inbox"
  | "tools"
  | "settings"
  | "apps";

export interface WorkspaceInspectorState {
  open: boolean;
  tab: InspectorTabKind;
  campaignId?: string | null;
  orderId?: string | null;
  entitlementId?: string | null;
  section?: string | null;
  toolKey?: string | null;
}

const rawActionSchema = z.object({
  id: z.string().default(""),
  action_type: z.string().default(""),
  entity_kind: z.string().default("account"),
  entity_id: z.string().nullable().optional().default(null),
  expected_revision: z.coerce.number().int().default(1),
  expires_at: z.string().nullable().optional().default(null),
  label: z.string().default("Open"),
  confirmation: z.enum(["none", "explicit", "step_up"]).catch("none"),
  enabled_hint: z.boolean().optional().default(true)
});

/**
 * Safely normalizes any server message envelope into a strict WorkspaceMessageEnvelope.
 * Unknown message `kind` OR unsupported future `schema_version > SUPPORTED_WORKSPACE_SCHEMA_VERSION`
 * automatically downgrade to M20 (`unknown`) with ZERO executable actions (V13-146).
 */
export function normalizeMessageEnvelope(raw: unknown): WorkspaceMessageEnvelope {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const rawKind = typeof obj.kind === "string" ? obj.kind : "unknown";
  const schemaVersion =
    typeof obj.schema_version === "number" && Number.isFinite(obj.schema_version)
      ? Math.max(1, Math.trunc(obj.schema_version))
      : 1;
  const isKnownKind = KNOWN_MESSAGE_KINDS.has(rawKind);
  const isSupportedVersion = schemaVersion <= SUPPORTED_WORKSPACE_SCHEMA_VERSION;
  const downgradeToUnknown = !isKnownKind || !isSupportedVersion || rawKind === "unknown";

  const parsedActions: WorkspaceActionDescriptor[] = [];
  if (!downgradeToUnknown && Array.isArray(obj.actions)) {
    for (const item of obj.actions.slice(0, 12)) {
      const parsed = rawActionSchema.safeParse(item);
      if (parsed.success) {
        parsedActions.push({
          ...parsed.data,
          entity_id: parsed.data.entity_id ?? null,
          expires_at: parsed.data.expires_at ?? null
        });
      }
    }
  }

  const rawAuthor = typeof obj.author_kind === "string" ? obj.author_kind : "system";
  const authorKind: WorkspaceAuthorKind =
    rawAuthor === "assistant" ||
    rawAuthor === "customer" ||
    rawAuthor === "support_agent" ||
    rawAuthor === "client" ||
    rawAuthor === "system"
      ? rawAuthor
      : "system";

  return {
    id: typeof obj.id === "string" && obj.id ? obj.id : `wmsg_fallback_${Date.now()}`,
    thread_id: typeof obj.thread_id === "string" ? obj.thread_id : "",
    seq: typeof obj.seq === "number" && Number.isFinite(obj.seq) ? obj.seq : 0,
    kind: downgradeToUnknown ? "unknown" : (rawKind as WorkspaceMessageKind),
    author_kind: authorKind,
    created_at: typeof obj.created_at === "string" && obj.created_at ? obj.created_at : new Date().toISOString(),
    schema_version: schemaVersion,
    template_key: typeof obj.template_key === "string" ? obj.template_key : undefined,
    safe_text: typeof obj.safe_text === "string" ? obj.safe_text : "",
    payload: obj.payload && typeof obj.payload === "object" && !Array.isArray(obj.payload)
      ? (obj.payload as Record<string, unknown>)
      : {},
    revision: typeof obj.revision === "number" && Number.isFinite(obj.revision) ? obj.revision : 1,
    source_event_id: typeof obj.source_event_id === "string" ? obj.source_event_id : null,
    supersedes_id: typeof obj.supersedes_id === "string" ? obj.supersedes_id : null,
    actions: downgradeToUnknown ? [] : parsedActions,
    ...(downgradeToUnknown ? { original_kind: rawKind, original_schema_version: schemaVersion } : {})
  };
}
