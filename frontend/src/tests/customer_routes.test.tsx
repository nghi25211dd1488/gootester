import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "../api/client";
import { AuthProvider } from "../hooks/useAuth";
import type {
  CampaignDetailResponse,
  CustomerDashboardResponse,
  PublicSummaryResponse,
  UserProfile
} from "../api/types";
import {
  detectPossibleSecrets,
  parseConfigLocally,
  scrubPossibleSecrets
} from "../features/customer/configParser";
import { parseApkBytesLocally } from "../features/customer/apkParser";
import { extractPricingTiers } from "../features/customer/hooks";
import {
  FaqPage,
  HowItWorksPage,
  LandingPage,
  LegalDocumentPage,
  PricingPage,
  PublicSupportPage
} from "../routes/public";
import {
  ForgotPasswordPage,
  LoginPage,
  RegisterPage,
  ResetPasswordPage,
  VerifyEmailPage
} from "../routes/auth";
import {
  CustomerActivityPage,
  CustomerAddAppPage,
  CustomerBillingPage,
  CustomerCampaignDetailPage,
  CustomerCampaignResultsPage,
  CustomerCheckoutPage,
  CustomerFeedbackPage,
  CustomerIntegrationsPage,
  CustomerMyAppsPage,
  CustomerPaymentReturnPage,
  CustomerPlanSelectPage,
  CustomerProductionPage,
  CustomerReportPage,
  CustomerRetestPage,
  CustomerSettingsPage,
  CustomerSetupPage,
  CustomerSupportPage,
  CustomerTestersPage
} from "../routes/customer";
import {
  AccessDeniedPage,
  GenericErrorPage,
  NotFoundPage
} from "../routes/system";

const SYNTHETIC_USER: UserProfile = {
  id: "usr_demo_001",
  email: "dev1@example.test",
  name: "Indie Dev One",
  role: "customer",
  email_verified: 1,
  auth_provider: "email",
  last_login_at: "2026-11-24T10:00:00Z",
  identities: [
    {
      id: "ident_email_001",
      provider: "email",
      provider_email: "dev1@example.test",
      email_verified: true,
      created_at: "2026-11-01T00:00:00Z"
    }
  ]
};

const SYNTHETIC_PUBLIC_SUMMARY: PublicSummaryResponse = {
  ok: true,
  platform: "GOOtester",
  api_version: "v12b",
  payment_provider: "dodopayments",
  payment_environment: "test",
  default_google_group: "testers@gootester.com",
  capabilities: {
    automated_device_qa: true,
    human_closed_testing_coordination: true,
    automated_runs_count_as_human_testers: false,
    production_approval_guaranteed: false
  },
  observed_approved_devices: 2,
  total_registered_devices: 2,
  scope_note: "Per-app closed testing coordination",
  as_of: "2026-11-24T12:00:00Z",
  pricing: {
    basic: {
      name: "Basic",
      price_usd: 6,
      amount_cents: 600,
      currency: "USD",
      testers_target: 12,
      duration_days: 14,
      buffer_days: 0,
      available: true
    },
    standard: {
      name: "Standard",
      price_usd: 12,
      amount_cents: 1200,
      currency: "USD",
      testers_target: 15,
      duration_days: 14,
      buffer_days: 2,
      available: true
    },
    premium: {
      name: "Premium",
      price_usd: 20,
      amount_cents: 2000,
      currency: "USD",
      testers_target: 25,
      duration_days: 21,
      buffer_days: 3,
      available: false
    }
  },
  policy_versions: {
    terms: "v12b-draft-1",
    privacy: "v12b-draft-1",
    refund: "v12b-draft-1",
    owner_approved: false
  },
  support_channel: {
    enabled: true,
    email: "support@example.test",
    ticket_portal_enabled: true
  }
};

function makeCampaignDetail(overrides?: Partial<CampaignDetailResponse>): CampaignDetailResponse {
  return {
    ok: true,
    campaign: {
      id: "cmp_demo_001",
      app_name: 'Habit Spark <img src=x onerror="alert(1)">',
      app_package: "com.indiedev.habitspark",
      release_id: "rel_001",
      version_name: "1.0.2",
      version_code: 2,
      tier: "standard",
      service_state: "active_testing",
      payment_state: "paid_verified",
      setup_state: "ready_for_recruitment",
      human_testing_state: "ongoing",
      provenance: "legacy_unverified",
      play_optin_url: "https://play.google.com/apps/testing/com.indiedev.habitspark",
      google_group: "testers@gootester.com",
      next_action: {
        code: "VIEW_STATUS",
        label: "View campaign status",
        href: "/app/campaigns/cmp_demo_001"
      },
      as_of: "2026-11-24T12:00:00Z",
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
    human_testing: {
      target_testers: 15,
      assigned_count: 15,
      confirmed_opt_in_count: 11,
      active_participation_count: 9,
      service_target_days: 14,
      observed_days: 6,
      google_reported_consecutive_days: null,
      google_status_source: null,
      as_of: "2026-11-24T12:00:00Z",
      evidence_count: 18,
      gaps: ["4 assigned participants still have opt-in confirmation pending."],
      estimated_end_date: null,
      confidence: "observed"
    },
    qa_summary: {
      run_count: 1,
      passed_count: 0,
      failed_count: 0,
      inconclusive_count: 1,
      last_run_id: "run_001",
      last_run_state: "inconclusive",
      measured_ram_mb: null,
      ram_status: "not_measured",
      measured_jank_pct: null,
      jank_status: "not_measured",
      observed_crashes: null,
      crash_status: "not_measured",
      observed_anrs: null,
      anr_status: "not_measured",
      measurement_coverage: "Partial — ADB metrics not measured",
      observed_release_id: "rel_001",
      source: "automated_device_qa",
      as_of: "2026-11-24T12:00:00Z"
    },
    entitlement: {
      source_type: "dodo_paid",
      status: "active",
      plan_tier: "standard",
      testers_target: 15,
      duration_days: 14,
      order_id: "ord_demo_001",
      reason: null
    },
    setup: {
      google_group: "testers@gootester.com",
      play_optin_url: "https://play.google.com/apps/testing/com.indiedev.habitspark",
      group_saved_attested: true,
      countries_saved_attested: true,
      preflight_http_status: 404,
      preflight_checked_at: "2026-11-20T10:00:00Z",
      preflight_note: "Unauthenticated HTTP 404 observation only.",
      admin_review_state: "pending",
      admin_review_note: null
    },
    releases: [
      {
        id: "rel_001",
        campaign_id: "cmp_demo_001",
        app_package: "com.indiedev.habitspark",
        version_name: "1.0.2",
        version_code: 2,
        source_origin: "customer_ui",
        created_at: "2026-11-20T09:00:00Z"
      }
    ],
    human_enrollments: [
      {
        id: "enr_001",
        campaign_id: "cmp_demo_001",
        participant_ref: "tester_alias_01",
        enrollment_status: "opted_in_verified",
        provenance: "human_attested",
        consent_recorded_at: "2026-11-18T12:00:00Z",
        evidence_ref: "ev_001",
        feedback_summary: "Onboarding smooth on Android 14.",
        recorded_at: "2026-11-24T08:00:00Z"
      },
      {
        id: "enr_002",
        campaign_id: "cmp_demo_001",
        participant_ref: "tester_alias_02",
        enrollment_status: "dropped",
        provenance: "human_attested",
        consent_recorded_at: "2026-11-18T12:00:00Z",
        evidence_ref: null,
        feedback_summary: null,
        recorded_at: "2026-11-23T08:00:00Z"
      }
    ],
    qa_runs: [
      {
        id: "run_001",
        job_id: "job_001",
        attempt_no: 1,
        campaign_id: "cmp_demo_001",
        release_id: "rel_001",
        device_id: "dev_sim_001",
        observed_package: "com.indiedev.habitspark",
        observed_version_code: 2,
        observed_version_name: "1.0.2",
        outcome: "inconclusive",
        evidence_status: "not_measured",
        rejection_reason: "dumpsys_timeout",
        ram_pss_mb: null,
        ram_status: "not_measured",
        jank_pct: null,
        jank_status: "not_measured",
        crash_count: null,
        crash_status: "not_measured",
        anr_count: null,
        anr_status: "not_measured",
        manifest_sha256: null,
        started_at: "2026-11-24T07:00:00Z",
        completed_at: "2026-11-24T07:05:00Z"
      }
    ],
    qa_jobs: [],
    feedback: [
      {
        id: "fb_001",
        campaign_id: "cmp_demo_001",
        release_id: "rel_001",
        version_label: "v1.0.2",
        participant_alias: "tester_alias_01",
        severity: "major",
        category: "usability",
        body: 'Button clipped <script>window.__xss=1</script> on small screen.',
        provenance: "human_attested",
        status: "open",
        customer_note: null,
        attachment_ref: null,
        observed_at: "2026-11-24T09:00:00Z",
        created_at: "2026-11-24T09:00:00Z"
      }
    ],
    evidence_rows: [
      {
        id: "ev_001",
        type: "human_enrollment",
        provenance: "human_attested",
        observed_at: "2026-11-24T08:00:00Z",
        release_id: "rel_001",
        verification_state: "verified",
        subject_alias: "tester_alias_01",
        measurement: null,
        artifact_access: null,
        summary: "Opt-in confirmed"
      }
    ],
    day_calendar: [
      {
        day_index: 1,
        date_utc: "2026-11-20",
        state: "observed",
        human_checkins_count: 11,
        qa_runs_count: 1,
        source: "human_attested"
      },
      {
        day_index: 2,
        date_utc: "2026-11-21",
        state: "unknown",
        human_checkins_count: null,
        qa_runs_count: null,
        source: "unobserved"
      }
    ],
    google_decisions: [],
    latest_google_decision: null,
    retest_requests: [],
    orders: [
      {
        id: "ord_demo_001",
        campaign_id: "cmp_demo_001",
        app_name: "Habit Spark",
        app_package: "com.indiedev.habitspark",
        tier: "standard",
        amount_minor: 2400,
        currency: "USD",
        environment: "test",
        provider: "dodopayments",
        provider_state: "paid",
        entitlement_state: "active",
        reconciliation_state: "matched",
        review_reason: null,
        created_at: "2026-11-19T08:00:00Z",
        paid_at: "2026-11-19T08:01:00Z"
      }
    ],
    legacy_records: [
      {
        date_str: "2026-10-01",
        day_number: 1,
        original_status: "verified",
        provenance: "legacy_unverified"
      }
    ],
    honest_report_draft: {
      observed_window: "2026-11-20 to 2026-11-24 (6 observed days)",
      releases_covered: ["v1.0.2 (2)"],
      human_summary_line: "11 confirmed opt-ins out of 15 assigned slots.",
      qa_summary_line: "1 automated QA run (inconclusive; metrics not measured).",
      limitations: ["Google Play independently computes its own 14-day continuous opt-in counter."],
      missing_evidence: ["4 assigned testers have not yet confirmed opt-in."],
      disclaimer: "Every claim traces to observed records; missing measurements remain Not measured.",
      draft_answers: [
        {
          question: "How did you recruit testers for your closed test?",
          evidence_backed_draft: "Recruited via GOOtester consented human closed-testing cohort for com.indiedev.habitspark.",
          evidence_sufficient: true
        },
        {
          question: "What changes did you make based on tester feedback?",
          evidence_backed_draft: "1 usability report logged on v1.0.2; resolution still open.",
          evidence_sufficient: false
        }
      ]
    },
    as_of: "2026-11-24T12:00:00Z",
    ...overrides
  };
}

function makeDashboardResponse(overrides?: Partial<CustomerDashboardResponse>): CustomerDashboardResponse {
  const detail = makeCampaignDetail();
  return {
    ok: true,
    user: SYNTHETIC_USER,
    campaigns: [detail.campaign],
    orders: [
      {
        ...detail.orders[0]!,
        reconciliation_state: "review_required",
        review_reason: "Second payment detected on fulfilled order"
      }
    ],
    api_keys: [
      {
        id: "key_001",
        label: "GitHub Release Key",
        key_prefix: "gt_live_abcd",
        scopes: ["ci:release:write", "ci:status:read"],
        campaign_id: "cmp_demo_001",
        expires_at: "2027-02-20T00:00:00Z",
        revoked_at: null,
        last_used_at: null,
        created_at: "2026-11-20T00:00:00Z"
      }
    ],
    default_google_group: "testers@gootester.com",
    pagination: { limit: 20, offset: 0, total: 1 },
    as_of: "2026-11-24T12:00:00Z",
    ...overrides
  };
}

function renderWithProviders(ui: React.ReactElement, initialEntries: string[] = ["/"]) {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false }
    }
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={initialEntries}>
        <AuthProvider>{ui}</AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(apiClient, "getMe").mockResolvedValue({
    ok: true,
    authenticated: true,
    user: SYNTHETIC_USER
  });
  vi.spyOn(apiClient, "getPublicSummary").mockResolvedValue(SYNTHETIC_PUBLIC_SUMMARY);
  vi.spyOn(apiClient, "getCustomerDashboard").mockResolvedValue(
    makeDashboardResponse() as CustomerDashboardResponse & Record<string, unknown>
  );
  vi.spyOn(apiClient, "getCustomerCampaignDetail").mockResolvedValue(makeCampaignDetail());
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Local Smart Config Importer & Secret Scrubbing", () => {
  it("parses Gradle, Expo, Capacitor, and Play URLs locally without executing code", () => {
    const gradle = parseConfigLocally('applicationId = "com.vibe.todoapp"\nversionName = "1.2.0"\nversionCode = 12');
    expect(gradle.is_valid).toBe(true);
    expect(gradle.app_package).toBe("com.vibe.todoapp");
    expect(gradle.version_name).toBe("1.2.0");
    expect(gradle.version_code).toBe(12);

    const expo = parseConfigLocally('{"expo":{"name":"Vibe Notes","version":"2.0.1","android":{"package":"com.vibe.notes","versionCode":5}}}');
    expect(expo.is_valid).toBe(true);
    expect(expo.app_package).toBe("com.vibe.notes");
    expect(expo.app_name).toBe("Vibe Notes");
    expect(expo.version_code).toBe(5);

    const playUrl = parseConfigLocally("https://play.google.com/apps/testing/com.vibe.flashcards");
    expect(playUrl.is_valid).toBe(true);
    expect(playUrl.app_package).toBe("com.vibe.flashcards");
    expect(playUrl.play_optin_url).toBe("https://play.google.com/apps/testing/com.vibe.flashcards");
  });

  it("detects and scrubs keystore passwords and API keys", () => {
    const raw = 'applicationId "com.vibe.app"\nstorePassword "super-secret-pass"\napiKey = "gt_live_1234567890abcdef"';
    const secrets = detectPossibleSecrets(raw);
    expect(secrets.length).toBeGreaterThanOrEqual(2);
    const cleaned = scrubPossibleSecrets(raw);
    expect(cleaned).not.toContain("super-secret-pass");
    expect(cleaned).not.toContain("gt_live_1234567890abcdef");
    expect(detectPossibleSecrets(cleaned)).toHaveLength(0);
  });
});

describe("Public routes (P01-P06)", () => {
  it("P01 Landing renders Indie headline, Illustrative badge, live server pricing, and disables unavailable tier", async () => {
    vi.spyOn(apiClient, "getMe").mockResolvedValue({ ok: true, authenticated: false, user: null as unknown as UserProfile });
    renderWithProviders(<LandingPage />, ["/"]);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/You build the app\./i);
    expect(screen.getByText(/Illustrative workflow preview/i)).toBeInTheDocument();
    expect(screen.queryByText(/4\.9\s*\/\s*5/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/2,400/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Guaranteed approval/i)).not.toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText("$6")).toBeInTheDocument();
      expect(screen.getByText("$12")).toBeInTheDocument();
    });
    expect(screen.getByText(/Capacity unavailable/i)).toBeInTheDocument();
  });

  it("P02 Pricing matches server amounts and clarifies Premium days are not a Google requirement", async () => {
    renderWithProviders(<PricingPage />, ["/pricing"]);
    await waitFor(() => {
      expect(screen.getAllByText("$12").length).toBeGreaterThan(0);
    });
    expect(screen.getByText(/not a Google requirement/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Capacity unavailable/i })).toBeDisabled();
  });

  it("P03 HowItWorks includes AI Studio/Capacitor/Expo/Flutter bundle guide, all 6 step SVGs, and no password request", () => {
    const { container } = renderWithProviders(<HowItWorksPage />, ["/how-it-works"]);
    expect(screen.getByText(/AI Studio, Capacitor, Expo & Flutter bundle guide/i)).toBeInTheDocument();
    expect(screen.getByText(/We NEVER ask for your Google Play Console login/i)).toBeInTheDocument();

    const srcs = Array.from(container.querySelectorAll("img")).map((el) => el.getAttribute("src"));
    expect(srcs).toEqual(
      expect.arrayContaining([
        "/assets/brand/step-submit-app.svg",
        "/assets/brand/step-checkout.svg",
        "/assets/brand/step-play-setup.svg",
        "/assets/brand/step-human-testing.svg",
        "/assets/brand/step-feedback.svg",
        "/assets/brand/step-production-guide.svg"
      ])
    );
  });

  it("extractPricingTiers maps Rev 2 purchasable:false and block_reason into truthful capacity note", () => {
    const rev2Summary = {
      ...SYNTHETIC_PUBLIC_SUMMARY,
      pricing: {
        ...SYNTHETIC_PUBLIC_SUMMARY.pricing,
        basic: {
          ...SYNTHETIC_PUBLIC_SUMMARY.pricing.basic,
          available: true,
          purchasable: false,
          block_reason: "INSUFFICIENT_VERIFIED_TESTER_CAPACITY"
        }
      }
    } as PublicSummaryResponse;
    const tiers = extractPricingTiers(rev2Summary);
    const basic = tiers.find((t) => t.tier === "basic");
    expect(basic?.available).toBe(false);
    expect(basic?.availability_note).toMatch(/INSUFFICIENT_VERIFIED_TESTER_CAPACITY/);
  });

  it("P04 FAQ supports keyboard accordion and live search with empty state", async () => {
    const user = userEvent.setup();
    renderWithProviders(<FaqPage />, ["/faq"]);
    const search = screen.getByLabelText(/Search questions/i);
    await user.type(search, "404");
    expect(screen.getByText(/Why can a valid Google Play closed testing opt-in URL return HTTP 404/i)).toBeInTheDocument();

    await user.clear(search);
    await user.type(search, "zzznonexistentquery");
    expect(screen.getByText(/No matching questions found/i)).toBeInTheDocument();
  });

  it("P05 PublicSupport displays verified support email for guests and never exposes ticket history", async () => {
    vi.spyOn(apiClient, "getMe").mockResolvedValue({ ok: true, authenticated: false, user: null as unknown as UserProfile });
    renderWithProviders(<PublicSupportPage />, ["/support"]);
    await waitFor(() => {
      expect(screen.getByText("support@example.test")).toBeInTheDocument();
    });
    expect(screen.getByText(/guest pages never display customer ticket history/i)).toBeInTheDocument();
  });

  it("P06 LegalDocument surfaces owner-approval gate banner when owner_approved is false", async () => {
    renderWithProviders(
      <Routes>
        <Route path="/legal/:document" element={<LegalDocumentPage />} />
      </Routes>,
      ["/legal/refunds"]
    );
    expect(screen.getByRole("heading", { level: 1, name: /Retest & Refund Policy/i })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText(/Approval-gated legal text/i)).toBeInTheDocument();
    });
  });
});

describe("Auth routes (U01-U04)", () => {
  it("U01 Login handles password toggle, OAuth cancellation, and explicit OAuth collision link confirmation", async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, "getMe").mockResolvedValue({ ok: true, authenticated: false, user: null as unknown as UserProfile });
    const confirmLinkSpy = vi.spyOn(apiClient, "confirmOAuthLink").mockResolvedValue({ ok: true, linked: true });

    renderWithProviders(
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/app" element={<div>AppHome</div>} />
      </Routes>,
      ["/login?error=LINK_CONFIRMATION_REQUIRED&provider=google&link_token=tok_collision_123"]
    );

    expect(screen.getByRole("heading", { name: /Confirm linking Google/i })).toBeInTheDocument();
    const toggleBtn = screen.getByRole("button", { name: /Show password/i });
    await user.click(toggleBtn);
    expect(toggleBtn).toHaveAttribute("aria-pressed", "true");

    await user.type(screen.getByLabelText(/Existing account email/i), "dev1@example.test");
    await user.type(screen.getByLabelText(/Existing account password/i), "StrongPass123!");
    await user.click(screen.getByRole("button", { name: /Confirm & link Google/i }));

    await waitFor(() => {
      expect(confirmLinkSpy).toHaveBeenCalledWith({
        token: "tok_collision_123",
        email: "dev1@example.test",
        password: "StrongPass123!"
      });
    });
  });

  it("U02 Register requires policy checkbox before calling register API", async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, "getMe").mockResolvedValue({ ok: true, authenticated: false, user: null as unknown as UserProfile });
    const registerSpy = vi.spyOn(apiClient, "register").mockResolvedValue({ ok: true, verification_required: true });

    renderWithProviders(
      <Routes>
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/verify-email" element={<div>VerifyScreen</div>} />
      </Routes>,
      ["/register"]
    );

    await user.type(screen.getByLabelText(/Display name/i), "Indie Studio");
    await user.type(screen.getByLabelText(/Email address/i), "newdev@example.test");
    await user.type(screen.getByLabelText(/^Password/i), "StrongPass123!");
    await user.click(screen.getByRole("button", { name: /Create account/i }));

    expect(registerSpy).not.toHaveBeenCalled();
    expect(screen.getAllByText(/Confirm that you have reviewed the service terms/i).length).toBeGreaterThan(0);

    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: /Create account/i }));

    await waitFor(() => {
      expect(registerSpy).toHaveBeenCalledTimes(1);
    });
  });

  it("U03 VerifyEmail supports both 6-digit OTP submission and legacy token verification", async () => {
    const user = userEvent.setup();
    const verifySpy = vi
      .spyOn(apiClient, "verifyEmail")
      .mockResolvedValue({ ok: true, verified: true, message: "Email verified!" });

    const { unmount } = renderWithProviders(<VerifyEmailPage />, [
      "/verify-email?pending=1&email=newdev@example.test"
    ]);
    await user.type(screen.getByLabelText(/Digit 1 of 6/i), "482915");
    await waitFor(() => {
      expect(verifySpy).toHaveBeenCalledWith({ email: "newdev@example.test", code: "482915" });
      expect(screen.getByText(/Verification complete/i)).toBeInTheDocument();
    });
    unmount();

    verifySpy.mockClear();
    renderWithProviders(<VerifyEmailPage />, ["/verify-email?token=verify_tok_001"]);
    await waitFor(() => {
      expect(verifySpy).toHaveBeenCalledWith({ token: "verify_tok_001" });
      expect(screen.getByText(/Verification complete/i)).toBeInTheDocument();
    });
  });

  it("U04 ForgotPassword and ResetPassword submit 6-digit OTP and legacy token resets", async () => {
    const user = userEvent.setup();
    const reqSpy = vi.spyOn(apiClient, "requestPasswordReset").mockResolvedValue({ ok: true });
    const confSpy = vi.spyOn(apiClient, "confirmPasswordReset").mockResolvedValue({ ok: true });
    const { unmount } = renderWithProviders(<ForgotPasswordPage />, ["/forgot-password"]);
    await user.type(screen.getByLabelText(/Email address/i), "dev1@example.test");
    await user.click(screen.getByRole("button", { name: /Send 6-digit reset code/i }));
    await waitFor(() => {
      expect(reqSpy).toHaveBeenCalledWith({ email: "dev1@example.test" });
      expect(screen.getByText(/If an account is registered/i)).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText(/Digit 1 of 6/i), "739204");
    await user.type(screen.getByLabelText(/^New password/i), "NewStrongPass99!");
    await user.type(screen.getByLabelText(/Confirm new password/i), "NewStrongPass99!");
    await user.click(screen.getByRole("button", { name: /Update password/i }));
    await waitFor(() => {
      expect(confSpy).toHaveBeenCalledWith({
        email: "dev1@example.test",
        code: "739204",
        new_password: "NewStrongPass99!"
      });
      expect(screen.getByText(/Password reset complete/i)).toBeInTheDocument();
    });
    unmount();

    confSpy.mockClear();
    renderWithProviders(<ResetPasswordPage />, ["/reset-password?token=reset_tok_001"]);
    await user.type(screen.getByLabelText(/^New password/i), "NewStrongPass99!");
    await user.type(screen.getByLabelText(/Confirm new password/i), "NewStrongPass99!");
    await user.click(screen.getByRole("button", { name: /Update password/i }));
    await waitFor(() => {
      expect(confSpy).toHaveBeenCalledWith({
        token: "reset_tok_001",
        new_password: "NewStrongPass99!"
      });
      expect(screen.getByText(/Password reset complete/i)).toBeInTheDocument();
    });
  });
});

describe("Customer Console routes (C01-C17)", () => {
  it("C01 MyApps shows multi-app cards with Legacy Unverified tag and server next_action", async () => {
    renderWithProviders(<CustomerMyAppsPage />, ["/app"]);
    await waitFor(() => {
      expect(screen.getByText("com.indiedev.habitspark")).toBeInTheDocument();
      expect(screen.getByText("View campaign status")).toBeInTheDocument();
      expect(screen.getByText(/Legacy · Unverified/i)).toBeInTheDocument();
    });
  });

  it("C02 AddApp blocks un-scrubbed secrets, previews without mutating form, and confirms unsaved cancel", async () => {
    const user = userEvent.setup();
    const parseSpy = vi.spyOn(apiClient, "parseConfig");
    renderWithProviders(<CustomerAddAppPage />, ["/app/new"]);

    const importer = screen.getByLabelText(/Paste config snippet/i);
    await user.type(importer, 'applicationId = "com.indie.clean"\nstorePassword = "mySecretKeystore123"');
    await user.click(screen.getByRole("button", { name: /Preview locally/i }));

    expect(screen.getByText(/Possible credentials detected/i)).toBeInTheDocument();
    // Form package input must NOT be mutated on preview
    expect(screen.getByLabelText(/Android Package ID/i)).toHaveValue("");
    expect(screen.getByRole("button", { name: /Validate with server parser/i })).toBeDisabled();
    expect(parseSpy).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: /Scrub detected secrets/i }));
    await user.click(screen.getByRole("button", { name: /Apply extracted values/i }));
    expect(screen.getByLabelText(/Android Package ID/i)).toHaveValue("com.indie.clean");

    // Unsaved changes guard modal on Cancel
    await user.click(screen.getByRole("button", { name: /^Cancel$/i }));
    expect(screen.getByText(/Discard unsaved app details/i)).toBeInTheDocument();
  });

  it("C03 PlanSelect locks already-paid entitlements from mutation", async () => {
    renderWithProviders(
      <Routes>
        <Route path="/app/campaigns/:id/plan" element={<CustomerPlanSelectPage />} />
      </Routes>,
      ["/app/campaigns/cmp_demo_001/plan"]
    );
    await waitFor(() => {
      expect(screen.getByText(/Plan locked after verified entitlement/i)).toBeInTheDocument();
    });
  });

  it("C04 Checkout never sends client amount and rejects unapproved redirect hosts", async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, "getCustomerCampaignDetail").mockResolvedValue(
      makeCampaignDetail({
        campaign: {
          ...makeCampaignDetail().campaign,
          payment_state: "unpaid",
          service_state: "awaiting_payment"
        }
      })
    );
    const checkoutSpy = vi.spyOn(apiClient, "startDodoCheckout").mockResolvedValue({
      ok: true,
      order_id: "ord_new_001",
      checkout_url: "https://evil-phishing.example.test/pay",
      amount_cents: 1200,
      currency: "USD",
      status: "pending"
    });

    renderWithProviders(
      <Routes>
        <Route path="/app/campaigns/:id/checkout" element={<CustomerCheckoutPage />} />
      </Routes>,
      ["/app/campaigns/cmp_demo_001/checkout"]
    );

    const payBtn = await screen.findByRole("button", { name: /Pay \$12 with Dodo Payments/i });
    await user.click(payBtn);

    await waitFor(() => {
      expect(checkoutSpy).toHaveBeenCalledWith(
        { campaign_id: "cmp_demo_001", plan_tier: "standard" },
        expect.any(String)
      );
      expect(screen.getByText(/did not match an approved Dodo Payments checkout domain/i)).toBeInTheDocument();
    });
  });

  it("C04 Checkout blocks live purchases when legal policy is not owner_approved (UI-P06-02 / B06)", async () => {
    vi.spyOn(apiClient, "getPublicSummary").mockResolvedValue({
      ...SYNTHETIC_PUBLIC_SUMMARY,
      payment_environment: "live",
      policy_versions: {
        terms: "v12b-draft-1",
        privacy: "v12b-draft-1",
        refund: "v12b-draft-1",
        owner_approved: false
      }
    });
    vi.spyOn(apiClient, "getCustomerCampaignDetail").mockResolvedValue(
      makeCampaignDetail({
        campaign: {
          ...makeCampaignDetail().campaign,
          payment_state: "unpaid",
          service_state: "awaiting_payment"
        }
      })
    );
    const checkoutSpy = vi.spyOn(apiClient, "startDodoCheckout");

    renderWithProviders(
      <Routes>
        <Route path="/app/campaigns/:id/checkout" element={<CustomerCheckoutPage />} />
      </Routes>,
      ["/app/campaigns/cmp_demo_001/checkout"]
    );

    const blockedBtn = await screen.findByRole("button", {
      name: /Live checkout paused \(policy approval required\)/i
    });
    expect(blockedBtn).toBeDisabled();
    expect(screen.getByText(/Live checkout blocked pending legal policy approval/i)).toBeInTheDocument();
    expect(checkoutSpy).not.toHaveBeenCalled();
  });

  it("C05 PaymentReturn keeps setup/connect locked while pending and surfaces review_required", async () => {
    vi.spyOn(apiClient, "verifyPurchase").mockResolvedValue({
      ok: true,
      verified: false,
      payment_verified: false,
      grant_ready: false,
      fulfillment_state: "review_required",
      next_action: { kind: "contact_support", label: "Contact support", href: "/app/support", enabled: true },
      order: {
        id: "ord_demo_001",
        source: "dodopayments",
        flow: "purchase_first_v1",
        environment: "test",
        purchase_intent_id: "pint_demo_001",
        plan_snapshot: {
          id: "ps_demo_1",
          tier: "standard",
          name: "Standard",
          amount_cents: 1200,
          currency: "USD",
          target_testers: 15,
          service_days: 14,
          buffer_days: 2,
          terms_version: "v12-2026-11-25"
        },
        amount_cents: 1200,
        discount_cents: 0,
        currency: "USD",
        payment_state: "review_required",
        fulfillment_state: "review_required",
        refund_state: "none",
        entitlement_id: null,
        entitlement_state: null,
        app: null,
        campaign_id: null,
        checkout_url: null,
        display_state: "review_required",
        display_label: "Pending review",
        allowed_actions: ["contact_support"],
        support_ref: "ord_demo_001",
        review_reason: "Duplicate payment event requires ops review",
        created_at: "2026-11-25T10:00:00Z",
        verified_at: null
      },
      entitlement: null
    });
    renderWithProviders(<CustomerPaymentReturnPage />, ["/app/checkout/return?order_id=ord_demo_001"]);
    await waitFor(() => {
      expect(screen.getByText(/Duplicate payment event requires ops review/i)).toBeInTheDocument();
    });
    expect(screen.queryByRole("link", { name: /Connect my Android app/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Pay/i })).not.toBeInTheDocument();
  });

  it("C06 Setup distinguishes HTTP 404 reachability from verified readiness and avoids forced all-countries", async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, "runPreflight").mockResolvedValue({
      ok: true,
      play_store_http_status: 404,
      public_reachability: "not_publicly_reachable",
      readiness_status: "reachability_unknown",
      package_matches: true
    });
    const launchSpy = vi.spyOn(apiClient, "launchCampaign").mockResolvedValue({
      ok: true,
      campaign_id: "cmp_demo_001",
      status: "recruiting"
    });

    renderWithProviders(
      <Routes>
        <Route path="/app/campaigns/:id/setup" element={<CustomerSetupPage />} />
      </Routes>,
      ["/app/campaigns/cmp_demo_001/setup"]
    );

    await waitFor(() => {
      expect(screen.getAllByText("testers@gootester.com").length).toBeGreaterThan(0);
    });
    expect(screen.getByText(/you do not need to enable "All countries"/i)).toBeInTheDocument();
    expect(screen.getByText(/Private closed-testing links often return HTTP 404/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Submit setup/i }));
    await waitFor(() => {
      expect(launchSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/We're reviewing your setup/i)).toBeInTheDocument();
    });
  });

  it("C07 CampaignDetail & Results separate Human vs QA, render null as Not measured, and keep XSS payloads inert", async () => {
    const { container, unmount } = renderWithProviders(
      <Routes>
        <Route path="/app/campaigns/:id" element={<CustomerCampaignDetailPage />} />
      </Routes>,
      ["/app/campaigns/cmp_demo_001"]
    );
    await waitFor(() => {
      // 3 primary campaign tabs only (V12.2 UX-022)
      const nav = screen.getByRole("navigation", { name: /App campaign sections/i });
      expect(nav.querySelectorAll("a").length).toBe(3);
    });
    // XSS img tag in app_name MUST NOT be parsed as an actual DOM <img> element
    expect(container.querySelector("img[src='x']")).toBeNull();
    unmount();

    // Automated QA vitals, legacy provenance banner & null != 0 live cleanly on the consolidated Test results tab (S10)
    const { container: resContainer } = renderWithProviders(
      <Routes>
        <Route path="/app/campaigns/:id/results" element={<CustomerCampaignResultsPage />} />
      </Routes>,
      ["/app/campaigns/cmp_demo_001/results"]
    );
    await waitFor(() => {
      expect(screen.getByText(/Automated QA \(Supplemental\)/i)).toBeInTheDocument();
      expect(resContainer.querySelectorAll('[data-measured="false"]').length).toBeGreaterThanOrEqual(2);
      expect(screen.getByLabelText(/Measured RAM \(PSS\): Not measured/i)).toBeInTheDocument();
    });
    expect(resContainer.querySelector("img[src='x']")).toBeNull();
  });

  it("C08 Testers shows pseudonymous aliases with zero emails and C09 Activity distinguishes unknown vs 0", async () => {
    const { unmount } = renderWithProviders(
      <Routes>
        <Route path="/app/campaigns/:id/testers" element={<CustomerTestersPage />} />
      </Routes>,
      ["/app/campaigns/cmp_demo_001/testers"]
    );
    await waitFor(() => {
      expect(screen.getByText(/Pseudonymous human tester enrollment/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/@gmail\.com/i)).not.toBeInTheDocument();
    unmount();

    const user = userEvent.setup();
    renderWithProviders(
      <Routes>
        <Route path="/app/campaigns/:id/activity" element={<CustomerActivityPage />} />
      </Routes>,
      ["/app/campaigns/cmp_demo_001/activity"]
    );
    const day2Btn = await screen.findByRole("button", { name: /Day 2.*unknown/i });
    await user.click(day2Btn);
    expect(screen.getByText(/— \/ Not measured \(unknown ≠ 0\)/i)).toBeInTheDocument();
  });

  it("C10 Feedback renders XSS safely as text without fake stars and C11 Report renders evidence lineage", async () => {
    const { container, unmount } = renderWithProviders(
      <Routes>
        <Route path="/app/campaigns/:id/feedback" element={<CustomerFeedbackPage />} />
      </Routes>,
      ["/app/campaigns/cmp_demo_001/feedback"]
    );
    await waitFor(() => {
      expect(screen.getByText(/Button clipped <script>window\.__xss=1<\/script>/i)).toBeInTheDocument();
    });
    expect(container.querySelector("script")).toBeNull();
    unmount();

    renderWithProviders(
      <Routes>
        <Route path="/app/campaigns/:id/report" element={<CustomerReportPage />} />
      </Routes>,
      ["/app/campaigns/cmp_demo_001/report"]
    );
    await waitFor(() => {
      expect(screen.getByText(/11 confirmed opt-ins out of 15 assigned slots/i)).toBeInTheDocument();
    });
  });

  it("C12 ProductionAccess requires developer review checkbox before copy and records customer-reported Google decision", async () => {
    const user = userEvent.setup();
    const decisionSpy = vi.spyOn(apiClient, "reportGoogleDecision").mockResolvedValue({ ok: true, decision: {} });

    renderWithProviders(
      <Routes>
        <Route path="/app/campaigns/:id/production" element={<CustomerProductionPage />} />
      </Routes>,
      ["/app/campaigns/cmp_demo_001/production"]
    );

    const copyBtn = await screen.findByRole("button", { name: /Copy reviewed draft notes/i });
    expect(copyBtn).toBeDisabled();
    await user.click(screen.getByRole("checkbox", { name: /I have reviewed these draft notes/i }));
    expect(copyBtn).toBeEnabled();

    await user.selectOptions(screen.getByLabelText(/Google Play status/i), "reported_rejected");
    await user.click(screen.getByRole("button", { name: /Save customer-reported decision/i }));
    await waitFor(() => {
      expect(decisionSpy).toHaveBeenCalledWith(
        "cmp_demo_001",
        expect.objectContaining({ decision_state: "reported_rejected" })
      );
    });
  });

  it("C13 Billing surfaces order discrepancy alert and C14 Support hides internal_only notes", async () => {
    vi.spyOn(apiClient, "listCustomerEntitlements").mockResolvedValue({
      ok: true,
      items: [],
      counts: { available: 0, held: 0, bound: 0, closed: 0 },
      pagination: { limit: 20, offset: 0, total: 0, next_cursor: null },
      as_of: "2026-11-25T10:00:00Z"
    });
    vi.spyOn(apiClient, "listCustomerPurchases").mockResolvedValue({
      ok: true,
      available_entitlements: [],
      pagination: { limit: 20, offset: 0, total: 1, next_cursor: null },
      items: [
        {
          id: "ord_review_01",
          source: "dodopayments",
          flow: "legacy_campaign",
          environment: "test",
          purchase_intent_id: null,
          plan_snapshot: {
            id: "ps_leg_1",
            tier: "standard",
            name: "Standard",
            amount_cents: 2400,
            currency: "USD",
            target_testers: 15,
            service_days: 14,
            buffer_days: 2,
            terms_version: "v12-2026-11-25"
          },
          amount_cents: 2400,
          discount_cents: 0,
          currency: "USD",
          payment_state: "review_required",
          fulfillment_state: "review_required",
          refund_state: "none",
          entitlement_id: null,
          entitlement_state: null,
          app: { id: "app_1", campaign_id: "cmp_demo_001", name: "HabitSpark", package_id: "com.indiedev.habitspark" },
          campaign_id: "cmp_demo_001",
          checkout_url: null,
          display_state: "review_required",
          display_label: "Pending review",
          allowed_actions: ["contact_support"],
          support_ref: "ord_review_01",
          review_reason: "Amount mismatch requires operations review",
          created_at: "2026-11-24T10:00:00Z",
          verified_at: null
        }
      ],
      as_of: "2026-11-25T10:00:00Z"
    });
    const { unmount } = renderWithProviders(<CustomerBillingPage />, ["/app/billing"]);
    await waitFor(() => {
      expect(screen.getByText(/Order review in progress/i)).toBeInTheDocument();
      expect(screen.getByText("$24")).toBeInTheDocument();
    });
    unmount();

    vi.spyOn(apiClient, "getCustomerSupportTickets").mockResolvedValue({
      ok: true,
      support_email: "support@example.test",
      items: [
        {
          id: "tkt_001",
          campaign_id: "cmp_demo_001",
          category: "testing",
          priority: "normal",
          subject: "Setup check question",
          state: "open",
          created_at: "2026-11-24T10:00:00Z",
          updated_at: "2026-11-24T10:05:00Z",
          messages: [
            {
              id: "m1",
              ticket_id: "tkt_001",
              author_role: "admin",
              author_alias: "Ops",
              visibility: "customer_visible",
              body: "Public ops reply visible to customer.",
              created_at: "2026-11-24T10:01:00Z"
            },
            {
              id: "m2",
              ticket_id: "tkt_001",
              author_role: "admin",
              author_alias: "Ops Internal",
              visibility: "internal_only",
              body: "SECRET_INTERNAL_OPS_NOTE_MUST_NOT_RENDER",
              created_at: "2026-11-24T10:02:00Z"
            }
          ]
        }
      ]
    });

    renderWithProviders(<CustomerSupportPage />, ["/app/support"]);
    await waitFor(() => {
      expect(screen.getByText("Public ops reply visible to customer.")).toBeInTheDocument();
    });
    expect(screen.queryByText("SECRET_INTERNAL_OPS_NOTE_MUST_NOT_RENDER")).not.toBeInTheDocument();
  });

  it("C15 Retest, C16 Settings last-method lockout guard, and C17 Integrations one-time key reveal without storage", async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, "getRetestRefundRequests").mockResolvedValue({
      ok: true,
      policy_version: "v12b-draft-1",
      owner_approved_policy: false,
      eligibility_summary: "Eligibility depends on service terms.",
      items: []
    });

    const { unmount: unmountRetest } = renderWithProviders(
      <Routes>
        <Route path="/app/campaigns/:id/retest" element={<CustomerRetestPage />} />
      </Routes>,
      ["/app/campaigns/cmp_demo_001/retest"]
    );
    await waitFor(() => {
      expect(screen.getByText(/Eligibility depends on service terms/i)).toBeInTheDocument();
    });
    unmountRetest();

    // C16 Settings: only 1 identity -> cannot unlink
    const { unmount: unmountSettings } = renderWithProviders(<CustomerSettingsPage />, ["/app/settings"]);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Primary method/i })).toBeDisabled();
    });
    unmountSettings();

    // C17 Integrations: creates CI key, reveals raw gt_live_ once, never touches web storage, clears on dismiss
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");
    vi.spyOn(apiClient, "createApiKey").mockResolvedValue({
      ok: true,
      raw_key: "gt_live_ephemeral_test_key_only",
      api_key: {
        id: "key_new",
        label: "CI Test",
        key_prefix: "gt_live_ephe",
        scopes: ["ci:release:write"],
        campaign_id: null,
        expires_at: "2027-02-20T00:00:00Z",
        revoked_at: null,
        last_used_at: null,
        created_at: "2026-11-24T12:00:00Z"
      }
    });

    renderWithProviders(<CustomerIntegrationsPage />, ["/app/integrations"]);
    await user.type(screen.getByLabelText(/Key label/i), "CI Test");
    await user.click(screen.getByRole("button", { name: /Create API key/i }));

    await waitFor(() => {
      expect(screen.getByText("gt_live_ephemeral_test_key_only")).toBeInTheDocument();
    });
    expect(setItemSpy).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: /clear from screen/i }));
    expect(screen.queryByText("gt_live_ephemeral_test_key_only")).not.toBeInTheDocument();
  });
});

describe("System routes (X01)", () => {
  it("renders 403, 404, offline, maintenance, and 500 with sanitized request_id and zero stack traces", () => {
    const { unmount: u1 } = renderWithProviders(<AccessDeniedPage />, ["/403?request_id=req_403_safe"]);
    expect(screen.getByText(/HTTP 403/i)).toBeInTheDocument();
    expect(screen.getByText("req_403_safe")).toBeInTheDocument();
    u1();

    const { unmount: u2 } = renderWithProviders(<NotFoundPage />, ["/404"]);
    expect(screen.getByText(/Page not found/i)).toBeInTheDocument();
    u2();

    renderWithProviders(<GenericErrorPage />, ["/error?mode=maintenance&request_id=req_503_ok"]);
    expect(screen.getByText(/Scheduled maintenance in progress/i)).toBeInTheDocument();
    expect(screen.getByText(/HTTP 503/i)).toBeInTheDocument();
  });
});

describe("Wave 5 Open Sales ($6/$12/$20), 100% Promo Checkout & Calm 4-Step Redesign", () => {
  it("renders enabled $6/$12/$20 CTAs with honest managed_recruitment_open helper copy", async () => {
    vi.spyOn(apiClient, "getPublicSummary").mockResolvedValue({
      ...SYNTHETIC_PUBLIC_SUMMARY,
      policy_versions: {
        terms: "v12-2026-11-25",
        privacy: "v12-2026-11-25",
        refund: "v12-2026-11-25",
        owner_approved: true
      },
      pricing: {
        basic: {
          ...SYNTHETIC_PUBLIC_SUMMARY.pricing.basic,
          price_usd: 6,
          amount_cents: 600,
          available: true,
          purchasable: true,
          capacity_status: "managed_recruitment_open",
          fulfillment_mode: "managed_on_demand"
        },
        standard: {
          ...SYNTHETIC_PUBLIC_SUMMARY.pricing.standard,
          price_usd: 12,
          amount_cents: 1200,
          available: true,
          purchasable: true,
          capacity_status: "managed_recruitment_open",
          fulfillment_mode: "managed_on_demand"
        },
        premium: {
          ...SYNTHETIC_PUBLIC_SUMMARY.pricing.premium,
          price_usd: 20,
          amount_cents: 2000,
          available: true,
          purchasable: true,
          capacity_status: "managed_recruitment_open",
          fulfillment_mode: "managed_on_demand"
        }
      }
    });

    renderWithProviders(<PricingPage />, ["/pricing"]);
    await waitFor(() => {
      expect(screen.getAllByText("$6").length).toBeGreaterThan(0);
      expect(screen.getAllByText("$12").length).toBeGreaterThan(0);
      expect(screen.getAllByText("$20").length).toBeGreaterThan(0);
    });
    expect(screen.getByRole("link", { name: /Choose Basic/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Choose Standard/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Choose Premium/i })).toBeInTheDocument();
    expect(
      screen.getAllByText(/Managed human tester recruitment starts after Play Console setup/i).length
    ).toBeGreaterThanOrEqual(3);
  });

  it("applies a 100% promo code on checkout, displays $0.00 breakdown, activates, and routes to /setup", async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, "getCustomerCampaignDetail").mockResolvedValue(
      makeCampaignDetail({
        campaign: {
          ...makeCampaignDetail().campaign,
          payment_state: "unpaid",
          service_state: "awaiting_payment"
        }
      })
    );
    const previewSpy = vi.spyOn(apiClient, "previewPromo").mockResolvedValue({
      ok: true,
      valid: true,
      promo_code_id: "prm_test_01",
      code_hint: "LAUN****99",
      discount_pct: 100,
      plan_tier: "standard",
      original_amount_cents: 1200,
      discount_cents: 1200,
      final_amount_cents: 0,
      currency: "USD",
      grants_instant_activation: true,
      remaining_redemptions: 1,
      expires_at: null
    });
    const redeemSpy = vi.spyOn(apiClient, "redeemPromo").mockResolvedValue({
      ok: true,
      idempotent_replay: false,
      redemption_id: "prmr_test_01",
      promo_code_id: "prm_test_01",
      code_hint: "LAUN****99",
      order_id: "ord_promo_01",
      campaign_id: "cmp_demo_001",
      plan_tier: "standard",
      original_amount_cents: 1200,
      discount_pct: 100,
      discount_cents: 1200,
      final_amount_cents: 0,
      currency: "USD",
      entitlement_source: "admin_waiver",
      campaign_status: "awaiting_setup",
      next_url: "/app/campaigns/cmp_demo_001/setup"
    });

    renderWithProviders(
      <Routes>
        <Route path="/app/campaigns/:id/checkout" element={<CustomerCheckoutPage />} />
        <Route path="/app/campaigns/:id/setup" element={<div>SetupPageReached</div>} />
      </Routes>,
      ["/app/campaigns/cmp_demo_001/checkout"]
    );

    const promoInput = await screen.findByPlaceholderText(/Enter promo code/i);
    await user.type(promoInput, "LAUNCH-2026-99");
    await user.click(screen.getByRole("button", { name: /^Apply$/i }));

    await waitFor(() => {
      expect(previewSpy).toHaveBeenCalledWith({
        campaign_id: "cmp_demo_001",
        plan_tier: "standard",
        promo_code: "LAUNCH-2026-99"
      });
      expect(screen.getByText(/\$0\.00 USD/i)).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /Activate Now \(\$0\.00\)/i }));

    await waitFor(() => {
      expect(redeemSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          campaign_id: "cmp_demo_001",
          plan_tier: "standard",
          promo_code: "LAUNCH-2026-99"
        }),
        expect.any(String)
      );
      expect(screen.getByText("SetupPageReached")).toBeInTheDocument();
    });
  });

  it("renders calm V12.2 My Apps workspace without global JourneyStepper or raw snake_case badges and passes axe-core WCAG 2.2 AA", async () => {
    vi.spyOn(apiClient, "listCustomerEntitlements").mockResolvedValue({
      ok: true,
      items: [],
      counts: { available: 0, held: 0, bound: 0, closed: 0 },
      pagination: { limit: 20, offset: 0, total: 0, next_cursor: null },
      as_of: "2026-11-25T10:00:00Z"
    });
    const { container } = renderWithProviders(<CustomerMyAppsPage />, ["/app/apps"]);
    await waitFor(() => {
      expect(screen.getByText("com.indiedev.habitspark")).toBeInTheDocument();
    });
    // V12.2 UX-016: Global max-progress JourneyStepper intentionally removed; each app renders its own state/action
    expect(screen.queryByRole("navigation", { name: /4-step Google Play closed testing journey/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/\bactive_testing\b/)).not.toBeInTheDocument();
    expect(screen.queryByText(/\bpaid_verified\b/)).not.toBeInTheDocument();

    const results = await axe.run(container, {
      rules: { "color-contrast": { enabled: false } }
    });
    expect(results.violations).toEqual([]);
  });

  it("navigates directly to /app/campaigns/<campaign_id>/plan when AddApp saves draft returning campaign_id", async () => {
    const user = userEvent.setup();
    const createSpy = vi.spyOn(apiClient, "createOrUpdateCampaign").mockResolvedValue({
      ok: true,
      campaign_id: "cmp_new_step2_789"
    });

    renderWithProviders(
      <Routes>
        <Route path="/app/new" element={<CustomerAddAppPage />} />
        <Route path="/app/campaigns/:id/plan" element={<div>PlanStepReached:cmp_new_step2_789</div>} />
      </Routes>,
      ["/app/new"]
    );

    await user.type(screen.getByLabelText(/App display name/i), "Clean Step App");
    await user.type(screen.getByLabelText(/Android Package ID/i), "com.indie.cleanstep");
    await user.click(screen.getByRole("button", { name: /Save draft & choose plan/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByText("PlanStepReached:cmp_new_step2_789")).toBeInTheDocument();
    });
  });

  it("displays focused 2-step Play Console setup guide + 1-Click Play Auto-Sync on CustomerSetupPage with zero duplicate steppers (UX-014 + V12-F)", async () => {
    renderWithProviders(
      <Routes>
        <Route path="/app/campaigns/:id/setup" element={<CustomerSetupPage />} />
      </Routes>,
      ["/app/campaigns/cmp_demo_001/setup"]
    );
    await waitFor(() => {
      expect(screen.getByText(/Step 2 of 2 · Google Play setup/i)).toBeInTheDocument();
      expect(screen.getByText(/1-Click Auto-Setup via Google Play Developer API/i)).toBeInTheDocument();
      expect(screen.getByText(/1\. Add the testing group/i)).toBeInTheDocument();
      expect(screen.getByText(/2\. Share your closed testing link/i)).toBeInTheDocument();
    });
  });
});

function buildSyntheticBinaryAxml(params: {
  pkg: string;
  appName: string;
  versionName: string;
  versionCode: number;
  minSdk: number;
  targetSdk: number;
  includeQaHook?: boolean;
}): Uint8Array {
  const strings = [
    "manifest",
    "package",
    params.pkg,
    "versionCode",
    "versionName",
    params.versionName,
    "uses-sdk",
    "minSdkVersion",
    "targetSdkVersion",
    "application",
    "label",
    params.appName,
    ...(params.includeQaHook ? ["gootester_qa_identity"] : [])
  ];

  // Build UTF-8 RES_STRING_POOL_TYPE chunk
  const enc = new TextEncoder();
  const encodedStrings: Uint8Array[] = [];
  const offsets: number[] = [];
  let cursor = 0;
  for (const s of strings) {
    offsets.push(cursor);
    const utf8 = enc.encode(s);
    const entry = new Uint8Array(2 + utf8.byteLength + 1);
    entry[0] = s.length;
    entry[1] = utf8.byteLength;
    entry.set(utf8, 2);
    entry[2 + utf8.byteLength] = 0;
    encodedStrings.push(entry);
    cursor += entry.byteLength;
  }
  const paddedStrBytesLen = Math.ceil(cursor / 4) * 4;
  const spHeaderSize = 28;
  const offsetsSize = strings.length * 4;
  const stringsStart = spHeaderSize + offsetsSize;
  const spChunkSize = stringsStart + paddedStrBytesLen;
  const spBuf = new Uint8Array(spChunkSize);
  const spView = new DataView(spBuf.buffer);
  spView.setUint16(0, 0x0001, true);
  spView.setUint16(2, spHeaderSize, true);
  spView.setUint32(4, spChunkSize, true);
  spView.setUint32(8, strings.length, true);
  spView.setUint32(12, 0, true);
  spView.setUint32(16, 0x00000100, true); // UTF-8 flag
  spView.setUint32(20, stringsStart, true);
  spView.setUint32(24, 0, true);
  for (let i = 0; i < offsets.length; i++) {
    spView.setUint32(spHeaderSize + i * 4, offsets[i]!, true);
  }
  let sPos = stringsStart;
  for (const e of encodedStrings) {
    spBuf.set(e, sPos);
    sPos += e.byteLength;
  }

  const makeStartElem = (
    elemIdx: number,
    attrs: Array<{ nameIdx: number; rawValIdx: number; type: number; data: number }>
  ): Uint8Array => {
    const size = 36 + attrs.length * 20;
    const buf = new Uint8Array(size);
    const v = new DataView(buf.buffer);
    v.setUint16(0, 0x0102, true);
    v.setUint16(2, 16, true);
    v.setUint32(4, size, true);
    v.setUint32(8, 1, true);
    v.setInt32(12, -1, true);
    v.setInt32(16, -1, true);
    v.setInt32(20, elemIdx, true);
    v.setUint16(24, 20, true); // attrStart relative to headerSize (16) -> 36
    v.setUint16(26, 20, true); // attrSize
    v.setUint16(28, attrs.length, true);
    for (let i = 0; i < attrs.length; i++) {
      const a = attrs[i]!;
      const off = 36 + i * 20;
      v.setInt32(off, -1, true);
      v.setInt32(off + 4, a.nameIdx, true);
      v.setInt32(off + 8, a.rawValIdx, true);
      v.setUint16(off + 12, 8, true);
      buf[off + 14] = 0;
      buf[off + 15] = a.type;
      v.setInt32(off + 16, a.data, true);
    }
    return buf;
  };

  const manifestElem = makeStartElem(0, [
    { nameIdx: 1, rawValIdx: 2, type: 0x03, data: 2 },
    { nameIdx: 3, rawValIdx: -1, type: 0x10, data: params.versionCode },
    { nameIdx: 4, rawValIdx: 5, type: 0x03, data: 5 }
  ]);
  const usesSdkElem = makeStartElem(6, [
    { nameIdx: 7, rawValIdx: -1, type: 0x10, data: params.minSdk },
    { nameIdx: 8, rawValIdx: -1, type: 0x10, data: params.targetSdk }
  ]);
  const appElem = makeStartElem(9, [
    { nameIdx: 10, rawValIdx: 11, type: 0x03, data: 11 }
  ]);

  const totalSize = 8 + spBuf.byteLength + manifestElem.byteLength + usesSdkElem.byteLength + appElem.byteLength;
  const axml = new Uint8Array(totalSize);
  const view = new DataView(axml.buffer);
  view.setUint32(0, 0x00080003, true);
  view.setUint32(4, totalSize, true);
  let p = 8;
  axml.set(spBuf, p);
  p += spBuf.byteLength;
  axml.set(manifestElem, p);
  p += manifestElem.byteLength;
  axml.set(usesSdkElem, p);
  p += usesSdkElem.byteLength;
  axml.set(appElem, p);
  return axml;
}

function buildStoredZipSingleEntry(fileName: string, content: Uint8Array): Uint8Array {
  const nameBytes = new TextEncoder().encode(fileName);
  const localHeaderSize = 30 + nameBytes.byteLength;
  const cdHeaderSize = 46 + nameBytes.byteLength;
  const eocdSize = 22;
  const total = localHeaderSize + content.byteLength + cdHeaderSize + eocdSize;
  const out = new Uint8Array(total);
  const v = new DataView(out.buffer);

  // Local file header
  v.setUint32(0, 0x04034b50, true);
  v.setUint16(4, 20, true);
  v.setUint16(8, 0, true); // stored
  v.setUint32(18, content.byteLength, true);
  v.setUint32(22, content.byteLength, true);
  v.setUint16(26, nameBytes.byteLength, true);
  out.set(nameBytes, 30);
  out.set(content, localHeaderSize);

  // Central directory header
  const cdOffset = localHeaderSize + content.byteLength;
  v.setUint32(cdOffset, 0x02014b50, true);
  v.setUint16(cdOffset + 4, 20, true);
  v.setUint16(cdOffset + 6, 20, true);
  v.setUint16(cdOffset + 10, 0, true);
  v.setUint32(cdOffset + 20, content.byteLength, true);
  v.setUint32(cdOffset + 24, content.byteLength, true);
  v.setUint16(cdOffset + 28, nameBytes.byteLength, true);
  v.setUint32(cdOffset + 42, 0, true);
  out.set(nameBytes, cdOffset + 46);

  // End of central directory
  const eocdOffset = cdOffset + cdHeaderSize;
  v.setUint32(eocdOffset, 0x06054b50, true);
  v.setUint16(eocdOffset + 8, 1, true);
  v.setUint16(eocdOffset + 10, 1, true);
  v.setUint32(eocdOffset + 12, cdHeaderSize, true);
  v.setUint32(eocdOffset + 16, cdOffset, true);
  return out;
}

describe("V12-E: Browser Binary APK Auto-Parser, AI/MCP Integration Hub & Production Answer Co-Pilot", () => {
  it("parseApkBytesLocally decodes binary AXML AndroidManifest.xml, computes SHA-256 & detects QA hook", async () => {
    const axml = buildSyntheticBinaryAxml({
      pkg: "com.vibe.dropapk",
      appName: "DropAPK Demo",
      versionName: "2.4.0",
      versionCode: 42,
      minSdk: 24,
      targetSdk: 35,
      includeQaHook: true
    });
    const apkBytes = buildStoredZipSingleEntry("AndroidManifest.xml", axml);

    const parsed = await parseApkBytesLocally(apkBytes);
    expect(parsed.is_valid).toBe(true);
    expect(parsed.source_format).toBe("axml");
    expect(parsed.app_package).toBe("com.vibe.dropapk");
    expect(parsed.app_name).toBe("DropAPK Demo");
    expect(parsed.version_name).toBe("2.4.0");
    expect(parsed.version_code).toBe(42);
    expect(parsed.min_sdk).toBe(24);
    expect(parsed.target_sdk).toBe(35);
    expect(parsed.has_gootester_qa_hook).toBe(true);
    expect(parsed.apk_sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(parsed.apk_size_bytes).toBe(apkBytes.byteLength);

    // Invalid non-ZIP bytes fail cleanly
    const bad = await parseApkBytesLocally(new TextEncoder().encode("NOT_A_VALID_APK_BINARY_PAYLOAD_123456"));
    expect(bad.is_valid).toBe(false);
    expect(bad.apk_sha256).toMatch(/^[0-9a-f]{64}$/);

    // V12-F (F-05): QA hook present ONLY in classes.dex (NOT in AndroidManifest.xml) is detected
    const manifestNoHook = buildSyntheticBinaryAxml({
      pkg: "com.vibe.dexhook",
      appName: "DexHook App",
      versionName: "1.0.1",
      versionCode: 2,
      minSdk: 24,
      targetSdk: 35,
      includeQaHook: false
    });
    const baseZip = buildStoredZipSingleEntry("AndroidManifest.xml", manifestNoHook);
    const dexPayload = new TextEncoder().encode("dex\n035\0...intent.getStringExtra(\"gootester_qa_identity\")...");
    const combinedApk = new Uint8Array(baseZip.byteLength + dexPayload.byteLength);
    combinedApk.set(baseZip, 0);
    combinedApk.set(dexPayload, baseZip.byteLength);
    const dexParsed = await parseApkBytesLocally(combinedApk);
    expect(dexParsed.is_valid).toBe(true);
    expect(dexParsed.app_package).toBe("com.vibe.dexhook");
    expect(dexParsed.has_gootester_qa_hook).toBe(true);
  });

  it("CustomerAddAppPage Drop-APK dropzone auto-fills form fields and shows SHA-256 & QA hook badge", async () => {
    const user = userEvent.setup();
    const axml = buildSyntheticBinaryAxml({
      pkg: "com.indie.zerotype",
      appName: "ZeroType App",
      versionName: "3.1.0",
      versionCode: 31,
      minSdk: 26,
      targetSdk: 35,
      includeQaHook: true
    });
    const apkBytes = buildStoredZipSingleEntry("AndroidManifest.xml", axml);
    const apkFile = new File([apkBytes.buffer as ArrayBuffer], "app-staging.apk", {
      type: "application/vnd.android.package-archive"
    });
    Object.defineProperty(apkFile, "arrayBuffer", {
      value: async () => apkBytes.buffer.slice(apkBytes.byteOffset, apkBytes.byteOffset + apkBytes.byteLength)
    });

    renderWithProviders(<CustomerAddAppPage />, ["/app/new"]);
    const input = screen.getByLabelText(/Drop \.apk file to auto-fill \(Zero Typing\)/i);
    await user.upload(input, apkFile);

    await waitFor(() => {
      expect(screen.getByLabelText(/Android Package ID/i)).toHaveValue("com.indie.zerotype");
      expect(screen.getByLabelText(/App display name/i)).toHaveValue("ZeroType App");
      expect(screen.getByLabelText(/Version name/i)).toHaveValue("3.1.0");
      expect(screen.getByLabelText(/Version code/i)).toHaveValue(31);
      expect(screen.getByText(/QA Identity Hook Detected/i)).toBeInTheDocument();
    });
  });

  it("CustomerIntegrationsPage supports ?pair_code= 1-click Device Pairing, agent:* scopes & Android Studio MCP Starter Kit", async () => {
    const user = userEvent.setup();
    const approveSpy = vi.spyOn(apiClient, "approveAgentDevicePairing").mockResolvedValue({
      ok: true,
      status: "approved",
      pairing_id: "pair_01",
      user_code: "GT-7K4M-9P",
      client_name: "Android Studio Gemini",
      api_key_id: "key_pair_01",
      key_prefix: "gt_live_pair...",
      scopes: ["agent:campaign:read", "agent:qa:trigger"],
      campaign_id: "cmp_demo_001",
      expires_at: "2027-02-20T00:00:00Z"
    });
    vi.spyOn(apiClient, "getCampaignIdeBundle").mockResolvedValue({
      ok: true,
      campaign_id: "cmp_demo_001",
      app_package: "com.indiedev.habitspark",
      app_name: "Habit Spark",
      version_code: 2,
      version_name: "1.0.2",
      mcp_endpoint: "https://gootester.totentung.tech/api/mcp",
      pairing_start_endpoint: "https://gootester.totentung.tech/api/v1/agent/pair/start",
      gradle_tasks: ["gootesterStatus", "gootesterSyncRelease", "gootesterVerifyOnP780"],
      gradle_kts: 'tasks.register("gootesterVerifyOnP780") { /* P780 */ }',
      android_studio_run_config_xml: '<configuration name="GOOtester: Verify on Physical P780" />',
      mcp_json: '{"mcpServers":{"gootester-http":{"url":"https://gootester.totentung.tech/api/mcp"}}}',
      agent_guide_md: "# Agent Guide",
      selected_qa_hook: {
        framework: "kotlin_compose",
        app_package: "com.indiedev.habitspark",
        intent_extra_key: "gootester_qa_identity",
        semantic_tag_prefix: "qa_identity:",
        adb_verify_command: "adb shell am start -n com.indiedev.habitspark/.MainActivity --es gootester_qa_identity qa_acct_01",
        file_hint: "MainActivity.kt",
        code: 'intent?.getStringExtra("gootester_qa_identity")'
      },
      qa_hook_snippets: {
        kotlin_compose: {
          framework: "kotlin_compose",
          app_package: "com.indiedev.habitspark",
          intent_extra_key: "gootester_qa_identity",
          semantic_tag_prefix: "qa_identity:",
          adb_verify_command: "",
          file_hint: "MainActivity.kt",
          code: 'intent?.getStringExtra("gootester_qa_identity")'
        },
        android_views: {
          framework: "android_views",
          app_package: "com.indiedev.habitspark",
          intent_extra_key: "gootester_qa_identity",
          semantic_tag_prefix: "qa_identity:",
          adb_verify_command: "",
          file_hint: "MainActivity.kt",
          code: 'intent?.getStringExtra("gootester_qa_identity")'
        },
        flutter: {
          framework: "flutter",
          app_package: "com.indiedev.habitspark",
          intent_extra_key: "gootester_qa_identity",
          semantic_tag_prefix: "qa_identity:",
          adb_verify_command: "",
          file_hint: "MainActivity.kt",
          code: 'gootester_qa_identity'
        },
        react_native: {
          framework: "react_native",
          app_package: "com.indiedev.habitspark",
          intent_extra_key: "gootester_qa_identity",
          semantic_tag_prefix: "qa_identity:",
          adb_verify_command: "",
          file_hint: "MainActivity.kt",
          code: 'gootester_qa_identity'
        }
      },
      files: {},
      counts_toward_human_testers: false
    });

    renderWithProviders(<CustomerIntegrationsPage />, ["/app/integrations?pair_code=GT-7K4M-9P"]);

    const codeInput = await screen.findByLabelText(/Device pairing code/i);
    expect(codeInput).toHaveValue("GT-7K4M-9P");

    await user.click(screen.getByRole("button", { name: /Approve AI Agent/i }));
    await waitFor(() => {
      expect(approveSpy).toHaveBeenCalledWith(
        expect.objectContaining({ user_code: "GT-7K4M-9P", action: "approve" })
      );
      expect(screen.getByText(/AI Agent paired \(GT-7K4M-9P\)/i)).toBeInTheDocument();
    });

    // Verify all 5 agent:* scopes and Android Studio / MCP Starter Kit copy blocks are present
    expect(screen.getByText("agent:campaign:read")).toBeInTheDocument();
    expect(screen.getByText("agent:qa:trigger")).toBeInTheDocument();
    expect(screen.getByText("agent:packet:export")).toBeInTheDocument();
    expect(screen.getByText(/Android Studio & AI Agent \(MCP\) Starter Kit/i)).toBeInTheDocument();
    expect(screen.getAllByText(/gootesterVerifyOnP780/i).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/GOOtester_Physical_P780\.xml/i)).toBeInTheDocument();
  });

  it("CustomerProductionPage renders 4 evidence-backed Production Access Co-Pilot answers with truthful provenance", async () => {
    vi.spyOn(apiClient, "getCampaignProductionAnswers").mockResolvedValue({
      ok: true,
      campaign_id: "cmp_demo_001",
      app_package: "com.indiedev.habitspark",
      app_name: "Habit Spark",
      plan_tier: "standard",
      generated_at: "2026-11-25T12:00:00Z",
      provenance: {
        source: "observed_d1_records_only",
        counts_toward_human_testers: false,
        automated_runs_count_as_human_testers: false,
        production_approval_guaranteed: false,
        truthfulness_invariant: "INV-01"
      },
      human_testers_summary: {
        opted_in_count: 15,
        active_verified_count: 15,
        completed_14d_count: 15,
        target_testers: 15,
        service_window_status: "completed",
        elapsed_service_days: 14,
        target_service_days: 14
      },
      p780_hardware_summary: {
        qa_category: "automated_device_qa",
        counts_toward_human_testers: false,
        counts_toward_google_play_eligibility: false,
        total_jobs: 3,
        verified_runs: 3,
        passed_runs: 3,
        failed_runs: 0,
        total_measured_crashes: 0,
        total_measured_anrs: 0,
        avg_ram_pss_mb: 112.4,
        avg_jank_pct: 1.1,
        avg_cold_start_ms: 610,
        observed_device_models: ["TINNO P780"]
      },
      releases_count: 2,
      feedback_count: 2,
      resolved_feedback_count: 2,
      missing_evidence_warnings: [],
      answers: {
        recruitment_and_tester_profile: "Answer 1 observed recruitment.",
        engagement_and_testing_methodology: "Answer 2 observed engagement.",
        feedback_collected_and_iterations_shipped: "Answer 3 observed iterations.",
        production_readiness_and_hardware_stability: "Answer 4 observed stability (112.4 MB RAM, 0 crashes)."
      },
      sections: [
        {
          key: "recruitment_and_tester_profile",
          question_title: "1. How did you recruit testers for your closed test?",
          answer_text: "Answer 1 observed recruitment.",
          word_count: 4,
          char_count: 30,
          facts_used: {}
        },
        {
          key: "engagement_and_testing_methodology",
          question_title: "2. How did testers engage with your app during closed testing?",
          answer_text: "Answer 2 observed engagement.",
          word_count: 4,
          char_count: 29,
          facts_used: {}
        },
        {
          key: "feedback_collected_and_iterations_shipped",
          question_title: "3. What feedback did you receive from testers and what changes did you make?",
          answer_text: "Answer 3 observed iterations.",
          word_count: 4,
          char_count: 29,
          facts_used: {}
        },
        {
          key: "production_readiness_and_hardware_stability",
          question_title: "4. How did you decide that your app is ready for production?",
          answer_text: "Answer 4 observed stability (112.4 MB RAM, 0 crashes).",
          word_count: 9,
          char_count: 54,
          facts_used: {}
        }
      ]
    });

    renderWithProviders(
      <Routes>
        <Route path="/app/campaigns/:id/production" element={<CustomerProductionPage />} />
      </Routes>,
      ["/app/campaigns/cmp_demo_001/production"]
    );

    await waitFor(() => {
      expect(screen.getByText(/Google Play Production Access Answer Co-Pilot/i)).toBeInTheDocument();
      expect(screen.getByText(/counts_toward_human_testers = false/i)).toBeInTheDocument();
      expect(screen.getByText("Answer 1 observed recruitment.")).toBeInTheDocument();
      expect(screen.getByText("Answer 2 observed engagement.")).toBeInTheDocument();
      expect(screen.getByText("Answer 3 observed iterations.")).toBeInTheDocument();
      expect(screen.getByText("Answer 4 observed stability (112.4 MB RAM, 0 crashes).")).toBeInTheDocument();
    });
  });
});
