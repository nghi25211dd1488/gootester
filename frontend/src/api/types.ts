/**
 * GOOtester V12-B Canonical API Data Contract Types
 * Aligned with specs/06_API_DATA_CONTRACT.md, specs/07_STATE_MACHINE.md,
 * and V12-A backend routes in src/worker.js + V12-B routes in src/lib/v12b_routes.js.
 */

export type PlanTier = "basic" | "standard" | "premium";

export type ServiceState =
  | "draft"
  | "awaiting_payment"
  | "setup_incomplete"
  | "recruiting"
  | "active_testing"
  | "ready_for_play_apply"
  | "review_hold"
  | "paused"
  | "completed"
  | "archived"
  | "unknown";

export type PaymentState =
  | "not_started"
  | "unpaid"
  | "pending"
  | "awaiting_payment"
  | "checkout_pending"
  | "paid"
  | "paid_verified"
  | "failed"
  | "cancelled"
  | "canceled"
  | "expired"
  | "disputed"
  | "refund_pending"
  | "refunded"
  | "partially_refunded"
  | "review_required"
  | "waived_admin"
  | "unknown";

export type SetupState =
  | "missing"
  | "draft"
  | "attested"
  | "reachability_unknown"
  | "review_required"
  | "ready_for_recruitment"
  | "unknown";

export type HumanTestingState =
  | "not_started"
  | "recruiting"
  | "opt_in_pending"
  | "ongoing"
  | "insufficient"
  | "evidence_missing"
  | "paused"
  | "service_window_ended"
  | "review_required"
  | "completed"
  | "unknown";

export type QaRunOutcome = "running" | "passed" | "failed" | "inconclusive" | "unknown";

export type EvidenceStatus =
  | "pending"
  | "verified"
  | "rejected"
  | "not_measured"
  | "legacy_unverified"
  | "unknown";

export type MetricStatus =
  | "measured"
  | "not_measured"
  | "parse_error"
  | "timeout"
  | "unsupported";

export type GoogleOutcomeState =
  | "not_reported"
  | "reported_submitted"
  | "reported_approved"
  | "reported_rejected"
  | "verified_outcome";

export type SupportTicketState = "open" | "waiting_customer" | "waiting_ops" | "resolved" | "closed";

export type RetestRefundState =
  | "none"
  | "requested"
  | "reviewing"
  | "accepted"
  | "denied"
  | "scheduled"
  | "processing"
  | "resolved";

export interface ApiErrorEnvelope {
  ok: false;
  error: {
    code: string;
    message: string;
    request_id: string;
    field_errors?: Record<string, string>;
  };
}

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly requestId: string;
  public readonly fieldErrors?: Record<string, string>;
  public readonly retryAfterSec?: number;

  constructor(params: {
    status: number;
    code: string;
    message: string;
    requestId: string;
    fieldErrors?: Record<string, string>;
    retryAfterSec?: number;
  }) {
    super(params.message);
    this.name = "ApiClientError";
    this.status = params.status;
    this.code = params.code;
    this.requestId = params.requestId;
    this.fieldErrors = params.fieldErrors;
    this.retryAfterSec = params.retryAfterSec;
  }
}

export interface Page<T> {
  items: T[];
  next_cursor: string | null;
  total: number | null;
  limit?: number;
  offset?: number;
}

export interface PricingTierInfo {
  tier: PlanTier;
  name: string;
  price_usd: number;
  amount_cents: number;
  currency: string;
  testers_target: number;
  duration_days: number;
  buffer_days: number;
  available: boolean;
  capacity_status?: string;
  fulfillment_mode?: string;
  availability_note?: string;
}

export interface PublicSummaryResponse {
  ok: true;
  platform: string;
  api_version: string;
  payment_provider: string;
  payment_environment: "test" | "live";
  default_google_group: string;
  capabilities: {
    automated_device_qa: boolean;
    human_closed_testing_coordination: boolean;
    automated_runs_count_as_human_testers: boolean;
    production_approval_guaranteed: boolean;
  };
  observed_approved_devices: number;
  total_registered_devices: number;
  scope_note: string;
  as_of: string;
  pricing: Record<PlanTier, {
    name?: string;
    price?: number;
    price_usd?: number;
    amount_cents?: number;
    currency?: string;
    testers?: number;
    testers_target?: number;
    days?: number;
    duration_days?: number;
    buffer_days?: number;
    available?: boolean;
    purchasable?: boolean;
    capacity_status?: string;
    fulfillment_mode?: string;
    block_reason?: string | null;
    verified_available_testers?: number;
  }>;
  verified_available_testers?: number;
  policy_versions?: {
    terms: string;
    privacy: string;
    refund: string;
    owner_approved: boolean;
  };
  support_channel?: {
    enabled: boolean;
    email: string;
    ticket_portal_enabled: boolean;
  };
}

export interface LinkedIdentity {
  id: string;
  provider: "email" | "google" | "github";
  provider_email: string | null;
  email_verified: boolean;
  created_at: string;
}

export interface UserProfile {
  id: string;
  email: string;
  name: string | null;
  role: "customer" | "admin";
  email_verified: number | boolean;
  auth_provider?: string;
  has_password?: boolean;
  fresh_idp_stepup_available?: boolean;
  stepup_verified?: boolean;
  created_at?: string;
  last_login_at?: string | null;
  identities?: LinkedIdentity[];
}

export interface NextAction {
  code: string;
  label: string;
  href: string;
}

export interface CampaignSummary {
  id: string;
  app_name: string;
  app_package: string;
  release_id: string | null;
  version_name: string | null;
  version_code: number | null;
  tier: PlanTier;
  service_days?: number;
  target_testers?: number;
  service_state: ServiceState;
  delivery_state?: string | null;
  status?: string | null;
  payment_state: PaymentState;
  setup_state: SetupState;
  human_testing_state: HumanTestingState;
  provenance: string | null;
  play_optin_url?: string | null;
  google_group?: string | null;
  next_action: NextAction;
  as_of: string;
  permissions: {
    can_edit_draft: boolean;
    can_change_plan: boolean;
    can_checkout: boolean;
    can_configure_setup: boolean;
    can_launch: boolean;
    can_report_google_decision: boolean;
    can_request_retest: boolean;
  };
  owner_email_masked?: string;
  created_at?: string;
  updated_at?: string;
}

export interface HumanTestingSummary {
  target_testers: number;
  assigned_count: number | null;
  confirmed_opt_in_count: number | null;
  active_participation_count: number | null;
  service_target_days: number;
  observed_days: number | null;
  google_reported_consecutive_days: number | null;
  google_status_source: string | null;
  as_of: string;
  evidence_count: number | null;
  gaps: string[];
  estimated_end_date: string | null;
  confidence: "observed" | "reported" | "insufficient" | "unknown";
  continuity_policy_note?: string;
  service_clock?: {
    service_window_id?: string | null;
    started_at: string | null;
    service_end_at: string | null;
    buffer_end_at: string | null;
    elapsed_days: number | null;
    clock_note: string;
  };
}

export interface QASummary {
  run_count: number | null;
  passed_count: number;
  failed_count: number;
  inconclusive_count: number;
  last_run_id: string | null;
  last_run_state: QaRunOutcome | "not_requested";
  measured_ram_mb: number | null;
  ram_status: MetricStatus;
  measured_jank_pct: number | null;
  jank_status: MetricStatus;
  observed_crashes: number | null;
  crash_status: MetricStatus;
  observed_anrs: number | null;
  anr_status: MetricStatus;
  measurement_coverage: string;
  observed_release_id: string | null;
  source: "automated_device_qa" | "none";
  as_of: string;
}

export interface Evidence {
  id: string;
  type: "human_enrollment" | "human_checkin" | "qa_run" | "setup_preflight" | "google_decision" | "legacy_checkin";
  provenance: string;
  observed_at: string;
  release_id: string | null;
  verification_state: EvidenceStatus | string;
  subject_alias: string | null;
  measurement: Record<string, unknown> | null;
  artifact_access: string | null;
  summary?: string;
}

export interface HumanTesterEnrollment {
  id: string;
  campaign_id: string;
  participant_ref: string;
  enrollment_status: "assigned" | "opted_in_reported" | "opted_in_verified" | "dropped" | "unknown";
  provenance: "human_attested" | "play_console_export" | "legacy_unverified";
  consent_recorded_at: string | null;
  evidence_ref: string | null;
  feedback_summary: string | null;
  recorded_at: string;
}

export interface TesterFeedbackItem {
  id: string;
  campaign_id: string;
  release_id: string | null;
  version_label: string | null;
  participant_alias: string;
  severity: "info" | "minor" | "major" | "blocker";
  category: "usability" | "bug" | "performance" | "crash" | "general";
  body: string;
  provenance: "human_attested" | "play_console_export" | "ops_verified";
  status: "open" | "acknowledged" | "resolved" | "redacted";
  customer_note: string | null;
  attachment_ref: string | null;
  observed_at: string;
  created_at: string;
}

export interface GoogleDecisionRecord {
  id: string;
  campaign_id: string;
  decision_state: GoogleOutcomeState;
  google_reported_consecutive_days: number | null;
  source: "customer_reported" | "admin_reviewed" | "play_console_screenshot_attested";
  notes: string | null;
  evidence_ref: string | null;
  reported_by_role: "customer" | "admin";
  recorded_at: string;
}

export interface Order {
  id: string;
  campaign_id: string | null;
  app_name?: string;
  app_package?: string;
  tier: PlanTier;
  amount_minor: number;
  currency: string;
  environment: "test" | "live";
  provider: string;
  provider_state: string;
  entitlement_state: string;
  fulfillment_state?: string | null;
  reconciliation_state: "matched" | "pending" | "review_required" | "mismatch" | "refunded" | "disputed";
  review_reason: string | null;
  dodo_session_id?: string | null;
  dodo_payment_id?: string | null;
  order_flow?: "legacy_campaign" | "purchase_first_v1";
  is_promo?: boolean;
  service_entitlement_id?: string | null;
  service_entitlement_state?: string | null;
  binding_state?: "unbound" | "bound" | "none";
  binding_id?: string | null;
  hold_state?: string;
  hold_reason?: string | null;
  settlement_receipt_id?: string | null;
  refund_request_id?: string | null;
  refund_request_status?: string | null;
  order_age_seconds?: number | null;
  created_at: string;
  paid_at: string | null;
}

export interface SupportMessage {
  id: string;
  ticket_id: string;
  author_role: "customer" | "admin" | "system";
  author_alias: string;
  visibility: "customer_visible" | "internal_only";
  body: string;
  created_at: string;
}

export interface SupportTicket {
  id: string;
  user_id?: string;
  campaign_id: string | null;
  order_id?: string | null;
  app_name?: string | null;
  category: "setup" | "testing" | "billing" | "retest" | "technical" | "other";
  priority: "low" | "normal" | "high" | "urgent";
  subject: string;
  state: SupportTicketState;
  created_at: string;
  updated_at: string;
  messages: SupportMessage[];
}

export interface RetestRefundRequest {
  id: string;
  campaign_id: string;
  order_id: string | null;
  app_name?: string;
  app_package?: string;
  request_type: "retest" | "refund";
  state: RetestRefundState;
  reason: string;
  google_rejection_reason: string | null;
  policy_version: string;
  eligibility_note: string | null;
  decision_reason: string | null;
  provider_refund_status: string | null;
  created_at: string;
  updated_at: string;
}

export interface AppReleaseItem {
  id: string;
  campaign_id: string;
  app_package: string;
  version_name: string;
  version_code: number;
  source_origin: string;
  created_at: string;
}

export interface QaJobItem {
  id: string;
  campaign_id: string;
  release_id: string | null;
  app_package: string;
  operation_type: string;
  status: string;
  assigned_device_id: string | null;
  attempt_no: number;
  max_attempts: number;
  leased_until: string | null;
  next_retry_at: string | null;
  last_error_code: string | null;
  last_error_message: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export interface QaRunItem {
  id: string;
  job_id: string;
  attempt_no: number;
  campaign_id: string;
  release_id: string | null;
  device_id: string;
  observed_package: string | null;
  observed_version_code: number | null;
  observed_version_name: string | null;
  outcome: QaRunOutcome;
  evidence_status: EvidenceStatus;
  rejection_reason: string | null;
  ram_pss_mb: number | null;
  ram_status: MetricStatus;
  jank_pct: number | null;
  jank_status: MetricStatus;
  crash_count: number | null;
  crash_status: MetricStatus;
  anr_count: number | null;
  anr_status: MetricStatus;
  manifest_sha256: string | null;
  started_at: string;
  completed_at: string | null;
}

export interface ApiKeyItem {
  id: string;
  label: string;
  key_prefix: string;
  scopes: string[];
  campaign_id: string | null;
  expires_at: string | null;
  revoked_at: string | null;
  last_used_at: string | null;
  created_at: string;
}

export interface RegisteredDevice {
  device_id: string;
  label: string | null;
  status: "active" | "revoked" | "offline" | "maintenance";
  observed_model: string | null;
  observed_android_ver: string | null;
  owner_approved: number | boolean;
  last_heartbeat_at: string | null;
  heartbeat_freshness?: "fresh" | "stale" | "offline" | "unknown";
  current_job_id?: string | null;
  created_at: string;
}

export interface AuditLogItem {
  id: string;
  created_at: string;
  user_id?: string | null;
  actor_type: string;
  event_type: string;
  target_id: string | null;
  outcome: string | null;
  request_id: string | null;
  metadata_json: string | null;
}

export interface LegacyQuarantineItem {
  id: number;
  source_table: string;
  source_pk: string;
  anomaly_code: string;
  snapshot_redacted_json: string;
  quarantined_at: string;
}

export interface CampaignDetailResponse {
  ok: true;
  campaign: CampaignSummary;
  human_testing: HumanTestingSummary;
  qa_summary: QASummary;
  entitlement: {
    source_type: "dodo_paid" | "admin_waiver";
    status: string;
    plan_tier: PlanTier;
    testers_target: number | null;
    duration_days: number | null;
    order_id: string | null;
    reason: string | null;
  } | null;
  setup: {
    google_group: string;
    play_optin_url: string | null;
    group_saved_attested: boolean;
    countries_saved_attested: boolean;
    target_countries?: string[];
    preflight_http_status: number | null;
    preflight_checked_at: string | null;
    preflight_note: string | null;
    admin_review_state: "pending" | "accepted" | "changes_requested";
    admin_review_note: string | null;
  };
  releases: AppReleaseItem[];
  human_enrollments: HumanTesterEnrollment[];
  qa_runs: QaRunItem[];
  qa_jobs: QaJobItem[];
  feedback: TesterFeedbackItem[];
  evidence_rows: Evidence[];
  day_calendar: Array<{
    day_index: number;
    date_utc: string;
    state: "observed" | "partial" | "missed" | "unknown" | "pending";
    human_checkins_count: number | null;
    qa_runs_count: number | null;
    source: string;
  }>;
  google_decisions: GoogleDecisionRecord[];
  latest_google_decision: GoogleDecisionRecord | null;
  retest_requests: RetestRefundRequest[];
  orders: Order[];
  legacy_records: Array<{
    date_str: string;
    day_number: number;
    original_status: string;
    provenance: string;
  }>;
  honest_report_draft: {
    observed_window: string;
    releases_covered: string[];
    human_summary_line: string;
    qa_summary_line: string;
    limitations: string[];
    missing_evidence: string[];
    disclaimer: string;
    draft_answers: Array<{
      question: string;
      evidence_backed_draft: string;
      evidence_sufficient: boolean;
    }>;
  };
  as_of: string;
}

export interface CustomerDashboardResponse {
  ok: true;
  user: UserProfile;
  campaigns: CampaignSummary[];
  orders: Order[];
  api_keys: ApiKeyItem[];
  default_google_group: string;
  pagination: { limit: number; offset: number; total: number | null };
  as_of: string;
}

export interface AlertItem {
  id: string;
  severity: "info" | "warning" | "critical";
  category: "stale_lease" | "device_offline" | "payment_discrepancy" | "setup_blocker" | "dead_letter_job" | "evidence_gap" | "manual";
  title: string;
  detail: string;
  related_entity_type: "campaign" | "order" | "device" | "job" | "support" | "system";
  related_entity_id: string | null;
  href: string;
  state: "open" | "acknowledged" | "resolved";
  acknowledged_by: string | null;
  resolution_reason: string | null;
  created_at: string;
  updated_at: string;
}

export interface TesterRegistryProfile {
  id: string;
  participant_ref: string;
  display_alias: string;
  consent_status: "consented" | "pending" | "withdrawn";
  consent_recorded_at: string | null;
  availability_status: "available" | "at_capacity" | "paused" | "inactive";
  active_assignments_count: number;
  max_concurrent_assignments: number;
  android_version_observed: string | null;
  device_class_label: string | null;
  regions?: string[];
  created_at: string;
}

export interface CostRecord {
  id: string;
  category: "tester_incentives" | "device_hardware" | "cloud_infra" | "payment_fees" | "tooling" | "other";
  description: string;
  amount_minor: number;
  currency: string;
  incurred_date: string;
  source: "manual_authorized" | "accounting_import";
  recorded_by: string;
  created_at: string;
}

export interface AdminAnalyticsResponse {
  ok: true;
  date_range: { from: string; to: string; days: number };
  feature_gate: {
    analytics_available: boolean;
    external_cost_feed_configured: boolean;
    note: string;
  };
  kpis: {
    paid_orders_count: number;
    verified_revenue_by_currency: Array<{ currency: string; amount_minor: number }>;
    waived_campaigns_count: number;
    active_campaigns_count: number;
    completed_campaigns_count: number;
    completion_rate_pct: number | null;
    completion_denominator: number;
    known_google_decisions_count: number;
    unknown_google_decisions_count: number;
    approved_google_decisions_count: number;
    approval_rate_pct: number | null;
    retest_requests_count: number;
    refunded_orders_count: number;
    repeat_buyers_count: number;
    repeat_buyer_rate_pct: number | null;
    approved_devices_count: number;
    consented_available_testers_count: number;
  };
  daily_series: Array<{
    date_utc: string;
    paid_orders: number;
    revenue_usd_minor: number;
    campaigns_created: number;
    qa_runs_verified: number;
  }>;
  as_of: string;
}

export interface AdminOverviewResponse {
  ok: true;
  admin_user: UserProfile;
  stepup_verified: boolean;
  metrics: {
    verified_revenue_cents: number;
    currency: string;
    paid_orders_count: number;
    active_campaigns_count: number;
    total_users_count: number;
    approved_devices_count: number;
    review_required_orders_count: number;
    dead_letter_jobs_count: number;
    open_support_tickets_count?: number;
    pending_setup_reviews_count?: number;
    pending_retest_refunds_count?: number;
  };
  secret_status: {
    dodo_api_key_configured: boolean;
    dodo_webhook_secret_configured: boolean;
    worker_device_keys_configured: boolean;
    google_oauth_configured: boolean;
    github_oauth_configured: boolean;
    cf_access_configured: boolean;
  };
  campaigns: Array<Record<string, unknown>>;
  registered_devices: RegisteredDevice[];
  qa_jobs: QaJobItem[];
  qa_runs: QaRunItem[];
  discrepancy_report: {
    paid_total_cents: number;
    currency: string;
    review_required_count: number;
    unmatched_events_count: number;
    refunded_count: number;
    disputed_count: number;
    anomalies: Array<{ code: string; order_id?: string; event_id?: string; reason: string }>;
  };
  orders: Array<Record<string, unknown>>;
  users: Array<{
    id: string;
    email: string;
    name: string | null;
    auth_provider: string;
    email_verified: number;
    role: "customer" | "admin";
    created_at: string;
    last_login_at: string | null;
  }>;
  audit_logs: AuditLogItem[];
  legacy_quarantine: LegacyQuarantineItem[];
  settings: {
    dodo_mode?: string;
    dodo_product_basic?: string;
    dodo_product_standard?: string;
    dodo_product_premium?: string;
    default_google_group?: string;
    sales_capacity_enabled?: string;
    sales_recruitment_mode?: string;
    capacity_policy_approved?: string | boolean;
    managed_backlog_max?: string | number;
    policy_terms_version?: string;
    policy_privacy_version?: string;
    policy_refund_version?: string;
  };
  webhook_endpoint: string;
  pagination: { limit: number; offset: number };
}

export interface V12cConfig {
  qa_max_identities_limit: number;
  qa_v12c_engine_enabled: boolean;
  hard_max_limit: number;
  min_limit: number;
}

export interface V12cQueueSummary {
  queued_count: number;
  paused_count: number;
  active_leased_count: number;
  completed_count: number;
  partial_count: number;
  blocked_count: number;
  failed_count: number;
  dead_letter_count: number;
  cancelled_count: number;
}

export interface V12cDeviceHealth {
  connection_state: string;
  battery_pct: number | null;
  thermal_c: number | null;
  free_storage_mb: number | null;
  connectivity: string | null;
  unsafe_halt_reason: string | null;
  observed_at: string | null;
}

export interface V12cIdentityCounts {
  requested: number;
  eligible?: number;
  excluded: number;
  attempted?: number;
  verified?: number;
  completed: number;
  anonymous_smoke?: number;
  skipped: number;
  failed: number;
  blocked: number;
  cancelled: number;
  planned?: number;
}

export interface V12cDeviceOverviewItem {
  device_id: string;
  label: string | null;
  status: string;
  owner_approved: boolean;
  observed_model: string | null;
  observed_android_ver: string | null;
  last_heartbeat_at: string | null;
  capabilities: Record<string, unknown>;
  health: V12cDeviceHealth;
  identity_inventory: {
    enabled: number;
    disabled: number;
    revoked: number;
  };
  current_job: {
    job_id: string;
    app_package: string;
    status: string;
    attempt_no: number;
    fencing_token: number;
    identity_counts: V12cIdentityCounts;
  } | null;
}

export interface V12cApprovedIdentity {
  id: string;
  device_id: string;
  opaque_id: string;
  display_label: string;
  status: "enabled" | "disabled" | "revoked";
  created_at: string;
  updated_at: string;
}

export interface V12cQaJob {
  id: string;
  job_id: string;
  campaign_id: string;
  release_id: string | null;
  app_package: string;
  operation_type: string;
  status: string;
  aggregate_outcome: "complete" | "partial" | "failed" | "blocked" | "cancelled" | null;
  assigned_device_id: string | null;
  attempt_no: number;
  max_attempts: number;
  fencing_token: number;
  selection_mode: "explicit_list" | "all_approved" | "single_identity" | "legacy_compat" | null;
  requested_identities: string[];
  max_identities_limit: number;
  excluded_identities_count: number;
  test_suite_version: string;
  deadline_at: string | null;
  paused_at: string | null;
  paused_reason: string | null;
  allow_anonymous_smoke: boolean;
  identity_counts: V12cIdentityCounts;
  last_error_code: string | null;
  last_error_message: string | null;
  leased_until: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  qa_category: string;
  counts_toward_human_testers: false;
  counts_toward_google_play_eligibility: false;
}

export interface V12cAttemptIdentity {
  id: string;
  job_id: string;
  attempt_no: number;
  opaque_id: string;
  sequence_no: number;
  lifecycle_state: string;
  session_verified: boolean;
  anonymous_smoke: boolean;
  block_or_fail_reason: string | null;
  started_at: string | null;
  completed_at: string | null;
  checkpoint_at: string | null;
}

export interface V12cCaseResult {
  id: string;
  attempt_identity_id: string;
  opaque_id: string;
  job_id: string;
  attempt_no: number;
  case_id: string;
  severity: string;
  outcome: string;
  expected_summary: string | null;
  actual_summary: string | null;
  duration_ms: number | null;
  metrics: Record<string, unknown> | null;
  evidence_artifact_id: string | null;
  created_at: string;
}

export interface V12cEvidenceArtifact {
  id: string;
  run_id: string;
  job_id: string;
  campaign_id: string;
  kind: string;
  storage_ref: string;
  sha256: string;
  expected_sha256: string | null;
  byte_size: number | null;
  redacted: boolean;
  artifact_status: string;
  case_id: string | null;
  opaque_id: string | null;
  retention_days: number | null;
  source: string | null;
  run_outcome: string | null;
  evidence_status: string | null;
  rejection_reason: string | null;
  created_at: string;
}

export interface V12dLaneSummary {
  queued: number;
  active: number;
  completed: number;
  weight_pct: number;
  target_accounts: number;
  label: string;
}

export interface V12dHotCachePackage {
  id: string;
  device_id: string;
  app_package: string;
  version_code: number | null;
  apk_sha256: string | null;
  installed_by_daemon: boolean;
  lifecycle_policy: string;
  status: string;
  hit_count: number;
  installed_at: string;
  last_used_at: string;
  evicted_at: string | null;
}

export interface V12dAccountPoolSummary {
  total: number;
  available: number;
  leased: number;
  cooldown: number;
  quarantined: number;
  revoked: number;
  active_leases: number;
  valid_rotation_counts: number[];
  vault_encryption: string;
  zero_plaintext_d1: boolean;
}

export interface V12dR2OffloadMetrics {
  bucket_mode: string;
  r2_binding_configured: boolean;
  r2_artifact_count: number;
  r2_artifact_bytes: number;
  local_ref_artifact_count: number;
  r2_verified_apk_releases: number;
  evidence_prefix: string;
}

export interface V12dEngineTelemetry {
  engine_version: string;
  target_device: string;
  three_lane_queues: {
    L0_express: V12dLaneSummary;
    L1_standard: V12dLaneSummary;
    L2_deep: V12dLaneSummary;
  };
  ram_budget: {
    device_profile: string;
    total_ram_mb: number;
    min_mem_available_mb: number;
    target_mem_available_mb: number;
    max_aut_standard_pss_mb: number;
    max_aut_large_heap_pss_mb: number;
    max_system_server_pss_mb: number;
    max_slab_unreclaim_mb: number;
    max_cached_processes: number;
    max_phantom_processes: number;
    session_leak_delta_warn_mb: number;
  };
  hot_cache: {
    active_cached_count: number;
    max_hot_cache_apps: number;
    min_free_data_storage_mb: number;
    total_cache_hits: number;
    protected_resident_packages: string[];
    packages: V12dHotCachePackage[];
  };
  rotation_profiles: {
    valid_counts: number[];
    default_standard_patrol: number;
  };
  account_pool: V12dAccountPoolSummary;
  r2_offload: V12dR2OffloadMetrics;
  capacity_estimate: {
    duty_cycle_pct: number;
    daily_standard_range: string;
    daily_standard_min: number;
    daily_standard_max: number;
    daily_deep_20acct_range: string;
    daily_hybrid_mix_estimate: number;
  };
  counts_toward_human_testers: false;
}

export interface AdminV12cHardwareOverviewResponse {
  ok: true;
  config: V12cConfig;
  queue_summary: V12cQueueSummary;
  devices: V12cDeviceOverviewItem[];
  approved_identities: V12cApprovedIdentity[];
  jobs: V12cQaJob[];
  attempt_identities: V12cAttemptIdentity[];
  case_results: V12cCaseResult[];
  evidence_artifacts: V12cEvidenceArtifact[];
  v12d_engine?: V12dEngineTelemetry;
  qa_category: string;
  counts_toward_human_testers: false;
}

export interface PromoPreviewResponse {
  ok: true;
  valid: true;
  promo_code_id: string;
  code_hint: string;
  plan_tier: PlanTier;
  currency: string;
  original_amount_cents: number;
  discount_pct: number;
  discount_cents: number;
  final_amount_cents: number;
  grants_instant_activation: boolean;
  remaining_redemptions: number;
  expires_at: string | null;
}

export interface PromoRedeemResponse {
  ok: true;
  idempotent_replay: boolean;
  redemption_id: string;
  promo_code_id: string;
  code_hint: string | null;
  order_id: string;
  campaign_id: string;
  plan_tier: PlanTier;
  plan_snapshot_id?: string | null;
  original_amount_cents: number;
  discount_pct: number;
  discount_cents: number;
  final_amount_cents: number;
  currency: string;
  entitlement_source: string;
  campaign_status: string;
  capacity_status?: string;
  redeemed_at?: string;
  next_url: string;
}

export interface AdminPromoItem {
  id: string;
  code_hint: string;
  discount_pct: number;
  allowed_tiers: PlanTier[];
  max_redemptions: number;
  redeemed_count: number;
  remaining_redemptions: number;
  status: "active" | "paused" | "revoked" | "exhausted";
  expires_at: string | null;
  note: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface AdminPromoRedemptionItem {
  id: string;
  promo_code_id: string;
  code_hint: string;
  user_id: string;
  user_email_masked: string;
  campaign_id: string;
  app_name: string | null;
  app_package: string | null;
  order_id: string;
  plan_tier: PlanTier;
  original_amount_cents: number;
  discount_pct: number;
  discount_cents: number;
  final_amount_cents: number;
  redeemed_at: string;
}

export interface AdminPromosListResponse {
  ok: true;
  promos: AdminPromoItem[];
  recent_redemptions: AdminPromoRedemptionItem[];
  summary: {
    total_codes: number;
    active_count: number;
    exhausted_count: number;
    total_redemptions: number;
  };
  as_of: string;
}

export interface AdminPromoCreateResponse {
  ok: true;
  promo: AdminPromoItem;
  issued_code: string;
}

// ============================================================================
// V12.2 Commerce-First Purchase, Entitlement & Overview DTOs
// ============================================================================

export interface PlanQuoteV122 {
  quote_id: string;
  tier: PlanTier;
  name: string;
  amount_cents: number;
  price_usd: number;
  currency: string;
  quantity: 1;
  target_testers: number;
  service_days: number;
  buffer_days: number;
  snapshot_version: string;
  expires_at: string;
  terms_version: string;
  available: boolean;
  availability_mode: string;
  capacity_status: string;
  block_reason: string | null;
  verified_supply?: number | null;
  customer_disclosure: string;
}

export interface CustomerPlansResponseV122 {
  ok: true;
  plans: PlanQuoteV122[];
  availability_mode: string;
  sales_enabled: boolean;
  purchase_first_enabled: boolean;
  capacity_policy_approved: boolean;
  environment: "test" | "live";
  terms_version: string;
  catalog_version: string;
  as_of: string;
}

export interface PurchaseIntentV122 {
  id: string;
  status: "open" | "consuming" | "consumed" | "expired" | "cancelled";
  order_id: string | null;
  revision: number;
  expires_at: string;
  stale: boolean;
  stale_reason?: string | null;
  quote: PlanQuoteV122;
  current_quote?: PlanQuoteV122;
  allowed_actions: string[];
}

export interface OrderPlanSnapshotDto {
  id: string | null;
  tier: PlanTier;
  name: string;
  amount_cents: number;
  currency: string;
  target_testers: number;
  service_days: number;
  buffer_days: number;
  terms_version: string;
}

export interface OrderSummaryV122 {
  id: string;
  source: string;
  flow: "legacy_campaign" | "purchase_first_v1";
  environment: "test" | "live";
  purchase_intent_id: string | null;
  plan_snapshot: OrderPlanSnapshotDto;
  amount_cents: number;
  discount_cents: number;
  currency: string;
  payment_state: string;
  fulfillment_state: string;
  refund_state: string;
  entitlement_id: string | null;
  entitlement_state: string | null;
  app: { id: string | null; campaign_id: string; name: string | null; package_id: string | null } | null;
  campaign_id: string | null;
  checkout_url: string | null;
  display_state: string;
  display_label: string;
  allowed_actions: string[];
  support_ref: string;
  review_reason: string | null;
  created_at: string;
  verified_at: string | null;
}

export interface EntitlementSummaryV122 {
  id: string;
  order_id: string;
  source_type: "dodo_paid" | "promo_100" | "legacy_backfill";
  plan_snapshot: OrderPlanSnapshotDto;
  state: "available" | "bound" | "in_service" | "completed" | "revoked" | "expired";
  hold_state: "none" | "refund_pending" | "disputed" | "review_required";
  hold_reason: string | null;
  bound_campaign_id: string | null;
  bound_app_name: string | null;
  bound_app_package: string | null;
  valid_until: string | null;
  revision: number;
  can_bind: boolean;
  allowed_actions: string[];
  granted_at: string;
  updated_at: string;
}

export interface OrderRefundRequestDto {
  id: string;
  order_id: string;
  entitlement_id: string | null;
  campaign_id: string | null;
  status: string;
  requested_amount_cents: number | null;
  approved_amount_cents: number | null;
  currency: string;
  policy_version: string;
  reason: string;
  decision_reason: string | null;
  decided_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface OverviewActionItemV122 {
  key: string;
  priority: number;
  kind: string;
  entity_id: string | null;
  title: string;
  description: string;
  action: { label: string; href: string };
}

export interface OverviewAppSummaryV122 {
  id: string;
  campaign_id: string;
  name: string;
  package_id: string;
  plan_snapshot: {
    tier: PlanTier;
    name: string;
    service_days: number;
    buffer_days: number;
    target_testers: number;
  };
  service_state: ServiceState;
  payment_state: PaymentState;
  setup_state: SetupState;
  delivery_state: string;
  service_clock: { elapsed_days: number | null; target_days: number; started_at: string } | null;
  google_outcome: { state: string; consecutive_days: number | null } | null;
  next_action: NextAction;
  updated_at: string;
}

export interface CustomerOverviewResponseV122 {
  ok: true;
  counts: {
    active_apps: number | null;
    action_required: number | null;
    available_plans: number | null;
  };
  primary_action: OverviewActionItemV122;
  actionable_items: OverviewActionItemV122[];
  available_entitlements: EntitlementSummaryV122[];
  pending_orders: OrderSummaryV122[];
  recent_apps: OverviewAppSummaryV122[];
  total_apps: number;
  as_of: string;
}

export interface AdminOrdersBacklogSummary {
  cash_paid_orders: number;
  cash_paid_minor: number;
  promo_zero_orders: number;
  unbound_available_liabilities: number;
  bound_orders: number;
  held_or_disputed_orders: number;
  verified_without_grant_count: number;
  review_required_orders: number;
}

export interface AgentPairApproveResponse {
  ok: true;
  status: "approved" | "denied";
  pairing_id: string;
  user_code: string;
  client_name: string;
  api_key_id?: string;
  key_prefix?: string;
  scopes?: string[];
  campaign_id?: string | null;
  expires_at?: string | null;
}

export interface QaHookSnippetItem {
  framework: "kotlin_compose" | "android_views" | "flutter" | "react_native";
  app_package: string;
  intent_extra_key: string;
  semantic_tag_prefix: string;
  adb_verify_command: string;
  file_hint: string;
  code: string;
}

export interface IdeBundleResponse {
  ok: true;
  campaign_id: string | null;
  app_package: string;
  app_name: string;
  version_code: number;
  version_name: string;
  mcp_endpoint: string;
  pairing_start_endpoint: string;
  gradle_tasks: string[];
  gradle_kts: string;
  android_studio_run_config_xml: string;
  mcp_json: string;
  agent_guide_md: string;
  selected_qa_hook: QaHookSnippetItem;
  qa_hook_snippets: Record<"kotlin_compose" | "android_views" | "flutter" | "react_native", QaHookSnippetItem>;
  files: Record<string, string>;
  counts_toward_human_testers: false;
}

export interface ProductionAccessSection {
  key:
    | "recruitment_and_tester_profile"
    | "engagement_and_testing_methodology"
    | "feedback_collected_and_iterations_shipped"
    | "production_readiness_and_hardware_stability";
  question_title: string;
  answer_text: string;
  word_count: number;
  char_count: number;
  facts_used: Record<string, unknown>;
}

export interface ProductionAccessAnswersResponse {
  ok: true;
  campaign_id: string;
  app_package: string;
  app_name: string;
  plan_tier: PlanTier;
  generated_at: string;
  provenance: {
    source: string;
    counts_toward_human_testers: false;
    automated_runs_count_as_human_testers: false;
    production_approval_guaranteed: false;
    truthfulness_invariant: string;
  };
  human_testers_summary: {
    opted_in_count: number;
    active_verified_count: number;
    completed_14d_count: number;
    target_testers: number;
    service_window_status: string | null;
    elapsed_service_days: number;
    target_service_days: number;
  };
  p780_hardware_summary: {
    qa_category: string;
    counts_toward_human_testers: false;
    counts_toward_google_play_eligibility: false;
    total_jobs: number;
    verified_runs: number;
    passed_runs: number;
    failed_runs: number;
    total_measured_crashes: number | null;
    total_measured_anrs: number | null;
    avg_ram_pss_mb: number | null;
    avg_jank_pct: number | null;
    avg_cold_start_ms: number | null;
    observed_device_models: string[];
  };
  releases_count: number;
  feedback_count: number;
  resolved_feedback_count: number;
  missing_evidence_warnings: string[];
  answers: {
    recruitment_and_tester_profile: string;
    engagement_and_testing_methodology: string;
    feedback_collected_and_iterations_shipped: string;
    production_readiness_and_hardware_stability: string;
  };
  sections: ProductionAccessSection[];
}

export interface CampaignArtifactItem {
  id: string;
  run_id: string;
  job_id: string;
  attempt_no: number;
  observed_version_code: number | null;
  observed_version_name: string | null;
  kind: string;
  case_id: string | null;
  opaque_id: string | null;
  sha256: string;
  byte_size: number;
  redacted: boolean;
  artifact_status: string;
  source: string;
  storage_backend: string;
  r2_object_key: string | null;
  content_type: string;
  raw_path: string | null;
  raw_url: string | null;
  download_url: string | null;
  created_at: string;
}

export interface CampaignArtifactsResponse {
  ok: true;
  campaign_id: string;
  app_package: string;
  total: number;
  screenshots_count: number;
  artifacts: CampaignArtifactItem[];
  qa_category: string;
  counts_toward_human_testers: false;
  counts_toward_google_play_eligibility: false;
}

export interface CustomerWebhookItem {
  id: string;
  campaign_id: string | null;
  label: string;
  target_url: string;
  events: string[];
  secret_prefix: string;
  status: "active" | "paused" | "disabled";
  consecutive_failures: number;
  last_delivered_at: string | null;
  last_status_code: number | null;
  created_at: string;
  updated_at: string;
}

export interface CustomerWebhooksListResponse {
  ok: true;
  supported_events: string[];
  webhooks: CustomerWebhookItem[];
}

export interface CustomerWebhookCreateResponse {
  ok: true;
  webhook: CustomerWebhookItem;
  signing_secret: string;
  signature_header: string;
  signature_format: string;
  one_time_notice: string;
}
