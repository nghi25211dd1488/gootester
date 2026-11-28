/**
 * Standalone TypeScript contracts for the GOOtester Developer Console.
 * Zero external or legacy imports.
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
export type MetricStatus = "measured" | "not_measured" | "parse_error" | "timeout" | "unsupported";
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

export class ConsoleApiError extends Error {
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
    this.name = "ConsoleApiError";
    this.status = params.status;
    this.code = params.code;
    this.requestId = params.requestId;
    this.fieldErrors = params.fieldErrors;
    this.retryAfterSec = params.retryAfterSec;
  }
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
  created_at?: string;
  last_login_at?: string | null;
  identities?: LinkedIdentity[];
}

export interface NextAction {
  code: string;
  label: string;
  href: string;
}

export interface PlanQuote {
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

export interface CustomerPlansResponse {
  ok: true;
  plans: PlanQuote[];
  availability_mode: string;
  sales_enabled: boolean;
  purchase_first_enabled: boolean;
  capacity_policy_approved: boolean;
  environment: "test" | "live";
  terms_version: string;
  catalog_version: string;
  as_of: string;
}

export interface PurchaseIntent {
  id: string;
  status: "open" | "consuming" | "consumed" | "expired" | "cancelled";
  order_id: string | null;
  revision: number;
  expires_at: string;
  stale: boolean;
  stale_reason?: string | null;
  quote: PlanQuote;
  current_quote?: PlanQuote;
  allowed_actions: string[];
}

export interface OrderPlanSnapshot {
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

export interface OrderSummary {
  id: string;
  source: string;
  flow: "legacy_campaign" | "purchase_first_v1";
  environment: "test" | "live";
  purchase_intent_id: string | null;
  plan_snapshot: OrderPlanSnapshot;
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

export interface ReadyPlanCredit {
  id: string;
  order_id: string;
  source_type: "dodo_paid" | "promo_100" | "legacy_backfill";
  plan_snapshot: OrderPlanSnapshot;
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

export interface OrderRefundRequest {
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

export interface OverviewActionItem {
  key: string;
  priority: number;
  kind: string;
  entity_id: string | null;
  title: string;
  description: string;
  action: { label: string; href: string };
}

export interface OverviewAppQaSummary {
  verified_runs: number;
  measured_crashes: number;
  measured_anrs: number;
  last_qa_at: string | null;
}

export interface OverviewAppSummary {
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
  observed_days?: number | null;
  observed_opt_ins?: number | null;
  assigned_testers?: number | null;
  active_participation_count?: number | null;
  qa_summary?: OverviewAppQaSummary | null;
  service_clock: { elapsed_days: number | null; target_days: number; started_at: string } | null;
  google_outcome: { state: string; consecutive_days: number | null } | null;
  next_action: NextAction;
  updated_at: string;
}

export interface PortfolioSummary {
  total_verified_human_testers: number;
  wallet_balance_cents: number;
  wallet_currency: string;
  active_bundle_slots: number;
  active_bundles_count: number;
  total_qa_runs: number;
  total_measured_crashes: number;
  device_lab_online: boolean;
  device_last_heartbeat_at: string | null;
  automated_runs_count_as_human_testers: false;
}

export interface CustomerOverviewResponse {
  ok: true;
  counts: {
    active_apps: number | null;
    action_required: number | null;
    available_plans: number | null;
  };
  primary_action: OverviewActionItem;
  actionable_items: OverviewActionItem[];
  available_entitlements: ReadyPlanCredit[];
  pending_orders: OrderSummary[];
  recent_apps: OverviewAppSummary[];
  total_apps: number;
  portfolio_summary?: PortfolioSummary | null;
  as_of: string;
}

export interface ConsoleBootResponse {
  ok: true;
  authenticated: boolean;
  user: UserProfile | null;
  overview: CustomerOverviewResponse | null;
  default_google_group: string | null;
  plans: CustomerPlansResponse | null;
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

export interface HumanTesterEnrollment {
  id: string;
  campaign_id: string;
  participant_ref: string;
  enrollment_status: "assigned" | "opted_in_reported" | "opted_in_verified" | "dropped" | "unknown";
  consent_recorded_at: string | null;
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
  evidence_status: string;
  rejection_reason: string | null;
  ram_pss_mb: number | null;
  ram_status: MetricStatus;
  jank_pct: number | null;
  jank_status: MetricStatus;
  crash_count: number | null;
  crash_status: MetricStatus;
  anr_count: number | null;
  anr_status: MetricStatus;
  started_at: string;
  completed_at: string | null;
}

export interface ActivityEventRow {
  id: string;
  type: string;
  observed_at: string;
  release_id: string | null;
  verification_state: string;
  subject_alias: string | null;
  summary?: string;
}

export interface DayCalendarItem {
  day_index: number;
  date_utc: string;
  state: "observed" | "partial" | "missed" | "unknown" | "pending";
  human_checkins_count: number | null;
  qa_runs_count: number | null;
  source: string;
}

export interface CampaignDetailResponse {
  ok: true;
  campaign: CampaignSummary;
  human_testing: HumanTestingSummary;
  qa_summary: QASummary;
  entitlement: {
    source_type: string;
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
  feedback: TesterFeedbackItem[];
  evidence_rows: ActivityEventRow[];
  day_calendar: DayCalendarItem[];
  google_decisions: GoogleDecisionRecord[];
  latest_google_decision: GoogleDecisionRecord | null;
  retest_requests: RetestRefundRequest[];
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

export interface CampaignTesterBrief {
  app_pricing?: "free" | "paid_promo_codes" | "freemium_paywall";
  app_pricing_type?: "free" | "paid" | "freemium_paywall";
  login_method?: "none" | "email_password" | "google_signin" | "phone_sms_otp" | "magic_link" | "invite_code";
  login_type?: "none" | "email_password" | "google_signin" | "phone_otp" | "magic_link" | "invite_code" | "other";
  demo_instructions?: string;
  access_notes?: string | null;
  access_notes_preview?: string | null;
  promo_codes?: string | string[];
  promo_codes_count?: number;
  release_notes?: string;
  release_notes_for_testers?: string | null;
  testing_focus?: string;
  updated_at?: string | null;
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
  content_type: string;
  raw_path: string | null;
  created_at: string;
}

export interface CampaignArtifactsResponse {
  ok: true;
  campaign_id: string;
  app_package: string;
  total: number;
  screenshots_count: number;
  artifacts: CampaignArtifactItem[];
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
  github_actions_yml?: string;
  android_studio_run_config_xml: string;
  mcp_json: string;
  agent_guide_md: string;
  files: Record<string, string>;
}

export interface SetupChecklistStep {
  key: "plan" | "app" | "group" | "optin" | "review" | string;
  label: string;
  status: "done" | "active" | "pending" | "attention";
  detail: string;
}

export interface LiveAccountSlot {
  slot: number;
  opaque_id: string;
  label: string;
  status: "completed" | "running" | "queued" | "blocked" | "failed";
  verified: boolean;
  anonymous_smoke: boolean;
  started_at: string | null;
  completed_at: string | null;
  duration_ms: number | null;
}

export interface LiveScreenshotItem {
  id: string;
  case_id: string | null;
  opaque_id: string | null;
  created_at: string;
  byte_size: number | null;
  raw_url: string;
}

export interface CampaignLiveStatusResponse {
  ok: true;
  campaign_id: string;
  app_name: string;
  app_package: string;
  as_of: string;
  pipeline_stage:
    | "setup_required"
    | "reviewing_setup"
    | "queued_for_device"
    | "testing_live"
    | "daily_monitoring"
    | "ready_for_production"
    | "paused_or_hold";
  plan_rules: {
    tier: string;
    name: string;
    target_testers: number;
    service_days: number;
    buffer_days: number;
    total_window_days: number;
    available_device_identities: number;
    effective_account_cap: number;
    entitlement_active: boolean;
    auto_stop_enabled: boolean;
    window_completed: boolean;
    stop_reason: string | null;
  };
  setup_checklist: {
    all_complete: boolean;
    completed_count: number;
    total_count: number;
    steps: SetupChecklistStep[];
  };
  live_job: {
    id: string;
    status: string;
    aggregate_outcome: string | null;
    operation_type: string;
    login_recipe_mode: string | null;
    target_accounts: number;
    plan_limit: number;
    completed_accounts: number;
    verified_accounts: number;
    failed_accounts: number;
    blocked_accounts: number;
    anonymous_smoke: number;
    progress_pct: number;
    stopped_by_plan_limit: boolean;
    started_at: string | null;
    updated_at: string | null;
    completed_at: string | null;
    accounts: LiveAccountSlot[];
  } | null;
  health_summary: {
    total_runs: number;
    total_screenshots: number;
    crashes_detected: number;
    anrs_detected: number;
    latest_cold_start_ms: number | null;
    latest_memory_mb: number | null;
    device_online: boolean;
    device_last_heartbeat_at: string | null;
  };
  human_testing: {
    assigned_count: number;
    opted_in_count: number;
    target_testers: number;
    elapsed_days: number;
    target_days: number;
    buffer_days: number;
    clock_started: boolean;
  };
  latest_screenshots: LiveScreenshotItem[];
  manual_run: {
    allowed: boolean;
    reason: string | null;
    cooldown_remaining_sec: number;
  };
  recommended_poll_ms: number;
}

export interface CampaignQaRunTriggerResponse {
  ok: true;
  job: { id: string; status: string };
  selected_accounts_count?: number;
}

export interface ReadinessSignalItem {
  key:
    | "human_buffer"
    | "streak_continuity"
    | "build_iterations"
    | "feedback_loop"
    | "device_stability"
    | "setup_and_kit"
    | string;
  label: string;
  score: number;
  max_score: number;
  status: "pass" | "warning" | "blocker" | "info" | "not_measured";
  detail: string;
}

export interface StreakShieldSummary {
  status: "protected" | "standby_ready" | "attention";
  floor_testers: number;
  target_testers: number;
  active_testers: number;
  opted_in_testers: number;
  buffer_above_floor: number;
  dropped_count: number;
  auto_replaced_count: number;
  unreplaced_dropouts: number;
  standby_pool_available: number;
  last_replacement_at: string | null;
}

export interface IterationCoachSummary {
  releases_count: number;
  recommended_min_releases: number;
  latest_version_label: string | null;
  needs_iteration_update: boolean;
  advice: string;
}

export interface ReadinessNextAction {
  key: string;
  priority: "high" | "medium" | "low";
  title: string;
  detail: string;
  target_tab: "overview" | "setup" | "qa" | "production";
}

export interface CampaignReadinessResponse {
  ok: true;
  campaign_id: string;
  app_name: string;
  app_package: string;
  score: number; // 0..100
  band: "ready" | "on_track" | "needs_attention";
  signals: ReadinessSignalItem[];
  streak_shield: StreakShieldSummary;
  iteration_coach: IterationCoachSummary;
  next_actions: ReadinessNextAction[];
  provenance: {
    source: string;
    automated_runs_count_as_human_testers: false;
    production_approval_guaranteed: false;
    truthfulness_invariant: string;
  };
  as_of: string;
}

/* ==========================================================================
   Wave V16: Shareable Proof Links, Referrals & Credit Wallet, Multi-App Bundles
   ========================================================================== */

export interface CampaignShareLinkItem {
  id: string;
  campaign_id: string;
  public_slug: string;
  share_url: string;
  label: string | null;
  status: "active" | "revoked";
  include_screenshots: boolean;
  expires_at: string | null;
  view_count: number;
  last_viewed_at: string | null;
  created_at: string;
}

export interface CampaignShareLinksResponse {
  ok: true;
  campaign_id: string;
  active_link: CampaignShareLinkItem | null;
  links: CampaignShareLinkItem[];
}

export interface CampaignShareLinkCreateResponse {
  ok: true;
  link: CampaignShareLinkItem;
  share_url: string;
}

export interface PublicProofReleaseItem {
  version_name: string;
  version_code: number;
  created_at: string;
}

export interface PublicProofScreenshotItem {
  id: string;
  case_id: string | null;
  created_at: string;
  raw_url: string;
}

export interface PublicProofResponse {
  ok: true;
  token_label: string | null;
  expires_at: string | null;
  view_count: number;
  generated_at: string;
  app: {
    app_name: string;
    app_package: string;
    plan_tier: PlanTier;
    version_name: string | null;
    version_code: number | null;
    service_state: string;
  };
  readiness: {
    score: number;
    band: "ready" | "on_track" | "needs_attention";
    signals: ReadinessSignalItem[];
    streak_shield: StreakShieldSummary;
    iteration_coach: IterationCoachSummary;
  };
  human_testing: {
    target_testers: number;
    assigned_count: number;
    opted_in_count: number;
    elapsed_days: number;
    target_days: number;
    buffer_days: number;
  };
  qa_summary: {
    verified_runs: number;
    passed_runs: number;
    failed_runs: number;
    crashes_detected: number;
    anrs_detected: number;
    avg_ram_pss_mb: number | null;
    avg_jank_pct: number | null;
  };
  releases: PublicProofReleaseItem[];
  feedback_summary: {
    total: number;
    resolved: number;
    open: number;
  };
  screenshots: PublicProofScreenshotItem[];
  provenance: {
    source: string;
    automated_runs_count_as_human_testers: false;
    production_approval_guaranteed: false;
    pii_redacted: true;
  };
}

export interface WalletRedeemableTier {
  tier: PlanTier;
  name: string;
  amount_cents: number;
  affordable: boolean;
}

export interface WalletLedgerEntry {
  id: string;
  delta_cents: number;
  entry_type: string;
  note: string | null;
  created_at: string;
}

export interface ReferralsAndWalletResponse {
  ok: true;
  referral_code: string;
  share_url: string;
  reward_amount_cents: number;
  stats: {
    total_referrals: number;
    rewarded_referrals: number;
    pending_referrals: number;
  };
  referred_by_code: string | null;
  can_claim_referral: boolean;
  wallet: {
    balance_cents: number;
    total_earned_cents: number;
    total_spent_cents: number;
    currency: string;
    redeemable_tiers: WalletRedeemableTier[];
  };
  recent_entries: WalletLedgerEntry[];
}

export interface ReferralClaimResponse {
  ok: true;
  referral_code: string;
  bonus_cents: number;
  wallet_balance_cents: number;
  message: string;
}

export interface WalletRedeemPlanResponse {
  ok: true;
  order_id: string;
  entitlement_id: string;
  tier: PlanTier;
  spent_cents: number;
  remaining_balance_cents: number;
  next_url: string;
}

export interface BundleCatalogItem {
  bundle_code: string;
  pack_size: 3 | 5;
  plan_tier: PlanTier;
  name: string;
  unit_price_cents: number;
  total_amount_cents: number;
  bonus_pct: 15 | 20;
  wallet_bonus_cents: number;
  effective_per_app_cents: number;
  currency: string;
  highlight_badge: string | null;
}

export interface OwnedBundleItem {
  id: string;
  bundle_code: string;
  plan_tier: PlanTier;
  total_slots: number;
  remaining_slots: number;
  discount_pct: number;
  total_amount_cents: number;
  wallet_bonus_cents: number;
  currency: string;
  status: "pending_payment" | "active" | "exhausted" | "canceled" | "refunded";
  checkout_url: string | null;
  created_at: string;
  activated_at: string | null;
}

export interface BundlesResponse {
  ok: true;
  catalog: BundleCatalogItem[];
  owned_bundles: OwnedBundleItem[];
  wallet_balance_cents: number;
}

export interface BundleCheckoutResponse {
  ok: true;
  bundle_id: string;
  status: string;
  checkout_url: string | null;
  total_amount_cents: number;
  wallet_bonus_cents: number;
}

export interface BundleVerifyResponse {
  ok: true;
  verified: boolean;
  status: string;
  bundle: OwnedBundleItem;
  wallet_bonus_credited_cents: number;
  wallet_balance_cents: number;
}

export interface BundleClaimSlotResponse {
  ok: true;
  bundle_id: string;
  remaining_slots: number;
  order_id: string;
  entitlement_id: string;
  next_url: string;
}
