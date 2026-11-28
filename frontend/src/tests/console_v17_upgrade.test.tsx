import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { MemoryRouter, useLocation } from "react-router-dom";
import { QueryClient } from "@tanstack/react-query";
import { ConsoleApp } from "../console/ConsoleApp";
import { consoleApi } from "../console/lib/api";
import { clearBootPromise } from "../console/lib/boot";
import {
  type CampaignDetailResponse,
  type CampaignLiveStatusResponse,
  type CampaignReadinessResponse,
  type ConsoleBootResponse,
  type IdeBundleResponse,
  type LiveAccountSlot,
  type OverviewAppSummary,
  type ProductionAccessAnswersResponse,
  type UserProfile
} from "../console/lib/types";

const V17_USER: UserProfile = {
  id: "usr_v17_dev",
  email: "builder-v17@example.test",
  name: "Taro Indie",
  role: "customer",
  email_verified: 1,
  auth_provider: "email",
  has_password: true,
  identities: []
};

const GROUP_EMAIL = "testers-cohort-2026@googlegroups.com";

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" }
  });
}

function buildStoredZip(entries: Array<{ name: string; data: Uint8Array }>): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder();
  const localChunks: Uint8Array[] = [];
  const cdChunks: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = enc.encode(entry.name);
    const local = new Uint8Array(30 + nameBytes.length + entry.data.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 0, true);
    lv.setUint32(18, entry.data.length, true);
    lv.setUint32(22, entry.data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);
    local.set(entry.data, 30 + nameBytes.length);
    localChunks.push(local);

    const cd = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cd.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(20, entry.data.length, true);
    cv.setUint32(24, entry.data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    cd.set(nameBytes, 46);
    cdChunks.push(cd);
    offset += local.length;
  }

  const cdStart = offset;
  const cdSize = cdChunks.reduce((acc, c) => acc + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, cdStart, true);

  const out = new Uint8Array(new ArrayBuffer(cdStart + cdSize + eocd.length));
  let pos = 0;
  for (const c of localChunks) {
    out.set(c, pos);
    pos += c.length;
  }
  for (const c of cdChunks) {
    out.set(c, pos);
    pos += c.length;
  }
  out.set(eocd, pos);
  return out;
}

const LocationProbe: React.FC = () => {
  const loc = useLocation();
  return <div data-testid="v17-location">{`${loc.pathname}${loc.search}`}</div>;
};

function renderV17Console(initialEntries: string[]) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } }
  });
  return render(
    <MemoryRouter initialEntries={initialEntries}>
      <LocationProbe />
      <ConsoleApp queryClient={qc} withRouter={false} />
    </MemoryRouter>
  );
}

async function runAxe(container: HTMLElement) {
  const results = await axe.run(container, {
    rules: { "color-contrast": { enabled: false } }
  });
  expect(results.violations).toEqual([]);
}

function makeRichApps(): OverviewAppSummary[] {
  return [
    {
      id: "app_tako",
      campaign_id: "camp_tako",
      name: "Tako JLPT",
      package_id: "com.takolingo.app",
      plan_snapshot: { tier: "standard", name: "Standard", service_days: 14, buffer_days: 2, target_testers: 15 },
      service_state: "active_testing",
      payment_state: "paid_verified",
      setup_state: "ready_for_recruitment",
      delivery_state: "active",
      observed_days: 8,
      observed_opt_ins: 15,
      assigned_testers: 16,
      active_participation_count: 15,
      qa_summary: { verified_runs: 4, measured_crashes: 0, measured_anrs: 0, last_qa_at: "2026-11-28T09:00:00Z" },
      service_clock: { elapsed_days: 8, target_days: 14, started_at: "2026-11-20T00:00:00Z" },
      google_outcome: null,
      next_action: { code: "view", label: "View progress", href: "/app/campaigns/camp_tako" },
      updated_at: "2026-11-28T09:00:00Z"
    },
    {
      id: "app_notes",
      campaign_id: "camp_notes",
      name: "Pocket Notes",
      package_id: "com.indie.pocketnotes",
      plan_snapshot: { tier: "basic", name: "Basic", service_days: 14, buffer_days: 0, target_testers: 12 },
      service_state: "setup_incomplete",
      payment_state: "paid_verified",
      setup_state: "missing",
      delivery_state: "setup_incomplete",
      observed_days: 0,
      observed_opt_ins: 0,
      assigned_testers: 0,
      active_participation_count: 0,
      qa_summary: { verified_runs: 0, measured_crashes: 0, measured_anrs: 0, last_qa_at: null },
      service_clock: null,
      google_outcome: null,
      next_action: { code: "setup", label: "Finish setup", href: "/app/setup/campaign/camp_notes" },
      updated_at: "2026-11-28T08:00:00Z"
    }
  ];
}

function makeBootV17(apps = makeRichApps()): ConsoleBootResponse {
  return {
    ok: true,
    authenticated: true,
    user: V17_USER,
    default_google_group: GROUP_EMAIL,
    plans: {
      ok: true,
      availability_mode: "available",
      sales_enabled: true,
      purchase_first_enabled: true,
      capacity_policy_approved: true,
      environment: "live",
      terms_version: "2026-01",
      catalog_version: "1",
      as_of: "2026-11-28T10:00:00Z",
      plans: [
        {
          quote_id: "q_b",
          tier: "basic",
          name: "Basic",
          amount_cents: 600,
          price_usd: 6,
          currency: "USD",
          quantity: 1,
          target_testers: 12,
          service_days: 14,
          buffer_days: 0,
          snapshot_version: "1",
          expires_at: "2026-12-31T00:00:00Z",
          terms_version: "2026-01",
          available: true,
          availability_mode: "available",
          capacity_status: "open",
          block_reason: null,
          customer_disclosure: "12+ testers for 14 days"
        },
        {
          quote_id: "q_s",
          tier: "standard",
          name: "Standard",
          amount_cents: 1200,
          price_usd: 12,
          currency: "USD",
          quantity: 1,
          target_testers: 15,
          service_days: 14,
          buffer_days: 2,
          snapshot_version: "1",
          expires_at: "2026-12-31T00:00:00Z",
          terms_version: "2026-01",
          available: true,
          availability_mode: "available",
          capacity_status: "open",
          block_reason: null,
          customer_disclosure: "15+ testers for 14 days + 2 buffer days"
        },
        {
          quote_id: "q_p",
          tier: "premium",
          name: "Premium",
          amount_cents: 2000,
          price_usd: 20,
          currency: "USD",
          quantity: 1,
          target_testers: 25,
          service_days: 21,
          buffer_days: 3,
          snapshot_version: "1",
          expires_at: "2026-12-31T00:00:00Z",
          terms_version: "2026-01",
          available: true,
          availability_mode: "available",
          capacity_status: "open",
          block_reason: null,
          customer_disclosure: "25 testers for 21 days + 3 buffer days"
        }
      ]
    },
    overview: {
      ok: true,
      counts: { active_apps: 1, action_required: 1, available_plans: 0 },
      primary_action: {
        key: "setup",
        priority: 1,
        kind: "finish_setup",
        entity_id: "camp_notes",
        title: "Finish Google Play setup for Pocket Notes",
        description: "Complete setup",
        action: { label: "Finish setup", href: "/app/setup/campaign/camp_notes" }
      },
      actionable_items: [],
      available_entitlements: [],
      pending_orders: [],
      recent_apps: apps,
      total_apps: apps.length,
      portfolio_summary: {
        total_verified_human_testers: 15,
        wallet_balance_cents: 1200,
        wallet_currency: "USD",
        active_bundle_slots: 2,
        active_bundles_count: 1,
        total_qa_runs: 4,
        total_measured_crashes: 0,
        device_lab_online: true,
        device_last_heartbeat_at: "2026-11-28T09:59:00Z",
        automated_runs_count_as_human_testers: false
      },
      as_of: "2026-11-28T10:00:00Z"
    }
  };
}

describe("Wave V17 Console Upgrade E2E Suite", () => {
  beforeEach(() => {
    clearBootPromise();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    clearBootPromise();
    document.documentElement.removeAttribute("data-theme");
  });

  it("1. HomePage Portfolio Command Center, KPI Bento Ribbon, Status Filter Tabs, Rich App Cards, Quick Workbench, Sidebar Live Status & Command Palette (Cmd+K)", async () => {
    const user = userEvent.setup();
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: writeTextMock }
    });

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes("/api/app/boot")) return jsonResponse(makeBootV17());
      return jsonResponse({ ok: false }, 404);
    });

    const view = renderV17Console(["/app"]);

    // KPI Bento Ribbon rendered on Frame 1 from Single-RTT boot
    const ribbon = await screen.findByRole("region", { name: /Portfolio summary/i });
    expect(within(ribbon).getByText("Active Testing")).toBeInTheDocument();
    expect(within(ribbon).getByText("Verified Human Testers")).toBeInTheDocument();
    expect(within(ribbon).getByText("15")).toBeInTheDocument();
    expect(within(ribbon).getByText("Plans & Credit Wallet")).toBeInTheDocument();
    expect(within(ribbon).getByText("$12.00")).toBeInTheDocument();
    expect(within(ribbon).getByText(/2 bundle slots left/i)).toBeInTheDocument();
    expect(within(ribbon).getByText("ARM64 Device Lab")).toBeInTheDocument();
    expect(within(ribbon).getByText(/4 runs · 0 crashes/i)).toBeInTheDocument();

    // Sidebar Live Status Strip + Single "+ New App" CTA
    const sidebarStatus = screen.getByLabelText(/Account and lab quick status/i);
    expect(within(sidebarStatus).getByText("2 left")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /^New App$/i })).toHaveLength(1);

    // Rich App Cards display testers + QA health + Day progress ring
    expect(screen.getByText("15 / 15")).toBeInTheDocument();
    expect(screen.getByText("0 crashes · 4 runs")).toBeInTheDocument();

    // Status Filter Tabs work cleanly (Action Needed shows only Pocket Notes)
    const filterGroup = screen.getByRole("group", { name: /Filter apps by status/i });
    await user.click(within(filterGroup).getByRole("button", { name: /Action Needed/i }));
    expect(screen.getByText("Pocket Notes")).toBeInTheDocument();
    expect(screen.queryByText("Tako JLPT")).not.toBeInTheDocument();
    await user.click(within(filterGroup).getByRole("button", { name: /^All/i }));
    expect(screen.getByText("Tako JLPT")).toBeInTheDocument();

    // Quick Developer Workbench is present
    expect(screen.getByRole("region", { name: /Quick developer workbench/i })).toBeInTheDocument();
    expect(screen.getByLabelText(/Quick scan an APK file locally/i)).toBeInTheDocument();

    await runAxe(view.container);

    // Command Palette (Ctrl+K) opens, filters, copies Google Group, toggles dark mode, and navigates
    await user.keyboard("{Control>}k{/Control}");
    const palette = await screen.findByRole("dialog", { name: /Quick Command Palette/i });
    const cmdInput = within(palette).getByLabelText(/Search apps, tabs, or actions/i);
    await user.type(cmdInput, "Google Group");
    await user.keyboard("{Enter}");
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith(GROUP_EMAIL);
    });

    await user.click(screen.getByRole("button", { name: /Open command palette/i }));
    const palette2 = await screen.findByRole("dialog", { name: /Quick Command Palette/i });
    await user.type(within(palette2).getByLabelText(/Search apps, tabs, or actions/i), "Switch to Dark Mode");
    await user.keyboard("{Enter}");
    expect(document.documentElement.getAttribute("data-theme")).toBe("dark");

    view.unmount();
  });

  it("2. Dev Tools (/app/tools) runs 100% local APK 2026 scan & CI/CD tab, and CheckoutPage shows 25 testers on Premium", async () => {
    const user = userEvent.setup();

    const mockIdeBundle: IdeBundleResponse = {
      ok: true,
      campaign_id: "camp_tako",
      app_package: "com.takolingo.app",
      app_name: "Tako JLPT",
      version_code: 10,
      version_name: "1.5.0",
      mcp_endpoint: "https://dashboard.gootester.com/api/mcp",
      pairing_start_endpoint: "https://dashboard.gootester.com/api/app/agent-pair/start",
      gradle_tasks: ["gootesterUploadRelease"],
      gradle_kts: 'tasks.register("gootesterUploadRelease") {}',
      github_actions_yml: "name: GOOtester CI\non: [push]",
      android_studio_run_config_xml: "<component />",
      mcp_json: "{}",
      agent_guide_md: "# Guide",
      files: {}
    };

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes("/api/app/boot")) return jsonResponse(makeBootV17());
      if (url.includes("/api/app/campaigns/camp_tako/ide-bundle")) return jsonResponse(mockIdeBundle);
      return jsonResponse({ ok: false }, 404);
    });

    const toolsView = renderV17Console(["/app/tools"]);
    await screen.findByRole("heading", { level: 1, name: "Developer Tools" });

    const xml = `<?xml version="1.0" encoding="utf-8"?>
      <manifest xmlns:android="http://schemas.android.com/apk/res/android"
        package="com.takolingo.app" android:versionCode="10" android:versionName="1.5.0">
        <uses-sdk android:minSdkVersion="24" android:targetSdkVersion="36" />
        <application android:label="Tako JLPT" android:debuggable="false" android:usesCleartextTraffic="false" />
      </manifest>`;
    const zip = buildStoredZip([
      { name: "AndroidManifest.xml", data: new TextEncoder().encode(xml) },
      { name: "lib/arm64-v8a/libcore.so", data: new Uint8Array([0x7f, 0x45, 0x4c, 0x46]) }
    ]);
    const file = new File([zip], "tako-release.apk", { type: "application/vnd.android.package-archive" });
    Object.defineProperty(file, "arrayBuffer", {
      value: () => Promise.resolve(zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength))
    });

    await user.upload(screen.getByLabelText(/Drop or select an APK file for local 2026 policy scan/i), file);
    await screen.findByText("Google Play 2026 Pre-Flight Scan");
    expect(screen.getByText("Ready for Play")).toBeInTheDocument();
    expect(screen.getByText("API 36")).toBeInTheDocument();
    await runAxe(toolsView.container);

    await user.click(screen.getByRole("tab", { name: /CI\/CD & MCP/i }));
    await screen.findByText(/GOOtester CI/i);
    toolsView.unmount();

    // CheckoutPage Premium feature copy says "25 real human testers"
    clearBootPromise();
    const chkView = renderV17Console(["/app/start"]);
    await screen.findByText(/25 real human testers with extended continuity buffer/i);
    expect(screen.queryByText(/20\+ real human testers/i)).not.toBeInTheDocument();
    chkView.unmount();
  });

  it("3. CampaignPage Wave V17: SVG Ring Gauge + Clickable Signals + Slot Inspector + QA Cohort Filters/Vitals + Production Copy All / Gate", async () => {
    const user = userEvent.setup();
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: writeTextMock }
    });

    const slots: LiveAccountSlot[] = [
      {
        slot: 1,
        opaque_id: "acct_01",
        label: "Account #1",
        status: "completed",
        verified: true,
        anonymous_smoke: false,
        started_at: "2026-11-28T08:00:00Z",
        completed_at: "2026-11-28T08:02:00Z",
        duration_ms: 42000
      },
      {
        slot: 2,
        opaque_id: "acct_02",
        label: "Account #2",
        status: "running",
        verified: false,
        anonymous_smoke: false,
        started_at: "2026-11-28T08:05:00Z",
        completed_at: null,
        duration_ms: null
      }
    ];

    const livePayload: CampaignLiveStatusResponse = {
      ok: true,
      campaign_id: "camp_tako",
      app_name: "Tako JLPT",
      app_package: "com.takolingo.app",
      as_of: "2026-11-28T08:06:00Z",
      pipeline_stage: "testing_live",
      plan_rules: {
        tier: "standard",
        name: "Standard",
        target_testers: 15,
        service_days: 14,
        buffer_days: 2,
        total_window_days: 16,
        available_device_identities: 15,
        effective_account_cap: 15,
        entitlement_active: true,
        auto_stop_enabled: true,
        window_completed: false,
        stop_reason: null
      },
      setup_checklist: {
        all_complete: true,
        completed_count: 5,
        total_count: 5,
        steps: [
          { key: "plan", label: "Plan active", status: "done", detail: "Standard" },
          { key: "app", label: "App connected", status: "done", detail: "com.takolingo.app" },
          { key: "group", label: "Google Group", status: "done", detail: GROUP_EMAIL },
          { key: "optin", label: "Opt-in URL", status: "done", detail: "https://play.google.com/apps/testing/com.takolingo.app" },
          { key: "review", label: "Verified", status: "done", detail: "Active" }
        ]
      },
      live_job: {
        id: "job_v17",
        status: "running",
        aggregate_outcome: null,
        operation_type: "closed_test_verify",
        login_recipe_mode: "google_signin",
        target_accounts: 15,
        plan_limit: 15,
        completed_accounts: 1,
        verified_accounts: 1,
        failed_accounts: 0,
        blocked_accounts: 0,
        anonymous_smoke: 0,
        progress_pct: 7,
        stopped_by_plan_limit: false,
        started_at: "2026-11-28T08:00:00Z",
        updated_at: "2026-11-28T08:06:00Z",
        completed_at: null,
        accounts: slots
      },
      health_summary: {
        total_runs: 4,
        total_screenshots: 0,
        crashes_detected: 0,
        anrs_detected: 0,
        latest_cold_start_ms: 410,
        latest_memory_mb: 98,
        device_online: true,
        device_last_heartbeat_at: "2026-11-28T08:05:55Z"
      },
      human_testing: {
        assigned_count: 15,
        opted_in_count: 15,
        target_testers: 15,
        elapsed_days: 8,
        target_days: 14,
        buffer_days: 2,
        clock_started: true
      },
      latest_screenshots: [],
      manual_run: { allowed: true, reason: null, cooldown_remaining_sec: 0 },
      recommended_poll_ms: 5000
    };

    const readinessPayload: CampaignReadinessResponse = {
      ok: true,
      campaign_id: "camp_tako",
      app_name: "Tako JLPT",
      app_package: "com.takolingo.app",
      score: 88,
      band: "ready",
      signals: [
        { key: "human_buffer", label: "Human Buffer", score: 25, max_score: 25, status: "pass", detail: "15/15 active" },
        { key: "streak_continuity", label: "14d Streak", score: 16, max_score: 20, status: "pass", detail: "8/14 days" },
        { key: "build_iterations", label: "Build Iterations", score: 10, max_score: 15, status: "warning", detail: "Upload v2" },
        { key: "feedback_loop", label: "Feedback Loop", score: 12, max_score: 15, status: "pass", detail: "All good" },
        { key: "device_stability", label: "Device Stability", score: 15, max_score: 15, status: "pass", detail: "0 crashes" },
        { key: "setup_and_kit", label: "Setup & Kit", score: 10, max_score: 10, status: "pass", detail: "Verified" }
      ],
      streak_shield: {
        status: "protected",
        floor_testers: 12,
        target_testers: 15,
        active_testers: 15,
        opted_in_testers: 15,
        buffer_above_floor: 3,
        dropped_count: 0,
        auto_replaced_count: 0,
        unreplaced_dropouts: 0,
        standby_pool_available: 6,
        last_replacement_at: null
      },
      iteration_coach: {
        releases_count: 1,
        recommended_min_releases: 2,
        latest_version_label: "v1.5.0",
        needs_iteration_update: false,
        advice: "Great"
      },
      next_actions: [],
      provenance: {
        source: "v15",
        automated_runs_count_as_human_testers: false,
        production_approval_guaranteed: false,
        truthfulness_invariant: "Final Play decision is Google Play's."
      },
      as_of: "2026-11-28T08:06:00Z"
    };

    const detailPayload: CampaignDetailResponse = {
      ok: true,
      campaign: {
        id: "camp_tako",
        app_name: "Tako JLPT",
        app_package: "com.takolingo.app",
        release_id: "rel_1",
        version_name: "1.5.0",
        version_code: 10,
        tier: "standard",
        service_days: 14,
        target_testers: 15,
        service_state: "active_testing",
        payment_state: "paid_verified",
        setup_state: "ready_for_recruitment",
        human_testing_state: "ongoing",
        play_optin_url: "https://play.google.com/apps/testing/com.takolingo.app",
        google_group: GROUP_EMAIL,
        next_action: { code: "view", label: "View", href: "/app/campaigns/camp_tako" },
        as_of: "2026-11-28T08:06:00Z",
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
        confirmed_opt_in_count: 15,
        active_participation_count: 15,
        service_target_days: 14,
        observed_days: 8,
        google_reported_consecutive_days: null,
        google_status_source: null,
        as_of: "2026-11-28T08:06:00Z",
        evidence_count: 80,
        gaps: [],
        estimated_end_date: "2026-12-04",
        confidence: "observed",
        service_clock: {
          service_window_id: "sw_tako",
          started_at: "2026-11-20T00:00:00Z",
          service_end_at: "2026-12-04T00:00:00Z",
          buffer_end_at: "2026-12-06T00:00:00Z",
          elapsed_days: 8,
          clock_note: "Active"
        }
      },
      qa_summary: {
        run_count: 4,
        passed_count: 4,
        failed_count: 0,
        inconclusive_count: 0,
        last_run_id: "qar_4",
        last_run_state: "passed",
        measured_ram_mb: 98,
        ram_status: "measured",
        measured_jank_pct: 1.1,
        jank_status: "measured",
        observed_crashes: 0,
        crash_status: "measured",
        observed_anrs: 0,
        anr_status: "measured",
        measurement_coverage: "full",
        observed_release_id: "rel_1",
        source: "automated_device_qa",
        as_of: "2026-11-28T08:06:00Z"
      },
      entitlement: null,
      setup: {
        google_group: GROUP_EMAIL,
        play_optin_url: "https://play.google.com/apps/testing/com.takolingo.app",
        group_saved_attested: true,
        countries_saved_attested: true,
        preflight_http_status: 200,
        preflight_checked_at: "2026-11-20T00:00:00Z",
        preflight_note: "OK",
        admin_review_state: "accepted",
        admin_review_note: null
      },
      releases: [],
      human_enrollments: [
        {
          id: "he_1",
          campaign_id: "camp_tako",
          participant_ref: "Tester Kenji",
          enrollment_status: "opted_in_verified",
          consent_recorded_at: "2026-11-20T09:00:00Z",
          feedback_summary: "Daily review done",
          recorded_at: "2026-11-20T09:00:00Z"
        },
        {
          id: "he_2",
          campaign_id: "camp_tako",
          participant_ref: "Tester Left",
          enrollment_status: "dropped",
          consent_recorded_at: "2026-11-20T09:00:00Z",
          feedback_summary: "Replaced from buffer",
          recorded_at: "2026-11-21T09:00:00Z"
        }
      ],
      qa_runs: [],
      feedback: [],
      evidence_rows: [],
      day_calendar: [
        { day_index: 1, date_utc: "2026-11-20", state: "observed", human_checkins_count: 15, qa_runs_count: 1, source: "obs" }
      ],
      google_decisions: [],
      latest_google_decision: null,
      retest_requests: [],
      honest_report_draft: {
        observed_window: "8 days",
        releases_covered: ["1.5.0 (10)"],
        human_summary_line: "15 active",
        qa_summary_line: "0 crashes",
        limitations: [],
        missing_evidence: [],
        disclaimer: "Play decides",
        draft_answers: []
      },
      as_of: "2026-11-28T08:06:00Z"
    };

    const answersPayload: ProductionAccessAnswersResponse = {
      ok: true,
      campaign_id: "camp_tako",
      app_package: "com.takolingo.app",
      app_name: "Tako JLPT",
      plan_tier: "standard",
      generated_at: "2026-11-28T08:06:00Z",
      human_testers_summary: {
        opted_in_count: 15,
        active_verified_count: 15,
        completed_14d_count: 0,
        target_testers: 15,
        service_window_status: "active",
        elapsed_service_days: 8,
        target_service_days: 14
      },
      p780_hardware_summary: {
        total_jobs: 4,
        verified_runs: 4,
        passed_runs: 4,
        failed_runs: 0,
        total_measured_crashes: 0,
        total_measured_anrs: 0,
        avg_ram_pss_mb: 98,
        avg_jank_pct: 1.1,
        avg_cold_start_ms: 410,
        observed_device_models: ["ARM64"]
      },
      releases_count: 1,
      feedback_count: 0,
      resolved_feedback_count: 0,
      missing_evidence_warnings: [],
      answers: {
        recruitment_and_tester_profile: "Recruited 15 real Android testers via Google Group.",
        engagement_and_testing_methodology: "Daily interactive smoke and JLPT drills.",
        feedback_collected_and_iterations_shipped: "Refined furigana layout in v1.5.0.",
        production_readiness_and_hardware_stability: "0 crashes measured on physical ARM64 device."
      },
      sections: [
        {
          key: "recruitment_and_tester_profile",
          question_title: "1. How did you recruit testers?",
          answer_text: "Recruited 15 real Android testers via Google Group.",
          word_count: 8,
          char_count: 50,
          facts_used: {}
        },
        {
          key: "engagement_and_testing_methodology",
          question_title: "2. How did testers engage?",
          answer_text: "Daily interactive smoke and JLPT drills.",
          word_count: 6,
          char_count: 40,
          facts_used: {}
        },
        {
          key: "feedback_collected_and_iterations_shipped",
          question_title: "3. What changes did you make?",
          answer_text: "Refined furigana layout in v1.5.0.",
          word_count: 5,
          char_count: 34,
          facts_used: {}
        }
      ]
    };

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes("/api/app/boot")) return jsonResponse(makeBootV17());
      if (url.includes("/live-status")) return jsonResponse(livePayload);
      if (url.includes("/readiness")) return jsonResponse(readinessPayload);
      if (url.includes("/artifacts")) return jsonResponse({ ok: true, campaign_id: "camp_tako", app_package: "com.takolingo.app", total: 0, screenshots_count: 0, artifacts: [] });
      if (url.includes("/feedback")) return jsonResponse({ ok: true, campaign_id: "camp_tako", items: [] });
      if (url.includes("/production-answers")) return jsonResponse(answersPayload);
      if (url.includes("/retest")) return jsonResponse({ ok: true, items: [] });
      if (url.includes("/tester-brief")) return jsonResponse({ ok: true, tester_brief: null });
      return jsonResponse({ ok: false }, 404);
    });
    vi.spyOn(consoleApi, "getCampaignDetail").mockResolvedValue(detailPayload);

    const view = renderV17Console(["/app/campaigns/camp_tako"]);

    await screen.findByRole("heading", { level: 1, name: "Tako JLPT" });

    // 1. LiveTestingTracker Slot Inspector responds to clicks cleanly
    const slotOneBtn = await screen.findByRole("button", { name: /Account #1 — Completed/i });
    await user.click(slotOneBtn);
    expect(slotOneBtn).toHaveAttribute("aria-pressed", "true");
    const inspector = screen.getByRole("region", { name: /Selected slot details/i });
    expect(within(inspector).getByText("42.0s")).toBeInTheDocument();
    expect(within(inspector).getByText("Evidence Verified")).toBeInTheDocument();

    // 2. PlayReadinessCard SVG Ring Gauge (88/100) + Clickable Signal navigating to Play Setup
    expect(screen.getByLabelText(/Google Play Readiness Score: 88 out of 100/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Build Iterations/i }));
    await waitFor(() => {
      expect(screen.getByRole("tab", { name: "Play Setup" })).toHaveAttribute("aria-selected", "true");
    });

    // 3. Testers & QA tab: Cohort filter + Hardware Vitals Strip
    await user.click(screen.getByRole("tab", { name: "Testers & QA" }));
    const vitals = await screen.findByRole("region", { name: /Automated hardware vitals summary/i });
    expect(within(vitals).getByText("98 MB")).toBeInTheDocument();

    const cohortFilters = screen.getByRole("group", { name: /Filter human testers/i });
    await user.click(within(cohortFilters).getByRole("button", { name: "Left" }));
    expect(screen.getByText("Tester Left")).toBeInTheDocument();
    expect(screen.queryByText("Tester Kenji")).not.toBeInTheDocument();

    // 4. Production Kit: Copy all answers + Reset edits + Pre-Submission Gate Checklist
    await user.click(screen.getByRole("tab", { name: "Production Kit" }));
    await screen.findByRole("heading", { name: /Google Play Answer Co-Pilot/i });

    const copyAllBtn = await screen.findByRole("button", { name: /Copy all answers/i });
    await user.click(copyAllBtn);
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith(expect.stringContaining("Recruited 15 real Android testers"));
    });

    const firstArea = (await screen.findByLabelText(/1\. How did you recruit testers\?/i)) as HTMLTextAreaElement;
    await user.type(firstArea, " Extra custom edit.");
    expect(firstArea.value).toContain("Extra custom edit.");
    await user.click(screen.getByRole("button", { name: /Reset edits/i }));
    expect(firstArea.value).not.toContain("Extra custom edit.");

    const gateList = screen.getByRole("list", { name: /Google Play pre-submission checklist/i });
    const checkboxes = within(gateList).getAllByRole("checkbox");
    await user.click(checkboxes[0]!);
    expect(screen.getByText("1 / 5 checked")).toBeInTheDocument();

    await runAxe(view.container);
    view.unmount();
  });
});
