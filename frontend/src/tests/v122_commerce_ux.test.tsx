/**
 * GOOtester V12.2 — Commerce-First Customer Workspace, Atomic Connect, 3-Tab Campaign & WCAG Suite
 * Covers UX-001..UX-027, UX-029, REG-001, REG-005, SEC-005, SEC-006, S01..S18.
 */
import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "../api/client";
import { AuthProvider } from "../hooks/useAuth";
import { AppRouter } from "../app/router";
import {
  ApiClientError,
  type CampaignDetailResponse,
  type CustomerOverviewResponseV122,
  type CustomerPlansResponseV122,
  type EntitlementSummaryV122,
  type OrderSummaryV122,
  type PlanQuoteV122,
  type PurchaseIntentV122,
  type UserProfile
} from "../api/types";
import {
  CustomerBillingPage,
  CustomerCampaignDetailPage,
  CustomerCampaignResultsPage,
  CustomerCampaignSettingsPage,
  CustomerConnectAppPage,
  CustomerMyAppsPage,
  CustomerOrderDetailPage,
  CustomerOverviewPage,
  CustomerOwnedPlansPage,
  CustomerPaymentReturnPage,
  CustomerPlansPage,
  CustomerPurchaseCheckoutPage,
  CustomerSupportPage
} from "../routes/customer";
import { LoginPage, RegisterPage, VerifyEmailPage } from "../routes/auth";
import { AdminOrdersPage } from "../routes/admin";

const SYNTHETIC_CUSTOMER: UserProfile = {
  id: "usr_v122_cust",
  email: "v122cust@example.test",
  name: "Indie Builder",
  role: "customer",
  email_verified: 1,
  auth_provider: "email",
  has_password: true,
  identities: [
    { id: "id_e1", provider: "email", provider_email: "v122cust@example.test", email_verified: true, created_at: "2026-11-25T00:00:00Z" }
  ]
};

const SYNTHETIC_ADMIN: UserProfile = {
  id: "usr_v122_admin",
  email: "v122admin@example.test",
  name: "Ops Admin",
  role: "admin",
  email_verified: 1,
  auth_provider: "email",
  has_password: true,
  stepup_verified: true
};

const EMPTY_COUNTS = { available: 0, held: 0, bound: 0, closed: 0 };
const EMPTY_PAGE = { limit: 20, offset: 0, total: 0, next_cursor: null as string | null };

function makeQuote(tier: "basic" | "standard" | "premium", overrides: Partial<PlanQuoteV122> = {}): PlanQuoteV122 {
  const presets = {
    basic: { name: "Basic", amount_cents: 600, price_usd: 6, target_testers: 12, service_days: 14, buffer_days: 2 },
    standard: { name: "Standard", amount_cents: 1200, price_usd: 12, target_testers: 15, service_days: 14, buffer_days: 2 },
    premium: { name: "Premium", amount_cents: 2000, price_usd: 20, target_testers: 20, service_days: 21, buffer_days: 3 }
  }[tier];
  return {
    quote_id: `q_${tier}_v122`,
    tier,
    name: presets.name,
    amount_cents: presets.amount_cents,
    price_usd: presets.price_usd,
    currency: "USD",
    quantity: 1,
    target_testers: presets.target_testers,
    service_days: presets.service_days,
    buffer_days: presets.buffer_days,
    snapshot_version: "v12.2-2026-11-25",
    expires_at: "2026-11-26T00:00:00Z",
    terms_version: "v12-2026-11-25",
    available: true,
    availability_mode: "managed_on_demand",
    capacity_status: "managed_recruitment_open",
    block_reason: null,
    customer_disclosure: "Managed human tester recruitment begins after Play Console setup.",
    ...overrides
  };
}

function makePlansResp(overrides: Partial<CustomerPlansResponseV122> = {}): CustomerPlansResponseV122 {
  return {
    ok: true,
    plans: [makeQuote("basic"), makeQuote("standard"), makeQuote("premium")],
    availability_mode: "managed_on_demand",
    sales_enabled: true,
    purchase_first_enabled: true,
    capacity_policy_approved: true,
    environment: "test",
    terms_version: "v12-2026-11-25",
    catalog_version: "v12.2-2026-11-25",
    as_of: "2026-11-25T10:00:00Z",
    ...overrides
  };
}

function makeIntent(tier: "basic" | "standard" | "premium" = "standard", overrides: Partial<PurchaseIntentV122> = {}): PurchaseIntentV122 {
  return {
    id: `pint_${tier}_01`,
    status: "open",
    order_id: null,
    revision: 1,
    expires_at: "2026-11-26T00:00:00Z",
    stale: false,
    quote: makeQuote(tier),
    allowed_actions: ["checkout", "apply_promo", "change_plan"],
    ...overrides
  };
}

function makeEntitlement(overrides: Partial<EntitlementSummaryV122> = {}): EntitlementSummaryV122 {
  return {
    id: "sent_v122_01",
    order_id: "ord_pf_01",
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
      terms_version: "v12-2026-11-25"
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
    granted_at: "2026-11-25T09:00:00Z",
    updated_at: "2026-11-25T09:00:00Z",
    ...overrides
  };
}

function makeOrder(overrides: Partial<OrderSummaryV122> = {}): OrderSummaryV122 {
  return {
    id: "ord_pf_01",
    source: "dodopayments",
    flow: "purchase_first_v1",
    environment: "test",
    purchase_intent_id: "pint_standard_01",
    plan_snapshot: {
      id: "ps_01",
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
    payment_state: "paid",
    fulfillment_state: "fulfilled",
    refund_state: "none",
    entitlement_id: "sent_v122_01",
    entitlement_state: "available",
    app: null,
    campaign_id: null,
    checkout_url: null,
    display_state: "ready_to_connect",
    display_label: "Paid · Ready to connect",
    allowed_actions: ["connect_app", "request_refund", "contact_support"],
    support_ref: "ord_pf_01",
    review_reason: null,
    created_at: "2026-11-25T09:00:00Z",
    verified_at: "2026-11-25T09:01:00Z",
    ...overrides
  };
}

function makeCampaignDetail21Day(overrides: Partial<CampaignDetailResponse> = {}): CampaignDetailResponse {
  return {
    ok: true,
    as_of: "2026-11-25T10:00:00Z",
    campaign: {
      id: "cmp_21day_01",
      app_name: "CalmTrack Pro",
      app_package: "com.indie.calmtrack",
      release_id: "rel_1",
      version_name: "2.0.0",
      version_code: 20,
      tier: "premium",
      service_state: "active_testing",
      payment_state: "paid_verified",
      setup_state: "ready_for_recruitment",
      human_testing_state: "ongoing",
      provenance: "verified_observation",
      google_group: "testers@gootester.com",
      next_action: { code: "monitor", label: "Review test results", href: "/app/campaigns/cmp_21day_01/results" },
      as_of: "2026-11-25T10:00:00Z",
      permissions: {
        can_edit_draft: false,
        can_change_plan: false,
        can_checkout: false,
        can_configure_setup: false,
        can_launch: false,
        can_report_google_decision: true,
        can_request_retest: false
      }
    },
    entitlement: {
      source_type: "dodo_paid",
      plan_tier: "premium",
      testers_target: 20,
      duration_days: 21,
      status: "active",
      order_id: "ord_21_1",
      reason: null
    },
    setup: {
      google_group: "testers@gootester.com",
      play_optin_url: "https://play.google.com/apps/testing/com.indie.calmtrack",
      group_saved_attested: true,
      countries_saved_attested: true,
      preflight_http_status: 404,
      preflight_checked_at: "2026-11-18T09:00:00Z",
      preflight_note: "Private closed track links return HTTP 404 publicly.",
      admin_review_state: "accepted",
      admin_review_note: null
    },
    human_testing: {
      target_testers: 20,
      assigned_count: 20,
      confirmed_opt_in_count: 18,
      active_participation_count: 18,
      service_target_days: 21,
      observed_days: 7,
      google_reported_consecutive_days: 6,
      google_status_source: "customer_reported",
      as_of: "2026-11-25T10:00:00Z",
      evidence_count: 18,
      gaps: [],
      estimated_end_date: null,
      confidence: "observed",
      service_clock: {
        started_at: "2026-11-18T10:00:00Z",
        service_end_at: null,
        buffer_end_at: null,
        elapsed_days: 7,
        clock_note: "Starts after setup approval and first real tester opt-in."
      }
    },
    qa_summary: {
      run_count: 1,
      passed_count: 1,
      failed_count: 0,
      inconclusive_count: 0,
      last_run_id: "qar_1",
      last_run_state: "passed",
      measured_ram_mb: null,
      ram_status: "not_measured",
      measured_jank_pct: null,
      jank_status: "not_measured",
      observed_crashes: null,
      crash_status: "not_measured",
      observed_anrs: null,
      anr_status: "not_measured",
      measurement_coverage: "Supplemental device check only — never counts as human testers.",
      observed_release_id: "rel_1",
      source: "automated_device_qa",
      as_of: "2026-11-25T10:00:00Z"
    },
    releases: [],
    human_enrollments: [],
    qa_runs: [],
    qa_jobs: [],
    feedback: [],
    evidence_rows: [],
    day_calendar: [],
    latest_google_decision: null,
    google_decisions: [],
    orders: [],
    retest_requests: [],
    legacy_records: [],
    honest_report_draft: {
      observed_window: "Day 7 of 21",
      releases_covered: ["2.0.0 (20)"],
      human_summary_line: "18 confirmed human testers.",
      qa_summary_line: "1 supplemental device QA run passed.",
      limitations: [],
      missing_evidence: [],
      disclaimer: "Google Play decides Production Access independently.",
      draft_answers: []
    },
    ...overrides
  };
}

function renderApp(ui: React.ReactElement, initialEntries = ["/app"]) {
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
  // V12.2 classic suite exercises flag-off fallback cleanly without altering any V12.2 assertions (V13-203, V13-207)
  vi.spyOn(apiClient, "getWorkspaceBootstrap").mockRejectedValue(
    new ApiClientError({
      status: 403,
      code: "WORKSPACE_DISABLED",
      message: "Workspace disabled for classic V12.2 verification.",
      requestId: "req_v122_classic"
    })
  );
  vi.spyOn(apiClient, "getMe").mockResolvedValue({ ok: true, authenticated: true, user: SYNTHETIC_CUSTOMER });
  vi.spyOn(apiClient, "getCustomerPlans").mockResolvedValue(makePlansResp());
  vi.spyOn(apiClient, "listCustomerPurchases").mockResolvedValue({
    ok: true,
    items: [],
    available_entitlements: [],
    pagination: EMPTY_PAGE,
    as_of: "2026-11-25T10:00:00Z"
  });
  vi.spyOn(apiClient, "listCustomerEntitlements").mockResolvedValue({
    ok: true,
    items: [],
    counts: EMPTY_COUNTS,
    pagination: EMPTY_PAGE,
    as_of: "2026-11-25T10:00:00Z"
  });
  vi.spyOn(apiClient, "getCustomerDashboard").mockResolvedValue({
    ok: true,
    user: SYNTHETIC_CUSTOMER,
    campaigns: [],
    orders: [],
    api_keys: [],
    default_google_group: "testers@gootester.com",
    pagination: { limit: 20, offset: 0, total: 0 },
    as_of: "2026-11-25T10:00:00Z"
  });
  vi.spyOn(apiClient, "getCampaignArtifacts").mockResolvedValue({
    ok: true,
    campaign_id: "cmp_21day_01",
    app_package: "com.indie.calmtrack",
    total: 0,
    screenshots_count: 0,
    artifacts: [],
    qa_category: "automated_device_qa",
    counts_toward_human_testers: false,
    counts_toward_google_play_eligibility: false
  });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("V12.2 Purchase-First Commerce & UX Acceptance Suite", () => {
  it("UX-001, UX-003, UX-007, UX-008: Selecting Basic creates intent & shows focused checkout with ZERO app fields and collapsed promo disclosure", async () => {
    const user = userEvent.setup();
    const createIntentSpy = vi.spyOn(apiClient, "createPurchaseIntent").mockResolvedValue({
      ok: true,
      intent: makeIntent("basic")
    });
    vi.spyOn(apiClient, "getPurchaseIntent").mockResolvedValue({
      ok: true,
      intent: makeIntent("basic"),
      order: null
    });

    const { container } = renderApp(
      <Routes>
        <Route path="/app/plans" element={<CustomerPlansPage />} />
        <Route path="/app/purchases/checkout" element={<CustomerPurchaseCheckoutPage />} />
      </Routes>,
      ["/app/plans"]
    );

    const chooseBasic = await screen.findByText(/Basic/i);
    await user.click(chooseBasic);
    const continueBtn = await screen.findByRole("button", { name: /Continue to payment/i });
    await user.click(continueBtn);

    await waitFor(() => {
      expect(createIntentSpy).toHaveBeenCalledWith(expect.objectContaining({ tier: "basic" }));
      expect(screen.getByText(/Complete your purchase/i)).toBeInTheDocument();
      expect(screen.getByText(/Have a promo code\?/i)).toBeInTheDocument();
    });

    // UX-001 / UX-007: ZERO app name, package ID, CI, or config importer fields before payment!
    expect(screen.queryByLabelText(/Android package ID/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/App name/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Import config/i)).not.toBeInTheDocument();

    // UX-007 / UX-008: Promo disclosure is collapsed by default, toggleable via keyboard/click without unintended redeem
    const detailsEl = container.querySelector("details");
    expect(detailsEl).toBeTruthy();
    expect(detailsEl?.hasAttribute("open")).toBe(false);
    await user.click(screen.getByText(/Have a promo code\?/i));
    expect(detailsEl?.hasAttribute("open")).toBe(true);

    // WCAG axe-core check on focused CommerceShell checkout
    const axeRes = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(axeRes.violations).toEqual([]);
  });

  it("UX-004 & UX-005: Offline quote failure shows honest retry without invented prices; unavailable plan blocks checkout with zero provider call", async () => {
    vi.spyOn(apiClient, "getCustomerPlans").mockRejectedValue(new Error("Network offline"));
    const { unmount } = renderApp(<CustomerPlansPage />, ["/app/plans"]);
    await waitFor(
      () => {
        expect(screen.getByText(/Plans temporarily unavailable/i)).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /Try again/i })).toBeInTheDocument();
      },
      { timeout: 3500 }
    );
    expect(screen.queryByText("$6")).not.toBeInTheDocument();
    unmount();

    // UX-005: Unavailable plan in checkout blocks provider call
    const checkoutSpy = vi.spyOn(apiClient, "createPurchaseCheckout");
    vi.spyOn(apiClient, "getPurchaseIntent").mockResolvedValue({
      ok: true,
      intent: makeIntent("standard", {
        quote: makeQuote("standard", { available: false, block_reason: "Backlog full — check back soon." }),
        allowed_actions: ["change_plan"]
      }),
      order: null
    });
    renderApp(<CustomerPurchaseCheckoutPage />, ["/app/purchases/checkout?intent=pint_standard_01"]);
    await waitFor(() => {
      expect(screen.getByText(/Backlog full/i)).toBeInTheDocument();
    });
    expect(checkoutSpy).not.toHaveBeenCalled();
  });

  it("UX-009 & UX-010: Return page shows zero pay-again while pending; paid grant shows Connect my Android app & I'll do this later", async () => {
    vi.spyOn(apiClient, "verifyPurchase").mockResolvedValueOnce({
      ok: true,
      verified: false,
      payment_verified: false,
      grant_ready: false,
      fulfillment_state: "pending",
      next_action: { kind: "wait", label: "Check status", href: "/app/checkout/return?order_id=ord_pending_1", enabled: true },
      order: makeOrder({
        id: "ord_pending_1",
        payment_state: "pending",
        fulfillment_state: "pending",
        entitlement_id: null,
        entitlement_state: null,
        display_state: "pending",
        display_label: "Payment processing"
      }),
      entitlement: null
    });
    const { unmount } = renderApp(<CustomerPaymentReturnPage />, ["/app/checkout/return?order_id=ord_pending_1"]);
    await waitFor(() => {
      expect(screen.getByText(/Confirming your payment/i)).toBeInTheDocument();
    });
    expect(screen.queryByRole("link", { name: /Connect my Android app/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Pay/i })).not.toBeInTheDocument();
    unmount();

    // UX-010: Verified paid entitlement shows Connect + Later
    vi.spyOn(apiClient, "verifyPurchase").mockResolvedValueOnce({
      ok: true,
      verified: true,
      payment_verified: true,
      grant_ready: true,
      fulfillment_state: "fulfilled",
      next_action: { kind: "connect_app", label: "Connect my Android app", href: "/app/entitlements/sent_v122_01/connect", enabled: true },
      order: makeOrder(),
      entitlement: makeEntitlement()
    });
    renderApp(<CustomerPaymentReturnPage />, ["/app/checkout/return?order_id=ord_pf_01"]);
    await waitFor(() => {
      expect(screen.getByRole("link", { name: /Connect my Android app/i })).toHaveAttribute(
        "href",
        "/app/entitlements/sent_v122_01/connect"
      );
      expect(screen.getByRole("link", { name: /I'll do this later/i })).toHaveAttribute("href", "/app");
    });
  });

  it("UX-011: Two available plans on Owned Plans require explicit selection of the chosen entitlement", async () => {
    vi.spyOn(apiClient, "listCustomerEntitlements").mockResolvedValue({
      ok: true,
      counts: { available: 2, held: 0, bound: 0, closed: 0 },
      pagination: { limit: 20, offset: 0, total: 2, next_cursor: null },
      items: [
        makeEntitlement({ id: "sent_first", plan_snapshot: { ...makeEntitlement().plan_snapshot, tier: "basic", name: "Basic", amount_cents: 600 } }),
        makeEntitlement({ id: "sent_second", plan_snapshot: { ...makeEntitlement().plan_snapshot, tier: "premium", name: "Premium", amount_cents: 2000, service_days: 21 } })
      ],
      as_of: "2026-11-25T10:00:00Z"
    });
    const { container } = renderApp(<CustomerOwnedPlansPage />, ["/app/plans/owned"]);
    await waitFor(() => {
      const links = screen.getAllByRole("link", { name: /Connect app/i });
      expect(links.length).toBe(2);
      expect(links[0]).toHaveAttribute("href", "/app/entitlements/sent_first/connect");
      expect(links[1]).toHaveAttribute("href", "/app/entitlements/sent_second/connect");
    });
    const axeRes = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(axeRes.violations).toEqual([]);
  });

  it("UX-012, UX-013, SEC-006: Connect app requires ONLY App name & Package ID, keeps importer collapsed, focuses invalid package with 0 mutation, keeps XSS inert", async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, "getCustomerEntitlementDetail").mockResolvedValue({
      ok: true,
      entitlement: makeEntitlement(),
      order: makeOrder(),
      eligible_apps: [],
      eligible_drafts: [],
      binding_policy_notice: "Binding permanently links this plan to your Android app.",
      as_of: "2026-11-25T10:00:00Z"
    });
    const bindSpy = vi.spyOn(apiClient, "bindEntitlementToApp");

    const { container } = renderApp(
      <Routes>
        <Route path="/app/entitlements/:id/connect" element={<CustomerConnectAppPage />} />
      </Routes>,
      ["/app/entitlements/sent_v122_01/connect"]
    );

    const nameInput = await screen.findByLabelText(/App name/i);
    const pkgInput = screen.getByLabelText(/Android package ID/i);

    // Importer disclosure collapsed by default & zero plan picker
    const details = container.querySelector("details");
    expect(details).toBeTruthy();
    expect(details?.hasAttribute("open")).toBe(false);
    expect(screen.queryByRole("button", { name: /Choose Basic/i })).not.toBeInTheDocument();

    // UX-013 + SEC-006: Invalid package + XSS payload in name -> friendly inline error, focus invalid field, zero mutation, zero DOM script
    await user.type(nameInput, '<img src=x onerror="alert(1)"> MyApp');
    await user.type(pkgInput, "invalid_package");
    await user.click(screen.getByRole("button", { name: /Save & continue/i }));

    await waitFor(() => {
      expect(screen.getAllByRole("alert").length).toBeGreaterThan(0);
      expect(document.activeElement).toBe(pkgInput);
    });
    expect(bindSpy).not.toHaveBeenCalled();
    expect(container.querySelector("img[src='x']")).toBeNull();
  });

  it("UX-016, UX-017, UX-018: Overview shows 3 truthful KPIs, prioritized action, no fake app, and honest retry on failure", async () => {
    const overviewResp: CustomerOverviewResponseV122 = {
      ok: true,
      counts: { active_apps: 1, action_required: 2, available_plans: 1 },
      primary_action: {
        key: "act_connect_1",
        priority: 2,
        kind: "connect_plan",
        entity_id: "sent_v122_01",
        title: "Connect your paid Standard plan",
        description: "Assign an Android app to start Play Console setup.",
        action: { label: "Connect app", href: "/app/entitlements/sent_v122_01/connect" }
      },
      actionable_items: [
        {
          key: "act_connect_1",
          priority: 2,
          kind: "connect_plan",
          entity_id: "sent_v122_01",
          title: "Connect your paid Standard plan",
          description: "Assign an Android app to start Play Console setup.",
          action: { label: "Connect app", href: "/app/entitlements/sent_v122_01/connect" }
        }
      ],
      available_entitlements: [makeEntitlement()],
      pending_orders: [],
      recent_apps: [
        {
          id: "app_1",
          campaign_id: "cmp_21day_01",
          name: "CalmTrack Pro",
          package_id: "com.indie.calmtrack",
          plan_snapshot: { tier: "premium", name: "Premium", service_days: 21, buffer_days: 3, target_testers: 20 },
          service_state: "active_testing",
          payment_state: "paid_verified",
          setup_state: "ready_for_recruitment",
          delivery_state: "ongoing",
          service_clock: { elapsed_days: 7, target_days: 21, started_at: "2026-11-18T10:00:00Z" },
          google_outcome: null,
          next_action: { code: "monitor", label: "Open app", href: "/app/campaigns/cmp_21day_01" },
          updated_at: "2026-11-25T10:00:00Z"
        }
      ],
      total_apps: 1,
      as_of: "2026-11-25T10:00:00Z"
    };
    vi.spyOn(apiClient, "getCustomerOverview").mockResolvedValueOnce(overviewResp);

    const { container, unmount } = renderApp(<CustomerOverviewPage />, ["/app"]);
    await waitFor(() => {
      expect(screen.getByText(/Connect your paid Standard plan/i)).toBeInTheDocument();
      expect(screen.getByText("CalmTrack Pro")).toBeInTheDocument();
      const nav = screen.getByRole("navigation", { name: /Customer workspace navigation/i });
      expect(nav.querySelectorAll("a").length).toBe(5);
    });
    expect(screen.queryByRole("navigation", { name: /4-step Google Play closed testing journey/i })).not.toBeInTheDocument();
    const axeRes = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(axeRes.violations).toEqual([]);
    unmount();

    // UX-018: Fetch error shows Retry rather than false zero/empty
    vi.spyOn(apiClient, "getCustomerOverview").mockRejectedValue(new Error("Upstream timeout"));
    renderApp(<CustomerOverviewPage />, ["/app"]);
    await waitFor(
      () => {
        expect(screen.getByText(/Could not load your overview/i)).toBeInTheDocument();
        expect(screen.getByRole("button", { name: /Retry/i })).toBeInTheDocument();
      },
      { timeout: 3500 }
    );
  });

  it("UX-019, UX-020, UX-022, REG-005: 21-day snapshot duration (no hardcoded 14), no clock before start, 3 tabs only, legacy deep links work", async () => {
    vi.spyOn(apiClient, "getCustomerCampaignDetail").mockResolvedValueOnce(makeCampaignDetail21Day());
    const { unmount: u1 } = renderApp(
      <Routes>
        <Route path="/app/campaigns/:id" element={<CustomerCampaignDetailPage />} />
      </Routes>,
      ["/app/campaigns/cmp_21day_01"]
    );
    await waitFor(() => {
      expect(screen.getByLabelText(/Service window progress: Day 7 of 21/i)).toBeInTheDocument();
    });
    expect(screen.queryByLabelText(/Day 7 of 14/i)).not.toBeInTheDocument();
    u1();

    // UX-020: No service start timestamp -> no day count, clear waiting message
    const unstarted = makeCampaignDetail21Day({
      campaign: { ...makeCampaignDetail21Day().campaign, service_state: "setup_incomplete", setup_state: "missing" },
      setup: { ...makeCampaignDetail21Day().setup, admin_review_state: "pending", group_saved_attested: false, play_optin_url: null },
      human_testing: {
        ...makeCampaignDetail21Day().human_testing,
        observed_days: null,
        service_clock: { started_at: null, service_end_at: null, buffer_end_at: null, elapsed_days: null, clock_note: "Waiting for setup." }
      }
    });
    vi.spyOn(apiClient, "getCustomerCampaignDetail").mockResolvedValueOnce(unstarted);
    const { unmount: u2 } = renderApp(
      <Routes>
        <Route path="/app/campaigns/:id" element={<CustomerCampaignDetailPage />} />
      </Routes>,
      ["/app/campaigns/cmp_21day_01"]
    );
    await waitFor(() => {
      expect(screen.getByText(/Waiting for setup/i)).toBeInTheDocument();
    });
    u2();

    // REG-005: Legacy 8-tab deep link (/testers) opens consolidated Results with 3 tabs!
    vi.spyOn(apiClient, "getCustomerCampaignDetail").mockResolvedValue(makeCampaignDetail21Day());
    const { unmount: u3 } = renderApp(<AppRouter />, ["/app/campaigns/cmp_21day_01/testers"]);
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /Test results/i })).toBeInTheDocument();
      const nav = screen.getByRole("navigation", { name: /App campaign sections/i });
      expect(nav.querySelectorAll("a").length).toBe(3);
    });
    u3();

    // Settings tab S11 accessible
    renderApp(
      <Routes>
        <Route path="/app/campaigns/:id/settings" element={<CustomerCampaignSettingsPage />} />
      </Routes>,
      ["/app/campaigns/cmp_21day_01/settings"]
    );
    await waitFor(() => {
      expect(screen.getAllByText(/com\.indie\.calmtrack/i).length).toBeGreaterThan(0);
    });
  });

  it("UX-024, UX-025, UX-027: Billing separates legacy paid vs unbound $0 promo, Support offers unbound order selector without double empty+form, foreign entitlement safe 404", async () => {
    const promoEnt = makeEntitlement({ id: "sent_promo_1", source_type: "promo_100", order_id: "ord_promo_1" });
    vi.spyOn(apiClient, "listCustomerEntitlements").mockResolvedValue({
      ok: true,
      counts: { available: 1, held: 0, bound: 0, closed: 0 },
      pagination: { limit: 20, offset: 0, total: 1, next_cursor: null },
      items: [promoEnt],
      as_of: "2026-11-25T10:00:00Z"
    });
    vi.spyOn(apiClient, "listCustomerPurchases").mockResolvedValue({
      ok: true,
      available_entitlements: [promoEnt],
      pagination: { limit: 20, offset: 0, total: 2, next_cursor: null },
      items: [
        makeOrder({ id: "ord_leg_24", flow: "legacy_campaign", amount_cents: 2400, app: { id: "a1", campaign_id: "c1", name: "OldApp", package_id: "com.old.app" }, campaign_id: "c1" }),
        makeOrder({ id: "ord_promo_1", source: "promo_100", amount_cents: 0, discount_cents: 1200, app: null, campaign_id: null })
      ],
      as_of: "2026-11-25T10:00:00Z"
    });

    const { unmount: u1 } = renderApp(<CustomerBillingPage />, ["/app/billing"]);
    await waitFor(() => {
      expect(screen.getByText("$24")).toBeInTheDocument();
      expect(screen.getAllByText(/Promo redemption/i).length).toBeGreaterThan(0);
      expect(screen.getByText(/Available plans/i)).toBeInTheDocument();
    });
    u1();

    // UX-025: Support with 0 tickets does NOT show redundant empty + open form; clicking New support request reveals unbound order selector
    vi.spyOn(apiClient, "getCustomerSupportTickets").mockResolvedValue({
      ok: true,
      support_email: "support@example.test",
      items: []
    });
    const user = userEvent.setup();
    const { unmount: u2 } = renderApp(<CustomerSupportPage />, ["/app/support"]);
    await waitFor(() => {
      expect(screen.getByText(/No support requests yet/i)).toBeInTheDocument();
    });
    expect(screen.queryByLabelText(/Related order/i)).not.toBeInTheDocument();
    const newSupportBtn = screen.getAllByRole("button", { name: /New support request/i })[0];
    expect(newSupportBtn).toBeDefined();
    if (newSupportBtn) await user.click(newSupportBtn);
    await waitFor(() => {
      expect(screen.getByLabelText(/Related order/i)).toBeInTheDocument();
      expect(screen.getByText(/ord_promo_1/i)).toBeInTheDocument();
    });
    u2();

    // Order detail S13 renders cleanly
    vi.spyOn(apiClient, "getCustomerPurchaseDetail").mockResolvedValue({
      ok: true,
      order: makeOrder(),
      entitlement: makeEntitlement(),
      binding: null,
      settlement_receipt: null,
      refund_requests: [],
      allowed_actions: ["connect_app", "request_refund", "contact_support"],
      as_of: "2026-11-25T10:00:00Z"
    });
    const { unmount: u3 } = renderApp(
      <Routes>
        <Route path="/app/billing/orders/:id" element={<CustomerOrderDetailPage />} />
      </Routes>,
      ["/app/billing/orders/ord_pf_01"]
    );
    await waitFor(() => {
      expect(screen.getAllByText(/ord_pf_01/i).length).toBeGreaterThan(0);
      expect(screen.getByRole("button", { name: /Request refund/i })).toBeInTheDocument();
    });
    u3();

    // UX-027: Foreign entitlement route renders safe not-found without leaking data
    vi.spyOn(apiClient, "getCustomerEntitlementDetail").mockRejectedValue(new Error("Entitlement not found."));
    renderApp(
      <Routes>
        <Route path="/app/entitlements/:id/connect" element={<CustomerConnectAppPage />} />
      </Routes>,
      ["/app/entitlements/sent_foreign_999/connect"]
    );
    await waitFor(() => {
      expect(screen.getByText(/Purchased plan not found/i)).toBeInTheDocument();
    });
  });

  it("S17 Admin Orders renders purchase-first unbound backlog summary, flow/binding/hold filters & safe unbound rows", async () => {
    vi.spyOn(apiClient, "getMe").mockResolvedValue({ ok: true, authenticated: true, user: SYNTHETIC_ADMIN });
    vi.spyOn(apiClient, "getAdminOrders").mockResolvedValue({
      ok: true,
      as_of: "2026-11-25T10:00:00Z",
      backlog_summary: {
        cash_paid_orders: 4,
        cash_paid_minor: 4800,
        promo_zero_orders: 2,
        unbound_available_liabilities: 3,
        bound_orders: 3,
        held_or_disputed_orders: 1,
        verified_without_grant_count: 1,
        review_required_orders: 1
      },
      page: {
        items: [
          {
            id: "ord_pf_unbound_1",
            campaign_id: null,
            tier: "standard",
            amount_minor: 1200,
            currency: "USD",
            environment: "test",
            provider: "dodopayments",
            provider_state: "paid",
            entitlement_state: "available",
            fulfillment_state: "paid_ungranted",
            reconciliation_state: "review_required",
            review_reason: "Grant delayed",
            order_flow: "purchase_first_v1",
            hold_state: "refund_pending",
            created_at: "2026-11-25T09:00:00Z",
            paid_at: "2026-11-25T09:01:00Z"
          }
        ],
        total: 1,
        limit: 20,
        offset: 0,
        next_cursor: null
      }
    });

    const { container } = renderApp(<AdminOrdersPage />, ["/admin/orders"]);
    await waitFor(() => {
      expect(screen.getByText(/Unbound Available Plans/i)).toBeInTheDocument();
      expect(screen.getByText(/Grant Delayed \/ Repair Needed/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/Flow/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/Binding/i)).toBeInTheDocument();
      expect(screen.getByText("ord_pf_unbound_1")).toBeInTheDocument();
    });
    const axeRes = await axe.run(container, { rules: { "color-contrast": { enabled: false } } });
    expect(axeRes.violations).toEqual([]);
  });

  it("UX-002, UX-006, UX-021, UX-026, SEC-005, REG-001: Auth resume preserves selected tier, deliberate plan change reconfirms, paused/hold overview is honest, account switch clears cache & legacy paid campaign needs no repurchase", async () => {
    // UX-002: Signed-in return with ?tier=standard&start=1 auto-creates intent with zero repeated plan selection
    const createSpy = vi.spyOn(apiClient, "createPurchaseIntent").mockResolvedValue({
      ok: true,
      intent: makeIntent("standard")
    });
    vi.spyOn(apiClient, "getPurchaseIntent").mockResolvedValue({
      ok: true,
      intent: makeIntent("standard"),
      order: null
    });
    const { unmount: u1 } = renderApp(
      <Routes>
        <Route path="/app/plans" element={<CustomerPlansPage />} />
        <Route path="/app/purchases/checkout" element={<CustomerPurchaseCheckoutPage />} />
      </Routes>,
      ["/app/plans?tier=standard&start=1"]
    );
    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith(expect.objectContaining({ tier: "standard" }));
      expect(screen.getByText(/Complete your purchase/i)).toBeInTheDocument();
    });
    // UX-006: Explicit "Change plan" link routes deliberately back to /app/plans without silent substitution
    const changePlanLink = screen.getByRole("link", { name: /Change plan/i });
    expect(changePlanLink).toHaveAttribute("href", "/app/plans");
    u1();

    // UX-021: Paused/disputed campaign overview renders accurate hold alert and zero misleading progress
    vi.spyOn(apiClient, "getCustomerCampaignDetail").mockResolvedValueOnce(
      makeCampaignDetail21Day({
        campaign: {
          ...makeCampaignDetail21Day().campaign,
          service_state: "review_hold",
          payment_state: "disputed"
        }
      })
    );
    const { unmount: u2 } = renderApp(
      <Routes>
        <Route path="/app/campaigns/:id" element={<CustomerCampaignDetailPage />} />
      </Routes>,
      ["/app/campaigns/cmp_21day_01"]
    );
    await waitFor(() => {
      expect(screen.getByText(/Testing progression is paused while billing/i)).toBeInTheDocument();
    });
    u2();

    // UX-026 / SEC-005: Unauthenticated user opening checkout redirects safely to /login?next=... preserving path only
    vi.spyOn(apiClient, "getMe").mockResolvedValue({ ok: true, authenticated: false, user: null });
    const { unmount: u3 } = renderApp(<AppRouter />, ["/app/purchases/checkout?intent=pint_standard_01"]);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /^Sign in$/i })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: /Continue with Google/i })).toHaveAttribute(
        "href",
        "/api/auth/google/start?next=%2Fapp%2Fpurchases%2Fcheckout%3Fintent%3Dpint_standard_01"
      );
    });
    u3();

    // REG-001: Existing paid legacy campaign opens cleanly with progress retained & ZERO repurchase CTA
    vi.spyOn(apiClient, "getMe").mockResolvedValue({ ok: true, authenticated: true, user: SYNTHETIC_CUSTOMER });
    vi.spyOn(apiClient, "getCustomerCampaignDetail").mockResolvedValueOnce(makeCampaignDetail21Day());
    renderApp(<AppRouter />, ["/app/campaigns/cmp_21day_01"]);
    await waitFor(() => {
      expect(screen.getByLabelText(/Service window progress: Day 7 of 21/i)).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /Pay securely/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Choose plan/i })).not.toBeInTheDocument();
  });

  it("UX-002, UX-026, S16: Register <-> Login <-> VerifyEmail and RequireCustomer preserve next/plan/start=1 into direct checkout with zero plan re-selection", async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, "getMe").mockResolvedValue({ ok: true, authenticated: false, user: null });
    vi.spyOn(apiClient, "register").mockResolvedValue({
      ok: true,
      verification_required: true,
      message: "Account created. Verify your email."
    });

    // 1. /register?plan=standard&next=%2Fapp%2Fplans%3Ftier%3Dstandard%26start%3D1 preserves next across Sign in switch & submit -> /verify-email
    const { unmount: uReg } = renderApp(
      <Routes>
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
      </Routes>,
      ["/register?plan=standard&next=%2Fapp%2Fplans%3Ftier%3Dstandard%26start%3D1"]
    );
    const signInLink = await screen.findByRole("link", { name: /^Sign in$/i });
    expect(signInLink.getAttribute("href")).toContain("plan=standard");
    expect(signInLink.getAttribute("href")).toContain(encodeURIComponent("/app/plans?tier=standard&start=1"));

    await user.type(screen.getByLabelText(/Display name/i), "Indie Studio");
    await user.type(screen.getByLabelText(/Email address/i), "newdev@example.test");
    await user.type(screen.getByLabelText(/^Password/i), "StrongPass!234");
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: /Create account/i }));

    // Verify landing on /verify-email preserved both plan & next in "Back to Sign in"
    const backSignIn = await screen.findByRole("link", { name: /Back to Sign in/i });
    expect(backSignIn.getAttribute("href")).toContain("plan=standard");
    expect(backSignIn.getAttribute("href")).toContain(encodeURIComponent("/app/plans?tier=standard&start=1"));
    uReg();

    // 2. /login?next=/app/purchases/checkout?intent=pint_99 (no plan param) still preserves next on "Create an account"
    const { unmount: uLog } = renderApp(
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
      </Routes>,
      ["/login?next=%2Fapp%2Fpurchases%2Fcheckout%3Fintent%3Dpint_99"]
    );
    const createLink = await screen.findByRole("link", { name: /Create an account/i });
    expect(createLink.getAttribute("href")).toContain(encodeURIComponent("/app/purchases/checkout?intent=pint_99"));
    uLog();

    // 3. VerifyEmailPage with token -> verified CTA resumes /app/plans?tier=standard&start=1 directly into checkout with ZERO re-selection
    vi.spyOn(apiClient, "verifyEmail").mockResolvedValue({ ok: true, verified: true, message: "Verified." });
    vi.spyOn(apiClient, "getMe").mockResolvedValue({ ok: true, authenticated: true, user: SYNTHETIC_CUSTOMER });
    const createSpy = vi.spyOn(apiClient, "createPurchaseIntent").mockResolvedValue({
      ok: true,
      intent: makeIntent("standard")
    });
    vi.spyOn(apiClient, "getPurchaseIntent").mockResolvedValue({
      ok: true,
      intent: makeIntent("standard"),
      order: null
    });

    const { unmount: uVer } = renderApp(
      <Routes>
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route path="/app/plans" element={<CustomerPlansPage />} />
        <Route path="/app/purchases/checkout" element={<CustomerPurchaseCheckoutPage />} />
      </Routes>,
      ["/verify-email?token=tok_valid_1&next=%2Fapp%2Fplans%3Ftier%3Dstandard%26start%3D1"]
    );
    const continueBtn = await screen.findByRole("link", { name: /Continue to checkout/i });
    expect(continueBtn).toHaveAttribute("href", "/app/plans?tier=standard&start=1");
    await user.click(continueBtn);

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith(expect.objectContaining({ tier: "standard" }));
      expect(screen.getByText(/Complete your purchase/i)).toBeInTheDocument();
    });
    uVer();

    // 4. RequireCustomer unverified redirect preserves next query string
    vi.spyOn(apiClient, "getMe").mockResolvedValue({
      ok: true,
      authenticated: true,
      user: { ...SYNTHETIC_CUSTOMER, email_verified: 0 }
    });
    renderApp(<AppRouter />, ["/app/plans?tier=standard&start=1"]);
    const backLinkFromGuard = await screen.findByRole("link", { name: /Back to Sign in/i });
    expect(backLinkFromGuard.getAttribute("href")).toContain(encodeURIComponent("/app/plans?tier=standard&start=1"));
  });

  it("UX-019 (S02): CustomerMyAppsPage renders authoritative snapshot service_days rather than hardcoded tier defaults", async () => {
    vi.spyOn(apiClient, "getCustomerDashboard").mockResolvedValue({
      ok: true,
      user: SYNTHETIC_CUSTOMER,
      api_keys: [],
      default_google_group: "testers@gootester.com",
      campaigns: [
        {
          id: "cmp_snap_21",
          app_name: "SnapBasic21",
          app_package: "com.example.snap21",
          release_id: null,
          version_name: "1.0.0",
          version_code: 1,
          tier: "basic",
          service_days: 21,
          target_testers: 12,
          service_state: "active_testing",
          payment_state: "paid_verified",
          setup_state: "ready_for_recruitment",
          human_testing_state: "ongoing",
          provenance: "v12_verified",
          next_action: { code: "view_campaign", label: "View campaign", href: "/app/campaigns/cmp_snap_21" },
          as_of: "2026-11-25T10:00:00Z",
          permissions: {
            can_edit_draft: false,
            can_change_plan: false,
            can_checkout: false,
            can_configure_setup: true,
            can_launch: true,
            can_report_google_decision: true,
            can_request_retest: true
          }
        }
      ],
      orders: [],
      support_cases: [],
      refund_retest_cases: [],
      pagination: { limit: 20, offset: 0, total: 1 },
      as_of: "2026-11-25T10:00:00Z"
    });
    vi.spyOn(apiClient, "listCustomerEntitlements").mockResolvedValue({
      ok: true,
      items: [],
      counts: EMPTY_COUNTS,
      pagination: EMPTY_PAGE,
      as_of: "2026-11-25T10:00:00Z"
    });

    renderApp(<CustomerMyAppsPage />, ["/app/apps"]);
    await waitFor(() => {
      expect(screen.getByText("SnapBasic21")).toBeInTheDocument();
      expect(screen.getByText(/Basic plan \(21-day window\)/i)).toBeInTheDocument();
    });
    expect(screen.queryByText(/14-day window/i)).not.toBeInTheDocument();
  });

  it("S17, API20, REF-004: AdminOrdersPage routes provider re-check & unbound refund Approve/Deny through Step-Up admin endpoints", async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, "getMe").mockResolvedValue({ ok: true, authenticated: true, user: SYNTHETIC_ADMIN });
    vi.spyOn(apiClient, "getAdminOrders").mockResolvedValue({
      ok: true,
      as_of: "2026-11-25T10:00:00Z",
      backlog_summary: {
        cash_paid_orders: 1,
        cash_paid_minor: 1200,
        promo_zero_orders: 0,
        unbound_available_liabilities: 0,
        bound_orders: 0,
        held_or_disputed_orders: 1,
        verified_without_grant_count: 0,
        review_required_orders: 0
      },
      page: {
        items: [
          {
            id: "ord_pf_ref_1",
            campaign_id: null,
            tier: "standard",
            amount_minor: 1200,
            currency: "USD",
            environment: "test",
            provider: "dodopayments",
            provider_state: "paid",
            entitlement_state: "available",
            fulfillment_state: "fulfilled",
            reconciliation_state: "matched",
            review_reason: null,
            order_flow: "purchase_first_v1",
            service_entitlement_id: "sent_ref_1",
            service_entitlement_state: "available",
            hold_state: "refund_pending",
            refund_request_id: "orr_unbound_1",
            refund_request_status: "requested",
            created_at: "2026-11-25T09:00:00Z",
            paid_at: "2026-11-25T09:01:00Z"
          }
        ],
        total: 1,
        limit: 20,
        offset: 0,
        next_cursor: null
      }
    });
    vi.spyOn(apiClient, "requestAdminStepUp").mockResolvedValue({
      ok: true,
      stepup_token: "stepup_tok_refund_1",
      expires_at: "2026-11-25T11:00:00Z"
    });
    const decideSpy = vi.spyOn(apiClient, "adminDecideRefundRequest").mockResolvedValue({
      ok: true,
      refund_request: {
        id: "orr_unbound_1",
        order_id: "ord_pf_ref_1",
        entitlement_id: "sent_ref_1",
        campaign_id: null,
        status: "denied",
        requested_amount_cents: 1200,
        approved_amount_cents: null,
        currency: "USD",
        policy_version: "2026-11-25.v1",
        reason: "Changed mind",
        decision_reason: "Outside policy window after review",
        decided_at: "2026-11-25T10:15:00Z",
        created_at: "2026-11-25T09:30:00Z",
        updated_at: "2026-11-25T10:15:00Z"
      }
    });

    renderApp(<AdminOrdersPage />, ["/admin/orders"]);
    await screen.findByText("ord_pf_ref_1");
    await user.click(screen.getByRole("button", { name: "Inspect" }));

    expect(screen.getByText(/orr_unbound_1/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Approve Refund \(Step-Up\)/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Deny Refund & Release Hold \(Step-Up\)/i }));

    const dialog = await screen.findByRole("dialog", { name: /Deny Refund Request & Release Hold/i });
    await user.type(within(dialog).getByLabelText(/Audit reason/i), "Outside policy window after review");
    await user.type(within(dialog).getByLabelText(/Administrator step-up password/i), "AdminPass123!");
    await user.click(within(dialog).getByRole("button", { name: /Confirm denial & release hold/i }));

    await waitFor(() => {
      expect(decideSpy).toHaveBeenCalledWith({
        refund_request_id: "orr_unbound_1",
        decision: "denied",
        reason: "Outside policy window after review"
      });
    });
  });

  it("Unified V12.2 + V12-F UX Synthesis: VisualEvidenceGallery renders inline in Test results, App settings exposes binary .apk upload & Integrations, and Account avatar menu exposes API, MCP & Webhooks alongside 5-item sidebar", async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, "getCustomerCampaignDetail").mockResolvedValue(makeCampaignDetail21Day());
    vi.spyOn(apiClient, "getCampaignArtifacts").mockResolvedValue({
      ok: true,
      campaign_id: "cmp_21day_01",
      app_package: "com.indie.calmtrack",
      total: 1,
      screenshots_count: 1,
      artifacts: [
        {
          id: "art_p780_demo_01",
          run_id: "run_p780_01",
          job_id: "qajob_p780_01",
          attempt_no: 1,
          observed_version_code: 20,
          observed_version_name: "2.0.0",
          kind: "screenshot",
          case_id: "launch_home",
          opaque_id: "p780_acct_01",
          sha256: "abcdef1234567890abcdef1234567890abcdef1234567890abcdef1234567890",
          byte_size: 4096,
          redacted: false,
          artifact_status: "present",
          source: "automated_device_qa",
          storage_backend: "r2",
          r2_object_key: "qa-evidence/cmp_21day_01/launch_home.png",
          content_type: "image/png",
          raw_path: "/api/app/artifacts/art_p780_demo_01/raw",
          raw_url: "/api/app/artifacts/art_p780_demo_01/raw",
          download_url: "/api/app/artifacts/art_p780_demo_01/raw?download=1",
          created_at: "2026-11-25T10:00:00Z"
        }
      ],
      qa_category: "automated_device_qa",
      counts_toward_human_testers: false,
      counts_toward_google_play_eligibility: false
    });

    const { container: resContainer, unmount: uRes } = renderApp(
      <Routes>
        <Route path="/app/campaigns/:id/results" element={<CustomerCampaignResultsPage />} />
      </Routes>,
      ["/app/campaigns/cmp_21day_01/results"]
    );

    await waitFor(() => {
      expect(screen.getByText(/Physical P780 Visual Screenshot Gallery/i)).toBeInTheDocument();
      expect(screen.getByText(/1 captured PNG/i)).toBeInTheDocument();
      expect(screen.getByAltText(/TINNO P780 screenshot for p780_acct_01 · launch_home/i)).toHaveAttribute(
        "src",
        "/api/app/artifacts/art_p780_demo_01/raw"
      );
    });

    // Strict 5-item sidebar + Account avatar menu exposing API, MCP & Webhooks
    const sideNav = screen.getByRole("navigation", { name: /Customer workspace navigation/i });
    expect(within(sideNav).getAllByRole("link").length).toBe(5);
    await user.click(screen.getByRole("button", { name: /Open account menu/i }));
    const integrationsMenuItem = await screen.findByRole("menuitem", { name: /API, MCP & Webhooks/i });
    expect(integrationsMenuItem).toHaveAttribute("href", "/app/integrations");

    const resAxe = await axe.run(resContainer, { rules: { "color-contrast": { enabled: false } } });
    expect(resAxe.violations).toEqual([]);
    uRes();

    // App settings exposes binary .apk upload, Play setup link, and API, MCP & Webhooks link
    const { container: setContainer } = renderApp(
      <Routes>
        <Route path="/app/campaigns/:id/settings" element={<CustomerCampaignSettingsPage />} />
      </Routes>,
      ["/app/campaigns/cmp_21day_01/settings"]
    );
    await waitFor(() => {
      expect(screen.getByText(/Upload binary \.apk for supplemental hardware QA/i)).toBeInTheDocument();
      expect(screen.getByRole("link", { name: /Open Play setup/i })).toHaveAttribute(
        "href",
        "/app/campaigns/cmp_21day_01/setup"
      );
      expect(screen.getByRole("link", { name: /API, MCP & Webhooks/i })).toHaveAttribute(
        "href",
        "/app/integrations"
      );
    });
    const setAxe = await axe.run(setContainer, { rules: { "color-contrast": { enabled: false } } });
    expect(setAxe.violations).toEqual([]);
  });
});
