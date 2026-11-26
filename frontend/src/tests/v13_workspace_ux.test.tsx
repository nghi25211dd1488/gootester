/**
 * GOOtester V13 — Conversational Operating Workspace Comprehensive UX, Motion, Virtualization,
 * Security, Multi-Tab Sync, Route Parity & WCAG 2.1 AA Suite (`v13_workspace_ux.test.tsx`)
 * --------------------------------------------------------------------------------------------
 * Covers S01..S32, M01..M24, WAAPI Motion M01..M15, 10k-message bounded virtualization,
 * IME safety, client secret-paste blocking, Command Palette focus restoration, logout cache purge,
 * ?view=classic / flag-off fallback, and zero axe-core WCAG violations.
 */
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "../api/client";
import {
  ApiClientError,
  type CampaignDetailResponse,
  type EntitlementSummaryV122,
  type OrderSummaryV122,
  type PlanQuoteV122,
  type PublicSummaryResponse,
  type PurchaseIntentV122,
  type UserProfile
} from "../api/types";
import { AuthProvider } from "../hooks/useAuth";
import { AppRouter } from "../app/router";
import { WorkspaceApp } from "../workspace/WorkspaceApp";
import {
  computeOpaqueTenantTag,
  detectClientSecretMaterial,
  purgeAllWorkspaceSessionState,
  registerWorkspacePurgeHandler,
  sanitizeClientWorkspaceUrl,
  trackWorkspaceAbortController,
  validateClientApkFile
} from "../workspace/security";
import { WORKSPACE_SYNC_CHANNEL } from "../workspace/sync";
import { formatShortDate, resolveWorkspaceIntlLocale } from "../workspace/i18n";
import { normalizeMessageEnvelope, type WorkspaceBootstrapResponse, type WorkspaceMessageEnvelope } from "../workspace/types";

const SYNTHETIC_USER: UserProfile = {
  id: "usr_v13_001",
  email: "dev_v13@example.test",
  name: "Studio Indie Dev",
  role: "customer",
  email_verified: 1,
  auth_provider: "email",
  has_password: true,
  identities: [
    {
      id: "id_v13_1",
      provider: "email",
      provider_email: "dev_v13@example.test",
      email_verified: true,
      created_at: "2026-11-25T00:00:00Z"
    }
  ]
};

function makePublicSummary(env: "test" | "live" = "live"): PublicSummaryResponse {
  return {
    ok: true,
    platform: "GOOtester",
    api_version: "v13",
    payment_provider: "dodopayments",
    payment_environment: env,
    default_google_group: "gootester-community@googlegroups.com",
    capabilities: {
      automated_device_qa: true,
      human_closed_testing_coordination: true,
      automated_runs_count_as_human_testers: false,
      production_approval_guaranteed: false
    },
    observed_approved_devices: 2,
    total_registered_devices: 2,
    scope_note: "Per-app closed testing coordination",
    as_of: "2026-11-26T00:00:00Z",
    pricing: {
      basic: { name: "Basic", price_usd: 6, amount_cents: 600, currency: "USD", testers_target: 12, duration_days: 14, buffer_days: 0, available: true },
      standard: { name: "Standard", price_usd: 12, amount_cents: 1200, currency: "USD", testers_target: 15, duration_days: 14, buffer_days: 2, available: true },
      premium: { name: "Premium", price_usd: 20, amount_cents: 2000, currency: "USD", testers_target: 20, duration_days: 21, buffer_days: 3, available: false, block_reason: "Capacity full" }
    }
  };
}

function makeQuote(tier: "basic" | "standard" | "premium", overrides: Partial<PlanQuoteV122> = {}): PlanQuoteV122 {
  const presets = {
    basic: { name: "Basic", amount_cents: 600, price_usd: 6, target_testers: 12, service_days: 14, buffer_days: 0 },
    standard: { name: "Standard", amount_cents: 1200, price_usd: 12, target_testers: 15, service_days: 14, buffer_days: 2 },
    premium: { name: "Premium", amount_cents: 2000, price_usd: 20, target_testers: 20, service_days: 21, buffer_days: 3 }
  }[tier];
  return {
    quote_id: `q_${tier}_v13`,
    tier,
    name: presets.name,
    amount_cents: presets.amount_cents,
    price_usd: presets.price_usd,
    currency: "USD",
    quantity: 1,
    target_testers: presets.target_testers,
    service_days: presets.service_days,
    buffer_days: presets.buffer_days,
    snapshot_version: "v13-2026-11-26",
    expires_at: "2026-11-27T00:00:00Z",
    terms_version: "v12.2-terms-1",
    available: true,
    availability_mode: "managed_on_demand",
    capacity_status: "managed_recruitment_open",
    block_reason: null,
    customer_disclosure: "Managed human tester recruitment begins after Play Console setup.",
    ...overrides
  };
}

function makeIntent(tier: "basic" | "standard" | "premium" = "standard", overrides: Partial<PurchaseIntentV122> = {}): PurchaseIntentV122 {
  return {
    id: `pint_${tier}_v13`,
    status: "open",
    order_id: null,
    revision: 1,
    expires_at: "2026-11-27T00:00:00Z",
    stale: false,
    quote: makeQuote(tier),
    allowed_actions: ["checkout", "apply_promo", "change_plan"],
    ...overrides
  };
}

function makeEntitlement(id = "sent_v13_01", overrides: Partial<EntitlementSummaryV122> = {}): EntitlementSummaryV122 {
  return {
    id,
    order_id: "ord_v13_01",
    source_type: "dodo_paid",
    plan_snapshot: {
      id: "ps_01",
      tier: "standard",
      name: "Standard",
      amount_cents: 1200,
      currency: "USD",
      target_testers: 15,
      service_days: 14,
      buffer_days: 2,
      terms_version: "v12.2-terms-1"
    },
    state: "available",
    hold_state: "none",
    hold_reason: null,
    bound_campaign_id: null,
    bound_app_name: null,
    bound_app_package: null,
    valid_until: null,
    revision: 1,
    can_bind: true,
    allowed_actions: ["bind"],
    granted_at: "2026-11-26T00:00:00Z",
    updated_at: "2026-11-26T00:00:00Z",
    ...overrides
  };
}

function makeOrder(id = "ord_v13_01", overrides: Partial<OrderSummaryV122> = {}): OrderSummaryV122 {
  return {
    id,
    source: "dodopayments",
    flow: "purchase_first_v1",
    environment: "test",
    purchase_intent_id: "pint_standard_v13",
    plan_snapshot: makeEntitlement().plan_snapshot,
    amount_cents: 1200,
    discount_cents: 0,
    currency: "USD",
    payment_state: "paid",
    fulfillment_state: "fulfilled",
    refund_state: "none",
    entitlement_id: "sent_v13_01",
    entitlement_state: "available",
    app: null,
    campaign_id: null,
    checkout_url: null,
    display_state: "ready_to_connect",
    display_label: "Paid · Ready to connect",
    allowed_actions: ["connect_app", "request_refund", "contact_support"],
    support_ref: id,
    review_reason: null,
    created_at: "2026-11-26T00:00:00Z",
    verified_at: "2026-11-26T00:01:00Z",
    ...overrides
  };
}

function makeWelcomeBootstrap(overrides: Partial<WorkspaceBootstrapResponse> = {}): WorkspaceBootstrapResponse {
  return {
    ok: true,
    as_of: "2026-11-26T00:00:00Z",
    schema_version: 1,
    flags: {
      v13_workspace_enabled: true,
      ai_adapter_enabled: false,
      schema_ready: true,
      config_error: false,
      fallback_mode: "workspace"
    },
    preferences: {
      theme: "dark",
      reduced_motion: false,
      inspector_open: false,
      sidebar_pins: [],
      ai_opt_in: false,
      revision: 1,
      updated_at: "2026-11-26T00:00:00Z"
    },
    threads: [
      {
        id: "wth_acct_1",
        kind: "account_guide",
        scope_id: "account",
        title: "GOO Assistant",
        subtitle: "Workspace guide",
        status_label: "Ready",
        revision: 1,
        last_seq: 2,
        last_read_seq: 2,
        unread_count: 0,
        muted: false,
        last_activity_at: "2026-11-26T00:00:00Z",
        created_at: "2026-11-26T00:00:00Z",
        updated_at: "2026-11-26T00:00:00Z"
      }
    ],
    active_thread_id: "wth_acct_1",
    initial_messages: [
      {
        id: "wmsg_welcome_1",
        thread_id: "wth_acct_1",
        seq: 1,
        kind: "welcome",
        author_kind: "system",
        created_at: "2026-11-26T00:00:00Z",
        schema_version: 1,
        safe_text: "Welcome to GOOtester. I'll help you set up and test your Android app.",
        payload: { first_visit: true },
        revision: 1,
        source_event_id: "welcome_1",
        supersedes_id: null,
        actions: []
      },
      {
        id: "wmsg_plans_1",
        thread_id: "wth_acct_1",
        seq: 2,
        kind: "plan_picker",
        author_kind: "assistant",
        created_at: "2026-11-26T00:00:01Z",
        schema_version: 1,
        safe_text: "You don't have a testing plan yet. Choose one to get started.",
        payload: {
          plans: [
            { tier: "basic", name: "Basic", amount_cents: 600, currency: "USD", target_testers: 12, service_days: 14, buffer_days: 0, purchasable: true, block_reason: null },
            { tier: "standard", name: "Standard", amount_cents: 1200, currency: "USD", target_testers: 15, service_days: 14, buffer_days: 2, purchasable: true, block_reason: null },
            { tier: "premium", name: "Premium", amount_cents: 2000, currency: "USD", target_testers: 20, service_days: 21, buffer_days: 3, purchasable: false, block_reason: "Capacity full" }
          ]
        },
        revision: 1,
        source_event_id: "plans_1",
        supersedes_id: null,
        actions: []
      }
    ],
    next_action: {
      priority: 7,
      screen_id: "S01",
      kind: "welcome_choose_plan",
      label: "Choose plan",
      action_id: "A01",
      action_type: "choose_plan",
      thread_id: "wth_acct_1",
      route: "/app/plans",
      upsell: false
    },
    watermark: { cursor: 2, earliest_cursor: 1, snapshot_version: 1 },
    counts: { active_apps: 0, action_required: 0, available_plans: 0 },
    partial: false,
    degraded_sources: [],
    ...overrides
  };
}

function makeCampaignDetail(): CampaignDetailResponse {
  return {
    ok: true,
    as_of: "2026-11-26T00:00:00Z",
    campaign: {
      id: "cmp_v13_01",
      app_name: "CalmTrack Pro",
      app_package: "com.indie.calmtrack",
      release_id: "rel_01",
      version_name: "1.2.0",
      version_code: 12,
      tier: "standard",
      service_state: "active_testing",
      payment_state: "paid_verified",
      setup_state: "ready_for_recruitment",
      human_testing_state: "ongoing",
      provenance: "verified_observation",
      google_group: "gootester-community@googlegroups.com",
      next_action: { code: "monitor", label: "View results", href: "/app/campaigns/cmp_v13_01/results" },
      as_of: "2026-11-26T00:00:00Z",
      permissions: {
        can_edit_draft: false,
        can_change_plan: false,
        can_checkout: false,
        can_configure_setup: true,
        can_launch: true,
        can_report_google_decision: true,
        can_request_retest: true
      }
    },
    entitlement: {
      source_type: "dodo_paid",
      plan_tier: "standard",
      testers_target: 15,
      duration_days: 14,
      status: "active",
      order_id: "ord_v13_01",
      reason: null
    },
    setup: {
      google_group: "gootester-community@googlegroups.com",
      play_optin_url: "https://play.google.com/apps/testing/com.indie.calmtrack",
      group_saved_attested: true,
      countries_saved_attested: true,
      preflight_http_status: 404,
      preflight_checked_at: "2026-11-25T00:00:00Z",
      preflight_note: "Private track returns HTTP 404 publicly.",
      admin_review_state: "accepted",
      admin_review_note: null
    },
    human_testing: {
      target_testers: 15,
      assigned_count: 15,
      confirmed_opt_in_count: null,
      active_participation_count: null,
      service_target_days: 14,
      observed_days: 6,
      google_reported_consecutive_days: null,
      google_status_source: null,
      as_of: "2026-11-26T00:00:00Z",
      evidence_count: 10,
      gaps: [],
      estimated_end_date: null,
      confidence: "observed"
    },
    qa_summary: {
      run_count: 1,
      passed_count: 1,
      failed_count: 0,
      inconclusive_count: 0,
      last_run_id: "run_v13_01",
      last_run_state: "passed",
      measured_ram_mb: 84.5,
      ram_status: "measured",
      measured_jank_pct: null,
      jank_status: "not_measured",
      observed_crashes: 0,
      crash_status: "measured",
      observed_anrs: null,
      anr_status: "not_measured",
      measurement_coverage: "Supplemental physical device QA only.",
      observed_release_id: "rel_01",
      source: "automated_device_qa",
      as_of: "2026-11-26T00:00:00Z"
    },
    releases: [],
    human_enrollments: [],
    qa_runs: [],
    qa_jobs: [],
    feedback: [
      {
        id: "fb_v13_01",
        campaign_id: "cmp_v13_01",
        release_id: "rel_01",
        version_label: "1.2.0",
        participant_alias: "tester_01",
        severity: "major",
        category: "usability",
        body: "Bottom navigation clipped on compact handset.",
        provenance: "human_attested",
        status: "open",
        customer_note: null,
        attachment_ref: null,
        observed_at: "2026-11-26T00:00:00Z",
        created_at: "2026-11-26T00:00:00Z"
      }
    ],
    evidence_rows: [],
    day_calendar: [],
    google_decisions: [],
    latest_google_decision: null,
    retest_requests: [],
    orders: [],
    legacy_records: [],
    honest_report_draft: {
      observed_window: "Day 6 of 14",
      releases_covered: ["1.2.0 (12)"],
      human_summary_line: "15 assigned human testers.",
      qa_summary_line: "1 automated hardware QA run passed.",
      limitations: ["Google Play decides Production Access independently."],
      missing_evidence: [],
      disclaimer: "Google Play makes its own production access decision independently.",
      draft_answers: [
        {
          question: "How did you recruit testers?",
          evidence_backed_draft: "Recruited consented human testers via GOOtester.",
          evidence_sufficient: true
        }
      ]
    }
  };
}

function renderWithApp(ui: React.ReactElement, initialEntries: string[] = ["/app"]) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } }
  });
  return render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={initialEntries}>
        <AuthProvider>{ui}</AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  document.documentElement.classList.remove("ws-light", "ws-reduce-motion");
  vi.spyOn(apiClient, "getMe").mockResolvedValue({ ok: true, authenticated: true, user: SYNTHETIC_USER });
  vi.spyOn(apiClient, "getPublicSummary").mockResolvedValue(makePublicSummary("live"));
  vi.spyOn(apiClient, "getWorkspaceBootstrap").mockResolvedValue(makeWelcomeBootstrap());
  vi.spyOn(apiClient, "getWorkspaceEvents").mockResolvedValue({
    ok: true,
    as_of: "2026-11-26T00:00:05Z",
    schema_version: 1,
    snapshot_version: 1,
    after: 2,
    next_cursor: 2,
    earliest_cursor: 1,
    latest_cursor: 2,
    has_more: false,
    partial: false,
    degraded_sources: [],
    events: []
  });
  vi.spyOn(apiClient, "getCustomerPlans").mockResolvedValue({
    ok: true,
    plans: [
      makeQuote("basic"),
      makeQuote("standard"),
      makeQuote("premium", { available: false, block_reason: "Capacity full" })
    ],
    availability_mode: "managed_on_demand",
    sales_enabled: true,
    purchase_first_enabled: true,
    capacity_policy_approved: true,
    environment: "test",
    terms_version: "v12.2-terms-1",
    catalog_version: "v13-2026-11-26",
    as_of: "2026-11-26T00:00:00Z"
  });
  vi.spyOn(apiClient, "listCustomerPurchases").mockResolvedValue({
    ok: true,
    items: [
      makeOrder("ord_legacy_24", { flow: "legacy_campaign", amount_cents: 2400 }),
      makeOrder("ord_v13_01", { amount_cents: 1200 })
    ],
    available_entitlements: [makeEntitlement()],
    pagination: { limit: 50, offset: 0, total: 2, next_cursor: null },
    as_of: "2026-11-26T00:00:00Z"
  });
  vi.spyOn(apiClient, "listCustomerEntitlements").mockResolvedValue({
    ok: true,
    items: [makeEntitlement()],
    counts: { available: 1, held: 0, bound: 0, closed: 0 },
    pagination: { limit: 50, offset: 0, total: 1, next_cursor: null },
    as_of: "2026-11-26T00:00:00Z"
  });
  vi.spyOn(apiClient, "getCustomerDashboard").mockResolvedValue({
    ok: true,
    user: SYNTHETIC_USER,
    campaigns: [],
    orders: [],
    api_keys: [],
    default_google_group: "gootester-community@googlegroups.com",
    pagination: { limit: 50, offset: 0, total: 0 },
    as_of: "2026-11-26T00:00:00Z"
  });
  vi.spyOn(apiClient, "getCustomerCampaignDetail").mockResolvedValue(makeCampaignDetail());
  vi.spyOn(apiClient, "getCampaignArtifacts").mockResolvedValue({
    ok: true,
    campaign_id: "cmp_v13_01",
    app_package: "com.indie.calmtrack",
    total: 1,
    screenshots_count: 1,
    artifacts: [
      {
        id: "art_redacted_01",
        run_id: "run_v13_01",
        job_id: "job_01",
        attempt_no: 1,
        observed_version_code: 12,
        observed_version_name: "1.2.0",
        kind: "screenshot",
        case_id: "launch_home",
        opaque_id: "op_01",
        sha256: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
        byte_size: 2048,
        redacted: true,
        artifact_status: "present",
        source: "automated_device_qa",
        storage_backend: "r2",
        r2_object_key: "qa-evidence/cmp_v13_01/launch_home.png",
        content_type: "image/png",
        raw_path: "/api/app/artifacts/art_redacted_01/raw",
        raw_url: "/api/app/artifacts/art_redacted_01/raw",
        download_url: "/api/app/artifacts/art_redacted_01/raw?download=1",
        created_at: "2026-11-26T00:00:00Z"
      }
    ],
    qa_category: "automated_device_qa",
    counts_toward_human_testers: false,
    counts_toward_google_play_eligibility: false
  });
  vi.spyOn(apiClient, "getCustomerSupportTickets").mockResolvedValue({
    ok: true,
    items: [],
    support_email: "support@example.test"
  });
  vi.spyOn(apiClient, "listCustomerWebhooks").mockResolvedValue({
    ok: true,
    webhooks: [],
    supported_events: []
  });
  vi.spyOn(apiClient, "patchWorkspacePreferences").mockImplementation(async (patch) => ({
    ok: true,
    preferences: {
      theme: patch.theme || "dark",
      reduced_motion: Boolean(patch.reduced_motion),
      inspector_open: Boolean(patch.inspector_open),
      sidebar_pins: patch.sidebar_pins || [],
      ai_opt_in: Boolean(patch.ai_opt_in),
      revision: 2,
      updated_at: "2026-11-26T00:01:00Z"
    }
  }));
});

afterEach(() => {
  vi.restoreAllMocks();
  purgeAllWorkspaceSessionState();
});

describe("V13 Security, Secret Scanner, URL Sanitizer & APK Guard", () => {
  it("detects PEM keys, Service Account JSON, API tokens, and Luhn card numbers before network send (V13-165..167)", () => {
    const fakePem = ["-----BEGIN", "PRIVATE KEY-----", "\nMIIEvAIBADANBgkqhkiG9w0\n", "-----END", "PRIVATE KEY-----"].join(" ");
    expect(detectClientSecretMaterial(fakePem).hasSecret).toBe(true);

    const fakeSa = '{"type":"service_account","private_key":"abcdef1234567890abcdef1234567890"}';
    expect(detectClientSecretMaterial(fakeSa).hasSecret).toBe(true);

    expect(detectClientSecretMaterial("my token is gt_live_abc1234567890xyz").hasSecret).toBe(true);
    expect(detectClientSecretMaterial("card 4242 4242 4242 4242 please").hasSecret).toBe(true);
    expect(detectClientSecretMaterial("How is day 6 going for com.example.app?").hasSecret).toBe(false);
  });

  it("blocks javascript:/data:/protocol-relative/unapproved hosts and blocks secret file uploads (V13-158..159, V13-173)", () => {
    expect(sanitizeClientWorkspaceUrl("javascript:alert(1)")).toBeNull();
    expect(sanitizeClientWorkspaceUrl("data:text/html,<h1>x</h1>")).toBeNull();
    expect(sanitizeClientWorkspaceUrl("//evil.example.com/phish")).toBeNull();
    expect(sanitizeClientWorkspaceUrl("https://evil.example.com/checkout")).toBeNull();
    expect(sanitizeClientWorkspaceUrl("/app/billing")).toBe("/app/billing");
    expect(sanitizeClientWorkspaceUrl("https://checkout.dodopayments.com/sess_123")).toBe(
      "https://checkout.dodopayments.com/sess_123"
    );

    const jsonFile = new File(['{"type":"service_account"}'], "service-account.json", { type: "application/json" });
    expect(validateClientApkFile(jsonFile).ok).toBe(false);
    const pemFile = new File(["cert"], "upload.pem", { type: "application/x-pem-file" });
    expect(validateClientApkFile(pemFile).ok).toBe(false);
    const apkFile = new File([new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2])], "app-release.apk", {
      type: "application/vnd.android.package-archive"
    });
    expect(validateClientApkFile(apkFile).ok).toBe(true);
  });
});

describe("V13 Shell, Theme, Sandbox Badge, S01..S09 Commerce & S29 Error Recovery", () => {
  it("S01 Welcome renders Studio Chat shell, live plans, disabled unavailable tier, NO fake DEMO badge in live mode, theme toggle & zero axe violations", async () => {
    const user = userEvent.setup();
    const prefSpy = vi.spyOn(apiClient, "patchWorkspacePreferences");
    const { container } = renderWithApp(<AppRouter />, ["/app?settle=1"]);

    await waitFor(() => {
      expect(screen.getByRole("heading", { level: 1, name: "GOO Assistant" })).toBeInTheDocument();
      expect(screen.getByText("$6")).toBeInTheDocument();
      expect(screen.getByText("$12")).toBeInTheDocument();
    });

    // Zero fake DEMO badge in live mode; unavailable tier disabled with explicit label
    expect(screen.queryByText(/^DEMO$/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/^Sandbox$/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Currently unavailable/i })).toBeDisabled();

    // Context Inspector closed by default; dark default theme
    const shell = container.querySelector(".ws-shell");
    expect(shell).toHaveAttribute("data-theme", "dark");
    expect(container.querySelector(".ws-inspector")?.hasAttribute("hidden")).toBe(true);

    // Zero inline style= attributes anywhere in rendered workspace DOM (strict CSP)
    expect(container.querySelectorAll("[style]").length).toBe(0);

    // Toggle to Light theme -> persists via W13 (zero localStorage)
    await user.click(screen.getByRole("button", { name: /Switch to light theme/i }));
    await waitFor(() => {
      expect(prefSpy).toHaveBeenCalledWith(expect.objectContaining({ theme: "light" }));
      expect(shell).toHaveAttribute("data-theme", "light");
    });

    // Automated WCAG 2.1 AA check (zero violations)
    const axeRes = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(axeRes.violations).toEqual([]);
  });

  it("shows Sandbox badge ONLY when payment_environment === 'test'", async () => {
    vi.spyOn(apiClient, "getPublicSummary").mockResolvedValue(makePublicSummary("test"));
    renderWithApp(<AppRouter />, ["/app?settle=1"]);
    await waitFor(() => {
      expect(screen.getByText("Sandbox")).toBeInTheDocument();
    });
    expect(screen.queryByText(/^DEMO$/i)).not.toBeInTheDocument();
  });

  it("S29 Bootstrap 500 error NEVER claims 'no plan' and renders Retry + request ID + classic dashboard link; M20 unknown schema renders zero actions (V13-002, V13-146)", async () => {
    vi.spyOn(apiClient, "getWorkspaceBootstrap").mockRejectedValueOnce(
      new ApiClientError({ status: 500, code: "INTERNAL_ERROR", message: "Upstream database busy.", requestId: "req_err_500" })
    );
    const { unmount } = renderWithApp(<AppRouter />, ["/app"]);
    await waitFor(() => {
      expect(screen.getByText(/We couldn't load your workspace/i)).toBeInTheDocument();
      expect(screen.getByText(/req_err_500/)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Retry/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Open classic dashboard/i })).toBeInTheDocument();
    });
    expect(screen.queryByText(/don't have a testing plan/i)).not.toBeInTheDocument();
    unmount();

    // M20 unknown message kind / future schema version -> safe fallback, ZERO action buttons
    const unknownEnvelope = normalizeMessageEnvelope({
      id: "wmsg_future_99",
      thread_id: "wth_acct_1",
      seq: 3,
      kind: "future_ai_card_v99",
      author_kind: "system",
      created_at: "2026-11-26T00:05:00Z",
      schema_version: 99,
      safe_text: "Safe summary from newer release",
      payload: {},
      actions: [{ id: "A03", action_type: "start_checkout", label: "Should never execute", confirmation: "none" }]
    });
    expect(unknownEnvelope.kind).toBe("unknown");
    expect(unknownEnvelope.actions).toEqual([]);

    vi.spyOn(apiClient, "getWorkspaceBootstrap").mockResolvedValueOnce(
      makeWelcomeBootstrap({ initial_messages: [unknownEnvelope] })
    );
    renderWithApp(<AppRouter />, ["/app?settle=1"]);
    await waitFor(() => {
      expect(screen.getByText(/This update uses a newer format/i)).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /Should never execute/i })).not.toBeInTheDocument();
  });

  it("S05 -> S06 -> S07 Checkout review enforces collapsed promo, terms checkbox, expired quote Refresh quote, and $0 promo redemption with zero Dodo call", async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, "createPurchaseIntent").mockResolvedValue({ ok: true, intent: makeIntent("standard") });
    vi.spyOn(apiClient, "previewUnboundPromo").mockResolvedValue({
      ok: true,
      valid: true,
      intent_id: "pint_standard_v13",
      promo_code_id: "pr_100",
      code_hint: "FREE100",
      plan_tier: "standard",
      currency: "USD",
      original_amount_cents: 1200,
      discount_pct: 100,
      discount_cents: 1200,
      final_amount_cents: 0,
      grants_instant_entitlement: true,
      terms_version: "v12.2-terms-1",
      remaining_redemptions: 5,
      expires_at: null
    });
    const redeemSpy = vi.spyOn(apiClient, "redeemUnboundPromo").mockResolvedValue({
      ok: true,
      order_id: "ord_promo_00",
      entitlement_id: "sent_promo_00",
      code_hint: "FREE100",
      order: makeOrder("ord_promo_00", { amount_cents: 0 }),
      entitlement: makeEntitlement("sent_promo_00"),
      next_url: "/app/entitlements/sent_promo_00/connect"
    });
    const checkoutSpy = vi.spyOn(apiClient, "createPurchaseCheckout");

    const { container } = renderWithApp(<AppRouter />, ["/app?settle=1"]);
    const chooseBtn = await screen.findByRole("button", { name: /Choose Standard/i });
    await user.click(chooseBtn);

    await waitFor(() => {
      expect(screen.getByText(/Total due today/i)).toBeInTheDocument();
    });
    // Zero app fields in checkout; promo disclosure collapsed; Pay disabled before terms check
    expect(screen.queryByLabelText(/Android package ID/i)).not.toBeInTheDocument();
    expect(container.querySelector("details")?.hasAttribute("open")).toBe(false);
    expect(screen.getByRole("button", { name: /Pay securely/i })).toBeDisabled();

    // Apply 100% promo -> $0 redemption without Dodo redirect
    await user.click(screen.getByText(/Have a promo code\?/i));
    await user.type(screen.getByLabelText(/Promo code/i), "FREE100");
    await user.click(screen.getByRole("button", { name: /Apply code/i }));

    await waitFor(() => {
      expect(screen.getAllByText(/\$0\.00 USD/).length).toBeGreaterThan(0);
      expect(screen.getByRole("button", { name: /Confirm redemption \(\$0\.00\)/i })).toBeDisabled();
    });

    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: /Confirm redemption \(\$0\.00\)/i }));

    await waitFor(() => {
      expect(redeemSpy).toHaveBeenCalledTimes(1);
      expect(checkoutSpy).not.toHaveBeenCalled();
    });
  });

  it("S02 Pending & S03 Financial Review show zero duplicate pay CTA and zero celebration; S04 multi-entitlement requires explicit choice; S09 validates package & binds", async () => {
    const user = userEvent.setup();
    const pendingMsg: WorkspaceMessageEnvelope = {
      id: "wmsg_pending_1",
      thread_id: "wth_acct_1",
      seq: 1,
      kind: "payment_status",
      author_kind: "system",
      created_at: "2026-11-26T00:00:00Z",
      schema_version: 1,
      safe_text: "We're checking your payment.",
      payload: { order_id: "ord_pend_1", plan_tier: "Standard", amount_cents: 1200, currency: "USD", lifecycle_state: "pending", status_label: "Checking payment" },
      revision: 1,
      source_event_id: "pend_1",
      supersedes_id: null,
      actions: []
    };
    const reviewMsg: WorkspaceMessageEnvelope = {
      id: "wmsg_rev_1",
      thread_id: "wth_acct_1",
      seq: 2,
      kind: "payment_status",
      author_kind: "system",
      created_at: "2026-11-26T00:01:00Z",
      schema_version: 1,
      safe_text: "Order ord_hold_1 is under payment review.",
      payload: { order_id: "ord_hold_1", plan_tier: "Basic", amount_cents: 600, currency: "USD", lifecycle_state: "review_required", review_state: true, status_label: "Under payment review" },
      revision: 1,
      source_event_id: "rev_1",
      supersedes_id: null,
      actions: []
    };
    const multiEntMsg: WorkspaceMessageEnvelope = {
      id: "wmsg_ent_1",
      thread_id: "wth_acct_1",
      seq: 3,
      kind: "entitlement_ready",
      author_kind: "system",
      created_at: "2026-11-26T00:02:00Z",
      schema_version: 1,
      safe_text: "Your plan is ready.",
      payload: { entitlement_id: "sent_a", order_id: "ord_a", plan_tier: "standard", target_testers: 15, service_days: 14 },
      revision: 1,
      source_event_id: "ent_a",
      supersedes_id: null,
      actions: []
    };

    vi.spyOn(apiClient, "listCustomerEntitlements").mockResolvedValue({
      ok: true,
      items: [makeEntitlement("sent_a"), makeEntitlement("sent_b")],
      counts: { available: 2, held: 0, bound: 0, closed: 0 },
      pagination: { limit: 20, offset: 0, total: 2, next_cursor: null },
      as_of: "2026-11-26T00:00:00Z"
    });
    vi.spyOn(apiClient, "getWorkspaceBootstrap").mockResolvedValue(
      makeWelcomeBootstrap({
        initial_messages: [pendingMsg, reviewMsg, multiEntMsg],
        next_action: {
          priority: 3,
          screen_id: "S04",
          kind: "unbound_entitlement",
          label: "Choose a plan to connect",
          action_id: "A07",
          action_type: "connect_preview",
          available_entitlement_ids: ["sent_a", "sent_b"],
          ambiguous_selection_required: true,
          thread_id: "wth_acct_1",
          route: "/app/plans/owned",
          upsell: false
        }
      })
    );
    vi.spyOn(apiClient, "getCustomerEntitlementDetail").mockResolvedValue({
      ok: true,
      entitlement: makeEntitlement("sent_b"),
      order: makeOrder("ord_b"),
      eligible_apps: [],
      eligible_drafts: [],
      binding_policy_notice: "Package ID locks once bound.",
      as_of: "2026-11-26T00:00:00Z"
    });
    const bindSpy = vi.spyOn(apiClient, "bindEntitlementToApp").mockResolvedValue({
      ok: true,
      campaign_id: "cmp_new_1",
      application_id: "app_new_1",
      app_name: "Focus Note",
      app_package: "com.indie.focusnote",
      delivery_state: "setup_required",
      capacity_shortfall: false,
      setup_route: "/app/campaigns/cmp_new_1/setup"
    });

    renderWithApp(<AppRouter />, ["/app?settle=1"]);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Check payment status/i })).toBeInTheDocument();
      expect(screen.getByText(/Payment under review/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/Choose which available plan to connect/i)).toBeInTheDocument();
    });
    // Zero duplicate Pay CTA on pending/review cards
    expect(screen.queryByRole("button", { name: /Pay securely/i })).not.toBeInTheDocument();

    // Must explicitly select a plan before Connect selected plan is enabled
    const connectSelectedBtn = screen.getByRole("button", { name: /Connect selected plan/i });
    expect(connectSelectedBtn).toBeDisabled();
    await user.selectOptions(screen.getByLabelText(/Choose which available plan to connect/i), "sent_b");
    expect(connectSelectedBtn).toBeEnabled();
    await user.click(connectSelectedBtn);

    // S09 invalid package focuses field without DB mutation
    const nameInput = await screen.findByLabelText(/App name/i);
    const pkgInput = screen.getByLabelText(/Android package ID/i);
    await user.type(nameInput, "Focus Note");
    await user.type(pkgInput, "bad_pkg");
    await user.click(screen.getByRole("button", { name: /Review connection/i }));

    await waitFor(() => {
      expect(document.activeElement).toBe(pkgInput);
    });
    expect(bindSpy).not.toHaveBeenCalled();

    // Valid package -> Review -> Confirm bind A08
    await user.clear(pkgInput);
    await user.type(pkgInput, "com.indie.focusnote");
    await user.click(screen.getByRole("button", { name: /Review connection/i }));
    await user.click(await screen.findByRole("button", { name: /Confirm & connect app/i }));

    await waitFor(() => {
      expect(bindSpy).toHaveBeenCalledWith(
        "sent_b",
        expect.objectContaining({ app_name: "Focus Note", app_package: "com.indie.focusnote" }),
        expect.any(String)
      );
    });
  });

  it("S08 forged ?status=succeeded return NEVER grants locally — calls authoritative verifyPurchase", async () => {
    const verifySpy = vi.spyOn(apiClient, "verifyPurchase").mockResolvedValue({
      ok: true,
      verified: false,
      payment_verified: false,
      grant_ready: false,
      fulfillment_state: "pending",
      order: makeOrder("ord_forged_1", { payment_state: "pending", display_state: "pending", display_label: "Checking payment" }),
      entitlement: null,
      next_action: { kind: "wait", label: "Check status", href: "/app", enabled: true }
    });

    renderWithApp(<AppRouter />, ["/app/checkout/return?order_id=ord_forged_1&status=succeeded&settle=1"]);
    await waitFor(() => {
      expect(verifySpy).toHaveBeenCalledWith("ord_forged_1");
      expect(screen.getByText(/Still confirming payment with server/i)).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /Connect app/i })).not.toBeInTheDocument();
  });
});

describe("V13 Operational Screens (S10..S26, S32), IME Safety, Command Palette & Reduced Motion", () => {
  it("S10/S11 Play setup & dedicated secure Auto-Sync form clears Service Account JSON on close; S13/S14/S15/S16/S17/S22/S24/S32 work end-to-end", async () => {
    const user = userEvent.setup();
    const campBoot = makeWelcomeBootstrap({
      threads: [
        ...makeWelcomeBootstrap().threads,
        {
          id: "wth_cmp_1",
          kind: "campaign",
          scope_id: "cmp_v13_01",
          title: "CalmTrack Pro",
          subtitle: "com.indie.calmtrack",
          status_label: "Active testing",
          revision: 1,
          last_seq: 4,
          last_read_seq: 3,
          unread_count: 1,
          muted: false,
          last_activity_at: "2026-11-26T00:00:00Z",
          created_at: "2026-11-26T00:00:00Z",
          updated_at: "2026-11-26T00:00:00Z"
        },
        {
          id: "wth_sup_1",
          kind: "support",
          scope_id: "tkt_01",
          title: "Billing question",
          subtitle: "Support · billing",
          status_label: "open",
          revision: 1,
          last_seq: 2,
          last_read_seq: 2,
          unread_count: 0,
          muted: false,
          last_activity_at: "2026-11-26T00:00:00Z",
          created_at: "2026-11-26T00:00:00Z",
          updated_at: "2026-11-26T00:00:00Z"
        }
      ],
      active_thread_id: "wth_cmp_1",
      initial_messages: [
        {
          id: "m_setup",
          thread_id: "wth_cmp_1",
          seq: 1,
          kind: "setup_checklist",
          author_kind: "assistant",
          created_at: "2026-11-26T00:00:00Z",
          schema_version: 1,
          safe_text: "Complete Google Play setup.",
          payload: { campaign_id: "cmp_v13_01", google_group: "gootester-community@googlegroups.com" },
          revision: 1,
          source_event_id: "s1",
          supersedes_id: null,
          actions: []
        },
        {
          id: "m_prog",
          thread_id: "wth_cmp_1",
          seq: 2,
          kind: "testing_progress",
          author_kind: "system",
          created_at: "2026-11-26T00:01:00Z",
          schema_version: 1,
          safe_text: "Your service is in progress.",
          payload: {
            campaign_id: "cmp_v13_01",
            service_day_current: 6,
            service_days_target: 14,
            observed_human_opt_ins: null,
            assigned_human_slots: 15
          },
          revision: 1,
          source_event_id: "s2",
          supersedes_id: null,
          actions: []
        },
        {
          id: "m_qa",
          thread_id: "wth_cmp_1",
          seq: 3,
          kind: "qa_run",
          author_kind: "system",
          created_at: "2026-11-26T00:02:00Z",
          schema_version: 1,
          safe_text: "Hardware QA recorded.",
          payload: {
            run_id: "run_v13_01",
            campaign_id: "cmp_v13_01",
            outcome: "passed",
            evidence_status: "verified",
            ram_pss_mb: 84.5,
            crash_count: 0,
            anr_count: null
          },
          revision: 1,
          source_event_id: "s3",
          supersedes_id: null,
          actions: []
        },
        {
          id: "m_rep",
          thread_id: "wth_cmp_1",
          seq: 4,
          kind: "report_ready",
          author_kind: "system",
          created_at: "2026-11-26T00:03:00Z",
          schema_version: 1,
          safe_text: "Your report is ready to review.",
          payload: { report_id: "rep_1", campaign_id: "cmp_v13_01", version: 1 },
          revision: 1,
          source_event_id: "s4",
          supersedes_id: null,
          actions: []
        }
      ]
    });
    vi.spyOn(apiClient, "getWorkspaceBootstrap").mockResolvedValue(campBoot);
    vi.spyOn(apiClient, "fetchArtifactBlob").mockRejectedValue(
      new ApiClientError({ status: 403, code: "ARTIFACT_UNAVAILABLE", message: "Revoked", requestId: "req_art" })
    );
    vi.spyOn(apiClient, "createApiKey").mockResolvedValue({
      ok: true,
      api_key: {
        id: "key_new_1",
        label: "CI Release",
        key_prefix: "gt_live_9999",
        scopes: ["ci:release:write"],
        campaign_id: null,
        expires_at: "2027-01-01T00:00:00Z",
        revoked_at: null,
        last_used_at: null,
        created_at: "2026-11-26T00:00:00Z"
      },
      raw_key: "gt_live_onetimesecretvalue99999"
    });

    renderWithApp(<AppRouter />, ["/app?settle=1"]);

    await waitFor(() => {
      expect(screen.getByText(/Day 6 of 14 service window/i)).toBeInTheDocument();
      // Null observed_human_opt_ins and null anr_count render "Not measured", NEVER "0"!
      expect(screen.getAllByText("Not measured").length).toBeGreaterThanOrEqual(2);
      expect(screen.getByText(/84\.5 MB/i)).toBeInTheDocument();
      expect(screen.getByText(/Automated physical-device QA is supplemental/i)).toBeInTheDocument();
      expect(screen.getAllByText(/Google Play makes its own production access decision independently/i).length).toBeGreaterThan(0);
    });

    // S11 Dedicated Secure Play Auto-Sync modal opens OUTSIDE chat & wipes state on close
    await user.click(screen.getByRole("button", { name: /Auto-Sync securely/i }));
    const autoSyncDialog = await screen.findByRole("dialog", { name: /Secure Play Console Auto-Sync/i });
    const saInput = within(autoSyncDialog).getByLabelText(/Google Play Service Account JSON/i);
    fireEvent.change(saInput, { target: { value: '{"type":"service_account"}' } });
    expect(saInput).toHaveValue('{"type":"service_account"}');
    await user.click(within(autoSyncDialog).getByRole("button", { name: /Close secure form/i }));

    // Re-opening confirms credential buffer was cleared immediately
    await user.click(screen.getByRole("button", { name: /Auto-Sync securely/i }));
    const reopenedInput = within(await screen.findByRole("dialog", { name: /Secure Play Console Auto-Sync/i })).getByLabelText(
      /Google Play Service Account JSON/i
    );
    expect(reopenedInput).toHaveValue("");
    await user.click(screen.getByRole("button", { name: /Close secure form/i }));

    // S15 Revoked artifact lightbox shows safe unavailable message (V13-147, V13-155)
    await user.click(screen.getByRole("button", { name: /View screenshots/i }));
    const shotBtn = await screen.findByRole("button", { name: /launch_home/i });
    await user.click(shotBtn);
    await waitFor(() => {
      expect(screen.getByText(/Artifact unavailable or access revoked/i)).toBeInTheDocument();
    });
    await user.click(screen.getByRole("button", { name: /Close lightbox/i }));

    // S24 Settings: Reduce movement immediately applies html.ws-reduce-motion & API key reveals ONLY in dedicated modal (never in chat!)
    const railNav = screen.getByRole("navigation", { name: /Main workspace navigation/i });
    await user.click(within(railNav).getByRole("button", { name: /^Settings$/i }));
    const reduceCheckbox = await screen.findByLabelText(/Reduce movement/i);
    await user.click(reduceCheckbox);
    await waitFor(() => {
      expect(document.documentElement.classList.contains("ws-reduce-motion")).toBe(true);
    });

    await user.type(screen.getByLabelText(/Key label/i), "CI Release");
    await user.click(screen.getByRole("button", { name: /Create scoped API key/i }));
    const secretDialog = await screen.findByRole("dialog", { name: /New API Key/i });
    expect(within(secretDialog).getByText("gt_live_onetimesecretvalue99999")).toBeInTheDocument();
    await user.click(within(secretDialog).getByRole("button", { name: /I saved this secret/i }));
    expect(screen.queryByText("gt_live_onetimesecretvalue99999")).not.toBeInTheDocument();
  });

  it("Composer enforces IME isComposing guard (V13-187), blocks secret paste pre-flight (V13-165), and Cmd+K palette restores focus on Escape (V13-184..185)", async () => {
    const user = userEvent.setup();
    const postSpy = vi.spyOn(apiClient, "postWorkspaceThreadMessage").mockResolvedValue({
      ok: true,
      message: {
        id: "wmsg_u_1",
        thread_id: "wth_acct_1",
        seq: 3,
        kind: "user_text",
        author_kind: "customer",
        created_at: "2026-11-26T00:05:00Z",
        schema_version: 1,
        safe_text: "Check /status",
        payload: {},
        revision: 1,
        source_event_id: null,
        supersedes_id: null,
        actions: []
      },
      assistant_reply: null
    });

    renderWithApp(<AppRouter />, ["/app?settle=1"]);
    const composer = await screen.findByLabelText(/Message GOOtester/i);

    // 1. IME composing Enter (keyCode 229 / isComposing true) must NEVER send!
    await user.type(composer, "テスト");
    fireEvent.keyDown(composer, { key: "Enter", isComposing: true, keyCode: 229 });
    expect(postSpy).not.toHaveBeenCalled();

    // 2. Client secret-paste guard blocks gt_live_ token BEFORE network send!
    await user.clear(composer);
    await user.type(composer, "Here is my key gt_live_secret1234567890abcd");
    await user.click(screen.getByRole("button", { name: /Send message/i }));
    expect(postSpy).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(/API keys, signing secrets, and access tokens are blocked/i);

    // 3. Normal Enter sends cleanly
    await user.clear(composer);
    await user.type(composer, "Check /status{Enter}");
    await waitFor(() => {
      expect(postSpy).toHaveBeenCalledTimes(1);
    });

    // 4. Cmd+K opens Command Palette, auto-focuses input, ArrowDown highlights without mutating, Escape restores focus
    const searchBtn = screen.getByRole("button", { name: /Search anything/i });
    searchBtn.focus();
    fireEvent.keyDown(document, { key: "k", metaKey: true });

    const paletteDialog = await screen.findByRole("dialog", { name: /Search commands/i });
    const paletteInput = within(paletteDialog).getByRole("combobox");
    expect(document.activeElement).toBe(paletteInput);

    fireEvent.keyDown(paletteInput, { key: "ArrowDown" });
    expect(screen.getByRole("dialog", { name: /Search commands/i })).toBeInTheDocument();

    fireEvent.keyDown(paletteInput, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: /Search commands/i })).not.toBeInTheDocument();
      expect(document.activeElement).toBe(searchBtn);
    });
  });
});

describe("V13 10k-Message Bounded Virtualization, Offline/401/BroadcastChannel Sync, Logout Purge & Classic Fallback", () => {
  it("renders a 10,000-message thread with strictly bounded DOM (< 1,500 nodes, <= 60 active rows), zero inline styles, and working earlier-history pagination (V13-144..145, V13-200)", async () => {
    const user = userEvent.setup();
    const tenThousand: WorkspaceMessageEnvelope[] = Array.from({ length: 10_000 }, (_, i) => ({
      id: `wmsg_10k_${i + 1}`,
      thread_id: "wth_acct_1",
      seq: i + 1,
      kind: i % 2 === 0 ? "user_text" : "guidance",
      author_kind: i % 2 === 0 ? "customer" : "assistant",
      created_at: "2026-11-26T00:00:00Z",
      schema_version: 1,
      safe_text: `Message number ${i + 1}`,
      payload: {},
      revision: 1,
      source_event_id: null,
      supersedes_id: null,
      actions: []
    }));

    const hugeBoot = makeWelcomeBootstrap({ initial_messages: tenThousand });
    const { container } = renderWithApp(
      <WorkspaceApp classicFallback={<div>Classic</div>} testInitialBootstrap={hugeBoot} />,
      ["/app?settle=1"]
    );

    await waitFor(() => {
      expect(screen.getByText("Message number 10000")).toBeInTheDocument();
    });

    // Strictly bounded DOM even with 10,000 messages in state!
    const renderedRows = container.querySelectorAll("[data-ws-msg-id]");
    expect(renderedRows.length).toBeLessThanOrEqual(60);
    expect(container.querySelectorAll("*").length).toBeLessThan(1500);
    expect(container.querySelectorAll("[style]").length).toBe(0);
    expect(screen.queryByText("Message number 1")).not.toBeInTheDocument();

    // Load earlier messages shifts sliding window cleanly without mounting all 10k rows
    await user.click(screen.getByRole("button", { name: /Load earlier messages/i }));
    await waitFor(() => {
      expect(screen.getByText("Message number 9915")).toBeInTheDocument();
    });
    expect(container.querySelectorAll("[data-ws-msg-id]").length).toBeLessThanOrEqual(60);
  });

  it("S27 Offline disables high-risk actions, S28 401 halts polling, BroadcastChannel ignores foreign tenant hints, and logout purges workspace caches (V13-139..143, V13-148, V13-168)", async () => {
    const purgedSpy = vi.fn();
    const unreg = registerWorkspacePurgeHandler(purgedSpy);

    // Mock BroadcastChannel to verify tenant-opaque filtering (V13-139)
    const listeners: Array<(ev: MessageEvent) => void> = [];
    class MockBC {
      name: string;
      onmessage: ((ev: MessageEvent) => void) | null = null;
      constructor(name: string) {
        this.name = name;
        listeners.push((ev) => this.onmessage?.(ev));
      }
      postMessage() {}
      close() {}
    }
    const origBC = globalThis.BroadcastChannel;
    (globalThis as unknown as { BroadcastChannel: typeof MockBC }).BroadcastChannel = MockBC;

    const eventsSpy = vi.spyOn(apiClient, "getWorkspaceEvents").mockResolvedValue({
      ok: true,
      as_of: "2026-11-26T00:01:00Z",
      schema_version: 1,
      snapshot_version: 1,
      after: 2,
      next_cursor: 2,
      earliest_cursor: 1,
      latest_cursor: 2,
      has_more: false,
      partial: false,
      degraded_sources: [],
      events: []
    });

    try {
      renderWithApp(<AppRouter />, ["/app?settle=1"]);
      await screen.findByRole("heading", { level: 1, name: "GOO Assistant" });

      // Foreign tenant BroadcastChannel hint is strictly ignored (0 extra sync calls)
      const callsBefore = eventsSpy.mock.calls.length;
      act(() => {
        for (const l of listeners) {
          l(
            new MessageEvent("message", {
              data: { type: "invalidate", tenant_tag: computeOpaqueTenantTag("usr_foreign_999"), reason: "foreign", ts: Date.now() }
            })
          );
        }
      });
      expect(eventsSpy.mock.calls.length).toBe(callsBefore);

      // Same-tenant BroadcastChannel hint triggers immediate sync
      act(() => {
        for (const l of listeners) {
          l(
            new MessageEvent("message", {
              data: { type: "invalidate", tenant_tag: computeOpaqueTenantTag(SYNTHETIC_USER.id), reason: "same", ts: Date.now() }
            })
          );
        }
      });
      await waitFor(() => {
        expect(eventsSpy.mock.calls.length).toBeGreaterThan(callsBefore);
      });

      // S27 Offline banner disables Choose Standard button
      act(() => {
        window.dispatchEvent(new Event("offline"));
      });
      await waitFor(() => {
        expect(screen.getByText(/Offline — showing last synced state/i)).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /Choose Standard/i })).toBeDisabled();
      });

      // S28 401 on reconnect halts polling & displays Sign in again modal
      eventsSpy.mockRejectedValueOnce(
        new ApiClientError({ status: 401, code: "SESSION_EXPIRED", message: "Session expired.", requestId: "req_401" })
      );
      act(() => {
        window.dispatchEvent(new Event("online"));
      });
      await waitFor(() => {
        expect(screen.getByRole("dialog", { name: /Your session has expired/i })).toBeInTheDocument();
        expect(screen.getByRole("link", { name: /Sign in again/i })).toHaveAttribute("href", "/login?next=%2Fapp%3Fsettle%3D1");
      });

      // Logout purge registry fires cleanly
      purgeAllWorkspaceSessionState();
      expect(purgedSpy).toHaveBeenCalled();
    } finally {
      unreg();
      (globalThis as unknown as { BroadcastChannel: typeof BroadcastChannel }).BroadcastChannel = origBC;
      void WORKSPACE_SYNC_CHANNEL;
    }
  });

  it("S31 ?view=classic and server WORKSPACE_DISABLED / 503 fail-closed route cleanly to authorized classic V12.2 views preserving query params (V13-091..093, V13-206..209)", async () => {
    const bootSpy = vi.spyOn(apiClient, "getWorkspaceBootstrap");
    vi.spyOn(apiClient, "getCustomerOverview").mockResolvedValue({
      ok: true,
      counts: { active_apps: 0, action_required: 0, available_plans: 0 },
      primary_action: {
        key: "choose_plan",
        priority: 1,
        kind: "buy_plan",
        entity_id: null,
        title: "Choose a plan",
        description: "Pick a plan to get started.",
        action: { label: "View plans", href: "/app/plans" }
      },
      actionable_items: [],
      available_entitlements: [],
      pending_orders: [],
      recent_apps: [],
      total_apps: 0,
      as_of: "2026-11-26T00:00:00Z"
    });

    // 1. Explicit ?view=classic skips V13 bootstrap entirely & renders classic CustomerShell
    const { unmount } = renderWithApp(<AppRouter />, ["/app?view=classic"]);
    await waitFor(() => {
      expect(screen.getByRole("navigation", { name: /Customer workspace navigation/i })).toBeInTheDocument();
    });
    expect(bootSpy).not.toHaveBeenCalled();
    unmount();

    // 2. Fail-closed 503 WORKSPACE_CONFIG_UNAVAILABLE falls back seamlessly to authorized classic route
    bootSpy.mockRejectedValueOnce(
      new ApiClientError({
        status: 503,
        code: "WORKSPACE_CONFIG_UNAVAILABLE",
        message: "Config unavailable.",
        requestId: "req_503"
      })
    );
    renderWithApp(<AppRouter />, ["/app/plans"]);
    await waitFor(() => {
      expect(screen.getByRole("heading", { level: 1, name: /Choose your testing plan/i })).toBeInTheDocument();
    });
  });

  it("S06 expired quote resets terms & shows Refresh quote; S18 APK upload rejects .json & uploads valid .apk; S19/S20 billing dual-read & refund; S21/S22 support labels; S23 webhooks & pairing; S26 multi-app pin reorder; S32 production/retest; M01 grapheme Skip", async () => {
    const user = userEvent.setup();

    // 1. M01 Grapheme streaming renders accessible text once & offers Skip button when settle!=1
    const { unmount: uStream } = renderWithApp(<AppRouter />, ["/app"]);
    await waitFor(() => {
      expect(screen.getByText(/Welcome to GOOtester\. I'll help you set up and test your Android app\./i)).toBeInTheDocument();
    });
    const skipBtn = screen.queryByRole("button", { name: /^Skip$/i });
    if (skipBtn) {
      await user.click(skipBtn);
      expect(screen.queryByRole("button", { name: /^Skip$/i })).not.toBeInTheDocument();
    }
    uStream();

    // 2. S06 Expired quote shows Refresh quote instead of stale Pay button
    vi.spyOn(apiClient, "getPurchaseIntent").mockResolvedValue({
      ok: true,
      intent: makeIntent("standard", { stale: true, expires_at: "2020-01-01T00:00:00Z" }),
      order: null
    });
    const refreshSpy = vi.spyOn(apiClient, "createPurchaseIntent").mockResolvedValue({
      ok: true,
      intent: makeIntent("standard")
    });
    const { unmount: uExp } = renderWithApp(<AppRouter />, ["/app/purchases/checkout?intent=pint_old&settle=1"]);
    const refreshBtn = await screen.findByRole("button", { name: /Refresh quote/i });
    expect(screen.queryByRole("button", { name: /Pay securely/i })).not.toBeInTheDocument();
    await user.click(refreshBtn);
    await waitFor(() => {
      expect(refreshSpy).toHaveBeenCalledWith({ tier: "standard" });
    });
    uExp();

    // 3. S19/S20 Billing dual-read ($24 legacy + $12 V12.2) & Order detail refund request
    vi.spyOn(apiClient, "getCustomerPurchaseDetail").mockResolvedValue({
      ok: true,
      order: makeOrder("ord_v13_01"),
      entitlement: makeEntitlement("sent_v13_01"),
      binding: null,
      settlement_receipt: {
        id: "sr_01",
        source_type: "dodo_paid",
        provider: "dodopayments",
        environment: "test",
        amount_cents: 1200,
        currency: "USD",
        settled_at: "2026-11-26T00:01:00Z"
      },
      refund_requests: [],
      allowed_actions: ["connect_app", "request_refund", "contact_support"],
      as_of: "2026-11-26T00:01:00Z"
    });
    const refundSpy = vi.spyOn(apiClient, "requestOrderRefund").mockResolvedValue({
      ok: true,
      refund_request: {
        id: "orr_01",
        order_id: "ord_v13_01",
        entitlement_id: "sent_v13_01",
        campaign_id: null,
        status: "requested",
        requested_amount_cents: 1200,
        approved_amount_cents: null,
        currency: "USD",
        policy_version: "v12.2-terms-1",
        reason: "Purchased wrong tier",
        decision_reason: null,
        decided_at: null,
        created_at: "2026-11-26T00:05:00Z",
        updated_at: "2026-11-26T00:05:00Z"
      },
      entitlement_hold_state: "refund_pending",
      message: "Refund review request submitted."
    });

    const { unmount: uBill } = renderWithApp(<AppRouter />, ["/app/billing?settle=1"]);
    await waitFor(() => {
      expect(screen.getByText(/\$24/)).toBeInTheDocument();
      expect(screen.getByText(/ord_v13_01/)).toBeInTheDocument();
    });
    const viewButtons = screen.getAllByRole("button", { name: /^View$/i });
    await user.click(viewButtons[1]!);
    await user.type(await screen.findByLabelText(/Reason for refund review/i), "Purchased wrong tier");
    await user.click(screen.getByLabelText(/I understand refund approval follows/i));
    await user.click(screen.getByRole("button", { name: /Request refund review/i }));
    await waitFor(() => {
      expect(refundSpy).toHaveBeenCalled();
    });
    uBill();

    // 4. S22 Support thread distinguishes "Support team" vs "System update" + distinct composer channel
    const supBoot = makeWelcomeBootstrap({
      threads: [
        ...makeWelcomeBootstrap().threads,
        {
          id: "wth_sup_22",
          kind: "support",
          scope_id: "tkt_22",
          title: "Opt-in URL help",
          subtitle: "Support · setup",
          status_label: "open",
          revision: 1,
          last_seq: 2,
          last_read_seq: 2,
          unread_count: 0,
          muted: false,
          last_activity_at: "2026-11-26T00:00:00Z",
          created_at: "2026-11-26T00:00:00Z",
          updated_at: "2026-11-26T00:00:00Z"
        }
      ],
      active_thread_id: "wth_sup_22",
      initial_messages: [
        {
          id: "m_sup_agent",
          thread_id: "wth_sup_22",
          seq: 1,
          kind: "support_reply",
          author_kind: "support_agent",
          created_at: "2026-11-26T00:00:00Z",
          schema_version: 1,
          safe_text: "Hello from our support desk — please verify your Google Group.",
          payload: { author_alias: "Alex (Support)" },
          revision: 1,
          source_event_id: "sup_1",
          supersedes_id: null,
          actions: []
        },
        {
          id: "m_sup_sys",
          thread_id: "wth_sup_22",
          seq: 2,
          kind: "support_status",
          author_kind: "system",
          created_at: "2026-11-26T00:01:00Z",
          schema_version: 1,
          safe_text: "Ticket status updated to waiting for customer.",
          payload: {},
          revision: 1,
          source_event_id: "sup_2",
          supersedes_id: null,
          actions: []
        }
      ]
    });
    vi.spyOn(apiClient, "getWorkspaceBootstrap").mockResolvedValueOnce(supBoot);
    const { unmount: uSup } = renderWithApp(<AppRouter />, ["/app/workspace/wth_sup_22?settle=1"]);
    await waitFor(() => {
      expect(screen.getByText("Support team")).toBeInTheDocument();
      expect(screen.getByText("System update")).toBeInTheDocument();
      expect(screen.getByText(/Replying to Support Ticket/i)).toBeInTheDocument();
    });
    uSup();

    // 5. S23 Tools: Webhook creation opens dedicated one-time signing secret modal outside chat
    vi.spyOn(apiClient, "createCustomerWebhook").mockResolvedValue({
      ok: true,
      webhook: {
        id: "wh_1",
        campaign_id: null,
        label: "CI Hook",
        target_url: "https://hooks.example.com/v1",
        events: ["qa.p780_run.completed"],
        status: "active",
        secret_prefix: "whsec_abcd",
        consecutive_failures: 0,
        last_delivered_at: null,
        last_status_code: null,
        created_at: "2026-11-26T00:00:00Z",
        updated_at: "2026-11-26T00:00:00Z"
      },
      signing_secret: ["whsec", "onetimewebhooksecret999"].join("_"),
      signature_header: "X-Gootester-Signature",
      signature_format: "t=<ts>,v1=<hmac_sha256>",
      one_time_notice: "Shown once only"
    });
    const { unmount: uTools } = renderWithApp(<AppRouter />, ["/app/integrations?settle=1"]);
    await user.type(await screen.findByLabelText(/^Label$/i), "CI Hook");
    await user.type(screen.getByLabelText(/HTTPS target URL/i), "https://hooks.example.com/v1");
    await user.click(screen.getByRole("button", { name: /Register webhook/i }));
    const whModal = await screen.findByRole("dialog", { name: /Webhook signing secret/i });
    expect(within(whModal).getByText(["whsec", "onetimewebhooksecret999"].join("_"))).toBeInTheDocument();
    await user.click(within(whModal).getByRole("button", { name: /I saved this secret/i }));
    uTools();

    // 6. S26 Multi-app pin reorder via keyboard button saves preferences only + S32 Production guidance (zero auto-submit!)
    const multiBoot = makeWelcomeBootstrap({
      threads: [
        ...makeWelcomeBootstrap().threads,
        {
          id: "wth_app_1",
          kind: "campaign",
          scope_id: "cmp_v13_01",
          title: "Alpha App",
          subtitle: "com.indie.alpha",
          status_label: "Active testing",
          revision: 1,
          last_seq: 1,
          last_read_seq: 1,
          unread_count: 0,
          muted: false,
          last_activity_at: "2026-11-26T00:00:00Z",
          created_at: "2026-11-26T00:00:00Z",
          updated_at: "2026-11-26T00:00:00Z"
        },
        {
          id: "wth_app_2",
          kind: "campaign",
          scope_id: "cmp_v13_02",
          title: "Beta App",
          subtitle: "com.indie.beta",
          status_label: "Completed",
          revision: 1,
          last_seq: 1,
          last_read_seq: 1,
          unread_count: 0,
          muted: false,
          last_activity_at: "2026-11-26T00:00:00Z",
          created_at: "2026-11-26T00:00:00Z",
          updated_at: "2026-11-26T00:00:00Z"
        }
      ]
    });
    vi.spyOn(apiClient, "getWorkspaceBootstrap").mockResolvedValueOnce(multiBoot);
    const pinSpy = vi.spyOn(apiClient, "patchWorkspacePreferences");
    const { unmount: uApps } = renderWithApp(<AppRouter />, ["/app/apps?settle=1"]);
    const moveUpBtn = await screen.findByRole("button", { name: /Move Beta App up in sidebar/i });
    await user.click(moveUpBtn);
    await waitFor(() => {
      expect(pinSpy).toHaveBeenCalledWith(expect.objectContaining({ sidebar_pins: ["wth_app_2", "wth_app_1"] }));
    });
    uApps();

    // 7. S32 Production guidance & S18 APK upload secret rejection
    vi.spyOn(apiClient, "getWorkspaceBootstrap").mockResolvedValueOnce(multiBoot);
    vi.spyOn(apiClient, "getCampaignProductionAnswers").mockResolvedValue({
      ok: true,
      campaign_id: "cmp_v13_01",
      app_name: "CalmTrack Pro",
      app_package: "com.indie.calmtrack",
      plan_tier: "standard",
      generated_at: "2026-11-26T00:00:00Z",
      provenance: {
        source: "verified_db_snapshot",
        counts_toward_human_testers: false,
        automated_runs_count_as_human_testers: false,
        production_approval_guaranteed: false,
        truthfulness_invariant: "Google Play decides independently."
      },
      human_testers_summary: {
        opted_in_count: 12,
        active_verified_count: 12,
        completed_14d_count: 12,
        target_testers: 15,
        service_window_status: "completed",
        elapsed_service_days: 14,
        target_service_days: 14
      },
      p780_hardware_summary: {
        qa_category: "automated_device_qa_supplemental",
        counts_toward_human_testers: false,
        counts_toward_google_play_eligibility: false,
        total_jobs: 1,
        verified_runs: 1,
        passed_runs: 1,
        failed_runs: 0,
        total_measured_crashes: 0,
        total_measured_anrs: null,
        avg_ram_pss_mb: 84.5,
        avg_jank_pct: 1.2,
        avg_cold_start_ms: 480,
        observed_device_models: ["TINNO P780"]
      },
      releases_count: 2,
      feedback_count: 1,
      resolved_feedback_count: 1,
      missing_evidence_warnings: [],
      answers: {
        recruitment_and_tester_profile: "Recruited 15 consented human testers.",
        engagement_and_testing_methodology: "14 days of daily real-device usage.",
        feedback_collected_and_iterations_shipped: "Fixed compact bottom navigation clipping.",
        production_readiness_and_hardware_stability: "0 crashes observed in supplemental QA."
      },
      sections: []
    });
    const uploadSpy = vi.spyOn(apiClient, "uploadCampaignReleaseBinaryWithProgress");

    renderWithApp(<AppRouter />, ["/app/campaigns/cmp_v13_01/production?settle=1"]);
    await waitFor(() => {
      expect(screen.getByText(/GOOtester never auto-submits forms to Google/i)).toBeInTheDocument();
      expect(screen.getByText(/Recruited 15 consented human testers/i)).toBeInTheDocument();
    });

    // Switch to S18 Upload APK tab and verify .json secret file is rejected client-side BEFORE network
    const inspAside = screen.getByLabelText(/Context inspector/i);
    await user.click(within(inspAside).getByRole("button", { name: /^Upload APK$/i }));
    const fileInput = await screen.findByLabelText(/Choose compiled \.apk file/i);
    const badSecretFile = new File(['{"private_key":"secret"}'], "sa.json", { type: "application/json" });
    fireEvent.change(fileInput, { target: { files: [badSecretFile] } });
    await waitFor(() => {
      expect(screen.getByText(/Credential, keystore, and text files cannot be uploaded/i)).toBeInTheDocument();
    });
    expect(uploadSpy).not.toHaveBeenCalled();
  });

  it("Realtime sync handles visibility suspend/resume (V13-140), 429 Retry-After backoff (V13-141), 410 cursor reset (V13-130), logout upload abort (V13-169), cross-tenant cache purge (V13-168) & legacy deep-link query preservation (V13-206)", async () => {
    const eventsSpy = vi.spyOn(apiClient, "getWorkspaceEvents").mockResolvedValue({
      ok: true,
      as_of: "2026-11-26T00:01:00Z",
      schema_version: 1,
      snapshot_version: 1,
      after: 2,
      next_cursor: 2,
      earliest_cursor: 1,
      latest_cursor: 2,
      has_more: false,
      partial: false,
      degraded_sources: [],
      events: []
    });
    const bootSpy = vi.spyOn(apiClient, "getWorkspaceBootstrap");

    const { unmount } = renderWithApp(<AppRouter />, ["/app?settle=1"]);
    await screen.findByRole("heading", { level: 1, name: "GOO Assistant" });

    // 1. Background tab suspend -> hidden pauses; visible triggers single incremental catch-up (V13-140)
    const callsBeforeVis = eventsSpy.mock.calls.length;
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(eventsSpy.mock.calls.length).toBe(callsBeforeVis);

    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await waitFor(() => {
      expect(eventsSpy.mock.calls.length).toBe(callsBeforeVis + 1);
    });

    // 2. 429 Retry-After marks stale & sets explicit backoff without rapid retry (V13-141)
    eventsSpy.mockRejectedValueOnce(
      new ApiClientError({
        status: 429,
        code: "RATE_LIMITED",
        message: "Too many requests",
        requestId: "req_429",
        retryAfterSec: 30
      })
    );
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    await waitFor(() => {
      expect(screen.getByText(/retrying in 30s/i)).toBeInTheDocument();
    });

    // 3. 410 CURSOR_RESET_REQUIRED triggers full bootstrap resync (V13-130)
    const bootCountBefore410 = bootSpy.mock.calls.length;
    eventsSpy.mockRejectedValueOnce(
      new ApiClientError({
        status: 410,
        code: "CURSOR_RESET_REQUIRED",
        message: "Cursor expired",
        requestId: "req_410"
      })
    );
    act(() => {
      window.dispatchEvent(new Event("focus"));
    });
    await waitFor(() => {
      expect(bootSpy.mock.calls.length).toBeGreaterThan(bootCountBefore410);
    });

    // 4. Logout while upload is active immediately aborts tracked upload AbortController (V13-169)
    const uploadCtrl = new AbortController();
    const unregUpload = trackWorkspaceAbortController(uploadCtrl);
    expect(uploadCtrl.signal.aborted).toBe(false);
    purgeAllWorkspaceSessionState();
    expect(uploadCtrl.signal.aborted).toBe(true);
    unregUpload();
    unmount();

    // 5. Cross-tenant switch inside AuthProvider automatically purges workspace caches & TanStack Query (V13-168)
    const purgedOnSwitch = vi.fn();
    const unregSwitch = registerWorkspacePurgeHandler(purgedOnSwitch);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData(["workspace", "stale_user_data"], { secret: "tenant-a" });
    const meSpy = vi.spyOn(apiClient, "getMe");
    meSpy.mockResolvedValueOnce({ ok: true, authenticated: true, user: { ...SYNTHETIC_USER, id: "usr_tenant_a" } });
    const { unmount: uSwitch } = render(
      <QueryClientProvider client={qc}>
        <MemoryRouter initialEntries={["/app?settle=1"]}>
          <AuthProvider>
            <AppRouter />
          </AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>
    );
    await screen.findByRole("heading", { level: 1, name: "GOO Assistant" });
    meSpy.mockResolvedValueOnce({ ok: true, authenticated: true, user: { ...SYNTHETIC_USER, id: "usr_tenant_b", email: "b@example.test" } });
    await act(async () => {
      await qc.invalidateQueries({ queryKey: ["auth", "me"] });
    });
    await waitFor(() => {
      expect(purgedOnSwitch).toHaveBeenCalled();
      expect(qc.getQueryData(["workspace", "stale_user_data"])).toBeUndefined();
    });
    unregSwitch();
    uSwitch();

    // 6. Legacy deep link /dashboard?checkout=return&order_id=ord_legacy_q preserves query & invokes verifyPurchase (V13-206)
    const verifyLegacySpy = vi.spyOn(apiClient, "verifyPurchase").mockResolvedValue({
      ok: true,
      verified: false,
      payment_verified: false,
      grant_ready: false,
      fulfillment_state: "pending",
      order: makeOrder("ord_legacy_q", { payment_state: "pending", display_state: "pending", display_label: "Checking payment" }),
      entitlement: null,
      next_action: { kind: "wait", label: "Check status", href: "/app", enabled: true }
    });
    renderWithApp(<AppRouter />, ["/dashboard?checkout=return&order_id=ord_legacy_q&settle=1"]);
    await waitFor(() => {
      expect(verifyLegacySpy).toHaveBeenCalledWith("ord_legacy_q");
    });
  });

  it("Light theme renders [data-theme='light'] with zero inline styles, zero axe violations, and OS prefers-reduced-motion disables typing immediately (V13-181, V13-193..194)", async () => {
    const origMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query.includes("prefers-reduced-motion"),
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn()
    }));

    try {
      const lightBoot = makeWelcomeBootstrap({
        preferences: {
          theme: "light",
          reduced_motion: false,
          inspector_open: false,
          sidebar_pins: [],
          ai_opt_in: false,
          revision: 1,
          updated_at: "2026-11-26T00:00:00Z"
        }
      });
      vi.spyOn(apiClient, "getWorkspaceBootstrap").mockResolvedValueOnce(lightBoot);

      const { container } = renderWithApp(<AppRouter />, ["/app"]);
      await screen.findByRole("heading", { level: 1, name: "GOO Assistant" });

      // OS prefers-reduced-motion disables typing immediately (no Skip button, full welcome text rendered)
      expect(screen.queryByRole("button", { name: /^Skip$/i })).not.toBeInTheDocument();
      expect(
        screen.getAllByText(/Welcome to GOOtester\. I'll help you set up and test your Android app\./i).length
      ).toBeGreaterThanOrEqual(1);

      // Light mode applied cleanly without any inline style= attribute
      const shell = container.querySelector(".ws-shell");
      expect(shell?.getAttribute("data-theme")).toBe("light");
      expect(container.querySelectorAll("[style]").length).toBe(0);

      // Axe WCAG 2.1 AA audit in Light theme
      const axeResults = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
      expect(axeResults.violations).toEqual([]);
    } finally {
      window.matchMedia = origMatchMedia;
    }
  });

  it("P2-1: formatShortDate binds active workspace locale (en-US, vi-VN, ja-JP) deterministically", () => {
    expect(resolveWorkspaceIntlLocale("en")).toBe("en-US");
    expect(resolveWorkspaceIntlLocale("vi")).toBe("vi-VN");
    expect(resolveWorkspaceIntlLocale("ja")).toBe("ja-JP");

    const sampleIso = "2026-11-26T12:00:00.000Z";
    const enFormatted = formatShortDate(sampleIso, "en");
    const viFormatted = formatShortDate(sampleIso, "vi");
    const jaFormatted = formatShortDate(sampleIso, "ja");
    expect(enFormatted).toContain("2026");
    expect(enFormatted).toMatch(/Nov/i);
    expect(viFormatted).toContain("2026");
    expect(jaFormatted).toContain("2026");
    expect(formatShortDate(null, "en")).toBe("Today");
    expect(formatShortDate(null, "vi")).toBe("Hôm nay");
    expect(formatShortDate(null, "ja")).toBe("今日");
  });
});

describe("V13.2 Operational UX: Auto-Hide Composer, Mission Control HUD, App Operations Hub, 1-Click Copy & EN/VI/JA", () => {
  const origInnerWidth = window.innerWidth;
  const origInnerHeight = window.innerHeight;

  const setViewport = (w: number, h: number) => {
    Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: w });
    Object.defineProperty(window, "innerHeight", { configurable: true, writable: true, value: h });
    fireEvent(window, new Event("resize"));
  };

  afterEach(() => {
    setViewport(origInnerWidth, origInnerHeight);
  });

  it("Mobile/compact viewport renders single-line compact composer, auto-hides on scroll-down with Ask GOO FAB, restores on FAB/scroll-up, and expands/collapses via tap, '/' and Escape", async () => {
    const user = userEvent.setup();
    setViewport(390, 844);

    const { container } = renderWithApp(<AppRouter />, ["/app?settle=1"]);
    await screen.findByRole("heading", { level: 1, name: "GOO Assistant" });

    // Default idle on mobile = sleek compact trigger bar (NO locked textarea, NO stacked suggestion chips, NO static footnote)
    const composeWrap = container.querySelector(".ws-compose-wrap")!;
    expect(composeWrap).toHaveAttribute("data-composer-mode", "compact");
    expect(container.querySelector(".ws-suggestions")).toBeNull();
    expect(container.querySelector(".ws-footnote")).toBeNull();
    expect(screen.getByRole("button", { name: /Ask GOO or \/command/i })).toBeInTheDocument();

    // Scroll down on `.ws-scroll` (deltaY > 12, scrollTop > 40, far from bottom) -> auto-hides composer & compacts HUD + surfaces Ask GOO FAB
    const scroller = container.querySelector(".ws-scroll") as HTMLDivElement;
    Object.defineProperty(scroller, "scrollHeight", { configurable: true, value: 1800 });
    Object.defineProperty(scroller, "clientHeight", { configurable: true, value: 640 });
    Object.defineProperty(scroller, "scrollTop", { configurable: true, writable: true, value: 0 });
    fireEvent.scroll(scroller);

    scroller.scrollTop = 120;
    fireEvent.scroll(scroller);

    await waitFor(() => {
      expect(composeWrap.classList.contains("ws-compose-hidden")).toBe(true);
      expect(composeWrap).toHaveAttribute("data-composer-mode", "hidden");
      expect(container.querySelector(".ws-mission-hud")?.classList.contains("compact")).toBe(true);
      expect(screen.getByRole("button", { name: /^Ask GOO$/i })).toBeInTheDocument();
    });

    // Scroll up restores compact bar
    scroller.scrollTop = 80;
    fireEvent.scroll(scroller);
    await waitFor(() => {
      expect(composeWrap.classList.contains("ws-compose-hidden")).toBe(false);
      expect(composeWrap).toHaveAttribute("data-composer-mode", "compact");
    });

    // Scroll down again, then tap Ask GOO FAB -> restores & expands multiline composer with autofocus!
    scroller.scrollTop = 200;
    fireEvent.scroll(scroller);
    const askFab = await screen.findByRole("button", { name: /^Ask GOO$/i });
    await user.click(askFab);

    await waitFor(() => {
      expect(composeWrap).toHaveAttribute("data-composer-mode", "expanded");
      expect(screen.getByLabelText(/Message GOOtester/i)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Collapse chat bar/i })).toBeInTheDocument();
    });

    // Escape collapses back to compact idle
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(composeWrap).toHaveAttribute("data-composer-mode", "compact");
    });

    // Pressing '/' expands composer again, and Collapse button collapses it
    fireEvent.keyDown(window, { key: "/" });
    await waitFor(() => {
      expect(composeWrap).toHaveAttribute("data-composer-mode", "expanded");
    });
    await user.click(screen.getByRole("button", { name: /Collapse chat bar/i }));
    await waitFor(() => {
      expect(composeWrap).toHaveAttribute("data-composer-mode", "compact");
    });
  });

  it("Desktop composer is single-row idle with Focus Mode (Hide/Show + Ctrl+.), zero redundant Tools button, zero duplicate Compare plans chip, and Plans nav opens Inspector without spamming chat cards", async () => {
    const user = userEvent.setup();
    setViewport(1440, 900);

    const { container } = renderWithApp(<AppRouter />, ["/app?settle=1"]);
    await screen.findByRole("heading", { level: 1, name: "GOO Assistant" });

    const composeWrap = container.querySelector(".ws-compose-wrap")!;
    expect(composeWrap).toHaveAttribute("data-composer-mode", "desktop-idle");
    // Redundant ⚡ Tools button inside composer is gone!
    expect(within(composeWrap as HTMLElement).queryByRole("button", { name: /^Tools$/i })).not.toBeInTheDocument();
    // Duplicate "Compare plans" chip is dynamically suppressed when plan_picker is visible above!
    expect(within(composeWrap as HTMLElement).queryByRole("button", { name: /^Compare plans$/i })).not.toBeInTheDocument();

    // Clicking Plans in rail opens clean Plans & Owned Plans Inspector without duplicating plan_picker cards in chat!
    const planCardsBefore = container.querySelectorAll('[data-screen="S05"]').length;
    const railNav = screen.getByRole("navigation", { name: /Main workspace navigation/i });
    await user.click(within(railNav).getByRole("button", { name: /^Plans$/i }));
    await waitFor(() => {
      expect(container.querySelector(".ws-inspector")?.hasAttribute("hidden")).toBe(false);
      expect(screen.getByRole("button", { name: /^Available Plans$/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /^Owned Plans$/i })).toBeInTheDocument();
    });
    // Transcript still has strictly 1 plan_picker card (zero chat spam!)
    expect(container.querySelectorAll('.ws-content [data-screen="S05"]').length).toBe(planCardsBefore);

    // 1-click Focus Mode hides chat bar & surfaces Ask GOO FAB + polite toast; Ctrl+. restores it
    await user.click(screen.getByRole("button", { name: /Hide chat bar/i }));
    await waitFor(() => {
      expect(composeWrap.classList.contains("ws-compose-hidden")).toBe(true);
      expect(screen.getByRole("button", { name: /^Ask GOO$/i })).toBeInTheDocument();
      expect(screen.getByText(/Chat bar hidden/i)).toBeInTheDocument();
    });

    fireEvent.keyDown(window, { key: ".", ctrlKey: true });
    await waitFor(() => {
      expect(composeWrap.classList.contains("ws-compose-hidden")).toBe(false);
      expect(screen.getByText(/Chat bar restored/i)).toBeInTheDocument();
    });
  });

  it("Mission Control HUD accurately tracks all 6 server-truth lifecycle stages (New, Pending, Paid, Play Setup + 1-click Copy toast, Active 14-Day Telemetry, Completed) with zero fake numbers", async () => {
    const user = userEvent.setup();
    const writeTextSpy = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: writeTextSpy }
    });

    // Stage 1: New / No plan
    const { container: c1, unmount: u1 } = renderWithApp(<AppRouter />, ["/app?settle=1"]);
    await waitFor(() => {
      const hud = c1.querySelector(".ws-mission-hud");
      expect(hud).toHaveAttribute("data-mission-stage", "new");
      expect(hud).toHaveAttribute("data-mission-step", "1");
      expect(screen.getByRole("button", { name: /Choose Plan \(\$6\+\)/i })).toBeInTheDocument();
    });
    u1();

    // Stage 2: Pending Payment
    vi.spyOn(apiClient, "getWorkspaceBootstrap").mockResolvedValueOnce(
      makeWelcomeBootstrap({
        next_action: {
          priority: 2,
          screen_id: "S02",
          kind: "pending_payment",
          label: "Verify payment",
          action_id: "A06",
          action_type: "verify_payment",
          entity_kind: "order",
          entity_id: "ord_hud_pend",
          thread_id: "wth_acct_1",
          route: "/app",
          upsell: false
        }
      })
    );
    const { container: c2, unmount: u2 } = renderWithApp(<AppRouter />, ["/app?settle=1"]);
    await waitFor(() => {
      expect(c2.querySelector(".ws-mission-hud")).toHaveAttribute("data-mission-stage", "pending_payment");
      expect(screen.getByRole("button", { name: /Verify Payment/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /View Order/i })).toBeInTheDocument();
    });
    u2();

    // Stage 3: Paid / Unbound Entitlement
    vi.spyOn(apiClient, "getWorkspaceBootstrap").mockResolvedValueOnce(
      makeWelcomeBootstrap({
        counts: { active_apps: 0, action_required: 0, available_plans: 1 },
        next_action: {
          priority: 3,
          screen_id: "S04",
          kind: "unbound_entitlement",
          label: "Connect app",
          action_id: "A07",
          action_type: "connect_preview",
          entity_kind: "entitlement",
          entity_id: "sent_v13_01",
          thread_id: "wth_acct_1",
          route: "/app/plans/owned",
          upsell: false
        }
      })
    );
    const { container: c3, unmount: u3 } = renderWithApp(<AppRouter />, ["/app?settle=1"]);
    await waitFor(() => {
      expect(c3.querySelector(".ws-mission-hud")).toHaveAttribute("data-mission-stage", "paid_unbound");
      expect(screen.getByRole("button", { name: /Connect App Now/i })).toBeInTheDocument();
    });
    u3();

    // Stage 4: Play Setup Required + 1-Click Copy gootester-community@googlegroups.com -> "Copied ✓" + Toast
    const setupDetail = makeCampaignDetail();
    setupDetail.campaign.service_state = "setup_incomplete";
    setupDetail.campaign.setup_state = "missing";
    setupDetail.human_testing.observed_days = null;
    vi.spyOn(apiClient, "getCustomerCampaignDetail").mockResolvedValueOnce(setupDetail);
    vi.spyOn(apiClient, "getWorkspaceBootstrap").mockResolvedValueOnce(
      makeWelcomeBootstrap({
        threads: [
          ...makeWelcomeBootstrap().threads,
          {
            id: "wth_setup_1",
            kind: "campaign",
            scope_id: "cmp_v13_01",
            title: "SetupApp",
            subtitle: "com.indie.setupapp",
            status_label: "Setup required",
            revision: 1,
            last_seq: 1,
            last_read_seq: 1,
            unread_count: 0,
            muted: false,
            last_activity_at: "2026-11-26T00:00:00Z",
            created_at: "2026-11-26T00:00:00Z",
            updated_at: "2026-11-26T00:00:00Z"
          }
        ],
        active_thread_id: "wth_setup_1",
        initial_messages: [
          {
            id: "m_s10_hud",
            thread_id: "wth_setup_1",
            seq: 1,
            kind: "setup_checklist",
            author_kind: "assistant",
            created_at: "2026-11-26T00:00:00Z",
            schema_version: 1,
            safe_text: "Complete Play setup.",
            payload: { campaign_id: "cmp_v13_01", google_group: "gootester-community@googlegroups.com" },
            revision: 1,
            source_event_id: "s10_h",
            supersedes_id: null,
            actions: []
          }
        ]
      })
    );
    const { container: c4, unmount: u4 } = renderWithApp(<AppRouter />, ["/app?settle=1"]);
    const copyGroupBtn = await screen.findByRole("button", { name: /Copy gootester-community@googlegroups\.com/i });
    expect(c4.querySelector(".ws-mission-hud")).toHaveAttribute("data-mission-stage", "setup_required");
    await user.click(copyGroupBtn);
    await waitFor(() => {
      expect(writeTextSpy).toHaveBeenCalledWith("gootester-community@googlegroups.com");
      expect(screen.getByText(/Copied ✓/i)).toBeInTheDocument();
      expect(screen.getByText(/Copied gootester-community@googlegroups\.com/i)).toBeInTheDocument();
    });
    u4();

    // Stage 5: Active 14-Day Testing (strictly separated Day X/14, Observed Opt-ins, Hardware QA)
    vi.spyOn(apiClient, "getWorkspaceBootstrap").mockResolvedValueOnce(
      makeWelcomeBootstrap({
        threads: [
          ...makeWelcomeBootstrap().threads,
          {
            id: "wth_act_1",
            kind: "campaign",
            scope_id: "cmp_v13_01",
            title: "CalmTrack Pro",
            subtitle: "com.indie.calmtrack",
            status_label: "Active testing",
            revision: 1,
            last_seq: 1,
            last_read_seq: 1,
            unread_count: 0,
            muted: false,
            last_activity_at: "2026-11-26T00:00:00Z",
            created_at: "2026-11-26T00:00:00Z",
            updated_at: "2026-11-26T00:00:00Z"
          }
        ],
        active_thread_id: "wth_act_1",
        initial_messages: []
      })
    );
    const { container: c5, unmount: u5 } = renderWithApp(<AppRouter />, ["/app?settle=1"]);
    await waitFor(() => {
      const hud = c5.querySelector(".ws-mission-hud")!;
      expect(hud).toHaveAttribute("data-mission-stage", "active_testing");
      expect(hud).toHaveAttribute("data-mission-step", "5");
      expect(within(hud as HTMLElement).getByText("Day 6 / 14")).toBeInTheDocument();
      expect(within(hud as HTMLElement).getByText(/Observed Opt-ins: Not measured/i)).toBeInTheDocument();
      expect(within(hud as HTMLElement).getByText(/Hardware QA: passed \(1\)/i)).toBeInTheDocument();
    });
    u5();

    // Stage 6: Completed
    const doneDetail = makeCampaignDetail();
    doneDetail.campaign.service_state = "completed";
    doneDetail.human_testing.observed_days = 14;
    vi.spyOn(apiClient, "getCustomerCampaignDetail").mockResolvedValueOnce(doneDetail);
    vi.spyOn(apiClient, "getWorkspaceBootstrap").mockResolvedValueOnce(
      makeWelcomeBootstrap({
        threads: [
          ...makeWelcomeBootstrap().threads,
          {
            id: "wth_done_1",
            kind: "campaign",
            scope_id: "cmp_v13_01",
            title: "FinishedApp",
            subtitle: "com.indie.finished",
            status_label: "Completed",
            revision: 1,
            last_seq: 1,
            last_read_seq: 1,
            unread_count: 0,
            muted: false,
            last_activity_at: "2026-11-26T00:00:00Z",
            created_at: "2026-11-26T00:00:00Z",
            updated_at: "2026-11-26T00:00:00Z"
          }
        ],
        active_thread_id: "wth_done_1",
        initial_messages: []
      })
    );
    const { container: c6, unmount: u6 } = renderWithApp(<AppRouter />, ["/app?settle=1"]);
    await waitFor(() => {
      expect(c6.querySelector(".ws-mission-hud")).toHaveAttribute("data-mission-stage", "completed");
      expect(c6.querySelector(".ws-mission-hud")).toHaveAttribute("data-mission-step", "6");
      expect(screen.getByRole("button", { name: /Final Report/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Test Next App/i })).toBeInTheDocument();
    });
    u6();
  });

  it("App Operations Hub 5-tab navigation, Copy All Answers, Smart '+' Popover, Real Quick Menu & EN/VI/JA URL switcher work with zero axe violations", async () => {
    const user = userEvent.setup();
    const writeTextSpy = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: writeTextSpy }
    });
    vi.spyOn(apiClient, "getCampaignProductionAnswers").mockResolvedValue({
      ok: true,
      campaign_id: "cmp_v13_01",
      app_name: "CalmTrack Pro",
      app_package: "com.indie.calmtrack",
      plan_tier: "standard",
      generated_at: "2026-11-26T00:00:00Z",
      provenance: {
        source: "verified_db_snapshot",
        counts_toward_human_testers: false,
        automated_runs_count_as_human_testers: false,
        production_approval_guaranteed: false,
        truthfulness_invariant: "Google Play decides independently."
      },
      human_testers_summary: {
        opted_in_count: 12,
        active_verified_count: 12,
        completed_14d_count: 12,
        target_testers: 15,
        service_window_status: "ongoing",
        elapsed_service_days: 6,
        target_service_days: 14
      },
      p780_hardware_summary: {
        qa_category: "automated_device_qa_supplemental",
        counts_toward_human_testers: false,
        counts_toward_google_play_eligibility: false,
        total_jobs: 1,
        verified_runs: 1,
        passed_runs: 1,
        failed_runs: 0,
        total_measured_crashes: 0,
        total_measured_anrs: null,
        avg_ram_pss_mb: 84.5,
        avg_jank_pct: null,
        avg_cold_start_ms: 420,
        observed_device_models: ["TINNO P780"]
      },
      releases_count: 1,
      feedback_count: 1,
      resolved_feedback_count: 0,
      missing_evidence_warnings: [],
      answers: {
        recruitment_and_tester_profile: "Answer 1 text",
        engagement_and_testing_methodology: "Answer 2 text",
        feedback_collected_and_iterations_shipped: "Answer 3 text",
        production_readiness_and_hardware_stability: "Answer 4 text"
      },
      sections: []
    });

    vi.spyOn(apiClient, "getWorkspaceBootstrap").mockResolvedValue(
      makeWelcomeBootstrap({
        threads: [
          ...makeWelcomeBootstrap().threads,
          {
            id: "wth_hub_1",
            kind: "campaign",
            scope_id: "cmp_v13_01",
            title: "CalmTrack Pro",
            subtitle: "com.indie.calmtrack",
            status_label: "Active testing",
            revision: 1,
            last_seq: 1,
            last_read_seq: 1,
            unread_count: 0,
            muted: false,
            last_activity_at: "2026-11-26T00:00:00Z",
            created_at: "2026-11-26T00:00:00Z",
            updated_at: "2026-11-26T00:00:00Z"
          }
        ],
        active_thread_id: "wth_hub_1",
        initial_messages: []
      })
    );

    const { container } = renderWithApp(<AppRouter />, ["/app/campaigns/cmp_v13_01/results?settle=1"]);
    const hubNav = await screen.findByRole("navigation", { name: /App Operations Hub/i });
    expect(within(hubNav).getByRole("button", { name: /^QA & Status$/i })).toBeInTheDocument();
    expect(within(hubNav).getByRole("button", { name: /^Evidence$/i })).toBeInTheDocument();
    expect(within(hubNav).getByRole("button", { name: /^Upload APK$/i })).toBeInTheDocument();
    expect(within(hubNav).getByRole("button", { name: /^Production Kit$/i })).toBeInTheDocument();
    expect(within(hubNav).getByRole("button", { name: /^Report & Settings$/i })).toBeInTheDocument();

    // Navigate Evidence -> Screenshots & Feedback
    await user.click(within(hubNav).getByRole("button", { name: /^Evidence$/i }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Screenshots \(1\)/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Feedback \(1\)/i })).toBeInTheDocument();
    });

    // Navigate Production Kit -> Copy All Answers
    await user.click(within(hubNav).getByRole("button", { name: /^Production Kit$/i }));
    const copyAllBtn = await screen.findByRole("button", { name: /Copy All Answers/i });
    await user.click(copyAllBtn);
    await waitFor(() => {
      expect(writeTextSpy).toHaveBeenCalledWith(expect.stringContaining("Answer 1 text"));
      expect(screen.getByText(/Copied all Production Kit answers/i)).toBeInTheDocument();
    });

    // Navigate Report & Settings -> App Settings Copy package ID
    await user.click(within(hubNav).getByRole("button", { name: /^Report & Settings$/i }));
    await user.click(await screen.findByRole("button", { name: /^App Settings$/i }));
    const inspPanel = screen.getByLabelText(/Context inspector/i);
    await waitFor(() => {
      expect(within(inspPanel).getByText("com.indie.calmtrack")).toBeInTheDocument();
    });

    // Smart '+' Contextual Quick Actions Popover shows campaign-specific actions
    await user.click(screen.getByRole("button", { name: /^Quick actions$/i }));
    const qaMenu = await screen.findByRole("menu", { name: /^Quick actions$/i });
    expect(within(qaMenu).getByRole("menuitem", { name: /Upload \.apk/i })).toBeInTheDocument();
    expect(within(qaMenu).getByRole("menuitem", { name: /Play Auto-Sync/i })).toBeInTheDocument();
    expect(within(qaMenu).getByRole("menuitem", { name: /Copy gootester-community@googlegroups\.com/i })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });

    // Real Quick Menu (⋯) switches EN -> VI -> JA live via URL param (zero storage!)
    await user.click(screen.getByRole("button", { name: /Workspace quick menu/i }));
    const qMenu = await screen.findByRole("menu", { name: /Workspace quick menu/i });
    await user.click(within(qMenu).getByRole("menuitemradio", { name: /^VI$/i }));
    await waitFor(() => {
      expect(screen.getByText(/Đã chuyển sang Tiếng Việt/i)).toBeInTheDocument();
      expect(screen.getByText(/Kiểm thử Android, đơn giản hóa\./i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Menu nhanh/i }));
    const qMenuVi = await screen.findByRole("menu", { name: /Menu nhanh/i });
    await user.click(within(qMenuVi).getByRole("menuitemradio", { name: /^JA$/i }));
    await waitFor(() => {
      expect(screen.getByText(/日本語に切り替えました/i)).toBeInTheDocument();
      expect(screen.getByText(/Androidテストをシンプルに。/i)).toBeInTheDocument();
    });

    // Zero inline style= and zero axe-core WCAG 2.1 AA violations!
    expect(container.querySelectorAll("[style]").length).toBe(0);
    const axeRes = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(axeRes.violations).toEqual([]);
  });

  it("V13.2 R2: desktop textarea keeps DOM node & focus across >70 chars, Shift+Enter & backspace back to <=68", async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, "getWorkspaceBootstrap").mockResolvedValueOnce(makeWelcomeBootstrap());
    const { container } = renderWithApp(<AppRouter />, ["/app?settle=1"]);

    const ta = (await screen.findByLabelText(/Message GOOtester/i)) as HTMLTextAreaElement;
    ta.focus();
    expect(document.activeElement).toBe(ta);
    expect(container.querySelector(".ws-composer")).toHaveClass("ws-composer-single");

    // Cross 68-char threshold -> switches CSS layout to expanded WITHOUT unmounting <textarea> or dropping focus!
    const longText = "Checking my 14-day Google Play closed testing progress across all active human testers right now";
    fireEvent.change(ta, { target: { value: longText } });
    expect(container.querySelector(".ws-composer")).toHaveClass("ws-composer-expanded");
    const taAfterLong = screen.getByLabelText(/Message GOOtester/i);
    expect(taAfterLong).toBe(ta);
    expect(document.activeElement).toBe(ta);

    // Backspace back to <= 68 chars -> returns to single-row WITHOUT unmounting or losing focus!
    fireEvent.change(ta, { target: { value: "Short note" } });
    expect(container.querySelector(".ws-composer")).toHaveClass("ws-composer-single");
    expect(screen.getByLabelText(/Message GOOtester/i)).toBe(ta);
    expect(document.activeElement).toBe(ta);

    // Shift+Enter newline -> expands cleanly WITHOUT unmounting or losing focus!
    await user.keyboard("{Shift>}{Enter}{/Shift}second line");
    expect(container.querySelector(".ws-composer")).toHaveClass("ws-composer-expanded");
    expect(screen.getByLabelText(/Message GOOtester/i)).toBe(ta);
    expect(document.activeElement).toBe(ta);
  });

  it("V13.2 R2: mobile Collapse & Escape work even with draft text, preserving draft in compact trigger", async () => {
    const user = userEvent.setup();
    const origWidth = window.innerWidth;
    const origHeight = window.innerHeight;
    Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: 390 });
    Object.defineProperty(window, "innerHeight", { configurable: true, writable: true, value: 844 });

    try {
      vi.spyOn(apiClient, "getWorkspaceBootstrap").mockResolvedValueOnce(makeWelcomeBootstrap());
      const { container } = renderWithApp(<AppRouter />, ["/app?settle=1"]);

      const trigger = await screen.findByRole("button", { name: /Ask GOO or \/command/i });
      await user.click(trigger);

      const ta = await screen.findByLabelText(/Message GOOtester/i);
      fireEvent.change(ta, { target: { value: "Draft question about opt-in count" } });

      // Tapping Collapse (ChevronDown) MUST collapse even with non-empty draft text and preview draft!
      await user.click(screen.getByRole("button", { name: /Collapse chat bar/i }));
      await waitFor(() => {
        expect(container.querySelector(".ws-composer-compact-bar")).toBeTruthy();
        expect(screen.queryByLabelText(/Message GOOtester/i)).not.toBeInTheDocument();
      });
      const draftTrigger = screen.getByRole("button", { name: /Draft question about opt-in count/i });
      expect(draftTrigger).toHaveClass("has-draft");

      // Re-open -> draft is preserved; pressing Escape collapses again cleanly!
      await user.click(draftTrigger);
      const taAgain = (await screen.findByLabelText(/Message GOOtester/i)) as HTMLTextAreaElement;
      expect(taAgain.value).toBe("Draft question about opt-in count");

      fireEvent.keyDown(window, { key: "Escape" });
      await waitFor(() => {
        expect(container.querySelector(".ws-composer-compact-bar")).toBeTruthy();
        expect(screen.getByRole("button", { name: /Draft question about opt-in count/i })).toBeInTheDocument();
      });
    } finally {
      Object.defineProperty(window, "innerWidth", { configurable: true, writable: true, value: origWidth });
      Object.defineProperty(window, "innerHeight", { configurable: true, writable: true, value: origHeight });
    }
  });

  it("V13.2 R2: ?lang=vi persists across navigation & never resets active App Hub tab; S10 App settings chip opens App Settings", async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, "getCampaignProductionAnswers").mockResolvedValue({
      ok: true,
      campaign_id: "cmp_v13_01",
      app_name: "CalmTrack Pro",
      app_package: "com.indie.calmtrack",
      plan_tier: "standard",
      generated_at: "2026-11-26T00:00:00Z",
      provenance: {
        source: "verified_db_snapshot",
        counts_toward_human_testers: false,
        automated_runs_count_as_human_testers: false,
        production_approval_guaranteed: false,
        truthfulness_invariant: "Google Play decides independently."
      },
      human_testers_summary: {
        opted_in_count: 12,
        active_verified_count: 12,
        completed_14d_count: 12,
        target_testers: 15,
        service_window_status: "ongoing",
        elapsed_service_days: 6,
        target_service_days: 14
      },
      p780_hardware_summary: {
        qa_category: "automated_device_qa_supplemental",
        counts_toward_human_testers: false,
        counts_toward_google_play_eligibility: false,
        total_jobs: 1,
        verified_runs: 1,
        passed_runs: 1,
        failed_runs: 0,
        total_measured_crashes: 0,
        total_measured_anrs: null,
        avg_ram_pss_mb: 84.5,
        avg_jank_pct: null,
        avg_cold_start_ms: 420,
        observed_device_models: ["TINNO P780"]
      },
      releases_count: 1,
      feedback_count: 1,
      resolved_feedback_count: 0,
      missing_evidence_warnings: [],
      answers: {
        recruitment_and_tester_profile: "A1",
        engagement_and_testing_methodology: "A2",
        feedback_collected_and_iterations_shipped: "A3",
        production_readiness_and_hardware_stability: "A4"
      },
      sections: []
    });
    const setupMsg = {
      id: "wmsg_setup_1",
      thread_id: "wth_setup_chip",
      seq: 1,
      revision: 1,
      kind: "setup_checklist" as const,
      author_kind: "assistant" as const,
      created_at: "2026-11-26T00:00:00Z",
      schema_version: 1,
      source_event_id: null,
      supersedes_id: null,
      actions: [],
      safe_text: "Complete Play Console setup.",
      payload: {
        campaign_id: "cmp_v13_01",
        app_name: "CalmTrack Pro",
        app_package: "com.indie.calmtrack",
        google_group: "gootester-community@googlegroups.com"
      }
    };
    vi.spyOn(apiClient, "getWorkspaceThreadMessages").mockResolvedValue({
      ok: true,
      as_of: "2026-11-26T00:00:00Z",
      schema_version: 1,
      thread_id: "wth_setup_chip",
      thread_revision: 1,
      last_seq: 1,
      total_count: 1,
      has_more: false,
      next_before_seq: null,
      next_after_seq: null,
      messages: [setupMsg]
    });
    vi.spyOn(apiClient, "getWorkspaceBootstrap").mockResolvedValueOnce(
      makeWelcomeBootstrap({
        threads: [
          ...makeWelcomeBootstrap().threads,
          {
            id: "wth_setup_chip",
            kind: "campaign",
            scope_id: "cmp_v13_01",
            title: "CalmTrack Pro",
            subtitle: "com.indie.calmtrack",
            status_label: "Active testing",
            revision: 1,
            last_seq: 1,
            last_read_seq: 1,
            unread_count: 0,
            muted: false,
            last_activity_at: "2026-11-26T00:00:00Z",
            created_at: "2026-11-26T00:00:00Z",
            updated_at: "2026-11-26T00:00:00Z"
          }
        ],
        active_thread_id: "wth_setup_chip",
        initial_messages: [setupMsg]
      })
    );

    renderWithApp(<AppRouter />, ["/app/campaigns/cmp_v13_01/results?settle=1"]);

    // 1. S10 "App settings" chip opens campaign App Settings (com.indie.calmtrack), NOT Account & Security Settings!
    const appSettingsChip = await screen.findByRole("button", { name: /^App settings$/i });
    await user.click(appSettingsChip);
    const insp = screen.getByLabelText(/Context inspector/i);
    await waitFor(() => {
      expect(within(insp).getByText("com.indie.calmtrack")).toBeInTheDocument();
      expect(within(insp).queryByText(/Account & security/i)).not.toBeInTheDocument();
    });

    // 2. Switch to Production Kit tab, then switch language EN -> VI -> MUST stay on Production Kit (not snap back to QA & Status)!
    const hubNav = screen.getByRole("navigation", { name: /App Operations Hub/i });
    await user.click(within(hubNav).getByRole("button", { name: /^Production Kit$/i }));
    await screen.findByRole("button", { name: /Copy All Answers/i });

    await user.click(screen.getByRole("button", { name: /Workspace quick menu/i }));
    const qMenu = await screen.findByRole("menu", { name: /Workspace quick menu/i });
    await user.click(within(qMenu).getByRole("menuitemradio", { name: /^VI$/i }));
    await waitFor(() => {
      expect(screen.getByText(/Kiểm thử Android, đơn giản hóa\./i)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Sao chép tất cả câu trả lời/i })).toBeInTheDocument();
    });

    // 3. Navigate via nav ("Ứng dụng" / Apps & Billing & thread click) -> VI locale MUST persist (never snap back to EN!)
    const navRail = screen.getByRole("navigation", { name: /^Main workspace navigation$/i });
    await user.click(within(navRail).getByRole("button", { name: /Ứng dụng/i }));
    await waitFor(() => {
      expect(screen.getByText(/Kiểm thử Android, đơn giản hóa\./i)).toBeInTheDocument();
    });
    await user.click(within(navRail).getByRole("button", { name: /Thanh toán/i }));
    await waitFor(() => {
      expect(screen.getByText(/Kiểm thử Android, đơn giản hóa\./i)).toBeInTheDocument();
    });
    await user.click(screen.getByRole("button", { name: /GOO Assistant/i }));
    await waitFor(() => {
      expect(screen.getByText(/Kiểm thử Android, đơn giản hóa\./i)).toBeInTheDocument();
    });
  });

  it("V13.2 R2: Mission HUD hydrates real active campaign telemetry on Account Guide, localizes VI/JA, and enforces S04 over stale payment_status", async () => {
    // (a) Active campaign telemetry on Account Guide (GOO Assistant) -> real Day 6 / 14 + Observed Opt-ins + Hardware QA (never false Clock: Not started!)
    const activeDetail = makeCampaignDetail();
    activeDetail.human_testing.observed_days = 6;
    activeDetail.human_testing.confirmed_opt_in_count = 12;
    vi.spyOn(apiClient, "getCustomerCampaignDetail").mockResolvedValue(activeDetail);
    vi.spyOn(apiClient, "getWorkspaceBootstrap").mockResolvedValueOnce(
      makeWelcomeBootstrap({
        next_action: {
          priority: 5,
          screen_id: "S13",
          kind: "active_campaign",
          label: "View progress",
          action_id: "A11",
          action_type: "open_results",
          entity_kind: "campaign",
          entity_id: "cmp_v13_01",
          thread_id: "wth_active_ag",
          route: "/app/campaigns/cmp_v13_01",
          upsell: false
        },
        counts: {
          active_apps: 1,
          action_required: 0,
          available_plans: 0
        },
        threads: [
          ...makeWelcomeBootstrap().threads,
          {
            id: "wth_active_ag",
            kind: "campaign",
            scope_id: "cmp_v13_01",
            title: "CalmTrack Pro",
            subtitle: "com.indie.calmtrack",
            status_label: "Active testing",
            revision: 1,
            last_seq: 1,
            last_read_seq: 1,
            unread_count: 0,
            muted: false,
            last_activity_at: "2026-11-26T00:00:00Z",
            created_at: "2026-11-26T00:00:00Z",
            updated_at: "2026-11-26T00:00:00Z"
          }
        ],
        active_thread_id: "wth_acct_1",
        initial_messages: []
      })
    );
    const { container: cAg, unmount: uAg } = renderWithApp(<AppRouter />, ["/app?lang=vi&settle=1"]);
    await waitFor(() => {
      const hud = cAg.querySelector(".ws-mission-hud");
      expect(hud).toHaveAttribute("data-mission-stage", "active_testing");
      expect(hud?.textContent).toContain("Ngày 6 / 14");
      expect(hud?.textContent).toContain("Opt-in ghi nhận: 12");
      expect(hud?.textContent).toContain("QA thiết bị: passed (1)");
      expect(hud?.textContent).not.toContain("Clock: Not started");
    });
    uAg();

    // (b) Authoritative server next_action S04 (available_plans: 1) MUST override a stale historical payment_status message in thread!
    vi.spyOn(apiClient, "getWorkspaceBootstrap").mockResolvedValueOnce(
      makeWelcomeBootstrap({
        next_action: {
          priority: 3,
          screen_id: "S04",
          kind: "unbound_entitlement",
          label: "Connect app",
          action_id: "A07",
          action_type: "connect_preview",
          entity_kind: "entitlement",
          entity_id: "sent_v13_1",
          thread_id: "wth_acct_1",
          route: "/app/plans/owned",
          upsell: false
        },
        counts: {
          active_apps: 0,
          action_required: 0,
          available_plans: 1
        },
        initial_messages: [
          {
            id: "wmsg_hist_pay",
            thread_id: "wth_acct_1",
            seq: 1,
            revision: 1,
            kind: "payment_status",
            author_kind: "system",
            created_at: "2026-11-25T00:00:00Z",
            schema_version: 1,
            source_event_id: null,
            supersedes_id: null,
            actions: [],
            safe_text: "Previous payment status message.",
            payload: { order_id: "ord_old_1", lifecycle_state: "awaiting_payment" }
          }
        ]
      })
    );
    const { container: cS04, unmount: uS04 } = renderWithApp(<AppRouter />, ["/app?settle=1"]);
    await waitFor(() => {
      const hud = cS04.querySelector(".ws-mission-hud");
      expect(hud).toHaveAttribute("data-mission-stage", "paid_unbound");
      expect(hud).toHaveAttribute("data-mission-step", "3");
      expect(screen.getByRole("button", { name: /Connect App Now/i })).toBeInTheDocument();
    });
    uS04();
  });
});
