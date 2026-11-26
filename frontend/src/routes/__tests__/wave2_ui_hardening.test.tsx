import React from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import visualEvidenceSource from "../../features/customer/VisualEvidenceGallery.tsx?raw";
import customerSetupSource from "../customer/CustomerSetupPage.tsx?raw";
import customerCampaignSettingsSource from "../customer/CustomerCampaignSettingsPage.tsx?raw";
import { apiClient, clearAdminStepUpToken, setAdminStepUpToken } from "../../api/client";
import { playOptInUrlSchema } from "../../api/schemas";
import {
  ApiClientError,
  type AdminOverviewResponse,
  type CampaignDetailResponse,
  type Order,
  type UserProfile
} from "../../api/types";
import { AuthProvider } from "../../hooks/useAuth";
import { parseApkBytesLocally } from "../../features/customer/apkParser";
import { AdminCampaignDetailPage } from "../admin/AdminCampaignDetailPage";
import { AdminOrdersPage } from "../admin/AdminOrdersPage";
import { AdminSettingsPage } from "../admin/AdminSettingsPage";
import { AdminTestersPage } from "../admin/AdminTestersPage";
import { CustomerCampaignDetailPage } from "../customer/CustomerCampaignDetailPage";
import { CustomerCampaignSettingsPage } from "../customer/CustomerCampaignSettingsPage";
import { CustomerPaymentReturnPage } from "../customer/CustomerPaymentReturnPage";
import { CustomerRetestPage } from "../customer/CustomerRetestPage";
import { CustomerSetupPage } from "../customer/CustomerSetupPage";

const CUSTOMER_USER: UserProfile = {
  id: "usr_w2_cust",
  email: "dev-wave2@example.test",
  name: "Wave2 Developer",
  role: "customer",
  email_verified: 1,
  auth_provider: "email"
};

const ADMIN_USER: UserProfile = {
  id: "usr_w2_admin",
  email: "ops-wave2@example.test",
  name: "Wave2 Ops",
  role: "admin",
  email_verified: 1,
  auth_provider: "email",
  has_password: true,
  stepup_verified: false
};

function buildStoredZip(entries: Array<{ name: string; content: Uint8Array }>): Uint8Array {
  const enc = new TextEncoder();
  const localParts: Uint8Array[] = [];
  const cdParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = enc.encode(entry.name);
    const data = entry.content;

    const local = new Uint8Array(30 + nameBytes.length + data.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 0, true); // stored
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    local.set(data, 30 + nameBytes.length);
    localParts.push(local);

    const cd = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);
    cdParts.push(cd);

    offset += local.length;
  }

  const cdOffset = offset;
  let cdSize = 0;
  for (const c of cdParts) cdSize += c.length;

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, cdOffset, true);

  const totalLen = cdOffset + cdSize + eocd.length;
  const out = new Uint8Array(totalLen);
  let pos = 0;
  for (const l of localParts) {
    out.set(l, pos);
    pos += l.length;
  }
  for (const c of cdParts) {
    out.set(c, pos);
    pos += c.length;
  }
  out.set(eocd, pos);
  return out;
}

function makeCampaignDetail(
  overrides: Partial<CampaignDetailResponse & { owner_email: string }> = {}
): CampaignDetailResponse & { owner_email: string } {
  return {
    ok: true,
    owner_email: "dev-wave2@example.test",
    campaign: {
      id: "camp_w2_01",
      app_name: "Wave2 Demo App",
      app_package: "com.example.wave2app",
      release_id: "rel_w2_01",
      version_name: "1.0.1",
      version_code: 2,
      tier: "standard",
      service_days: 14,
      target_testers: 15,
      service_state: "recruiting",
      delivery_state: "recruiting",
      status: "active",
      payment_state: "paid_verified",
      setup_state: "attested",
      human_testing_state: "recruiting",
      provenance: "v12_verified",
      play_optin_url: "https://play.google.com/apps/testing/com.example.wave2app",
      google_group: "gootester-community@googlegroups.com",
      next_action: { code: "view", label: "View app", href: "/app/campaigns/camp_w2_01" },
      as_of: "2026-11-26T12:00:00Z",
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
      assigned_count: 0,
      confirmed_opt_in_count: 0,
      active_participation_count: 0,
      service_target_days: 14,
      observed_days: null,
      google_reported_consecutive_days: null,
      google_status_source: null,
      as_of: "2026-11-26T12:00:00Z",
      evidence_count: 0,
      gaps: [],
      estimated_end_date: null,
      confidence: "unknown",
      service_clock: {
        service_window_id: null,
        started_at: null,
        service_end_at: null,
        buffer_end_at: null,
        elapsed_days: null,
        clock_note: "Waiting for setup review and recruitment start."
      }
    },
    qa_summary: {
      run_count: 0,
      passed_count: 0,
      failed_count: 0,
      inconclusive_count: 0,
      last_run_id: null,
      last_run_state: "not_requested",
      measured_ram_mb: null,
      ram_status: "not_measured",
      measured_jank_pct: null,
      jank_status: "not_measured",
      observed_crashes: null,
      crash_status: "not_measured",
      observed_anrs: null,
      anr_status: "not_measured",
      measurement_coverage: "none",
      observed_release_id: null,
      source: "none",
      as_of: "2026-11-26T12:00:00Z"
    },
    entitlement: {
      source_type: "dodo_paid",
      status: "active",
      plan_tier: "standard",
      testers_target: 15,
      duration_days: 14,
      order_id: "ord_w2_01",
      reason: null
    },
    setup: {
      google_group: "gootester-community@googlegroups.com",
      play_optin_url: "https://play.google.com/apps/testing/com.example.wave2app",
      group_saved_attested: true,
      countries_saved_attested: true,
      target_countries: [],
      preflight_http_status: 404,
      preflight_checked_at: "2026-11-26T11:00:00Z",
      preflight_note: "Unauthenticated HTTP 404 observation only.",
      admin_review_state: "pending",
      admin_review_note: null
    },
    releases: [
      {
        id: "rel_w2_01",
        campaign_id: "camp_w2_01",
        app_package: "com.example.wave2app",
        version_name: "1.0.1",
        version_code: 2,
        source_origin: "customer_ui",
        created_at: "2026-11-26T10:00:00Z"
      }
    ],
    human_enrollments: [],
    qa_runs: [],
    qa_jobs: [],
    feedback: [],
    evidence_rows: [],
    day_calendar: [],
    google_decisions: [],
    latest_google_decision: null,
    retest_requests: [],
    orders: [],
    legacy_records: [],
    honest_report_draft: {
      observed_window: "Not measured",
      releases_covered: ["1.0.1 (2)"],
      human_summary_line: "0 confirmed opt-ins",
      qa_summary_line: "No automated QA runs recorded.",
      limitations: [],
      missing_evidence: [],
      disclaimer: "Verify against Play Console.",
      draft_answers: []
    },
    as_of: "2026-11-26T12:00:00Z",
    ...overrides
  };
}

function renderWithUser(ui: React.ReactElement, user: UserProfile, initialEntries: string[]) {
  vi.spyOn(apiClient, "getMe").mockResolvedValue({ ok: true, authenticated: true, user });
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } }
  });
  return render(
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

describe("Wave-2 Frontend UI Hardening", () => {
  beforeEach(() => {
    clearAdminStepUpToken();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    clearAdminStepUpToken();
  });

  it("apkParser.ts explicitly detects Android App Bundles (.aab) via BundleConfig.pb and base/manifest/AndroidManifest.xml", async () => {
    const enc = new TextEncoder();
    const aabWithBundleConfig = buildStoredZip([
      { name: "BundleConfig.pb", content: enc.encode("protobuf-config") },
      { name: "base/manifest/AndroidManifest.xml", content: enc.encode("<manifest package=\"com.example.aab\"/>") }
    ]);
    const parsedAab = await parseApkBytesLocally(aabWithBundleConfig);
    expect(parsedAab.is_valid).toBe(false);
    expect(parsedAab.is_aab).toBe(true);
    expect(parsedAab.error).toMatch(/bundletool build-apks --mode=universal/i);
    expect(parsedAab.error).toMatch(/App bundle explorer/i);

    const aabBaseOnly = buildStoredZip([
      { name: "base/manifest/AndroidManifest.xml", content: enc.encode("<manifest package=\"com.example.aab2\"/>") }
    ]);
    const parsedAab2 = await parseApkBytesLocally(aabBaseOnly);
    expect(parsedAab2.is_valid).toBe(false);
    expect(parsedAab2.is_aab).toBe(true);

    const validApk = buildStoredZip([
      {
        name: "AndroidManifest.xml",
        content: enc.encode(
          '<manifest package="com.example.wave2app" android:versionCode="5" android:versionName="1.2.0"><uses-sdk android:minSdkVersion="31" android:targetSdkVersion="35"/><application android:label="Wave2 App"/></manifest>'
        )
      }
    ]);
    const parsedApk = await parseApkBytesLocally(validApk);
    expect(parsedApk.is_valid).toBe(true);
    expect(parsedApk.is_aab).toBe(false);
    expect(parsedApk.app_package).toBe("com.example.wave2app");
    expect(parsedApk.min_sdk).toBe(31);
  });

  it("schemas.ts rejects /apps/internaltest/ URLs with an explicit Internal Testing explanation", () => {
    const res = playOptInUrlSchema.safeParse("https://play.google.com/apps/internaltest/4701234567890");
    expect(res.success).toBe(false);
    if (!res.success) {
      expect(res.error.issues[0]?.message).toBe(
        "That is an Internal Testing link (/apps/internaltest/...). Internal Testing does NOT count toward Google Play's 14-day Closed Testing requirement. Create a Closed Testing track instead."
      );
    }

    const valid = playOptInUrlSchema.safeParse("https://play.google.com/apps/testing/com.example.wave2app");
    expect(valid.success).toBe(true);
  });

  it("AdminCampaignDetailPage renders 14-Day Service Window controls, canonical QA operation_type values, and gated Correct Package ID", async () => {
    const unstartedDetail = makeCampaignDetail();
    vi.spyOn(apiClient, "getAdminCampaignDetail").mockResolvedValueOnce(unstartedDetail);

    const { unmount } = renderWithUser(
      <Routes>
        <Route path="/admin/campaigns/:id" element={<AdminCampaignDetailPage />} />
      </Routes>,
      ADMIN_USER,
      ["/admin/campaigns/camp_w2_01"]
    );

    await screen.findByText("14-Day Service Window Control");
    expect(screen.getByRole("button", { name: /Start 14-Day Service Window/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Correct Package ID/i })).toBeInTheDocument();

    // Verify canonical Dispatch QA Job operation_type dropdown options
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: /Dispatch QA Job/i }));
    const dialog = await screen.findByRole("dialog", { name: /Dispatch Automated QA Job/i });
    const opSelect = within(dialog).getByLabelText(/Operation type/i) as HTMLSelectElement;
    const opValues = Array.from(opSelect.options).map((o) => o.value);
    expect(opValues).toEqual(["launch_smoke_tour", "smoke_qa", "daily_patrol"]);
    expect(opValues).not.toContain("launch_smoke");
    expect(opValues).not.toContain("install_verify");
    expect(opValues).not.toContain("daily_qa");
    unmount();

    // Active window shows Extend Window (+Buffer Days) and hides Correct Package ID
    const activeDetail = makeCampaignDetail({
      human_testing: {
        ...unstartedDetail.human_testing,
        confirmed_opt_in_count: 4,
        observed_days: 3,
        service_clock: {
          service_window_id: "sw_w2_active",
          started_at: "2026-11-23T00:00:00Z",
          service_end_at: "2026-12-07T00:00:00Z",
          buffer_end_at: "2026-12-09T00:00:00Z",
          elapsed_days: 3,
          clock_note: "Active"
        }
      }
    });
    vi.spyOn(apiClient, "getAdminCampaignDetail").mockResolvedValueOnce(activeDetail);

    renderWithUser(
      <Routes>
        <Route path="/admin/campaigns/:id" element={<AdminCampaignDetailPage />} />
      </Routes>,
      ADMIN_USER,
      ["/admin/campaigns/camp_w2_01"]
    );

    await screen.findByText("14-Day Service Window Control");
    expect(screen.getByRole("button", { name: /Extend Window \(\+Buffer Days\)/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Correct Package ID/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/\+1 Day/i)).not.toBeInTheDocument();
  });

  it("AdminTestersPage, AdminSettingsPage, and AdminOrdersPage expose Wave-2 regions, governance, and settled discrepancy approval", async () => {
    const user = userEvent.setup();

    // 1. AdminTestersPage requires explicit ISO-2 regions (no silent default)
    vi.spyOn(apiClient, "getAdminTesters").mockResolvedValue({
      ok: true,
      items: [],
      capacity_summary: { total: 0, consented: 0, available: 0, withdrawn: 0 },
      as_of: "2026-11-26T12:00:00Z"
    });
    const testerActionSpy = vi.spyOn(apiClient, "adminTesterAction").mockResolvedValue({ ok: true });
    vi.spyOn(apiClient, "requestAdminStepUp").mockImplementation(async () => {
      setAdminStepUpToken("stepup_tok_w2");
      return { ok: true as const, stepup_token: "stepup_tok_w2" };
    });

    const { unmount: uTesters } = renderWithUser(<AdminTestersPage />, ADMIN_USER, ["/admin/testers"]);
    await screen.findByRole("button", { name: /Register Consented Tester/i });
    await user.click(screen.getByRole("button", { name: /Register Consented Tester/i }));
    const regDialog = await screen.findByRole("dialog", { name: /Register Real Consented Human Tester/i });
    const regionsInput = within(regDialog).getByLabelText(/Play Store Country \/ Regions/i) as HTMLInputElement;
    expect(regionsInput.value).toBe("");

    await user.type(within(regDialog).getByLabelText(/Display alias/i), "Tester VN-JP");
    await user.type(within(regDialog).getByLabelText(/Masked participant reference/i), "pt_vn_jp_01");
    await user.click(within(regDialog).getByRole("button", { name: "VN" }));
    await user.click(within(regDialog).getByRole("button", { name: "JP" }));
    await user.click(within(regDialog).getByRole("checkbox"));
    await user.type(within(regDialog).getByLabelText(/Consent verification record/i), "Verified signed onboarding consent");
    await user.type(within(regDialog).getByLabelText(/Administrator step-up password/i), "AdminPass123!");
    await user.click(within(regDialog).getByRole("button", { name: /Register Profile/i }));

    await waitFor(() => {
      expect(testerActionSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "register",
          regions: ["VN", "JP"]
        })
      );
    });
    uTesters();

    // 2. AdminSettingsPage exposes recruitment mode, capacity_policy_approved, managed_backlog_max, and updated placeholder
    const mockOverview: AdminOverviewResponse = {
      ok: true,
      admin_user: ADMIN_USER,
      stepup_verified: false,
      metrics: {
        verified_revenue_cents: 0,
        currency: "USD",
        paid_orders_count: 0,
        active_campaigns_count: 0,
        total_users_count: 1,
        approved_devices_count: 1,
        review_required_orders_count: 0,
        dead_letter_jobs_count: 0
      },
      secret_status: {
        dodo_api_key_configured: true,
        dodo_webhook_secret_configured: true,
        worker_device_keys_configured: true,
        google_oauth_configured: false,
        github_oauth_configured: false,
        cf_access_configured: false
      },
      campaigns: [],
      registered_devices: [],
      qa_jobs: [],
      qa_runs: [],
      discrepancy_report: {
        paid_total_cents: 0,
        currency: "USD",
        review_required_count: 0,
        unmatched_events_count: 0,
        refunded_count: 0,
        disputed_count: 0,
        anomalies: []
      },
      orders: [],
      users: [],
      audit_logs: [],
      legacy_quarantine: [],
      settings: {
        dodo_mode: "test",
        default_google_group: "",
        sales_recruitment_mode: "managed_on_demand",
        capacity_policy_approved: "true",
        managed_backlog_max: "25"
      },
      webhook_endpoint: "https://example.com/api/webhooks/dodopayments",
      pagination: { limit: 10, offset: 0 }
    };
    vi.spyOn(apiClient, "getAdminOverview").mockResolvedValue(mockOverview);

    const { unmount: uSettings } = renderWithUser(<AdminSettingsPage />, ADMIN_USER, ["/admin/settings"]);
    await screen.findByLabelText(/Sales Recruitment Mode/i);
    expect(screen.getByPlaceholderText("gootester-community@googlegroups.com")).toBeInTheDocument();
    expect((screen.getByLabelText(/Sales Recruitment Mode/i) as HTMLSelectElement).value).toBe("managed_on_demand");
    expect((screen.getByLabelText(/Capacity Policy Approved/i) as HTMLSelectElement).value).toBe("true");
    expect((screen.getByLabelText(/Managed Backlog Max/i) as HTMLInputElement).value).toBe("25");
    uSettings();

    // 3. AdminOrdersPage exposes Approve Settled Discrepancy & Grant Entitlement for review_required orders
    const reviewOrder: Order = {
      id: "ord_review_w2",
      campaign_id: null,
      tier: "standard",
      amount_minor: 1200,
      currency: "USD",
      environment: "test",
      provider: "dodopayments",
      provider_state: "review_required",
      entitlement_state: "none",
      reconciliation_state: "review_required",
      review_reason: "Webhook amount mismatch awaiting receipt check",
      created_at: "2026-11-26T10:00:00Z",
      paid_at: null
    };
    vi.spyOn(apiClient, "getAdminOrders").mockResolvedValue({
      ok: true,
      page: { items: [reviewOrder], next_cursor: null, total: 1 },
      as_of: "2026-11-26T12:00:00Z"
    });
    const approveSpy = vi.spyOn(apiClient, "adminApproveSettledDiscrepancy").mockResolvedValue({
      ok: true,
      order_id: "ord_review_w2",
      entitlement_id: "sent_w2_granted"
    });

    renderWithUser(<AdminOrdersPage />, ADMIN_USER, ["/admin/orders"]);
    await screen.findByText("ord_review_w2");
    await user.click(screen.getByRole("button", { name: "Inspect" }));
    await user.click(screen.getByRole("button", { name: /Approve Settled Discrepancy & Grant Entitlement/i }));
    const discDialog = await screen.findByRole("dialog", { name: /Approve Settled Discrepancy & Grant Entitlement/i });
    expect(
      within(discDialog).getAllByText(/Only use after confirming Dodo receipt is settled/i).length
    ).toBeGreaterThan(0);
    await user.type(
      within(discDialog).getByLabelText(/Settlement verification & audit reason/i),
      "Confirmed Dodo settled receipt pay_settled_999"
    );
    await user.type(within(discDialog).getByLabelText(/Administrator step-up password/i), "AdminPass123!");
    await user.click(within(discDialog).getByRole("button", { name: /Approve Settled Discrepancy & Grant Entitlement/i }));

    await waitFor(() => {
      expect(approveSpy).toHaveBeenCalledWith(
        "ord_review_w2",
        { reason: "Confirmed Dodo settled receipt pay_settled_999" },
        "stepup_tok_w2"
      );
    });
  });

  it("CustomerCampaignDetailPage renders high-visibility blocked_capacity warning with /app/support link and NEVER shows 'No action needed right now'", async () => {
    const blockedDetail = makeCampaignDetail({
      campaign: {
        ...makeCampaignDetail().campaign,
        service_state: "recruiting",
        delivery_state: "blocked_capacity",
        status: "awaiting_device_capacity"
      }
    });
    vi.spyOn(apiClient, "getCustomerCampaignDetail").mockResolvedValue(blockedDetail);

    renderWithUser(
      <Routes>
        <Route path="/app/campaigns/:id" element={<CustomerCampaignDetailPage />} />
      </Routes>,
      CUSTOMER_USER,
      ["/app/campaigns/camp_w2_01"]
    );

    await screen.findByText(/Capacity coordination underway/i);
    expect(screen.queryByText(/No action needed right now/i)).not.toBeInTheDocument();
    const supportLinks = screen.getAllByRole("link", { name: /Contact support/i });
    expect(supportLinks.some((a) => a.getAttribute("href")?.startsWith("/app/support"))).toBe(true);
  });

  it("CustomerPaymentReturnPage shows cross-account checkout tip when order lookup returns 404", async () => {
    vi.spyOn(apiClient, "verifyPurchase").mockRejectedValue(
      new ApiClientError({
        status: 404,
        code: "ORDER_NOT_FOUND",
        message: "Order not found.",
        requestId: "req_404_test"
      })
    );

    renderWithUser(<CustomerPaymentReturnPage />, CUSTOMER_USER, ["/app/checkout/return?order_id=ord_missing_404"]);

    await screen.findByText(
      /Signed in with a different email or Google\/GitHub account than the one used at checkout\? Switch accounts or check your confirmation email\./i
    );
  });

  it("CustomerSetupPage fixes URL snap-back, enforces Play Console checklist, region selector, and Tester Brief card", async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, "getCustomerCampaignDetail").mockResolvedValue(makeCampaignDetail());
    const briefSpy = vi.spyOn(apiClient, "saveCampaignTesterBrief").mockResolvedValue({ ok: true });

    renderWithUser(
      <Routes>
        <Route path="/app/campaigns/:id/setup" element={<CustomerSetupPage />} />
      </Routes>,
      CUSTOMER_USER,
      ["/app/campaigns/camp_w2_01/setup"]
    );

    const urlInput = (await screen.findByLabelText(/Closed testing opt-in URL/i)) as HTMLInputElement;
    expect(urlInput.value).toBe("https://play.google.com/apps/testing/com.example.wave2app");

    // Clearing the URL input MUST NOT snap back to setup.play_optin_url
    await user.clear(urlInput);
    expect(urlInput.value).toBe("");

    // Play Console checklist reminders visible
    expect(screen.getByText(/Closed Testing \(NOT Open Testing or Internal Testing\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Opened Publishing Overview/i)).toBeInTheDocument();

    // Tester Access & Instructions card saves via saveCampaignTesterBrief
    await user.click(screen.getByText(/Tester Access & Instructions \(Optional — for Login\/Paid Apps\)/i));
    await user.selectOptions(screen.getByLabelText(/App pricing/i), "paid_promo_codes");
    await user.selectOptions(screen.getByLabelText(/Login method/i), "phone_sms_otp");
    await user.type(screen.getByLabelText(/Demo instructions \/ Firebase test OTP/i), "Test phone OTP 123456");
    await user.click(screen.getByRole("button", { name: /Save tester instructions/i }));

    await waitFor(() => {
      expect(briefSpy).toHaveBeenCalledWith(
        "camp_w2_01",
        expect.objectContaining({
          app_pricing: "paid_promo_codes",
          login_method: "phone_sms_otp",
          demo_instructions: "Test phone OTP 123456"
        })
      );
    });
  });

  it("CustomerCampaignSettingsPage hard-blocks .aab uploads, defaults autoRun checked, and exposes hotfix safety note", async () => {
    const user = userEvent.setup({ applyAccept: false });
    vi.spyOn(apiClient, "getCustomerCampaignDetail").mockResolvedValue(makeCampaignDetail());
    const uploadSpy = vi.spyOn(apiClient, "uploadCampaignReleaseBinary");

    renderWithUser(
      <Routes>
        <Route path="/app/campaigns/:id/settings" element={<CustomerCampaignSettingsPage />} />
      </Routes>,
      CUSTOMER_USER,
      ["/app/campaigns/camp_w2_01/settings"]
    );

    const autoRunCheckbox = (await screen.findByLabelText(
      /Run automated P780 smoke check immediately after upload/i
    )) as HTMLInputElement;
    expect(autoRunCheckbox.checked).toBe(true);
    expect(
      screen.getByText(/Rolling out v1\.0\.2 to the SAME Closed Testing track preserves your 14-day clock/i)
    ).toBeInTheDocument();

    // Upload a synthetic .aab file -> MUST be hard-blocked locally and NEVER call uploadCampaignReleaseBinary
    const enc = new TextEncoder();
    const aabBytes = buildStoredZip([{ name: "BundleConfig.pb", content: enc.encode("aab-bundle") }]);
    const aabBuf = aabBytes.buffer.slice(aabBytes.byteOffset, aabBytes.byteOffset + aabBytes.byteLength) as ArrayBuffer;
    const aabFile = new File([aabBuf], "app-release.aab", { type: "application/octet-stream" });
    Object.defineProperty(aabFile, "arrayBuffer", {
      value: () => Promise.resolve(aabBuf)
    });

    const fileInput = document.getElementById("settings-binary-apk-upload") as HTMLInputElement;
    await user.upload(fileInput, aabFile);

    await screen.findByText(/Android App Bundle \(\.aab\)/i);
    expect(uploadSpy).not.toHaveBeenCalled();

    // Upload a valid APK with minSdkVersion=31 -> displays P780 Android 11 notice and passes autoRun: true
    uploadSpy.mockResolvedValueOnce({
      ok: true,
      campaign_id: "camp_w2_01",
      app_package: "com.example.wave2app",
      qa_triggered: true,
      release: {
        id: "rel_w2_02",
        version_code: 5,
        version_name: "1.2.0",
        apk_r2_key: "apks/rel_w2_02.apk",
        apk_sha256: "a".repeat(64),
        apk_size_bytes: 2048
      }
    });
    const apkBytes = buildStoredZip([
      {
        name: "AndroidManifest.xml",
        content: enc.encode(
          '<manifest package="com.example.wave2app" android:versionCode="5" android:versionName="1.2.0"><uses-sdk android:minSdkVersion="31" android:targetSdkVersion="35"/><application android:label="Wave2 App"/></manifest>'
        )
      }
    ]);
    const apkBuf = apkBytes.buffer.slice(apkBytes.byteOffset, apkBytes.byteOffset + apkBytes.byteLength) as ArrayBuffer;
    const apkFile = new File([apkBuf], "app-universal.apk", { type: "application/vnd.android.package-archive" });
    Object.defineProperty(apkFile, "arrayBuffer", {
      value: () => Promise.resolve(apkBuf)
    });
    await user.upload(fileInput, apkFile);

    await screen.findByText(/TINNO P780 Android 11 \(API 30\) compatibility notice/i);
    expect(uploadSpy).toHaveBeenCalledWith(
      "camp_w2_01",
      apkFile,
      expect.objectContaining({
        version_code: 5,
        version_name: "1.2.0",
        autoRun: true
      })
    );
  });

  it("CustomerRetestPage regenerates idempotency key after edits and 4xx rejections", async () => {
    const user = userEvent.setup();
    vi.spyOn(apiClient, "getCustomerCampaignDetail").mockResolvedValue(makeCampaignDetail());
    vi.spyOn(apiClient, "getRetestRefundRequests").mockResolvedValue({
      ok: true,
      items: [],
      policy_version: "v12-2026-11-25",
      owner_approved_policy: true,
      eligibility_summary: "Eligible under active terms."
    });
    const submitSpy = vi
      .spyOn(apiClient, "submitRetestRefundRequest")
      .mockRejectedValueOnce(
        new ApiClientError({
          status: 422,
          code: "INVALID_REASON",
          message: "Please provide more detail.",
          requestId: "req_rr_422"
        })
      )
      .mockResolvedValueOnce({
        ok: true,
        request: {
          id: "rr_new_1",
          campaign_id: "camp_w2_01",
          order_id: null,
          request_type: "retest",
          state: "requested",
          reason: "Google Play requested additional closed testing days.",
          google_rejection_reason: null,
          policy_version: "v12-2026-11-25",
          eligibility_note: null,
          decision_reason: null,
          provider_refund_status: null,
          created_at: "2026-11-26T12:00:00Z",
          updated_at: "2026-11-26T12:00:00Z"
        }
      });

    renderWithUser(
      <Routes>
        <Route path="/app/campaigns/:id/retest" element={<CustomerRetestPage />} />
      </Routes>,
      CUSTOMER_USER,
      ["/app/campaigns/camp_w2_01/retest"]
    );

    const reasonInput = await screen.findByLabelText(/Reason for request/i);
    await user.type(reasonInput, "Initial reason for retest review.");
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: /Submit retest review request/i }));
    await screen.findByText(/Please provide more detail/i);

    await user.type(reasonInput, " Added detailed timeline.");
    await user.click(screen.getByRole("button", { name: /Submit retest review request/i }));
    await screen.findByText(/Review request submitted/i);

    expect(submitSpy).toHaveBeenCalledTimes(2);
    const firstKey = submitSpy.mock.calls[0]?.[2];
    const secondKey = submitSpy.mock.calls[1]?.[2];
    expect(firstKey).toBeTruthy();
    expect(secondKey).toBeTruthy();
    expect(secondKey).not.toBe(firstKey);
  });

  it("strict CSP hygiene: zero inline style={{ props remain in VisualEvidenceGallery, CustomerSetupPage, and CustomerCampaignSettingsPage", () => {
    const sources: Array<[string, string]> = [
      ["VisualEvidenceGallery.tsx", visualEvidenceSource],
      ["CustomerSetupPage.tsx", customerSetupSource],
      ["CustomerCampaignSettingsPage.tsx", customerCampaignSettingsSource]
    ];

    for (const [name, content] of sources) {
      const matches = content.match(/style=\{\{/g) ?? [];
      expect(matches, `Expected 0 inline style={{ occurrences in ${name}`).toHaveLength(0);
    }
  });
});
