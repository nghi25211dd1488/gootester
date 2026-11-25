import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "../hooks/useAuth";
import { AppRouter } from "../app/router";
import { apiClient, clearAdminStepUpToken } from "../api/client";
import type {
  AdminAnalyticsResponse,
  AdminOverviewResponse,
  AdminV12cHardwareOverviewResponse,
  AlertItem,
  CampaignDetailResponse,
  CampaignSummary,
  CostRecord,
  Order,
  RetestRefundRequest,
  SupportTicket,
  TesterRegistryProfile,
  UserProfile
} from "../api/types";
import {
  AdminAlertsPage,
  AdminAnalyticsPage,
  AdminAuditPage,
  AdminCampaignActivityPage,
  AdminCampaignDetailPage,
  AdminCostsPage,
  AdminDashboardPage,
  AdminDevicesPage,
  AdminJobsPage,
  AdminOrdersPage,
  AdminPaymentsPage,
  AdminPipelinePage,
  AdminRetestsRefundsPage,
  AdminSettingsPage,
  AdminSetupReviewPage,
  AdminSupportPage,
  AdminTestersPage,
  AdminUsersPage
} from "../routes/admin";
import {
  deriveHeartbeatFreshness,
  formatRedactedMetadata,
  getOpsStatusTone,
  isLeaseStale,
  isStepUpErrorCode,
  redactSensitiveText,
  safeOpsExternalHref
} from "../features/ops";

const ADMIN_USER: UserProfile = {
  id: "usr_admin_01",
  email: "ops-admin@example.test",
  name: "Ops Lead",
  role: "admin",
  email_verified: 1,
  stepup_verified: false
};

const CUSTOMER_USER: UserProfile = {
  id: "usr_cust_01",
  email: "indie-dev@example.test",
  name: "Indie Dev",
  role: "customer",
  email_verified: 1
};

const XSS_PAYLOAD = `<img src="x" onerror="window.__xss=1"><script>window.__xss=2</script>MaliciousPayload`;

function makeMockCampaignSummary(overrides: Partial<CampaignSummary> = {}): CampaignSummary {
  return {
    id: "camp_demo_01",
    app_name: "HabitPro Indie",
    app_package: "com.example.habitpro",
    release_id: "rel_01",
    version_name: "1.2.0",
    version_code: 12,
    tier: "standard",
    service_state: "active_testing",
    payment_state: "paid_verified",
    setup_state: "ready_for_recruitment",
    human_testing_state: "ongoing",
    provenance: "v12_verified",
    play_optin_url: "https://play.google.com/apps/testing/com.example.habitpro",
    google_group: "testers@gootester.com",
    next_action: { code: "view", label: "View status", href: "/admin/campaigns/camp_demo_01" },
    as_of: "2026-11-24T12:00:00Z",
    permissions: {
      can_edit_draft: false,
      can_change_plan: false,
      can_checkout: false,
      can_configure_setup: false,
      can_launch: false,
      can_report_google_decision: true,
      can_request_retest: false
    },
    owner_email_masked: "in***@example.test",
    created_at: "2026-11-10T10:00:00Z",
    updated_at: "2026-11-24T12:00:00Z",
    ...overrides
  };
}

function makeMockOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: "ord_demo_01",
    campaign_id: "camp_demo_01",
    app_name: "HabitPro Indie",
    app_package: "com.example.habitpro",
    tier: "standard",
    amount_minor: 2400,
    currency: "USD",
    environment: "test",
    provider: "dodopayments",
    provider_state: "paid",
    entitlement_state: "active",
    reconciliation_state: "matched",
    review_reason: null,
    dodo_session_id: "sess_test_123",
    dodo_payment_id: "pay_test_456",
    created_at: "2026-11-10T10:05:00Z",
    paid_at: "2026-11-10T10:06:00Z",
    ...overrides
  };
}

function makeMockOverview(overrides: Partial<AdminOverviewResponse> = {}): AdminOverviewResponse {
  return {
    ok: true,
    admin_user: ADMIN_USER,
    stepup_verified: false,
    metrics: {
      verified_revenue_cents: 2400,
      currency: "USD",
      paid_orders_count: 1,
      active_campaigns_count: 1,
      total_users_count: 3,
      approved_devices_count: 1,
      review_required_orders_count: 1,
      dead_letter_jobs_count: 1,
      open_support_tickets_count: 1,
      pending_setup_reviews_count: 1,
      pending_retest_refunds_count: 1
    },
    secret_status: {
      dodo_api_key_configured: true,
      dodo_webhook_secret_configured: true,
      worker_device_keys_configured: true,
      google_oauth_configured: false,
      github_oauth_configured: true,
      cf_access_configured: false
    },
    campaigns: [
      {
        id: "camp_demo_01",
        app_name: "HabitPro Indie",
        app_package: "com.example.habitpro",
        plan_tier: "standard",
        payment_status: "paid_verified",
        status: "active_testing"
      }
    ],
    registered_devices: [
      {
        device_id: "dev_sim_001",
        label: "Lab Unit 1",
        status: "active",
        observed_model: null,
        observed_android_ver: "14",
        owner_approved: 1,
        last_heartbeat_at: new Date().toISOString(),
        heartbeat_freshness: "fresh",
        current_job_id: "job_run_01",
        created_at: "2026-11-01T00:00:00Z"
      },
      {
        device_id: "dev_sim_002",
        label: "Pending Unit 2",
        status: "active",
        observed_model: "Generic ARM64",
        observed_android_ver: "13",
        owner_approved: 0,
        last_heartbeat_at: null,
        heartbeat_freshness: "unknown",
        current_job_id: null,
        created_at: "2026-11-05T00:00:00Z"
      }
    ],
    qa_jobs: [
      {
        id: "job_dlq_01",
        campaign_id: "camp_demo_01",
        release_id: "rel_01",
        app_package: "com.example.habitpro",
        operation_type: "launch_smoke",
        status: "dead_letter",
        assigned_device_id: "dev_sim_001",
        attempt_no: 3,
        max_attempts: 3,
        leased_until: "2026-11-23T00:00:00Z",
        next_retry_at: null,
        last_error_code: "ADB_TIMEOUT",
        last_error_message: "Timeout with Bearer secret_token_12345",
        created_at: "2026-11-22T00:00:00Z",
        updated_at: "2026-11-23T00:00:00Z",
        completed_at: null
      },
      {
        id: "job_run_01",
        campaign_id: "camp_demo_01",
        release_id: "rel_01",
        app_package: "com.example.habitpro",
        operation_type: "daily_qa",
        status: "leased",
        assigned_device_id: "dev_sim_001",
        attempt_no: 1,
        max_attempts: 3,
        leased_until: "2020-01-01T00:00:00Z",
        next_retry_at: null,
        last_error_code: null,
        last_error_message: null,
        created_at: "2026-11-24T00:00:00Z",
        updated_at: "2026-11-24T00:00:00Z",
        completed_at: null
      }
    ],
    qa_runs: [
      {
        id: "run_01",
        job_id: "job_dlq_01",
        attempt_no: 1,
        campaign_id: "camp_demo_01",
        release_id: "rel_01",
        device_id: "dev_sim_001",
        observed_package: "com.example.habitpro",
        observed_version_code: 12,
        observed_version_name: "1.2.0",
        outcome: "inconclusive",
        evidence_status: "verified",
        rejection_reason: null,
        ram_pss_mb: null,
        ram_status: "not_measured",
        jank_pct: 0,
        jank_status: "measured",
        crash_count: 0,
        crash_status: "measured",
        anr_count: null,
        anr_status: "not_measured",
        manifest_sha256: "abc12345",
        started_at: "2026-11-23T01:00:00Z",
        completed_at: "2026-11-23T01:05:00Z"
      }
    ],
    discrepancy_report: {
      paid_total_cents: 2400,
      currency: "USD",
      review_required_count: 1,
      unmatched_events_count: 1,
      refunded_count: 0,
      disputed_count: 0,
      anomalies: [
        {
          code: "DUPLICATE_PAYMENT_DETECTED",
          order_id: "ord_dup_02",
          event_id: "evt_dup_99",
          reason: "Second distinct provider payment on already fulfilled campaign"
        }
      ]
    },
    orders: [],
    users: [
      {
        id: "usr_admin_01",
        email: "ops-admin@example.test",
        name: "Ops Lead",
        auth_provider: "email",
        email_verified: 1,
        role: "admin",
        created_at: "2026-11-01T00:00:00Z",
        last_login_at: "2026-11-24T11:00:00Z"
      },
      {
        id: "usr_cust_verified",
        email: "indie-verified@example.test",
        name: "Verified Indie",
        auth_provider: "github",
        email_verified: 1,
        role: "customer",
        created_at: "2026-11-02T00:00:00Z",
        last_login_at: "2026-11-24T09:00:00Z"
      },
      {
        id: "usr_cust_unverified",
        email: "pending-user@example.test",
        name: "Pending User",
        auth_provider: "email",
        email_verified: 0,
        role: "customer",
        created_at: "2026-11-03T00:00:00Z",
        last_login_at: null
      }
    ],
    audit_logs: [
      {
        id: "aud_01",
        created_at: "2026-11-24T11:30:00Z",
        user_id: "usr_admin_01",
        actor_type: "admin",
        event_type: "admin.waiver_granted",
        target_id: "camp_demo_01",
        outcome: "success",
        request_id: "req_abc123",
        metadata_json: JSON.stringify({
          reason: XSS_PAYLOAD,
          api_key: "gt_live_should_be_redacted",
          webhook_secret: "whsec_topsecret123",
          note: "Contact user@example.test with Bearer abcdef123456"
        })
      }
    ],
    legacy_quarantine: [
      {
        id: 1,
        source_table: "daily_checkins",
        source_pk: "chk_legacy_01",
        anomaly_code: "UNVERIFIED_LEGACY_ROW",
        snapshot_redacted_json: JSON.stringify({ token: "gts_hidden_token_999", note: "Pre-V12 row" }),
        quarantined_at: "2026-11-01T00:00:00Z"
      }
    ],
    settings: {
      dodo_mode: "test",
      dodo_product_basic: "pdt_test_basic",
      dodo_product_standard: "pdt_test_std",
      dodo_product_premium: "pdt_test_prem",
      default_google_group: "testers@gootester.com"
    },
    webhook_endpoint: "https://gootester.example.test/api/webhooks/dodopayments",
    pagination: { limit: 25, offset: 0 },
    ...overrides
  };
}

function makeMockCampaignDetail(
  overrides: Partial<CampaignDetailResponse & { owner_email: string }> = {}
): CampaignDetailResponse & { owner_email: string } {
  return {
    ok: true,
    owner_email: "indie-owner@example.test",
    campaign: makeMockCampaignSummary({ payment_state: "unpaid" }),
    human_testing: {
      target_testers: 15,
      assigned_count: 10,
      confirmed_opt_in_count: 8,
      active_participation_count: 8,
      service_target_days: 14,
      observed_days: 5,
      google_reported_consecutive_days: null,
      google_status_source: null,
      as_of: "2026-11-24T12:00:00Z",
      evidence_count: 12,
      gaps: ["7 more confirmed human opt-ins needed to reach plan target"],
      estimated_end_date: null,
      confidence: "observed"
    },
    qa_summary: {
      run_count: 1,
      passed_count: 0,
      failed_count: 0,
      inconclusive_count: 1,
      last_run_id: "run_01",
      last_run_state: "inconclusive",
      measured_ram_mb: null,
      ram_status: "not_measured",
      measured_jank_pct: 0,
      jank_status: "measured",
      observed_crashes: 0,
      crash_status: "measured",
      observed_anrs: null,
      anr_status: "not_measured",
      measurement_coverage: "partial",
      observed_release_id: "rel_01",
      source: "automated_device_qa",
      as_of: "2026-11-24T12:00:00Z"
    },
    entitlement: null,
    setup: {
      google_group: "testers@gootester.com",
      play_optin_url: "https://play.google.com/apps/testing/com.example.habitpro",
      group_saved_attested: true,
      countries_saved_attested: true,
      preflight_http_status: 404,
      preflight_checked_at: "2026-11-24T10:00:00Z",
      preflight_note: "Unauthenticated HTTP 404 reachability only; closed-track membership not verified.",
      admin_review_state: "pending",
      admin_review_note: null
    },
    releases: [
      {
        id: "rel_01",
        campaign_id: "camp_demo_01",
        app_package: "com.example.habitpro",
        version_name: "1.2.0",
        version_code: 12,
        source_origin: "ci_api",
        created_at: "2026-11-10T10:00:00Z"
      }
    ],
    human_enrollments: [
      {
        id: "henr_01",
        campaign_id: "camp_demo_01",
        participant_ref: "tester_h_001",
        enrollment_status: "opted_in_verified",
        provenance: "human_attested",
        consent_recorded_at: "2026-11-11T09:00:00Z",
        evidence_ref: "ev_01",
        feedback_summary: XSS_PAYLOAD,
        recorded_at: "2026-11-11T10:00:00Z"
      }
    ],
    qa_runs: makeMockOverview().qa_runs,
    qa_jobs: makeMockOverview().qa_jobs,
    feedback: [
      {
        id: "fb_01",
        campaign_id: "camp_demo_01",
        release_id: "rel_01",
        version_label: "1.2.0",
        participant_alias: "Indie Tester #1",
        severity: "minor",
        category: "usability",
        body: XSS_PAYLOAD,
        provenance: "human_attested",
        status: "open",
        customer_note: null,
        attachment_ref: null,
        observed_at: "2026-11-23T12:00:00Z",
        created_at: "2026-11-23T12:05:00Z"
      }
    ],
    evidence_rows: [],
    day_calendar: [
      {
        day_index: 1,
        date_utc: "2026-11-20",
        state: "observed",
        human_checkins_count: 8,
        qa_runs_count: 1,
        source: "human_attested"
      },
      {
        day_index: 2,
        date_utc: "2026-11-21",
        state: "unknown",
        human_checkins_count: null,
        qa_runs_count: null,
        source: "none"
      }
    ],
    google_decisions: [],
    latest_google_decision: null,
    retest_requests: [],
    orders: [makeMockOrder()],
    legacy_records: [
      {
        date_str: "2026-10-01",
        day_number: 1,
        original_status: "verified",
        provenance: "legacy_unverified"
      }
    ],
    honest_report_draft: {
      observed_window: "5 observed days",
      releases_covered: ["1.2.0"],
      human_summary_line: "8 confirmed human opt-ins",
      qa_summary_line: "1 inconclusive automated run",
      limitations: [],
      missing_evidence: [],
      disclaimer: "Google decides production access.",
      draft_answers: []
    },
    as_of: "2026-11-24T12:00:00Z",
    ...overrides
  };
}

function makeMockAnalytics(overrides: Partial<AdminAnalyticsResponse> = {}): AdminAnalyticsResponse {
  return {
    ok: true,
    date_range: { from: "2026-10-25", to: "2026-11-24", days: 30 },
    feature_gate: {
      analytics_available: true,
      external_cost_feed_configured: false,
      note: "Computed strictly from actual D1 records; unknown decisions are never coerced to zero."
    },
    kpis: {
      paid_orders_count: 2,
      verified_revenue_by_currency: [{ currency: "USD", amount_minor: 3800 }],
      waived_campaigns_count: 1,
      active_campaigns_count: 2,
      completed_campaigns_count: 0,
      completion_rate_pct: null,
      completion_denominator: 0,
      known_google_decisions_count: 1,
      unknown_google_decisions_count: 3,
      approved_google_decisions_count: 1,
      approval_rate_pct: 100,
      retest_requests_count: 1,
      refunded_orders_count: 0,
      repeat_buyers_count: 0,
      repeat_buyer_rate_pct: 0,
      approved_devices_count: 1,
      consented_available_testers_count: 12
    },
    daily_series: [
      { date_utc: "2026-11-22", paid_orders: 1, revenue_usd_minor: 1400, campaigns_created: 1, qa_runs_verified: 1 },
      { date_utc: "2026-11-23", paid_orders: 1, revenue_usd_minor: 2400, campaigns_created: 2, qa_runs_verified: 2 }
    ],
    as_of: "2026-11-24T12:00:00Z",
    ...overrides
  };
}

function renderWithProviders(ui: React.ReactElement, initialEntries: string[] = ["/admin"]) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false }
    }
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

describe("V12-B Admin Operations Portal (A01-A18) & Security Invariants", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    clearAdminStepUpToken();
    vi.spyOn(apiClient, "getMe").mockResolvedValue({
      ok: true,
      authenticated: true,
      user: ADMIN_USER
    });
    vi.spyOn(apiClient, "requestAdminStepUp").mockResolvedValue({
      ok: true,
      stepup_token: "stepup_mem_token_123",
      expires_at: "2026-11-24T13:00:00Z"
    });
  });

  afterEach(() => {
    clearAdminStepUpToken();
  });

  it("enforces RBAC: blocks customer role on /admin with 403 Access Denied without fetching admin APIs", async () => {
    vi.spyOn(apiClient, "getMe").mockResolvedValue({
      ok: true,
      authenticated: true,
      user: CUSTOMER_USER
    });
    const overviewSpy = vi.spyOn(apiClient, "getAdminOverview");

    renderWithProviders(<AppRouter />, ["/admin"]);

    await waitFor(() => {
      expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
    });
    expect(overviewSpy).not.toHaveBeenCalled();
    expect(screen.queryByText(/Operations Dashboard/i)).not.toBeInTheDocument();
  });

  it("A01 AdminDashboardPage: displays truthful revenue, queues, null completion rate, and accessible chart table", async () => {
    vi.spyOn(apiClient, "getAdminOverview").mockResolvedValue(makeMockOverview());
    vi.spyOn(apiClient, "getAdminAnalytics").mockResolvedValue(makeMockAnalytics());
    vi.spyOn(apiClient, "getAdminPipeline").mockResolvedValue({
      ok: true,
      stage_counts: { active_testing: 1, setup_incomplete: 1 },
      page: { items: [makeMockCampaignSummary()], next_cursor: null, total: 1 },
      as_of: "2026-11-24T12:00:00Z"
    });
    vi.spyOn(apiClient, "getAdminAlerts").mockResolvedValue({
      ok: true,
      items: [],
      as_of: "2026-11-24T12:00:00Z"
    });

    renderWithProviders(<AdminDashboardPage />, ["/admin"]);

    const revenueEls = await screen.findAllByText("$24");
    expect(revenueEls.length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("heading", { name: "Operations Dashboard" })).toBeInTheDocument();
    expect(screen.getByText(/—.*Not measured/i)).toBeInTheDocument();
    expect(screen.getByText(/Awaiting Setup Review/i)).toBeInTheDocument();
    expect(screen.getByText(/Dead-Letter QA Jobs/i)).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /View accessible table for Verified Revenue Trend/i }));
    const chartTable = screen.getByRole("table", { name: /Verified Revenue Trend — tabular data/i });
    expect(within(chartTable).getByText("2026-11-22")).toBeInTheDocument();
  });

  it("A02 AdminOrdersPage: renders orders, inspects drawer, reconciles via admin Step-Up POST, and has zero manual mark-paid control", async () => {
    vi.spyOn(apiClient, "getAdminOrders").mockResolvedValue({
      ok: true,
      page: { items: [makeMockOrder()], next_cursor: null, total: 1 },
      as_of: "2026-11-24T12:00:00Z"
    });
    const reconcileSpy = vi.spyOn(apiClient, "adminReconcileOrder").mockResolvedValue({
      ok: true,
      order_id: "ord_demo_01",
      provider_status: "paid",
      lifecycle_state: "paid"
    });
    const customerVerifySpy = vi.spyOn(apiClient, "verifyDodoCheckout");

    renderWithProviders(<AdminOrdersPage />, ["/admin/orders"]);
    await screen.findByText("ord_demo_01");
    expect(screen.queryByRole("button", { name: /mark paid/i })).not.toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Inspect" }));
    await user.click(screen.getByRole("button", { name: /Re-check Provider Status/i }));

    const dialog = await screen.findByRole("dialog", { name: /Re-check Authoritative Provider Status/i });
    await user.type(within(dialog).getByLabelText(/Audit reason/i), "Verify provider settlement via admin ops queue");
    await user.type(within(dialog).getByLabelText(/Administrator step-up password/i), "AdminPass123!");
    await user.click(within(dialog).getByRole("button", { name: /Re-check provider status/i }));

    await waitFor(() => {
      expect(reconcileSpy).toHaveBeenCalledWith({
        order_id: "ord_demo_01",
        reason: "Verify provider settlement via admin ops queue",
        mode: "provider_recheck"
      });
    });
    expect(customerVerifySpy).not.toHaveBeenCalled();
  });

  it("A03 AdminPipelinePage: supports stage board & table toggle with zero +1 Day actions", async () => {
    vi.spyOn(apiClient, "getAdminPipeline").mockResolvedValue({
      ok: true,
      stage_counts: { active_testing: 1, setup_incomplete: 0 },
      page: { items: [makeMockCampaignSummary()], next_cursor: null, total: 1 },
      as_of: "2026-11-24T12:00:00Z"
    });

    renderWithProviders(<AdminPipelinePage />, ["/admin/campaigns"]);
    await screen.findByText("HabitPro Indie");
    expect(screen.queryByText(/\+1 Day/i)).not.toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /Table View/i }));
    expect(screen.getByRole("table")).toBeInTheDocument();
  });

  it("A04 AdminCampaignDetailPage: enforces step-up + explicit reason for Admin Waiver, forbids +1 Day / dispatch_p780, and does not mark unverified attestations complete", async () => {
    const detail = makeMockCampaignDetail({
      latest_google_decision: {
        id: "gd_01",
        campaign_id: "camp_demo_01",
        decision_state: "reported_approved",
        google_reported_consecutive_days: 14,
        source: "customer_reported",
        notes: "Customer self-reported approval",
        evidence_ref: null,
        reported_by_role: "customer",
        recorded_at: "2026-11-24T11:00:00Z"
      }
    });
    vi.spyOn(apiClient, "getAdminCampaignDetail").mockResolvedValue(detail);
    const actionSpy = vi.spyOn(apiClient, "runAdminCampaignAction").mockResolvedValue({ ok: true });

    renderWithProviders(
      <Routes>
        <Route path="/admin/campaigns/:id" element={<AdminCampaignDetailPage />} />
      </Routes>,
      ["/admin/campaigns/camp_demo_01"]
    );

    await screen.findByRole("heading", { name: "HabitPro Indie", level: 1 });
    expect(screen.queryByText(/\+1 Day/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/dispatch_p780/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Observed Service Days/i)).toBeInTheDocument();
    expect(screen.getByText(/Google Reported Consecutive Days/i)).toBeInTheDocument();
    expect(screen.getByText(/Customer attested — pending ops verification/i)).toBeInTheDocument();

    // Neither customer-attested Google Group (pending ops review) nor customer-reported approval should be complete
    const milestonesNav = screen.getByRole("navigation", { name: /Campaign fulfillment milestones/i });
    const groupItem = within(milestonesNav).getByText(/Google Group configured/i).closest("li");
    const googleItem = within(milestonesNav).getByText(/Google Play production access/i).closest("li");
    expect(groupItem?.textContent).toMatch(/In progress/i);
    expect(groupItem?.textContent).not.toMatch(/\bComplete\b/i);
    expect(googleItem?.textContent).toMatch(/In progress/i);
    expect(googleItem?.textContent).not.toMatch(/\bComplete\b/i);

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /Grant Admin Waiver/i }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/Waiver justification/i), "Owner approved scholarship grant for indie developer");
    await user.type(within(dialog).getByLabelText(/Administrator step-up password/i), "AdminPass123!");
    await user.click(within(dialog).getByRole("button", { name: "Grant Admin Waiver" }));

    await waitFor(() => {
      expect(actionSpy).toHaveBeenCalledWith(
        {
          action: "waive_payment",
          campaign_id: "camp_demo_01",
          reason: "Owner approved scholarship grant for indie developer"
        },
        true
      );
    });
  });

  it("A05 AdminSetupReviewPage: rejects unsafe javascript: opt-in URL and distinguishes HTTP 404 reachability from verification", async () => {
    const detail = makeMockCampaignDetail({
      setup: {
        google_group: "testers@gootester.com",
        play_optin_url: "javascript:alert(1)",
        group_saved_attested: true,
        countries_saved_attested: false,
        preflight_http_status: 404,
        preflight_checked_at: "2026-11-24T10:00:00Z",
        preflight_note: "Reachability only",
        admin_review_state: "pending",
        admin_review_note: null
      }
    });
    vi.spyOn(apiClient, "getAdminCampaignDetail").mockResolvedValue(detail);
    vi.spyOn(apiClient, "getAdminSetupQueue").mockResolvedValue({ ok: true, items: [], as_of: "2026-11-24T12:00:00Z" });

    renderWithProviders(
      <Routes>
        <Route path="/admin/campaigns/:id/setup" element={<AdminSetupReviewPage />} />
      </Routes>,
      ["/admin/campaigns/camp_demo_01/setup"]
    );

    await screen.findByText(/Blocked unsafe or non-Play URL/i);
    expect(screen.getByText(/HTTP 404 does NOT verify/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Accept Setup/i })).toBeDisabled();
    expect(document.querySelector('a[href^="javascript:"]')).toBeNull();
    const setupNav = screen.getByRole("navigation", { name: /Closed testing setup verification steps/i });
    const groupStep = within(setupNav).getByText("Google Group").closest("li");
    expect(groupStep?.textContent).toMatch(/In progress/i);
    expect(groupStep?.textContent).not.toMatch(/\bComplete\b/i);
  });

  it("A06 AdminTestersPage: enforces consent and workload eligibility guards", async () => {
    const testers: TesterRegistryProfile[] = [
      {
        id: "tst_01",
        participant_ref: "pt_human_001",
        display_alias: "Human Tester Alpha",
        consent_status: "consented",
        consent_recorded_at: "2026-11-01T00:00:00Z",
        availability_status: "available",
        active_assignments_count: 1,
        max_concurrent_assignments: 3,
        android_version_observed: "14",
        device_class_label: "ARM64 Phone",
        created_at: "2026-11-01T00:00:00Z"
      },
      {
        id: "tst_02",
        participant_ref: "pt_human_002",
        display_alias: "Withdrawn Tester Beta",
        consent_status: "withdrawn",
        consent_recorded_at: "2026-11-01T00:00:00Z",
        availability_status: "inactive",
        active_assignments_count: 0,
        max_concurrent_assignments: 3,
        android_version_observed: null,
        device_class_label: null,
        created_at: "2026-11-01T00:00:00Z"
      }
    ];
    vi.spyOn(apiClient, "getAdminTesters").mockResolvedValue({
      ok: true,
      items: testers,
      capacity_summary: { total: 2, consented: 1, available: 1, withdrawn: 1 },
      as_of: "2026-11-24T12:00:00Z"
    });

    renderWithProviders(<AdminTestersPage />, ["/admin/testers"]);
    await screen.findByText("Human Tester Alpha");

    const assignButtons = screen.getAllByRole("button", { name: "Assign" });
    expect(assignButtons[0]).toBeEnabled();
    expect(assignButtons[1]).toBeDisabled();
  });

  it("A07 AdminCampaignActivityPage: renders untrusted feedback & enrollment text strictly inert against XSS", async () => {
    const detail = makeMockCampaignDetail();
    vi.spyOn(apiClient, "getAdminCampaignDetail").mockResolvedValue(detail);
    vi.spyOn(apiClient, "getAdminActivity").mockResolvedValue({
      ok: true,
      qa_runs: detail.qa_runs,
      human_enrollments: detail.human_enrollments,
      feedback: detail.feedback,
      audit_logs: makeMockOverview().audit_logs,
      legacy_quarantine: makeMockOverview().legacy_quarantine,
      pagination: { limit: 25, offset: 0 },
      as_of: "2026-11-24T12:00:00Z"
    });

    const { container } = renderWithProviders(
      <Routes>
        <Route path="/admin/campaigns/:id/activity" element={<AdminCampaignActivityPage />} />
      </Routes>,
      ["/admin/campaigns/camp_demo_01/activity"]
    );

    await screen.findByText(/Daily Observation Calendar/i);
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector('img[src="x"]')).toBeNull();
    expect(screen.getByText(XSS_PAYLOAD)).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole("tab", { name: /Feedback Review Queue/i }));
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector('img[src="x"]')).toBeNull();
    expect(screen.getByText(XSS_PAYLOAD)).toBeInTheDocument();
  });

  it("A08 AdminDevicesPage: displays observed model/null truthfully and requires step-up for device approval", async () => {
    vi.spyOn(apiClient, "getAdminOverview").mockResolvedValue(makeMockOverview());
    const deviceSpy = vi.spyOn(apiClient, "adminDeviceAction").mockResolvedValue({ ok: true });

    renderWithProviders(<AdminDevicesPage />, ["/admin/devices"]);
    await screen.findByText("dev_sim_001");
    expect(screen.getByText(/— \/ Not reported/i)).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Approve" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/Operational reason/i), "Verified lab handset hardware ownership");
    await user.type(within(dialog).getByLabelText(/Administrator step-up password/i), "AdminPass123!");
    await user.click(within(dialog).getByRole("button", { name: "Approve Device" }));

    await waitFor(() => {
      expect(deviceSpy).toHaveBeenCalledWith({
        action: "approve",
        device_id: "dev_sim_002",
        reason: "Verified lab handset hardware ownership"
      });
    });
  });

  it("A09 AdminJobsPage: flags stale leases and permits Retry only on retryable jobs", async () => {
    vi.spyOn(apiClient, "getAdminOverview").mockResolvedValue(makeMockOverview());

    renderWithProviders(<AdminJobsPage />, ["/admin/jobs"]);
    await screen.findByText("job_dlq_01");
    expect(screen.getByText("Stale Lease")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Retry" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Cancel" })).toHaveLength(1);
  });

  it("A10 AdminAlertsPage: resolves operational alert with step-up and reason", async () => {
    const alerts: AlertItem[] = [
      {
        id: "al_01",
        severity: "critical",
        category: "stale_lease",
        title: "Stale QA job lease detected",
        detail: "Job job_run_01 lease expired 12 minutes ago.",
        related_entity_type: "job",
        related_entity_id: "job_run_01",
        href: "/admin/jobs",
        state: "open",
        acknowledged_by: null,
        resolution_reason: null,
        created_at: "2026-11-24T11:40:00Z",
        updated_at: "2026-11-24T11:40:00Z"
      }
    ];
    vi.spyOn(apiClient, "getAdminAlerts").mockResolvedValue({
      ok: true,
      items: alerts,
      as_of: "2026-11-24T12:00:00Z"
    });
    const alertSpy = vi.spyOn(apiClient, "adminAlertAction").mockResolvedValue({ ok: true, alert: { ...alerts[0]!, state: "resolved" } });

    renderWithProviders(<AdminAlertsPage />, ["/admin/alerts"]);
    await screen.findByText("Stale QA job lease detected");

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Resolve" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/Resolution summary/i), "Watchdog reclaimed expired lease cleanly");
    await user.type(within(dialog).getByLabelText(/Administrator step-up password/i), "AdminPass123!");
    await user.click(within(dialog).getByRole("button", { name: "Resolve Alert" }));

    await waitFor(() => {
      expect(alertSpy).toHaveBeenCalledWith({
        alert_id: "al_01",
        action: "resolve",
        reason: "Watchdog reclaimed expired lease cleanly"
      });
    });
  });

  it("A11 AdminRetestsRefundsPage: reviews retest/refund requests and preserves historical QA evidence", async () => {
    const reqs: RetestRefundRequest[] = [
      {
        id: "rr_01",
        campaign_id: "camp_demo_01",
        order_id: "ord_demo_01",
        app_name: "HabitPro Indie",
        app_package: "com.example.habitpro",
        request_type: "retest",
        state: "requested",
        reason: "Google Play requested additional testing feedback",
        google_rejection_reason: "More engaged tester feedback required",
        policy_version: "2026-11-v1",
        eligibility_note: "Eligible under retest terms",
        decision_reason: null,
        provider_refund_status: null,
        created_at: "2026-11-24T10:00:00Z",
        updated_at: "2026-11-24T10:00:00Z"
      }
    ];
    vi.spyOn(apiClient, "getAdminRetestRefundQueue").mockResolvedValue({
      ok: true,
      items: reqs,
      policy_version: "2026-11-v1",
      as_of: "2026-11-24T12:00:00Z"
    });
    vi.spyOn(apiClient, "getAdminOrders").mockResolvedValue({
      ok: true,
      page: { items: [makeMockOrder({ reconciliation_state: "review_required", entitlement_state: "refunded" })], next_cursor: null, total: 1 },
      as_of: "2026-11-24T12:00:00Z"
    });

    renderWithProviders(<AdminRetestsRefundsPage />, ["/admin/retests-refunds"]);
    await screen.findByText(/HabitPro Indie · Retest/i);
    expect(screen.getByText(/NEVER deleted/i)).toBeInTheDocument();
  });

  it("A12 AdminSupportPage: separates internal notes from customer-visible replies and renders XSS text inert", async () => {
    const tickets: SupportTicket[] = [
      {
        id: "sup_01",
        campaign_id: "camp_demo_01",
        app_name: "HabitPro Indie",
        category: "setup",
        priority: "high",
        subject: "Need help with Play Console group",
        state: "open",
        created_at: "2026-11-24T09:00:00Z",
        updated_at: "2026-11-24T10:00:00Z",
        messages: [
          {
            id: "msg_01",
            ticket_id: "sup_01",
            author_role: "customer",
            author_alias: "Developer",
            visibility: "customer_visible",
            body: XSS_PAYLOAD,
            created_at: "2026-11-24T09:00:00Z"
          },
          {
            id: "msg_02",
            ticket_id: "sup_01",
            author_role: "admin",
            author_alias: "Ops Lead",
            visibility: "internal_only",
            body: "Internal check: customer opt-in URL returns 404.",
            created_at: "2026-11-24T09:30:00Z"
          }
        ]
      }
    ];
    vi.spyOn(apiClient, "getAdminSupportTickets").mockResolvedValue({
      ok: true,
      items: tickets,
      as_of: "2026-11-24T12:00:00Z"
    });
    const supportSpy = vi.spyOn(apiClient, "adminSupportAction").mockResolvedValue({ ok: true, ticket: tickets[0]! });

    const { container } = renderWithProviders(<AdminSupportPage />, ["/admin/support"]);
    await screen.findByText("Internal Note (Hidden from Customer)");
    expect(container.querySelector("script")).toBeNull();
    expect(screen.getByText(XSS_PAYLOAD)).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /Internal Ops Note Only/i }));
    await user.type(screen.getByLabelText(/Internal ops note/i), "Verified group email mismatch.");
    await user.click(screen.getByRole("button", { name: "Save Internal Note" }));

    await waitFor(() => {
      expect(supportSpy).toHaveBeenCalledWith({
        ticket_id: "sup_01",
        action: "internal_note",
        message: "Verified group email mismatch."
      });
    });
  });

  it("A13 AdminPaymentsPage: renders boolean-only secrets vault and discrepancy anomalies without exposing raw keys", async () => {
    vi.spyOn(apiClient, "getAdminOverview").mockResolvedValue(makeMockOverview());
    vi.spyOn(apiClient, "getAdminOrders").mockResolvedValue({
      ok: true,
      page: { items: [makeMockOrder()], next_cursor: null, total: 1 },
      as_of: "2026-11-24T12:00:00Z"
    });
    vi.spyOn(apiClient, "getAdminPromos").mockResolvedValue({
      ok: true,
      promos: [],
      recent_redemptions: [],
      summary: { total_codes: 0, active_count: 0, exhausted_count: 0, total_redemptions: 0 },
      as_of: "2026-11-24T12:00:00Z"
    });

    renderWithProviders(<AdminPaymentsPage />, ["/admin/payments"]);
    await screen.findByText(/Encrypted Secrets Status Vault/i);
    expect(screen.getByText("DUPLICATE_PAYMENT_DETECTED")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Support Queue/i })).toHaveAttribute("href", "/admin/support");
    expect(screen.getAllByText("Configured").length).toBeGreaterThanOrEqual(4);
    expect(screen.getAllByText("Not Configured").length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByText(/whsec_/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Basic \(\$6\) Product ID/i)).toBeInTheDocument();
    expect(screen.getByText(/Standard \(\$12\) Product ID/i)).toBeInTheDocument();
    expect(screen.getByText(/Premium \(\$20\) Product ID/i)).toBeInTheDocument();
  });

  it("A14 AdminCostsPage: shows explicit unconfigured billing feed state and zero invented costs", async () => {
    const emptyCosts: CostRecord[] = [];
    vi.spyOn(apiClient, "getAdminCosts").mockResolvedValue({
      ok: true,
      items: emptyCosts,
      totals_by_currency: [],
      external_billing_feed_configured: false,
      note: "External billing feed is not configured; zero margins are estimated.",
      as_of: "2026-11-24T12:00:00Z"
    });

    renderWithProviders(<AdminCostsPage />, ["/admin/costs"]);
    await screen.findByText(/Feature-gated external billing feed not configured/i);
    expect(screen.getByLabelText("Total Recorded Operating Cost: Not measured")).toBeInTheDocument();
  });

  it("A15 AdminAnalyticsPage: renders D1 cohort denominators, unknown Google decisions, and accessible tables", async () => {
    vi.spyOn(apiClient, "getAdminAnalytics").mockResolvedValue(makeMockAnalytics());

    renderWithProviders(<AdminAnalyticsPage />, ["/admin/analytics"]);
    await screen.findByText(/Unknown \/ unreported decisions: 3/i);
    expect(screen.getByRole("heading", { name: "Cohort & Funnel Analytics" })).toBeInTheDocument();
    expect(screen.getByText(/12 humans · 1 QA devices/i)).toBeInTheDocument();
    expect(screen.getByText(/—.*Not measured/i)).toBeInTheDocument();
  });

  it("A16 AdminUsersPage: prevents demoting last admin and disables promoting unverified accounts", async () => {
    vi.spyOn(apiClient, "getAdminOverview").mockResolvedValue(makeMockOverview());

    renderWithProviders(<AdminUsersPage />, ["/admin/users"]);
    await screen.findByText("ops-admin@example.test");

    expect(screen.getByRole("button", { name: "Demote" })).toBeDisabled();
    const grantBtns = screen.getAllByRole("button", { name: "Grant Admin" });
    expect(grantBtns[0]).toBeEnabled(); // verified customer
    expect(grantBtns[1]).toBeDisabled(); // unverified customer
  });

  it("A17 AdminAuditPage: redacts sensitive keys/tokens/emails in JSON metadata and has zero delete controls", async () => {
    const ov = makeMockOverview();
    vi.spyOn(apiClient, "getAdminActivity").mockResolvedValue({
      ok: true,
      qa_runs: [],
      human_enrollments: [],
      feedback: [],
      audit_logs: ov.audit_logs,
      legacy_quarantine: ov.legacy_quarantine,
      pagination: { limit: 30, offset: 0 },
      as_of: "2026-11-24T12:00:00Z"
    });

    const { container } = renderWithProviders(<AdminAuditPage />, ["/admin/audit"]);
    await screen.findByText("admin.waiver_granted");
    expect(screen.queryByRole("button", { name: /delete/i })).not.toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Inspect" }));
    await screen.findByText(/Redacted Metadata/i);
    expect(screen.queryByText(/gt_live_should_be_redacted/)).not.toBeInTheDocument();
    expect(screen.queryByText(/whsec_topsecret123/)).not.toBeInTheDocument();
    expect(screen.queryByText(/abcdef123456/)).not.toBeInTheDocument();
    expect(container.querySelector("script")).toBeNull();
  });

  it("A18 AdminSettingsPage: displays read-only boolean secret vault and saves non-secret settings with step-up", async () => {
    vi.spyOn(apiClient, "getAdminOverview").mockResolvedValue(makeMockOverview());
    const updateSpy = vi.spyOn(apiClient, "updateAdminSettings").mockResolvedValue({
      ok: true,
      updated_keys: ["default_google_group"]
    });

    renderWithProviders(<AdminSettingsPage />, ["/admin/settings"]);
    await screen.findByText(/\$6 Basic/i);
    expect(screen.getByRole("heading", { name: "System Configuration" })).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /Review & Save Settings/i }));
    const dialog = await screen.findByRole("dialog");
    await user.type(
      within(dialog).getByLabelText(/Configuration change reason/i),
      "Updating default testing group per owner ticket"
    );
    await user.type(within(dialog).getByLabelText(/Administrator step-up password/i), "AdminPass123!");
    await user.click(within(dialog).getByRole("button", { name: "Save Configuration" }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          reason: "Updating default testing group per owner ticket"
        })
      );
    });
  });

  it("Ops utilities enforce redaction, URL allowlist, heartbeat freshness, and non-green unverified tones", () => {
    expect(redactSensitiveText("Bearer tok_999999 gt_live_secret123 dev@example.test")).toBe(
      "Bearer [REDACTED] [REDACTED_SECRET] de***@example.test"
    );
    const redactedJson = formatRedactedMetadata(
      JSON.stringify({ password: "secret", token: "abc", nested: { api_key: "xyz", safe: "ok" } })
    );
    expect(redactedJson).not.toContain("secret");
    expect(redactedJson).not.toContain("xyz");
    expect(redactedJson).toContain('"safe": "ok"');

    expect(getOpsStatusTone("legacy_unverified")).toBe("neutral");
    expect(getOpsStatusTone("unknown")).toBe("neutral");
    expect(getOpsStatusTone("attested")).toBe("info");
    expect(getOpsStatusTone("reported_approved")).toBe("info");
    expect(getOpsStatusTone("verified_outcome")).toBe("success");
    expect(getOpsStatusTone("verified_approved")).toBe("success");
    expect(getOpsStatusTone("paid_verified")).toBe("success");
    expect(isStepUpErrorCode("ADMIN_STEPUP_REQUIRED")).toBe(true);
    expect(isStepUpErrorCode("STEPUP_REQUIRED")).toBe(true);
    expect(isStepUpErrorCode("FORBIDDEN")).toBe(false);

    expect(safeOpsExternalHref("javascript:alert(1)")).toBeNull();
    expect(safeOpsExternalHref("https://evil.example.com/phish")).toBeNull();
    expect(safeOpsExternalHref("https://play.google.com/apps/testing/com.example.app")).toBe(
      "https://play.google.com/apps/testing/com.example.app"
    );

    const now = Date.parse("2026-11-24T12:00:00Z");
    expect(deriveHeartbeatFreshness("2026-11-24T11:58:00Z", "active", now)).toBe("fresh");
    expect(deriveHeartbeatFreshness("2026-11-24T11:45:00Z", "active", now)).toBe("stale");
    expect(deriveHeartbeatFreshness("2026-11-24T10:00:00Z", "active", now)).toBe("offline");
    expect(deriveHeartbeatFreshness(null, "active", now)).toBe("unknown");
    expect(isLeaseStale("2026-11-24T11:00:00Z", "leased", now)).toBe(true);
    expect(isLeaseStale("2026-11-24T13:00:00Z", "leased", now)).toBe(false);
  });

  it("WCAG 2.2 AA axe-core check passes with 0 violations on core admin views", async () => {
    vi.spyOn(apiClient, "getAdminOverview").mockResolvedValue(makeMockOverview());
    vi.spyOn(apiClient, "getAdminAnalytics").mockResolvedValue(makeMockAnalytics());
    vi.spyOn(apiClient, "getAdminPipeline").mockResolvedValue({
      ok: true,
      stage_counts: { active_testing: 1 },
      page: { items: [makeMockCampaignSummary()], next_cursor: null, total: 1 },
      as_of: "2026-11-24T12:00:00Z"
    });
    vi.spyOn(apiClient, "getAdminAlerts").mockResolvedValue({
      ok: true,
      items: [],
      as_of: "2026-11-24T12:00:00Z"
    });

    const { container } = renderWithProviders(<AdminDashboardPage />, ["/admin"]);
    await screen.findAllByText("$24");

    const results = await axe.run(container, {
      rules: {
        "color-contrast": { enabled: false } // jsdom lacks full CSS layout/computed color painting
      }
    });
    expect(results.violations).toEqual([]);
  });

  it("Wave2-2A: Passwordless OAuth admin uses fresh IdP step-up or explicit Google/GitHub re-auth links in StepUpActionModal & OpsStepUpBar", async () => {
    const oauthAdminFresh: UserProfile = {
      ...ADMIN_USER,
      auth_provider: "google",
      has_password: false,
      fresh_idp_stepup_available: true
    };
    vi.spyOn(apiClient, "getMe").mockResolvedValue({
      ok: true,
      authenticated: true,
      user: oauthAdminFresh
    });
    vi.spyOn(apiClient, "getAdminOverview").mockResolvedValue(makeMockOverview({ admin_user: oauthAdminFresh }));
    const stepUpSpy = vi.spyOn(apiClient, "requestAdminStepUp").mockResolvedValue({
      ok: true,
      stepup_token: "stepup_oauth_mem_123",
      method: "oauth_idp_reauth"
    });
    const deviceSpy = vi.spyOn(apiClient, "adminDeviceAction").mockResolvedValue({ ok: true });

    const { unmount } = renderWithProviders(<AdminDevicesPage />, ["/admin/devices"]);
    await screen.findByText("dev_sim_001");

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Approve" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByLabelText(/Administrator step-up password/i)).not.toBeInTheDocument();
    expect(within(dialog).getByText(/Fresh OAuth sign-in verified within the last 5 minutes/i)).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText(/Operational reason/i), "Verified P780 hardware via OAuth step-up");
    await user.click(within(dialog).getByRole("button", { name: "Approve Device" }));

    await waitFor(() => {
      expect(stepUpSpy).toHaveBeenCalledWith({ oauth_fresh_session: true });
      expect(deviceSpy).toHaveBeenCalledWith({
        action: "approve",
        device_id: "dev_sim_002",
        reason: "Verified P780 hardware via OAuth step-up"
      });
    });

    unmount();
    clearAdminStepUpToken();

    // When fresh_idp_stepup_available is false -> shows explicit Google / GitHub re-auth links and disables confirm
    const oauthAdminStale: UserProfile = {
      ...oauthAdminFresh,
      fresh_idp_stepup_available: false
    };
    vi.spyOn(apiClient, "getMe").mockResolvedValue({
      ok: true,
      authenticated: true,
      user: oauthAdminStale
    });
    vi.spyOn(apiClient, "getAdminOverview").mockResolvedValue(makeMockOverview({ admin_user: oauthAdminStale }));

    renderWithProviders(<AdminDevicesPage />, ["/admin/devices"]);
    await screen.findByText("dev_sim_001");

    await user.click(screen.getByRole("button", { name: "Verify step-up" }));
    const barDialog = await screen.findByRole("dialog");
    const googleLink = within(barDialog).getByRole("link", { name: /Re-authenticate via Google/i });
    const githubLink = within(barDialog).getByRole("link", { name: /Re-authenticate via GitHub/i });
    expect(googleLink.getAttribute("href")).toMatch(/^\/api\/auth\/google\/start\?next=/);
    expect(githubLink.getAttribute("href")).toMatch(/^\/api\/auth\/github\/start\?next=/);
  });

  it("Wave2-2B: AdminDevicesPage renders V12-C Hardware QA Engine panel, telemetry, opaque identities, jobs, artifacts, and passes axe-core", async () => {
    const v12cOverview: AdminV12cHardwareOverviewResponse = {
      ok: true,
      config: {
        qa_max_identities_limit: 20,
        qa_v12c_engine_enabled: true,
        hard_max_limit: 20,
        min_limit: 1
      },
      queue_summary: {
        queued_count: 1,
        paused_count: 0,
        active_leased_count: 0,
        completed_count: 2,
        partial_count: 0,
        blocked_count: 1,
        failed_count: 0,
        dead_letter_count: 0,
        cancelled_count: 0
      },
      devices: [
        {
          device_id: "dev_tinno_p780_01",
          label: "TINNO P780 Physical QA Unit",
          status: "active",
          owner_approved: true,
          observed_model: "P780",
          observed_android_ver: "11",
          last_heartbeat_at: "2026-11-24T12:00:00Z",
          capabilities: { v12c: true },
          health: {
            connection_state: "ready",
            battery_pct: 94,
            thermal_c: null,
            free_storage_mb: 12400,
            connectivity: "wifi",
            unsafe_halt_reason: null,
            observed_at: "2026-11-24T12:00:00Z"
          },
          identity_inventory: { enabled: 20, disabled: 0, revoked: 0 },
          current_job: null
        }
      ],
      approved_identities: [
        {
          id: "qaid_01",
          device_id: "dev_tinno_p780_01",
          opaque_id: "qa_acct_01",
          display_label: "QA Identity 01",
          status: "enabled",
          created_at: "2026-11-24T11:00:00Z",
          updated_at: "2026-11-24T11:00:00Z"
        }
      ],
      jobs: [
        {
          id: "qajob_v12c_01",
          job_id: "qajob_v12c_01",
          campaign_id: "camp_demo_01",
          release_id: "rel_01",
          app_package: "com.example.habitpro",
          operation_type: "v12c_sequential_qa",
          status: "queued",
          aggregate_outcome: null,
          assigned_device_id: "dev_tinno_p780_01",
          attempt_no: 1,
          max_attempts: 3,
          fencing_token: 4,
          selection_mode: "all_approved",
          requested_identities: ["qa_acct_01"],
          max_identities_limit: 20,
          excluded_identities_count: 0,
          test_suite_version: "v12c.1",
          deadline_at: null,
          paused_at: null,
          paused_reason: null,
          allow_anonymous_smoke: true,
          identity_counts: {
            requested: 20,
            eligible: 20,
            excluded: 0,
            attempted: 2,
            verified: 1,
            completed: 1,
            anonymous_smoke: 1,
            skipped: 0,
            failed: 0,
            blocked: 0,
            cancelled: 0
          },
          last_error_code: null,
          last_error_message: null,
          leased_until: null,
          created_at: "2026-11-24T11:50:00Z",
          updated_at: "2026-11-24T11:55:00Z",
          completed_at: null,
          qa_category: "automated_device_qa",
          counts_toward_human_testers: false,
          counts_toward_google_play_eligibility: false
        }
      ],
      attempt_identities: [
        {
          id: "attid_01",
          job_id: "qajob_v12c_01",
          attempt_no: 1,
          opaque_id: "qa_acct_01",
          sequence_no: 1,
          lifecycle_state: "completed",
          session_verified: false,
          anonymous_smoke: true,
          block_or_fail_reason: null,
          started_at: "2026-11-24T11:51:00Z",
          completed_at: "2026-11-24T11:52:00Z",
          checkpoint_at: "2026-11-24T11:52:00Z"
        }
      ],
      case_results: [
        {
          id: "case_01",
          attempt_identity_id: "attid_01",
          opaque_id: "qa_acct_01",
          job_id: "qajob_v12c_01",
          attempt_no: 1,
          case_id: "smoke_launch_tour",
          severity: "high",
          outcome: "passed",
          expected_summary: "App launches without crash",
          actual_summary: "Launched cleanly",
          duration_ms: 4200,
          metrics: { ram_pss_mb: 118.4, crash_count: 0, anr_count: 0 },
          evidence_artifact_id: "art_01",
          created_at: "2026-11-24T11:52:00Z"
        }
      ],
      evidence_artifacts: [
        {
          id: "art_01",
          run_id: "run_01",
          job_id: "qajob_v12c_01",
          campaign_id: "camp_demo_01",
          kind: "summary_json",
          storage_ref: "local://redacted/summary.json",
          sha256: "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789",
          expected_sha256: "abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789",
          byte_size: 512,
          redacted: true,
          artifact_status: "present",
          case_id: "smoke_launch_tour",
          opaque_id: "qa_acct_01",
          retention_days: 30,
          source: "device_runner",
          run_outcome: "passed",
          evidence_status: "verified",
          rejection_reason: null,
          created_at: "2026-11-24T11:52:00Z"
        }
      ],
      qa_category: "automated_device_qa",
      counts_toward_human_testers: false
    };

    vi.spyOn(apiClient, "getAdminOverview").mockResolvedValue(makeMockOverview());
    vi.spyOn(apiClient, "getAdminV12cHardwareOverview").mockResolvedValue(v12cOverview);
    const toggleSpy = vi.spyOn(apiClient, "toggleV12cEngine").mockResolvedValue({
      ok: true,
      enabled: false,
      previous_enabled: true,
      drain_mode: "cancel_active",
      drained_or_cancelled_jobs: 1,
      cancelled_pending_identities: 1
    });

    const { container } = renderWithProviders(<AdminDevicesPage />, ["/admin/devices"]);
    await screen.findByRole("heading", { name: /V12-C Sequential Hardware QA Engine/i });

    expect(screen.getByText(/counts_toward_human_testers: false/i)).toBeInTheDocument();
    expect(screen.getByText("V12-C Engine Enabled")).toBeInTheDocument();
    expect(screen.getByText("94 %")).toBeInTheDocument();
    expect(screen.getByText("12400 MB")).toBeInTheDocument();
    expect(screen.getByText("Not measured")).toBeInTheDocument(); // null thermal_c
    expect(screen.getAllByText("qa_acct_01").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("qajob_v12c_01")).toBeInTheDocument();
    expect(screen.getByText(/1\/20 verified · 0 blocked · 0 failed · 1 anon smoke/i)).toBeInTheDocument();
    expect(screen.getByText(/RAM: 118.4 MB · Crashes: 0 · ANRs: 0/i)).toBeInTheDocument();
    expect(screen.getByText("SHA-256 Verified")).toBeInTheDocument();

    // Run WCAG 2.2 AA axe-core check on AdminDevicesPage with V12-C panel rendered
    const axeResults = await axe.run(container, {
      rules: {
        "color-contrast": { enabled: false }
      }
    });
    expect(axeResults.violations).toEqual([]);

    // Verify audited engine toggle via StepUpActionModal
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /Disable Engine/i }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText(/Operational toggle reason/i), "Maintenance window for P780 lab");
    await user.type(within(dialog).getByLabelText(/Administrator step-up password/i), "AdminPass123!");
    await user.click(within(dialog).getByRole("button", { name: /Disable V12-C Engine/i }));

    await waitFor(() => {
      expect(toggleSpy).toHaveBeenCalledWith({
        enabled: false,
        reason: "Maintenance window for P780 lab"
      });
    });
  });

  it("Wave5: AdminPaymentsPage syncs $6/$12/$20 Dodo products, issues copy-once 100% promo codes, revokes codes with step-up, and passes axe-core", async () => {
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");
    const overviewSpy = vi
      .spyOn(apiClient, "getAdminOverview")
      .mockResolvedValueOnce(makeMockOverview())
      .mockResolvedValue(
        makeMockOverview({
          settings: {
            dodo_mode: "live",
            dodo_product_basic: "pdt_live_6",
            dodo_product_standard: "pdt_live_12",
            dodo_product_premium: "pdt_live_20",
            default_google_group: "testers@gootester.com"
          }
        })
      );
    vi.spyOn(apiClient, "getAdminOrders").mockResolvedValue({
      ok: true,
      page: { items: [makeMockOrder()], next_cursor: null, total: 1 },
      as_of: "2026-11-25T00:00:00Z"
    });
    vi.spyOn(apiClient, "getAdminPromos").mockResolvedValue({
      ok: true,
      promos: [
        {
          id: "prm_existing_01",
          code_hint: "BETA****77",
          discount_pct: 100,
          allowed_tiers: ["basic", "standard"],
          max_redemptions: 5,
          redeemed_count: 1,
          remaining_redemptions: 4,
          status: "active",
          expires_at: null,
          note: "Beta launch cohort",
          created_by: "usr_admin_01",
          created_at: "2026-11-24T12:00:00Z",
          updated_at: "2026-11-24T12:00:00Z"
        }
      ],
      recent_redemptions: [
        {
          id: "prmr_01",
          promo_code_id: "prm_existing_01",
          code_hint: "BETA****77",
          user_id: "usr_cust_01",
          user_email_masked: "in***@example.test",
          campaign_id: "camp_demo_01",
          app_name: "HabitPro Indie",
          app_package: "com.example.habitpro",
          order_id: "ord_promo_01",
          plan_tier: "standard",
          original_amount_cents: 1200,
          discount_pct: 100,
          discount_cents: 1200,
          final_amount_cents: 0,
          redeemed_at: "2026-11-25T00:00:00Z"
        }
      ],
      summary: { total_codes: 1, active_count: 1, exhausted_count: 0, total_redemptions: 1 },
      as_of: "2026-11-25T00:00:00Z"
    });
    const syncSpy = vi.spyOn(apiClient, "syncDodoProducts").mockResolvedValue({
      ok: true,
      environment: "live",
      products_found: 3,
      created_products: [
        { tier: "basic", product_id: "pdt_live_6", name: "GOOtester Basic", amount_cents: 600, currency: "USD" }
      ],
      synced_products: {
        basic: "pdt_live_6",
        standard: "pdt_live_12",
        premium: "pdt_live_20"
      }
    });
    const createPromoSpy = vi.spyOn(apiClient, "createAdminPromo").mockResolvedValue({
      ok: true,
      issued_code: "GOO-LAUNCH-9999",
      promo: {
        id: "prm_new_01",
        code_hint: "GOO-****99",
        discount_pct: 100,
        allowed_tiers: ["basic", "standard", "premium"],
        max_redemptions: 1,
        redeemed_count: 0,
        remaining_redemptions: 1,
        status: "active",
        expires_at: null,
        note: "Indie launch grant",
        created_by: "usr_admin_01",
        created_at: "2026-11-25T00:00:00Z",
        updated_at: "2026-11-25T00:00:00Z"
      }
    });
    const actionPromoSpy = vi.spyOn(apiClient, "actionAdminPromo").mockResolvedValue({
      ok: true,
      promo: {
        id: "prm_existing_01",
        code_hint: "BETA****77",
        discount_pct: 100,
        allowed_tiers: ["basic", "standard"],
        max_redemptions: 5,
        redeemed_count: 1,
        remaining_redemptions: 4,
        status: "paused",
        expires_at: null,
        note: "Beta launch cohort",
        created_by: "usr_admin_01",
        created_at: "2026-11-24T12:00:00Z",
        updated_at: "2026-11-25T00:05:00Z"
      }
    });

    const { container } = renderWithProviders(<AdminPaymentsPage />, ["/admin/payments"]);
    const betaMatches = await screen.findAllByText("BETA****77");
    expect(betaMatches.length).toBeGreaterThanOrEqual(2);

    // 4-group sidebar present
    expect(screen.getByText("1. Queue & Onboarding")).toBeInTheDocument();
    expect(screen.getByText("3. Billing & Promos")).toBeInTheDocument();

    const user = userEvent.setup();

    // Sync $6 / $12 / $20 Dodo Products
    await user.click(screen.getByRole("button", { name: /Sync \$6 \/ \$12 \/ \$20 Dodo Products/i }));
    const syncDialog = await screen.findByRole("dialog");
    await user.type(within(syncDialog).getByLabelText(/Administrator step-up password/i), "AdminPass123!");
    await user.click(within(syncDialog).getByRole("button", { name: /Sync \$6 \/ \$12 \/ \$20 Products/i }));
    await waitFor(() => {
      expect(syncSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/Synced 3 tier mapping\(s\) \(1 created/i)).toBeInTheDocument();
      expect(overviewSpy.mock.calls.length).toBeGreaterThanOrEqual(2);
      expect(screen.getByText("pdt_live_6")).toBeInTheDocument();
    });

    // Create 100% Promo Code (copy-once display, zero web storage)
    await user.type(screen.getByLabelText(/Internal audit note/i), "Indie launch grant");
    await user.click(screen.getByRole("button", { name: /Create 100% Promo Code/i }));
    const promoDialog = await screen.findByRole("dialog");
    await user.type(within(promoDialog).getByLabelText(/Audit justification/i), "Approved launch code");
    await user.type(within(promoDialog).getByLabelText(/Administrator step-up password/i), "AdminPass123!");
    await user.click(within(promoDialog).getByRole("button", { name: /Create Promo Code/i }));
    await waitFor(() => {
      expect(createPromoSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByText("GOO-LAUNCH-9999")).toBeInTheDocument();
    });
    expect(setItemSpy).not.toHaveBeenCalled();

    // Pause existing promo code
    await user.click(screen.getByRole("button", { name: /^Pause$/i }));
    const pauseDialog = await screen.findByRole("dialog");
    await user.type(within(pauseDialog).getByLabelText(/Operational reason/i), "Campaign batch ended");
    await user.type(within(pauseDialog).getByLabelText(/Administrator step-up password/i), "AdminPass123!");
    await user.click(within(pauseDialog).getByRole("button", { name: /Pause Code/i }));
    await waitFor(() => {
      expect(actionPromoSpy).toHaveBeenCalledWith("prm_existing_01", {
        action: "pause",
        reason: "Campaign batch ended"
      });
    });

    // WCAG 2.2 AA axe-core check
    const axeResults = await axe.run(container, {
      rules: { "color-contrast": { enabled: false } }
    });
    expect(axeResults.violations).toEqual([]);
  });

  it("WP-D4: AdminDevicesPage renders V12-D High-Throughput Single-Device Engine (TINNO P780) telemetry card and passes axe-core", async () => {
    const v12dOverview: AdminV12cHardwareOverviewResponse = {
      ok: true,
      config: {
        qa_max_identities_limit: 20,
        qa_v12c_engine_enabled: true,
        hard_max_limit: 20,
        min_limit: 1
      },
      queue_summary: {
        queued_count: 4,
        paused_count: 0,
        active_leased_count: 1,
        completed_count: 12,
        partial_count: 0,
        blocked_count: 0,
        failed_count: 0,
        dead_letter_count: 0,
        cancelled_count: 0
      },
      devices: [],
      approved_identities: [],
      jobs: [],
      attempt_identities: [],
      case_results: [],
      evidence_artifacts: [],
      v12d_engine: {
        engine_version: "v12d",
        target_device: "TINNO P780",
        three_lane_queues: {
          L0_express: { queued: 2, active: 0, completed: 5, weight_pct: 50, target_accounts: 1, label: "L0 Express" },
          L1_standard: { queued: 1, active: 1, completed: 6, weight_pct: 35, target_accounts: 3, label: "L1 Standard (3 accounts)" },
          L2_deep: { queued: 1, active: 0, completed: 1, weight_pct: 15, target_accounts: 20, label: "L2 Deep (20 accounts)" }
        },
        ram_budget: {
          device_profile: "TINNO P780",
          total_ram_mb: 3474.1,
          min_mem_available_mb: 600,
          target_mem_available_mb: 764,
          max_aut_standard_pss_mb: 350,
          max_aut_large_heap_pss_mb: 550,
          max_system_server_pss_mb: 320,
          max_slab_unreclaim_mb: 480,
          max_cached_processes: 8,
          max_phantom_processes: 16,
          session_leak_delta_warn_mb: 45
        },
        hot_cache: {
          active_cached_count: 9,
          max_hot_cache_apps: 15,
          min_free_data_storage_mb: 2048,
          total_cache_hits: 42,
          protected_resident_packages: [
            "com.takolingo.app",
            "com.takolingo.app.staging",
            "app.takolio.mobile",
            "android",
            "com.android.*",
            "com.google.*"
          ],
          packages: []
        },
        rotation_profiles: {
          valid_counts: [1, 3, 5, 20],
          default_standard_patrol: 3
        },
        account_pool: {
          total: 12,
          available: 8,
          leased: 2,
          cooldown: 1,
          quarantined: 1,
          revoked: 0,
          active_leases: 2,
          valid_rotation_counts: [1, 3, 5, 20],
          vault_encryption: "AES-256-GCM",
          zero_plaintext_d1: true
        },
        r2_offload: {
          bucket_mode: "cloudflare_r2",
          r2_binding_configured: true,
          r2_artifact_count: 28,
          r2_artifact_bytes: 524288,
          local_ref_artifact_count: 2,
          r2_verified_apk_releases: 6,
          evidence_prefix: "r2://gootester-evidence/"
        },
        capacity_estimate: {
          duty_cycle_pct: 85,
          daily_standard_range: "2,040–3,580 apps/day",
          daily_standard_min: 2040,
          daily_standard_max: 3580,
          daily_deep_20acct_range: "573–622 apps/day",
          daily_hybrid_mix_estimate: 1920
        },
        counts_toward_human_testers: false
      },
      qa_category: "automated_device_qa",
      counts_toward_human_testers: false
    };

    vi.spyOn(apiClient, "getAdminOverview").mockResolvedValue(makeMockOverview());
    vi.spyOn(apiClient, "getAdminV12cHardwareOverview").mockResolvedValue(v12dOverview);

    const { container } = renderWithProviders(<AdminDevicesPage />, ["/admin/devices"]);
    await screen.findByRole("heading", { name: /V12-D High-Throughput Single-Device Engine \(TINNO P780\)/i });

    expect(screen.getByText("2,040–3,580 apps/day")).toBeInTheDocument();
    expect(screen.getByText("L0 Express (50% · 1 acct)")).toBeInTheDocument();
    expect(screen.getByText("L1 Standard (35% · 3 accounts)")).toBeInTheDocument();
    expect(screen.getByText("L2 Deep (15% · 20 accounts)")).toBeInTheDocument();
    expect(screen.getByText("3,474 MB · max_cached_processes = 8")).toBeInTheDocument();
    expect(screen.getByText(/PROTECTED_RESIDENT_PACKAGES/i)).toBeInTheDocument();
    expect(screen.getByText(/com\.takolingo\.app, com\.takolingo\.app\.staging/i)).toBeInTheDocument();
    expect(screen.getByText("R2 Offload Active")).toBeInTheDocument();
    expect(screen.getByText(/Account Rotation Pool \(AES-256-GCM\)/i)).toBeInTheDocument();

    const axeResults = await axe.run(container, {
      rules: { "color-contrast": { enabled: false } }
    });
    expect(axeResults.violations).toEqual([]);
  });
});
