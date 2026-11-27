import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axe from "axe-core";
import { MemoryRouter, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ConsoleApp } from "../console/ConsoleApp";
import { ApkPolicyAuditCard } from "../console/components/ApkPolicyAuditCard";
import { PlayReadinessCard } from "../console/components/PlayReadinessCard";
import { consoleApi } from "../console/lib/api";
import { evaluateApkPlayPolicyAudit, parseApkBytesLocally } from "../console/lib/apkParser";
import { clearBootPromise } from "../console/lib/boot";
import {
  ConsoleApiError,
  type BundleCatalogItem,
  type CampaignDetailResponse,
  type CampaignLiveStatusResponse,
  type CampaignReadinessResponse,
  type CampaignShareLinkItem,
  type CampaignShareLinksResponse,
  type ConsoleBootResponse,
  type CustomerOverviewResponse,
  type CustomerPlansResponse,
  type IdeBundleResponse,
  type LiveAccountSlot,
  type OrderSummary,
  type OverviewAppSummary,
  type OwnedBundleItem,
  type PlanQuote,
  type ProductionAccessAnswersResponse,
  type PublicProofResponse,
  type PurchaseIntent,
  type ReadyPlanCredit,
  type ReferralsAndWalletResponse,
  type SupportTicket,
  type UserProfile as ConsoleUserProfile
} from "../console/lib/types";
import { AppRouter } from "../app/router";
import { AuthProvider } from "../hooks/useAuth";
import { apiClient } from "../api/client";
import type { UserProfile as SiteUserProfile } from "../api/types";

const DEV_USER: ConsoleUserProfile = {
  id: "usr_dev_01",
  email: "indie-dev@example.test",
  name: "Indie Builder",
  role: "customer",
  email_verified: 1,
  auth_provider: "email",
  has_password: true,
  identities: [
    {
      id: "id_email_1",
      provider: "email",
      provider_email: "indie-dev@example.test",
      email_verified: true,
      created_at: "2026-10-01T00:00:00Z"
    }
  ]
};

const SITE_DEV_USER: SiteUserProfile = {
  id: "usr_dev_01",
  email: "indie-dev@example.test",
  name: "Indie Builder",
  role: "customer",
  email_verified: 1,
  auth_provider: "email",
  has_password: true
};

const SERVER_GOOGLE_GROUP = "testers-cohort-2026@googlegroups.com";

function makePlans(): CustomerPlansResponse {
  const quotes: PlanQuote[] = [
    {
      quote_id: "qt_basic",
      tier: "basic",
      name: "Basic",
      amount_cents: 600,
      price_usd: 6,
      currency: "USD",
      quantity: 1,
      target_testers: 12,
      service_days: 14,
      buffer_days: 0,
      snapshot_version: "v1",
      expires_at: "2026-12-31T00:00:00Z",
      terms_version: "2026-01",
      available: true,
      availability_mode: "available",
      capacity_status: "managed_recruitment_open",
      block_reason: null,
      customer_disclosure: "12+ real human testers for 14 days."
    },
    {
      quote_id: "qt_standard",
      tier: "standard",
      name: "Standard",
      amount_cents: 1200,
      price_usd: 12,
      currency: "USD",
      quantity: 1,
      target_testers: 15,
      service_days: 14,
      buffer_days: 2,
      snapshot_version: "v1",
      expires_at: "2026-12-31T00:00:00Z",
      terms_version: "2026-01",
      available: true,
      availability_mode: "available",
      capacity_status: "managed_recruitment_open",
      block_reason: null,
      customer_disclosure: "15+ real human testers with 2 buffer days."
    },
    {
      quote_id: "qt_premium",
      tier: "premium",
      name: "Premium",
      amount_cents: 2000,
      price_usd: 20,
      currency: "USD",
      quantity: 1,
      target_testers: 20,
      service_days: 21,
      buffer_days: 3,
      snapshot_version: "v1",
      expires_at: "2026-12-31T00:00:00Z",
      terms_version: "2026-01",
      available: true,
      availability_mode: "available",
      capacity_status: "managed_recruitment_open",
      block_reason: null,
      customer_disclosure: "20+ real human testers for 21 days."
    }
  ];

  return {
    ok: true,
    plans: quotes,
    availability_mode: "available",
    sales_enabled: true,
    purchase_first_enabled: true,
    capacity_policy_approved: true,
    environment: "live",
    terms_version: "2026-01",
    catalog_version: "1",
    as_of: "2026-11-26T12:00:00Z"
  };
}

function makeReadyPlan(overrides: Partial<ReadyPlanCredit> = {}): ReadyPlanCredit {
  return {
    id: "ent_ready_01",
    order_id: "ord_paid_01",
    source_type: "dodo_paid",
    plan_snapshot: {
      id: "snap_std",
      tier: "standard",
      name: "Standard",
      amount_cents: 1200,
      currency: "USD",
      target_testers: 15,
      service_days: 14,
      buffer_days: 2,
      terms_version: "2026-01"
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
    granted_at: "2026-11-26T10:00:00Z",
    updated_at: "2026-11-26T10:00:00Z",
    ...overrides
  };
}

function makeOrder(overrides: Partial<OrderSummary> = {}): OrderSummary {
  return {
    id: "ord_pending_01",
    source: "purchase_first",
    flow: "purchase_first_v1",
    environment: "live",
    purchase_intent_id: "pi_01",
    plan_snapshot: {
      id: "snap_std",
      tier: "standard",
      name: "Standard",
      amount_cents: 1200,
      currency: "USD",
      target_testers: 15,
      service_days: 14,
      buffer_days: 2,
      terms_version: "2026-01"
    },
    amount_cents: 1200,
    discount_cents: 0,
    currency: "USD",
    payment_state: "pending",
    fulfillment_state: "pending",
    refund_state: "none",
    entitlement_id: null,
    entitlement_state: null,
    app: null,
    campaign_id: null,
    checkout_url: "https://checkout.dodopayments.com/sess_demo_1",
    display_state: "checkout_pending",
    display_label: "Payment Pending",
    allowed_actions: ["cancel"],
    support_ref: "ORD-DEMO-01",
    review_reason: null,
    created_at: "2026-11-26T11:00:00Z",
    verified_at: null,
    ...overrides
  };
}

function makeOverviewApp(idx: number, overrides: Partial<OverviewAppSummary> = {}): OverviewAppSummary {
  return {
    id: `app_0${idx}`,
    campaign_id: `camp_0${idx}`,
    name: `Focus Timer ${idx}`,
    package_id: `com.indie.focustimer${idx}`,
    plan_snapshot: {
      tier: "standard",
      name: "Standard",
      service_days: 14,
      buffer_days: 2,
      target_testers: 15
    },
    service_state: "active_testing",
    payment_state: "paid_verified",
    setup_state: "ready_for_recruitment",
    delivery_state: "active",
    service_clock: {
      elapsed_days: 7,
      target_days: 14,
      started_at: "2026-11-19T00:00:00Z"
    },
    google_outcome: null,
    next_action: {
      code: "view",
      label: "Open workspace",
      href: `/app/campaigns/camp_0${idx}`
    },
    updated_at: "2026-11-26T12:00:00Z",
    ...overrides
  };
}

function makeOverview(overrides: Partial<CustomerOverviewResponse> = {}): CustomerOverviewResponse {
  return {
    ok: true,
    counts: { active_apps: 1, action_required: 0, available_plans: 0 },
    primary_action: {
      key: "none",
      priority: 1,
      kind: "info",
      entity_id: null,
      title: "All good",
      description: "Tracking progress",
      action: { label: "Open", href: "/app" }
    },
    actionable_items: [],
    available_entitlements: [],
    pending_orders: [],
    recent_apps: [makeOverviewApp(1)],
    total_apps: 1,
    as_of: "2026-11-26T12:00:00Z",
    ...overrides
  };
}

function makeBoot(overrides: Partial<ConsoleBootResponse> = {}): ConsoleBootResponse {
  return {
    ok: true,
    authenticated: true,
    user: DEV_USER,
    overview: makeOverview(),
    default_google_group: SERVER_GOOGLE_GROUP,
    plans: makePlans(),
    ...overrides
  };
}

function makeCampaignDetail(overrides: Partial<CampaignDetailResponse> = {}): CampaignDetailResponse {
  return {
    ok: true,
    campaign: {
      id: "camp_01",
      app_name: "Focus Timer 1",
      app_package: "com.indie.focustimer1",
      release_id: "rel_01",
      version_name: "1.4.0",
      version_code: 14,
      tier: "standard",
      service_days: 14,
      target_testers: 15,
      service_state: "active_testing",
      delivery_state: "active",
      status: "active",
      payment_state: "paid_verified",
      setup_state: "ready_for_recruitment",
      human_testing_state: "ongoing",
      play_optin_url: "https://play.google.com/apps/testing/com.indie.focustimer1",
      google_group: SERVER_GOOGLE_GROUP,
      next_action: { code: "view", label: "View app", href: "/app/campaigns/camp_01" },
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
      assigned_count: 16,
      confirmed_opt_in_count: 15,
      active_participation_count: 15,
      service_target_days: 14,
      observed_days: 9,
      google_reported_consecutive_days: null,
      google_status_source: null,
      as_of: "2026-11-26T12:00:00Z",
      evidence_count: 135,
      gaps: [],
      estimated_end_date: "2026-12-02",
      confidence: "observed",
      service_clock: {
        service_window_id: "sw_01",
        started_at: "2026-11-17T00:00:00Z",
        service_end_at: "2026-12-01T00:00:00Z",
        buffer_end_at: "2026-12-03T00:00:00Z",
        elapsed_days: 9,
        clock_note: "Active"
      }
    },
    qa_summary: {
      run_count: 3,
      passed_count: 3,
      failed_count: 0,
      inconclusive_count: 0,
      last_run_id: "qar_03",
      last_run_state: "passed",
      measured_ram_mb: 112,
      ram_status: "measured",
      measured_jank_pct: 1.2,
      jank_status: "measured",
      observed_crashes: 0,
      crash_status: "measured",
      observed_anrs: 0,
      anr_status: "measured",
      measurement_coverage: "full",
      observed_release_id: "rel_01",
      source: "automated_device_qa",
      as_of: "2026-11-26T12:00:00Z"
    },
    entitlement: {
      source_type: "dodo_paid",
      status: "bound",
      plan_tier: "standard",
      testers_target: 15,
      duration_days: 14,
      order_id: "ord_paid_01",
      reason: null
    },
    setup: {
      google_group: SERVER_GOOGLE_GROUP,
      play_optin_url: "https://play.google.com/apps/testing/com.indie.focustimer1",
      group_saved_attested: true,
      countries_saved_attested: true,
      target_countries: ["US", "JP"],
      preflight_http_status: 200,
      preflight_checked_at: "2026-11-17T00:00:00Z",
      preflight_note: "Reachable",
      admin_review_state: "accepted",
      admin_review_note: null
    },
    releases: [
      {
        id: "rel_01",
        campaign_id: "camp_01",
        app_package: "com.indie.focustimer1",
        version_name: "1.4.0",
        version_code: 14,
        source_origin: "customer_ui",
        created_at: "2026-11-17T00:00:00Z"
      }
    ],
    human_enrollments: [
      {
        id: "enr_1",
        campaign_id: "camp_01",
        participant_ref: "Tester Maya",
        enrollment_status: "opted_in_verified",
        consent_recorded_at: "2026-11-17T09:00:00Z",
        feedback_summary: "Smooth onboarding and clean timer presets",
        recorded_at: "2026-11-17T09:00:00Z"
      }
    ],
    qa_runs: [],
    feedback: [
      {
        id: "fb_01",
        campaign_id: "camp_01",
        release_id: "rel_01",
        version_label: "1.4.0",
        participant_alias: "Tester Maya",
        severity: "minor",
        category: "usability",
        body: "Timer reset button is close to pause on compact screens.",
        status: "open",
        customer_note: null,
        attachment_ref: null,
        observed_at: "2026-11-22T10:00:00Z",
        created_at: "2026-11-22T10:00:00Z"
      }
    ],
    evidence_rows: [
      {
        id: "ev_01",
        type: "human_checkin",
        observed_at: "2026-11-26T08:00:00Z",
        release_id: "rel_01",
        verification_state: "verified",
        subject_alias: "Tester Maya",
        summary: "Verified daily closed testing check-in"
      }
    ],
    day_calendar: Array.from({ length: 14 }, (_, idx) => ({
      day_index: idx + 1,
      date_utc: `2026-11-${String(17 + idx).padStart(2, "0")}`,
      state: idx < 9 ? "observed" : "pending",
      human_checkins_count: idx < 9 ? 15 : null,
      qa_runs_count: idx === 0 ? 1 : 0,
      source: idx < 9 ? "human_attested" : "pending"
    })),
    google_decisions: [],
    latest_google_decision: null,
    retest_requests: [],
    honest_report_draft: {
      observed_window: "9 of 14 days observed",
      releases_covered: ["1.4.0 (14)"],
      human_summary_line: "15 confirmed real human testers",
      qa_summary_line: "3 passed automated device checks",
      limitations: [],
      missing_evidence: [],
      disclaimer: "Verify against Google Play Console.",
      draft_answers: []
    },
    as_of: "2026-11-26T12:00:00Z",
    ...overrides
  };
}

function makeProductionAnswers(): ProductionAccessAnswersResponse {
  return {
    ok: true,
    campaign_id: "camp_01",
    app_package: "com.indie.focustimer1",
    app_name: "Focus Timer 1",
    plan_tier: "standard",
    generated_at: "2026-11-26T12:00:00Z",
    human_testers_summary: {
      opted_in_count: 15,
      active_verified_count: 15,
      completed_14d_count: 9,
      target_testers: 15,
      service_window_status: "active",
      elapsed_service_days: 9,
      target_service_days: 14
    },
    p780_hardware_summary: {
      total_jobs: 3,
      verified_runs: 3,
      passed_runs: 3,
      failed_runs: 0,
      total_measured_crashes: 0,
      total_measured_anrs: 0,
      avg_ram_pss_mb: 112,
      avg_jank_pct: 1.2,
      avg_cold_start_ms: 480,
      observed_device_models: ["Android 11 Device"]
    },
    releases_count: 1,
    feedback_count: 1,
    resolved_feedback_count: 1,
    missing_evidence_warnings: [],
    answers: {
      recruitment_and_tester_profile: "We recruited 15 consented Android testers via our closed Google Group.",
      engagement_and_testing_methodology: "Testers used core timer sessions daily across 14 days.",
      feedback_collected_and_iterations_shipped: "We increased button spacing on compact screens in v1.4.1.",
      production_readiness_and_hardware_stability: "Zero crashes or ANRs were observed across device smoke runs."
    },
    sections: [
      {
        key: "recruitment_and_tester_profile",
        question_title: "How did you recruit testers for your closed test?",
        answer_text: "We recruited 15 consented Android testers via our closed Google Group.",
        word_count: 11,
        char_count: 70,
        facts_used: {}
      },
      {
        key: "feedback_collected_and_iterations_shipped",
        question_title: "What feedback did you collect and what changes did you make?",
        answer_text: "We increased button spacing on compact screens in v1.4.1.",
        word_count: 10,
        char_count: 57,
        facts_used: {}
      }
    ]
  };
}

function makeLiveAccountSlots(total: number, completed: number, runningSlot?: number): LiveAccountSlot[] {
  return Array.from({ length: total }, (_, idx) => {
    const slot = idx + 1;
    const isCompleted = slot <= completed;
    const isRunning = !isCompleted && runningSlot === slot;
    return {
      slot,
      opaque_id: `acct_slot_${String(slot).padStart(2, "0")}`,
      label: `Account #${slot}`,
      status: isCompleted ? "completed" : isRunning ? "running" : "queued",
      verified: isCompleted,
      anonymous_smoke: false,
      started_at: isCompleted || isRunning ? "2026-11-26T12:00:00Z" : null,
      completed_at: isCompleted ? "2026-11-26T12:00:15Z" : null,
      duration_ms: isCompleted ? 15500 : null
    };
  });
}

function makeLiveStatus(overrides: Partial<CampaignLiveStatusResponse> = {}): CampaignLiveStatusResponse {
  return {
    ok: true,
    campaign_id: "camp_01",
    app_name: "Focus Timer 1",
    app_package: "com.indie.focustimer1",
    as_of: "2026-11-26T12:05:00Z",
    pipeline_stage: "daily_monitoring",
    plan_rules: {
      tier: "basic",
      name: "Basic",
      target_testers: 12,
      service_days: 14,
      buffer_days: 0,
      total_window_days: 14,
      available_device_identities: 12,
      effective_account_cap: 12,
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
        { key: "plan", label: "Plan active", status: "done", detail: "Basic plan ready" },
        { key: "app", label: "App connected", status: "done", detail: "com.indie.focustimer1" },
        { key: "group", label: "Google Group added", status: "done", detail: "Saved in Play Console" },
        { key: "optin", label: "Opt-in URL verified", status: "done", detail: "Closed track reachable" },
        { key: "review", label: "Launch approved", status: "done", detail: "Testing active" }
      ]
    },
    live_job: {
      id: "job_live_01",
      status: "running",
      aggregate_outcome: null,
      operation_type: "closed_test_verify",
      login_recipe_mode: "google_signin",
      target_accounts: 12,
      plan_limit: 12,
      completed_accounts: 5,
      verified_accounts: 5,
      failed_accounts: 0,
      blocked_accounts: 0,
      anonymous_smoke: 0,
      progress_pct: 42,
      stopped_by_plan_limit: false,
      started_at: "2026-11-26T12:00:00Z",
      updated_at: "2026-11-26T12:04:30Z",
      completed_at: null,
      accounts: makeLiveAccountSlots(12, 5, 6)
    },
    health_summary: {
      total_runs: 5,
      total_screenshots: 0,
      crashes_detected: 0,
      anrs_detected: 0,
      latest_cold_start_ms: 480,
      latest_memory_mb: 112,
      device_online: true,
      device_last_heartbeat_at: "2026-11-26T12:04:58Z"
    },
    human_testing: {
      assigned_count: 12,
      opted_in_count: 12,
      target_testers: 12,
      elapsed_days: 9,
      target_days: 14,
      buffer_days: 0,
      clock_started: true
    },
    latest_screenshots: [],
    manual_run: {
      allowed: true,
      reason: null,
      cooldown_remaining_sec: 0
    },
    recommended_poll_ms: 3000,
    ...overrides
  };
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json", "X-Request-Id": "req_console_test" }
  });
}

function makeReadiness(overrides: Partial<CampaignReadinessResponse> = {}): CampaignReadinessResponse {
  return {
    ok: true,
    campaign_id: "camp_01",
    app_name: "Focus Timer 1",
    app_package: "com.indie.focustimer1",
    score: 84,
    band: "on_track",
    signals: [
      {
        key: "human_buffer",
        label: "Human Tester Buffer",
        score: 20,
        max_score: 20,
        status: "pass",
        detail: "15 active human testers (+3 above Google Play's 12-tester floor)."
      },
      {
        key: "streak_continuity",
        label: "14-Day Streak Continuity",
        score: 16,
        max_score: 20,
        status: "pass",
        detail: "9 consecutive days observed with zero drop below 12 testers."
      },
      {
        key: "build_iterations",
        label: "Build Iterations",
        score: 8,
        max_score: 15,
        status: "warning",
        detail: "1 build recorded so far. Ship a v2 update during closed testing to show iteration."
      },
      {
        key: "feedback_loop",
        label: "Tester Feedback Loop",
        score: 12,
        max_score: 15,
        status: "warning",
        detail: "1 open feedback item awaiting resolution note."
      },
      {
        key: "device_stability",
        label: "Device QA Stability",
        score: 13,
        max_score: 15,
        status: "pass",
        detail: "0 observed crashes and 0 ANRs across 3 real-device smoke checks."
      },
      {
        key: "setup_and_kit",
        label: "Play Setup & Kit",
        score: 15,
        max_score: 15,
        status: "pass",
        detail: "Closed track opt-in link verified and Production Access answers ready."
      }
    ],
    streak_shield: {
      status: "protected",
      floor_testers: 12,
      target_testers: 15,
      active_testers: 15,
      opted_in_testers: 15,
      buffer_above_floor: 3,
      dropped_count: 2,
      auto_replaced_count: 2,
      unreplaced_dropouts: 0,
      standby_pool_available: 6,
      last_replacement_at: "2026-11-24T09:30:00Z"
    },
    iteration_coach: {
      releases_count: 1,
      recommended_min_releases: 2,
      latest_version_label: "v1.4.0 (14)",
      needs_iteration_update: true,
      advice: 'Push at least one v2 update addressing tester feedback during your 14-day window to prevent Google Play\'s "More testing required" rejection.'
    },
    next_actions: [
      {
        key: "ship_v2_update",
        priority: "high",
        title: "Upload an iterated v2 build",
        detail: "Shipping a follow-up build based on tester feedback strengthens your Production Access application.",
        target_tab: "setup"
      },
      {
        key: "resolve_feedback",
        priority: "medium",
        title: "Resolve open tester feedback",
        detail: "Document what changed in response to tester notes.",
        target_tab: "qa"
      }
    ],
    provenance: {
      source: "gootester_readiness_v15",
      automated_runs_count_as_human_testers: false,
      production_approval_guaranteed: false,
      truthfulness_invariant: "Final Production Access approval is always Google Play's independent decision."
    },
    as_of: "2026-11-26T12:05:00Z",
    ...overrides
  };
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
    lv.setUint16(8, 0, true); // stored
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

  const total = cdStart + cdSize + eocd.length;
  const out = new Uint8Array(new ArrayBuffer(total));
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

function mockBootFetch(
  bootPayload: ConsoleBootResponse,
  opts?: {
    liveStatus?: CampaignLiveStatusResponse | (() => CampaignLiveStatusResponse);
    readiness?: CampaignReadinessResponse | null | (() => CampaignReadinessResponse | null);
    onQaRun?: (campaignId: string) => unknown;
  }
) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method || (typeof input !== "string" && !(input instanceof URL) ? input.method : "GET") || "GET").toUpperCase();
    if (url.includes("/api/app/boot")) {
      return jsonResponse(bootPayload, 200);
    }
    const liveMatch = url.match(/\/api\/app\/campaigns\/([^/]+)\/live-status/);
    if (liveMatch && method === "GET") {
      const payload =
        typeof opts?.liveStatus === "function"
          ? opts.liveStatus()
          : opts?.liveStatus ?? makeLiveStatus({ campaign_id: decodeURIComponent(liveMatch[1]!) });
      return jsonResponse(payload, 200);
    }
    const readinessMatch = url.match(/\/api\/app\/campaigns\/([^/]+)\/readiness/);
    if (readinessMatch && method === "GET") {
      if (opts?.readiness === undefined) {
        return jsonResponse({ ok: false, error: { code: "NOT_FOUND", message: "Not available" } }, 404);
      }
      const payload = typeof opts.readiness === "function" ? opts.readiness() : opts.readiness;
      if (!payload) {
        return jsonResponse({ ok: false, error: { code: "NOT_FOUND", message: "Not available" } }, 404);
      }
      return jsonResponse(payload, 200);
    }
    const qaRunMatch = url.match(/\/api\/app\/campaigns\/([^/]+)\/qa-run/);
    if (qaRunMatch && method === "POST") {
      const cid = decodeURIComponent(qaRunMatch[1]!);
      const custom = opts?.onQaRun ? opts.onQaRun(cid) : null;
      return jsonResponse(
        custom ?? { ok: true, job: { id: "job_manual_01", status: "queued" }, selected_accounts_count: 12 },
        200
      );
    }
    if (/\/api\/app\/artifacts\/[^/]+\/raw/.test(url) && method === "GET") {
      return new Response(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), {
        status: 200,
        headers: { "Content-Type": "image/png" }
      });
    }
    if (
      (/\/api\/app\/campaigns\/[^/]+\/share-link/.test(url) ||
        url.includes("/api/app/referrals") ||
        url.includes("/api/app/bundles") ||
        /\/api\/app\/campaigns\/[^/]+\/ide-bundle/.test(url)) &&
      method === "GET"
    ) {
      return jsonResponse({ ok: false, error: { code: "NOT_FOUND", message: "Not mocked" } }, 404);
    }
    return jsonResponse({ ok: false, error: { code: "UNMOCKED", message: `Unmocked fetch: ${url}` } }, 500);
  });
}

const LocationProbe: React.FC = () => {
  const loc = useLocation();
  return <div data-testid="location-probe">{`${loc.pathname}${loc.search}`}</div>;
};

function renderConsole(initialEntries: string[]) {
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

function renderSiteRouter(initialEntries: string[]) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } }
  });
  return render(
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <MemoryRouter initialEntries={initialEntries}>
          <LocationProbe />
          <AppRouter />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

async function runAxeCheck(container: HTMLElement) {
  const results = await axe.run(container, {
    rules: {
      "color-contrast": { enabled: false }
    }
  });
  expect(results.violations).toEqual([]);
}

describe("Standalone Developer Console E2E UX, Auth & WCAG 2.2 AA", () => {
  const originalLocation = window.location;
  let assignMock: ReturnType<typeof vi.fn>;
  let replaceMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    clearBootPromise();
    assignMock = vi.fn();
    replaceMock = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: {
        ...originalLocation,
        origin: "https://console.gootester.com",
        href: "https://console.gootester.com/app",
        hostname: "console.gootester.com",
        assign: assignMock,
        replace: replaceMock
      }
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    clearBootPromise();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: originalLocation
    });
  });

  it("1. HomePage (/app): hydrates directly from GET /api/app/boot, renders ready-plan banner, dismissible pending checkout, progress bars, search filter, and calm empty state", async () => {
    const user = userEvent.setup();
    const fourApps = [
      makeOverviewApp(1, { name: "Focus Timer", package_id: "com.indie.focustimer" }),
      makeOverviewApp(2, { name: "Budget Buddy", package_id: "com.indie.budget" }),
      makeOverviewApp(3, { name: "Habit Leaf", package_id: "com.indie.habitleaf" }),
      makeOverviewApp(4, { name: "Note Spark", package_id: "com.indie.notespark" })
    ];
    const overviewWithBanners = makeOverview({
      available_entitlements: [makeReadyPlan()],
      pending_orders: [makeOrder({ id: "ord_unpaid_77" })],
      recent_apps: fourApps,
      total_apps: 4
    });

    const fetchSpy = mockBootFetch(makeBoot({ overview: overviewWithBanners }));
    const overviewSpy = vi.spyOn(consoleApi, "getOverview").mockResolvedValue(
      makeOverview({
        available_entitlements: [makeReadyPlan()],
        pending_orders: [],
        recent_apps: fourApps,
        total_apps: 4
      })
    );
    const cancelSpy = vi.spyOn(consoleApi, "cancelPurchase").mockResolvedValue({
      ok: true,
      order_id: "ord_unpaid_77",
      status: "canceled"
    });

    const { container, unmount } = renderConsole(["/app"]);

    await screen.findByText(/You have 1 ready plan — Connect your app now/i);
    expect(screen.getByRole("link", { name: /Connect app/i })).toHaveAttribute("href", "/app/setup/ent_ready_01");
    expect(screen.getByText(/Unfinished checkout — Standard plan/i)).toBeInTheDocument();
    expect(screen.getAllByRole("progressbar").length).toBeGreaterThanOrEqual(4);

    // Boot hydrated overview directly without needing an initial /api/app/overview waterfall
    expect(fetchSpy).toHaveBeenCalledWith("/api/app/boot", expect.any(Object));
    expect(overviewSpy).not.toHaveBeenCalled();

    // Dismiss pending checkout calls POST /api/app/purchases/:id/cancel
    await user.click(screen.getByRole("button", { name: /^Dismiss$/i }));
    await waitFor(() => {
      expect(cancelSpy).toHaveBeenCalledWith("ord_unpaid_77");
    });

    // Search filter (appears when >= 4 apps)
    const searchInput = screen.getByPlaceholderText(/Filter by app name or package ID/i);
    await user.type(searchInput, "Budget");
    expect(screen.getByText("Budget Buddy")).toBeInTheDocument();
    expect(screen.queryByText("Focus Timer")).not.toBeInTheDocument();

    await user.clear(searchInput);
    await user.type(searchInput, "NoSuchAppXYZ");
    expect(screen.getByText(/No matching apps/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Clear filter/i }));
    expect(screen.getByText("Focus Timer")).toBeInTheDocument();

    // WCAG 2.2 AA axe check on HomePage
    await runAxeCheck(container);
    unmount();

    // Empty state when 0 apps & 0 ready plans
    clearBootPromise();
    mockBootFetch(makeBoot({ overview: makeOverview({ recent_apps: [], total_apps: 0 }) }));
    renderConsole(["/app"]);
    await screen.findByText(/Ready to test your Android app\?/i);
    expect(screen.getByRole("link", { name: /Test Your First App/i })).toHaveAttribute("href", "/app/start");
  });

  it("2. CheckoutPage (/app/start): plan selection, unused plan warning, inline visible promo preview + 100% redeem auto-navigating to /app/setup/:entitlementId, paid checkout flow, and WCAG axe check", async () => {
    const user = userEvent.setup();
    mockBootFetch(
      makeBoot({
        overview: makeOverview({
          available_entitlements: [makeReadyPlan({ id: "ent_existing_99" })]
        })
      })
    );

    const mockIntent: PurchaseIntent = {
      id: "pi_std_01",
      status: "open",
      order_id: null,
      revision: 1,
      expires_at: "2026-12-01T00:00:00Z",
      stale: false,
      quote: makePlans().plans[1]!,
      allowed_actions: ["checkout", "promo"]
    };
    const intentSpy = vi.spyOn(consoleApi, "createPurchaseIntent").mockResolvedValue({ ok: true, intent: mockIntent });
    const previewSpy = vi.spyOn(consoleApi, "previewPromo").mockResolvedValue({
      ok: true,
      valid: true,
      intent_id: "pi_std_01",
      promo_code_id: "pc_100",
      code_hint: "LAUNCH100",
      plan_tier: "standard",
      currency: "USD",
      original_amount_cents: 1200,
      discount_pct: 100,
      discount_cents: 1200,
      final_amount_cents: 0,
      grants_instant_entitlement: true,
      terms_version: "2026-01",
      remaining_redemptions: 5,
      expires_at: null
    });
    const redeemSpy = vi.spyOn(consoleApi, "redeemPromo").mockResolvedValue({
      ok: true,
      order_id: "ord_promo_100",
      entitlement_id: "ent_promo_100",
      code_hint: "LAUNCH100",
      order: null,
      entitlement: makeReadyPlan({ id: "ent_promo_100", source_type: "promo_100" }),
      next_url: "/app/setup/ent_promo_100"
    });
    vi.spyOn(consoleApi, "getReadyPlanDetail").mockResolvedValue({
      ok: true,
      entitlement: makeReadyPlan({ id: "ent_promo_100", source_type: "promo_100" }),
      order: null,
      eligible_apps: [],
      eligible_drafts: [],
      binding_policy_notice: "One plan per app.",
      as_of: "2026-11-26T12:00:00Z"
    });

    const { container, unmount } = renderConsole(["/app/start"]);

    await screen.findByText(/Choose your testing plan/i);
    // Unused plan warning visible
    expect(screen.getByText(/You already have an unused plan ready/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Connect it to an app now/i })).toHaveAttribute(
      "href",
      "/app/setup/ent_existing_99"
    );

    // WCAG axe check on CheckoutPage
    await runAxeCheck(container);

    // Inline promo input directly visible (no hidden toggle!)
    const promoInput = screen.getByLabelText(/Promo or voucher code/i);
    await user.type(promoInput, "LAUNCH100");
    await user.click(screen.getByRole("button", { name: /^Apply$/i }));

    await screen.findByText(/Code LAUNCH100 applied \(100% off\)/i);
    expect(intentSpy).toHaveBeenCalled();
    expect(previewSpy).toHaveBeenCalledWith({ intent_id: "pi_std_01", code: "LAUNCH100" });

    // Accept terms & redeem 100% promo -> auto-navigates to /app/setup/ent_promo_100
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: /Activate free with promo/i }));

    await waitFor(() => {
      expect(redeemSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          intent_id: "pi_std_01",
          code: "LAUNCH100",
          accepted_terms: true
        }),
        expect.any(String)
      );
      expect(screen.getByTestId("location-probe")).toHaveTextContent("/app/setup/ent_promo_100");
    });
    unmount();

    // Paid checkout flow (Premium plan -> Dodo hosted checkout URL)
    clearBootPromise();
    mockBootFetch(makeBoot({ overview: makeOverview({ available_entitlements: [] }) }));
    vi.spyOn(consoleApi, "createPurchaseIntent").mockResolvedValue({
      ok: true,
      intent: { ...mockIntent, id: "pi_prem_02", quote: makePlans().plans[2]! }
    });
    const checkoutSpy = vi.spyOn(consoleApi, "createCheckout").mockResolvedValue({
      ok: true,
      order_id: "ord_dodo_99",
      order: makeOrder({ id: "ord_dodo_99" }),
      checkout_url: "https://checkout.dodopayments.com/sess_live_99",
      session_id: "sess_live_99",
      lifecycle_state: "checkout_pending"
    });

    renderConsole(["/app/start"]);
    await screen.findByText(/Choose your testing plan/i);
    await user.click(screen.getByRole("radio", { name: /Premium/i }));
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: /Pay securely — \$20/i }));

    await waitFor(() => {
      expect(checkoutSpy).toHaveBeenCalled();
      expect(assignMock).toHaveBeenCalledWith("https://checkout.dodopayments.com/sess_live_99");
    });
  });

  it("3. PaymentReturnPage (/app/checkout/return): handles paid order auto-advance, session_id verify, 404 wrong-account 1-click switch, bare URL recovery, and unpaid pending cancel", async () => {
    const user = userEvent.setup();

    // (a) order_id paid -> auto-advances to /app/setup/:entitlementId
    mockBootFetch(makeBoot());
    vi.spyOn(consoleApi, "verifyPurchase").mockResolvedValueOnce({
      ok: true,
      verified: true,
      payment_verified: true,
      grant_ready: true,
      fulfillment_state: "granted",
      order: makeOrder({
        id: "ord_paid_11",
        payment_state: "paid_verified",
        display_state: "ready_to_connect",
        entitlement_id: "ent_paid_11"
      }),
      entitlement: makeReadyPlan({ id: "ent_paid_11" }),
      next_action: { kind: "setup", label: "Setup", href: "/app/setup/ent_paid_11", enabled: true }
    });
    vi.spyOn(consoleApi, "getReadyPlanDetail").mockResolvedValue({
      ok: true,
      entitlement: makeReadyPlan({ id: "ent_paid_11" }),
      order: null,
      eligible_apps: [],
      eligible_drafts: [],
      binding_policy_notice: "One plan per app.",
      as_of: "2026-11-26T12:00:00Z"
    });
    const r1 = renderConsole(["/app/checkout/return?order_id=ord_paid_11"]);
    await waitFor(() => {
      expect(screen.getByTestId("location-probe")).toHaveTextContent("/app/setup/ent_paid_11");
    });
    r1.unmount();

    // (b) session_id / payment_id -> calls POST /api/app/checkout/verify
    clearBootPromise();
    mockBootFetch(makeBoot());
    const dodoVerifySpy = vi.spyOn(consoleApi, "verifyDodoCheckout").mockResolvedValueOnce({
      ok: true,
      order_id: "ord_sess_22",
      status: "paid",
      lifecycle_state: "paid_verified",
      entitlement_id: "ent_sess_22"
    });
    const r2 = renderConsole(["/app/checkout/return?session_id=sess_22&payment_id=pay_22"]);
    await waitFor(() => {
      expect(dodoVerifySpy).toHaveBeenCalledWith({ session_id: "sess_22", payment_id: "pay_22" });
      expect(screen.getByTestId("location-probe")).toHaveTextContent("/app/setup/ent_sess_22");
    });
    r2.unmount();

    // (c) 404 wrong-account -> displays signed-in email + 1-click Switch account
    clearBootPromise();
    mockBootFetch(makeBoot());
    vi.spyOn(consoleApi, "verifyPurchase").mockRejectedValueOnce(
      new ConsoleApiError({
        status: 404,
        code: "ORDER_NOT_FOUND",
        message: "Order not found for this account.",
        requestId: "req_404_wrong"
      })
    );
    const logoutSpy = vi.spyOn(consoleApi, "logout").mockResolvedValue({ ok: true });

    const r3 = renderConsole(["/app/checkout/return?order_id=ord_other_acct"]);
    await screen.findByText(/This order belongs to a different account/i);
    expect(screen.getByText("indie-dev@example.test")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Switch account/i }));
    await waitFor(() => {
      expect(logoutSpy).toHaveBeenCalled();
      expect(assignMock).toHaveBeenCalledWith(
        `/login?switch=1&next=${encodeURIComponent("/app/checkout/return?order_id=ord_other_acct")}`
      );
    });
    r3.unmount();

    // (d) bare /app/checkout/return -> clean recovery UI (never blank!)
    clearBootPromise();
    mockBootFetch(makeBoot());
    const r4 = renderConsole(["/app/checkout/return"]);
    await screen.findByText(/No payment reference found/i);
    expect(screen.getByRole("link", { name: /View Billing/i })).toHaveAttribute("href", "/app/billing");
    expect(screen.getByRole("link", { name: /Back to My Apps/i })).toHaveAttribute("href", "/app");
    r4.unmount();

    // (e) unpaid pending -> Cancel unpaid order calls POST /api/app/purchases/:id/cancel
    clearBootPromise();
    mockBootFetch(makeBoot());
    vi.spyOn(consoleApi, "verifyPurchase").mockResolvedValueOnce({
      ok: true,
      verified: false,
      payment_verified: false,
      grant_ready: false,
      fulfillment_state: "pending",
      order: makeOrder({ id: "ord_pend_55", payment_state: "pending", display_state: "pending" }),
      entitlement: null,
      next_action: { kind: "wait", label: "Waiting", href: "/app", enabled: false }
    });
    const cancelSpy = vi.spyOn(consoleApi, "cancelPurchase").mockResolvedValue({
      ok: true,
      order_id: "ord_pend_55",
      status: "canceled"
    });
    const r5 = renderConsole(["/app/checkout/return?order_id=ord_pend_55"]);
    await screen.findByText(/Confirming your payment/i);
    await user.click(screen.getByRole("button", { name: /Cancel unpaid order/i }));
    await waitFor(() => {
      expect(cancelSpy).toHaveBeenCalledWith("ord_pend_55");
    });
    await screen.findByText(/Checkout was not completed/i);
    r5.unmount();
  });

  it("4. SetupPage (/app/setup/:id): displays dynamic default_google_group, rejects /apps/internaltest/, preserves Service Account JSON on error & closes modal on Escape, atomically binds + preflights + launches -> redirects to /app/campaigns/:id, and passes axe", async () => {
    const user = userEvent.setup();
    mockBootFetch(makeBoot({ default_google_group: SERVER_GOOGLE_GROUP }));
    vi.spyOn(consoleApi, "getReadyPlanDetail").mockResolvedValue({
      ok: true,
      entitlement: makeReadyPlan({ id: "ent_setup_01" }),
      order: null,
      eligible_apps: [],
      eligible_drafts: [],
      binding_policy_notice: "One plan per app.",
      as_of: "2026-11-26T12:00:00Z"
    });
    const bindSpy = vi.spyOn(consoleApi, "bindPlanToApp").mockResolvedValue({
      ok: true,
      campaign_id: "camp_launched_01",
      application_id: "app_launched_01",
      app_name: "Calm Notes",
      app_package: "com.indie.calmnotes",
      delivery_state: "setup_incomplete",
      capacity_shortfall: false,
      setup_route: "/app/setup/campaign/camp_launched_01"
    });
    const preflightSpy = vi.spyOn(consoleApi, "runPreflight").mockResolvedValue({
      ok: true,
      play_store_http_status: 200,
      public_reachability: "reachable",
      readiness_status: "ready",
      package_matches: true
    });
    const launchSpy = vi.spyOn(consoleApi, "launchCampaign").mockResolvedValue({
      ok: true,
      campaign_id: "camp_launched_01",
      status: "recruiting"
    });
    const syncSpy = vi.spyOn(consoleApi, "playAutoSync").mockRejectedValueOnce(
      new ConsoleApiError({
        status: 403,
        code: "PLAY_PERMISSION_DENIED",
        message: "Grant Release Manager permission to this service account.",
        requestId: "req_sync_403"
      })
    );
    vi.spyOn(consoleApi, "getCampaignDetail").mockResolvedValue(
      makeCampaignDetail({
        campaign: {
          ...makeCampaignDetail().campaign,
          id: "camp_launched_01",
          app_name: "Calm Notes",
          app_package: "com.indie.calmnotes"
        }
      })
    );

    const { container } = renderConsole(["/app/setup/ent_setup_01"]);

    await screen.findByText(/Connect your app & Play Console track/i);
    // Dynamic server default_google_group rendered once ready plan query finishes
    expect(await screen.findByText(SERVER_GOOGLE_GROUP)).toBeInTheDocument();

    // WCAG axe check on SetupPage
    await runAxeCheck(container);

    // Fill Section 1
    await user.type(screen.getByLabelText(/^App name$/i), "Calm Notes");
    await user.type(screen.getByLabelText(/Android package ID/i), "com.indie.calmnotes");

    // Collapsed optional Tester Brief exists
    expect(screen.getByText(/Optional: Release notes & login instructions for testers/i)).toBeInTheDocument();

    // Test Auto-Sync modal: preserves pasted JSON on error & closes on Escape
    await user.click(screen.getByText(/Optional: Automatic Play Console Sync/i));
    await user.click(screen.getByRole("button", { name: /Open Automatic Play Sync/i }));
    const syncDialog = await screen.findByRole("dialog", { name: /Automatic Play Console Sync/i });
    const jsonArea = within(syncDialog).getByLabelText(/Google Play Service Account JSON/i) as HTMLTextAreaElement;
    const mockJson = '{"type":"service_account","client_email":"play-bot@example.test"}';
    await user.click(jsonArea);
    await user.paste(mockJson);
    await user.click(within(syncDialog).getByRole("button", { name: /Sync & Start Testing/i }));

    await within(syncDialog).findByText(/Grant Release Manager permission/i);
    expect(syncSpy).toHaveBeenCalled();
    // Preserved JSON on error!
    expect(jsonArea.value).toBe(mockJson);

    // Closes cleanly on Escape
    await user.keyboard("{Escape}");
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: /Automatic Play Console Sync/i })).not.toBeInTheDocument();
    });

    // Rejects /apps/internaltest/ URL with explicit guidance
    const urlInput = screen.getByLabelText(/Step B — Paste your Closed Testing opt-in URL/i);
    await user.clear(urlInput);
    await user.type(urlInput, "https://play.google.com/apps/internaltest/4701234567");
    const confirmCheckbox = screen.getByRole("checkbox") as HTMLInputElement;
    if (!confirmCheckbox.checked) {
      await user.click(confirmCheckbox);
    }
    await user.click(screen.getByRole("button", { name: /Submit & Start 14-Day Testing/i }));
    await screen.findByText(/Internal Testing link/i);
    expect(launchSpy).not.toHaveBeenCalled();

    // Replace with valid Closed Testing URL -> preflight + launch -> redirects to /app/campaigns/camp_launched_01
    await user.clear(urlInput);
    await user.type(urlInput, "https://play.google.com/apps/testing/com.indie.calmnotes");
    await user.click(screen.getByRole("button", { name: /Submit & Start 14-Day Testing/i }));

    await waitFor(() => {
      expect(bindSpy).toHaveBeenCalledTimes(1); // bound during sync attempt, reused cleanly!
      expect(preflightSpy).toHaveBeenCalledWith({
        campaign_id: "camp_launched_01",
        play_optin_url: "https://play.google.com/apps/testing/com.indie.calmnotes"
      });
      expect(launchSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          campaign_id: "camp_launched_01",
          play_optin_url: "https://play.google.com/apps/testing/com.indie.calmnotes",
          group_saved_attested: true
        }),
        expect.any(String)
      );
      expect(screen.getByTestId("location-probe")).toHaveTextContent("/app/campaigns/camp_launched_01");
    });
  });

  it("5. CampaignPage (/app/campaigns/:id): exercises all 4 tabs (Overview + DayCalendar, Play Setup + hydrated Tester Brief + APK error/retry, Testers & QA human vs automated separation, Production Kit Answer Co-Pilot + export + Retest/Refund) and passes axe", async () => {
    const user = userEvent.setup();
    mockBootFetch(makeBoot());
    vi.spyOn(consoleApi, "getCampaignDetail").mockResolvedValue(makeCampaignDetail());
    vi.spyOn(consoleApi, "getTesterBrief").mockResolvedValue({
      ok: true,
      tester_brief: {
        app_pricing: "freemium_paywall",
        login_method: "email_password",
        demo_instructions: "Use sandbox-user@example.test / DemoPass123",
        release_notes_for_testers: "Test dark mode timer notifications."
      }
    });
    const uploadSpy = vi
      .spyOn(consoleApi, "uploadReleaseBinary")
      .mockRejectedValueOnce(
        new ConsoleApiError({
          status: 502,
          code: "UPLOAD_TRANSIENT",
          message: "Temporary upload error. Retry now.",
          requestId: "req_up_502"
        })
      )
      .mockResolvedValueOnce({
        ok: true,
        campaign_id: "camp_01",
        app_package: "com.indie.focustimer1",
        qa_triggered: true,
        release: { id: "rel_02", version_code: 15, version_name: "1.4.1", apk_size_bytes: 1024 }
      });
    vi.spyOn(consoleApi, "getFeedback").mockResolvedValue({
      ok: true,
      campaign_id: "camp_01",
      items: makeCampaignDetail().feedback
    });
    const fbUpdateSpy = vi.spyOn(consoleApi, "updateFeedback").mockResolvedValue({
      ok: true,
      feedback: { ...makeCampaignDetail().feedback[0]!, status: "resolved", customer_note: "Fixed spacing" }
    });
    vi.spyOn(consoleApi, "getArtifacts").mockResolvedValue({
      ok: true,
      campaign_id: "camp_01",
      app_package: "com.indie.focustimer1",
      total: 0,
      screenshots_count: 0,
      artifacts: []
    });
    vi.spyOn(consoleApi, "getProductionAnswers").mockResolvedValue(makeProductionAnswers());
    vi.spyOn(consoleApi, "getRetestRefunds").mockResolvedValue({
      ok: true,
      items: [],
      policy_version: "2026-01",
      owner_approved_policy: true,
      eligibility_summary: "Eligible for retest review if Google Play requests more closed testing."
    });
    const retestSpy = vi.spyOn(consoleApi, "submitRetestRefund").mockResolvedValue({
      ok: true,
      request: {
        id: "rr_01",
        campaign_id: "camp_01",
        order_id: "ord_paid_01",
        request_type: "retest",
        state: "requested",
        reason: "Google Play requested additional testing days after update.",
        google_rejection_reason: null,
        policy_version: "2026-01",
        eligibility_note: null,
        decision_reason: null,
        provider_refund_status: null,
        created_at: "2026-11-26T12:00:00Z",
        updated_at: "2026-11-26T12:00:00Z"
      }
    });

    // Mock URL.createObjectURL/revokeObjectURL for export test
    const origCreateObjectUrl = URL.createObjectURL;
    const origRevokeObjectUrl = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => "blob:mock-export");
    URL.revokeObjectURL = vi.fn();

    try {
      const { container } = renderConsole(["/app/campaigns/camp_01"]);

      // TAB 1: OVERVIEW
      await screen.findByRole("heading", { level: 1, name: "Focus Timer 1" });
      expect(screen.getByText(/Day 9 of 14/i)).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: /Google Play Status/i })).toBeInTheDocument();
      expect(screen.getByRole("list", { name: /14-day testing calendar/i })).toBeInTheDocument();

      // WCAG axe check on CampaignPage
      await runAxeCheck(container);

      // TAB 2: PLAY SETUP
      await user.click(screen.getByRole("tab", { name: "Play Setup" }));
      const demoInput = (await screen.findByLabelText(/Demo account & access notes/i)) as HTMLTextAreaElement;
      await waitFor(() => {
        expect(demoInput.value).toBe("Use sandbox-user@example.test / DemoPass123");
      });

      // APK upload error + retry recovery (zero deadlock!)
      const apkFile = new File([new Uint8Array([0x50, 0x4b, 0x03, 0x04])], "release.apk", {
        type: "application/vnd.android.package-archive"
      });
      Object.defineProperty(apkFile, "arrayBuffer", {
        value: () => Promise.resolve(new Uint8Array([0x50, 0x4b, 0x03, 0x04]).buffer)
      });
      await user.upload(screen.getByLabelText(/Choose an APK file to upload/i), apkFile);
      await user.click(screen.getByRole("button", { name: /Upload APK build/i }));

      await screen.findByText(/Temporary upload error\. Retry now\./i);
      expect(screen.getByRole("button", { name: /Clear error/i })).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: /Retry upload/i }));

      await waitFor(() => {
        expect(uploadSpy).toHaveBeenCalledTimes(2);
      });

      // TAB 3: TESTERS & QA
      await user.click(screen.getByRole("tab", { name: "Testers & QA" }));
      await screen.findByRole("heading", { name: /Real Human Testers/i });
      expect(screen.getByRole("heading", { name: /Automated Real-Device QA Checks/i })).toBeInTheDocument();
      expect(
        screen.getByText(/Automated device checks complement — and are counted separately from — your real human testers/i)
      ).toBeInTheDocument();
      // Zero internal ops jargon
      expect(screen.queryByText(/v12_verified/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/P780/i)).not.toBeInTheDocument();

      // Mark feedback resolved
      await user.click(screen.getByRole("button", { name: /Mark resolved/i }));
      await waitFor(() => {
        expect(fbUpdateSpy).toHaveBeenCalledWith("camp_01", expect.objectContaining({ feedback_id: "fb_01", status: "resolved" }));
      });

      // TAB 4: PRODUCTION KIT
      await user.click(screen.getByRole("tab", { name: "Production Kit" }));
      await screen.findByRole("heading", { name: /Google Play Answer Co-Pilot/i });
      const firstAnswer = (await screen.findByLabelText(/How did you recruit testers/i)) as HTMLTextAreaElement;
      expect(firstAnswer.value).toContain("15 consented Android testers");
      await user.type(firstAnswer, " Updated in own words.");
      expect(firstAnswer.value).toContain("Updated in own words.");

      // Export Markdown & JSON
      await user.click(screen.getByRole("button", { name: /^Markdown$/i }));
      await user.click(screen.getByRole("button", { name: /^JSON$/i }));
      expect(URL.createObjectURL).toHaveBeenCalledTimes(2);

      // Retest / Refund drawer
      await user.click(screen.getByRole("button", { name: /Request retest or refund/i }));
      const drawer = await screen.findByRole("dialog", { name: /Retest or Refund Request/i });
      await user.type(
        within(drawer).getByLabelText(/Reason/i),
        "Google Play requested additional testing days after update."
      );
      await user.click(within(drawer).getByRole("button", { name: /Submit request/i }));
      await waitFor(() => {
        expect(retestSpy).toHaveBeenCalledWith(
          "camp_01",
          expect.objectContaining({
            request_type: "retest",
            reason: "Google Play requested additional testing days after update."
          }),
          expect.any(String)
        );
      });
    } finally {
      URL.createObjectURL = origCreateObjectUrl;
      URL.revokeObjectURL = origRevokeObjectUrl;
    }
  });

  it("6. BillingPage, SupportPage, and SettingsPage (+ /app/account redirect, Linked Sign-In cards, Profile save, API keys, Webhooks with dynamic origin & ZERO totentung.tech)", async () => {
    const user = userEvent.setup();

    // (a) BillingPage
    mockBootFetch(makeBoot());
    const paidOrder = makeOrder({
      id: "ord_bill_01",
      payment_state: "paid_verified",
      display_state: "ready_to_connect",
      display_label: "Ready to Connect",
      allowed_actions: ["request_refund"]
    });
    vi.spyOn(consoleApi, "listPurchases").mockResolvedValue({
      ok: true,
      items: [paidOrder],
      available_entitlements: [makeReadyPlan()],
      pagination: { limit: 50, offset: 0, total: 1, next_cursor: null },
      as_of: "2026-11-26T12:00:00Z"
    });
    vi.spyOn(consoleApi, "getPurchaseDetail").mockResolvedValue({
      ok: true,
      order: paidOrder,
      entitlement: makeReadyPlan(),
      binding: null,
      settlement_receipt: null,
      refund_requests: [],
      allowed_actions: ["request_refund"],
      as_of: "2026-11-26T12:00:00Z"
    });
    const refundSpy = vi.spyOn(consoleApi, "requestOrderRefund").mockResolvedValue({
      ok: true,
      refund_request: {
        id: "ref_01",
        order_id: "ord_bill_01",
        entitlement_id: "ent_ready_01",
        campaign_id: null,
        status: "requested",
        requested_amount_cents: 1200,
        approved_amount_cents: null,
        currency: "USD",
        policy_version: "2026-01",
        reason: "Purchased duplicate plan by accident",
        decision_reason: null,
        decided_at: null,
        created_at: "2026-11-26T12:00:00Z",
        updated_at: "2026-11-26T12:00:00Z"
      },
      entitlement_hold_state: "refund_pending",
      message: "Submitted"
    });

    const b = renderConsole(["/app/billing"]);
    await screen.findByRole("heading", { level: 1, name: /Billing & Plans/i });
    await user.click(await screen.findByRole("button", { name: /^Details$/i }));
    const orderDrawer = await screen.findByRole("dialog", { name: /Order Details/i });
    await user.type(within(orderDrawer).getByLabelText(/Reason for refund/i), "Purchased duplicate plan by accident");
    await user.click(within(orderDrawer).getByRole("button", { name: /Submit refund request/i }));
    await waitFor(() => {
      expect(refundSpy).toHaveBeenCalledWith(
        "ord_bill_01",
        expect.objectContaining({ reason: "Purchased duplicate plan by accident" }),
        expect.any(String)
      );
    });
    b.unmount();

    // (b) SupportPage
    clearBootPromise();
    mockBootFetch(makeBoot());
    const ticket: SupportTicket = {
      id: "tkt_01",
      campaign_id: "camp_01",
      app_name: "Focus Timer 1",
      category: "setup",
      priority: "normal",
      subject: "Need help with closed track link",
      state: "open",
      created_at: "2026-11-25T10:00:00Z",
      updated_at: "2026-11-25T10:00:00Z",
      messages: [
        {
          id: "msg_1",
          ticket_id: "tkt_01",
          author_role: "customer",
          author_alias: "Indie Builder",
          visibility: "customer_visible",
          body: "Where do I copy the opt-in URL?",
          created_at: "2026-11-25T10:00:00Z"
        }
      ]
    };
    vi.spyOn(consoleApi, "getSupportTickets").mockResolvedValue({
      ok: true,
      items: [ticket],
      support_email: "support@gootester.com"
    });
    const replySpy = vi.spyOn(consoleApi, "replySupportTicket").mockResolvedValue({
      ok: true,
      ticket
    });

    const s = renderConsole(["/app/support"]);
    await screen.findByRole("heading", { level: 1, name: /^Support$/i });
    await screen.findByText(/Where do I copy the opt-in URL\?/i);
    await user.type(screen.getByLabelText(/^Reply$/i), "Found it under Testers tab!");
    await user.click(screen.getByRole("button", { name: /Send reply/i }));
    await waitFor(() => {
      expect(replySpy).toHaveBeenCalledWith({ ticket_id: "tkt_01", message: "Found it under Testers tab!" });
    });
    s.unmount();

    // (c) SettingsPage via /app/account redirect + Profile + Linked Identities + API keys + Webhooks + Dynamic origin
    clearBootPromise();
    const userWithTwoIdentities: ConsoleUserProfile = {
      ...DEV_USER,
      identities: [
        {
          id: "id_email_1",
          provider: "email",
          provider_email: "indie-dev@example.test",
          email_verified: true,
          created_at: "2026-10-01T00:00:00Z"
        },
        {
          id: "id_google_2",
          provider: "google",
          provider_email: "indie-dev@example.test",
          email_verified: true,
          created_at: "2026-10-02T00:00:00Z"
        }
      ]
    };
    mockBootFetch(makeBoot({ user: userWithTwoIdentities }));
    const profileSpy = vi.spyOn(consoleApi, "updateAccountProfile").mockResolvedValue({
      ok: true,
      user: { ...userWithTwoIdentities, name: "Studio Nova" }
    });
    vi.spyOn(consoleApi, "listApiKeys").mockResolvedValue({ ok: true, items: [] });
    const createKeySpy = vi.spyOn(consoleApi, "createApiKey").mockResolvedValue({
      ok: true,
      api_key: {
        id: "key_01",
        label: "GitHub CI",
        key_prefix: "gt_live_ab",
        scopes: ["ci:release:write", "ci:campaign:read"],
        campaign_id: null,
        expires_at: "2027-02-20T00:00:00Z",
        revoked_at: null,
        last_used_at: null,
        created_at: "2026-11-26T12:00:00Z"
      },
      raw_key: "gt_demo_onetime_secret_token_001"
    });
    vi.spyOn(consoleApi, "listWebhooks").mockResolvedValue({
      ok: true,
      supported_events: ["testing.daily_milestone"],
      webhooks: []
    });
    const createWhSpy = vi.spyOn(consoleApi, "createWebhook").mockResolvedValue({
      ok: true,
      webhook: {
        id: "wh_01",
        campaign_id: null,
        label: "Discord Relay",
        target_url: "https://hooks.example.com/gootester",
        events: ["testing.daily_milestone", "qa.p780_run.completed"],
        secret_prefix: "sec_demo",
        status: "active",
        consecutive_failures: 0,
        last_delivered_at: null,
        last_status_code: null,
        created_at: "2026-11-26T12:00:00Z",
        updated_at: "2026-11-26T12:00:00Z"
      },
      signing_secret: "sec_demo_onetime_01",
      signature_header: "X-GooTester-Signature",
      signature_format: "hmac-sha256",
      one_time_notice: "Shown once"
    });

    const st = renderConsole(["/app/account"]);
    await waitFor(() => {
      expect(screen.getByTestId("location-probe")).toHaveTextContent("/app/settings?tab=profile");
    });

    // Responsive Linked Sign-In cards render both identities with Unlink enabled
    expect(screen.getByText("Email & Password")).toBeInTheDocument();
    expect(screen.getByText("Google")).toBeInTheDocument();
    const unlinkBtns = screen.getAllByRole("button", { name: /Unlink/i });
    expect(unlinkBtns).toHaveLength(2);
    expect(unlinkBtns[0]).toBeEnabled();

    // Save profile name
    const nameInput = screen.getByLabelText(/Display name/i);
    await user.clear(nameInput);
    await user.type(nameInput, "Studio Nova");
    await user.click(screen.getByRole("button", { name: /Save profile/i }));
    await waitFor(() => {
      expect(profileSpy).toHaveBeenCalledWith({ name: "Studio Nova" });
    });

    // Switch to API & CI tab
    await user.click(screen.getByRole("tab", { name: /API & CI/i }));
    await screen.findByText(/Scoped API Keys/i);

    // Dynamic window.location.origin used & ZERO hardcoded totentung.tech!
    expect(screen.getByText("https://console.gootester.com/api/mcp")).toBeInTheDocument();
    expect(st.container.textContent).not.toMatch(/totentung\.tech/i);

    // Create API Key -> one-time modal appears
    await user.type(screen.getByLabelText(/Key label/i), "GitHub CI");
    await user.click(screen.getByRole("button", { name: /Create API key/i }));
    await waitFor(() => {
      expect(createKeySpy).toHaveBeenCalled();
    });
    const keyDialog = await screen.findByRole("dialog", { name: /Copy your new API key/i });
    expect(within(keyDialog).getByText("gt_demo_onetime_secret_token_001")).toBeInTheDocument();
    await user.click(within(keyDialog).getByRole("button", { name: /I've copied my key/i }));

    // Create Webhook -> one-time signing secret modal appears
    await user.type(screen.getByLabelText(/^Label$/i), "Discord Relay");
    await user.type(screen.getByLabelText(/HTTPS Endpoint URL/i), "https://hooks.example.com/gootester");
    await user.click(screen.getByRole("button", { name: /Add webhook/i }));
    await waitFor(() => {
      expect(createWhSpy).toHaveBeenCalled();
    });
    const whDialog = await screen.findByRole("dialog", { name: /Copy your webhook signing secret/i });
    expect(within(whDialog).getByText("sec_demo_onetime_01")).toBeInTheDocument();
    st.unmount();
  });

  it("7. Auth, Switch Account & Logout E2E: Account Menu popover in Standard & Focus modes (no fake logout on failure), Login/Register ?switch=1 banner, VerifyEmailPage 6-digit OTP auto-advance, AccessDeniedPage Switch Account & Sign Out, and AppRouter embedded /app routing", async () => {
    const user = userEvent.setup();

    // (a) Standard Mode Account Menu + Server Logout Failure does NOT fake logout, then Success broadcasts & redirects
    const postedEvents: unknown[] = [];
    class MockBroadcastChannel {
      name: string;
      onmessage: ((ev: MessageEvent) => void) | null = null;
      constructor(name: string) {
        this.name = name;
      }
      postMessage(msg: unknown) {
        postedEvents.push({ channel: this.name, msg });
      }
      close() {}
    }
    vi.stubGlobal("BroadcastChannel", MockBroadcastChannel);

    try {
      mockBootFetch(makeBoot());
      const logoutSpy = vi
        .spyOn(consoleApi, "logout")
        .mockRejectedValueOnce(
          new ConsoleApiError({
            status: 503,
            code: "SERVER_UNAVAILABLE",
            message: "Unable to revoke session right now.",
            requestId: "req_lo_503"
          })
        )
        .mockResolvedValueOnce({ ok: true });

      const std = renderConsole(["/app"]);
      await screen.findByRole("heading", { level: 1, name: "My Apps" });
      await user.click(screen.getByRole("button", { name: "Account menu" }));
      const menu = await screen.findByRole("menu");
      await user.click(within(menu).getByRole("menuitem", { name: /^Sign out$/i }));

      // Failure did NOT fake logout or redirect!
      await screen.findByText(/Sign-out failed/i);
      expect(assignMock).not.toHaveBeenCalled();
      expect(await screen.findByRole("heading", { level: 1, name: "My Apps" })).toBeInTheDocument();

      // Retry Sign out -> succeeds, broadcasts on gootester_auth, redirects to /login
      await user.click(screen.getByRole("button", { name: "Account menu" }));
      await user.click(within(await screen.findByRole("menu")).getByRole("menuitem", { name: /^Sign out$/i }));
      await waitFor(() => {
        expect(logoutSpy).toHaveBeenCalledTimes(2);
        expect(assignMock).toHaveBeenCalledWith("/login");
      });
      expect(
        postedEvents.some(
          (e) =>
            (e as { channel: string; msg: { type?: string } }).channel === "gootester_auth" &&
            (e as { msg: { type?: string } }).msg.type === "logout"
        )
      ).toBe(true);
      std.unmount();

      // (b) Focus Mode (CheckoutPage) ALSO has full Account Menu popover
      clearBootPromise();
      mockBootFetch(makeBoot());
      const foc = renderConsole(["/app/start"]);
      await screen.findByText(/Choose your testing plan/i);
      await user.click(screen.getByRole("button", { name: "Account menu" }));
      const focusMenu = await screen.findByRole("menu");
      expect(within(focusMenu).getByRole("menuitem", { name: /Switch account/i })).toBeInTheDocument();
      expect(within(focusMenu).getByRole("menuitem", { name: /Sign out all devices/i })).toBeInTheDocument();
      foc.unmount();

      // (c) LoginPage honors ?switch=1 (shows Switch account banner + Sign out now, NEVER bounces back to /app)
      // Also verifies useAuth().logout() NEVER swallows server failures and broadcasts on BroadcastChannel("gootester_auth") on success
      vi.spyOn(apiClient, "getMe").mockResolvedValue({ ok: true, authenticated: true, user: SITE_DEV_USER });
      const siteLogoutSpy = vi
        .spyOn(apiClient, "logout")
        .mockRejectedValueOnce(new Error("Network error"))
        .mockResolvedValueOnce({ ok: true });
      const l = renderSiteRouter(["/login?switch=1"]);
      await screen.findByText(/You are currently signed in as indie-dev@example\.test/i);
      expect(screen.getByTestId("location-probe")).toHaveTextContent("/login?switch=1");
      await user.click(screen.getByRole("button", { name: /Sign out now/i }));
      await screen.findByText(/Could not sign out right now/i);
      expect(screen.getByText(/You are currently signed in as indie-dev@example\.test/i)).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: /Sign out now/i }));
      await waitFor(() => {
        expect(siteLogoutSpy).toHaveBeenCalledTimes(2);
      });
      l.unmount();

      // (d) RegisterPage honors ?switch=1 (shows Switch account banner, NEVER bounces back to /app)
      vi.spyOn(apiClient, "getMe").mockResolvedValue({ ok: true, authenticated: true, user: SITE_DEV_USER });
      const r = renderSiteRouter(["/register?switch=1"]);
      await screen.findByText(/You are currently signed in as indie-dev@example\.test/i);
      expect(screen.getByTestId("location-probe")).toHaveTextContent("/register?switch=1");
      r.unmount();

      // (e) VerifyEmailPage auto-advances after 6-digit OTP verification
      clearBootPromise();
      mockBootFetch(makeBoot());
      vi.spyOn(apiClient, "getMe").mockResolvedValue({ ok: true, authenticated: false, user: null });
      const verifyOtpSpy = vi.spyOn(apiClient, "verifyEmail").mockResolvedValue({
        ok: true,
        message: "Verified!",
        user: SITE_DEV_USER
      });
      const v = renderSiteRouter(["/verify-email?email=indie-dev%40example.test&next=%2Fapp%2Fstart"]);
      const firstDigit = await screen.findByLabelText("Digit 1 of 6");
      await user.type(firstDigit, "123456");
      await waitFor(() => {
        expect(verifyOtpSpy).toHaveBeenCalledWith({ email: "indie-dev@example.test", code: "123456" });
        expect(screen.getByTestId("location-probe")).toHaveTextContent("/app/start");
      });
      v.unmount();

      // (f) AccessDeniedPage shows current email, Switch account & Sign out
      vi.spyOn(apiClient, "getMe").mockResolvedValue({ ok: true, authenticated: true, user: SITE_DEV_USER });
      const denied = renderSiteRouter(["/admin"]);
      await screen.findByText(/You do not have permission to view this page/i);
      const mainRegion = screen.getByRole("main");
      expect(within(mainRegion).getByText("indie-dev@example.test")).toBeInTheDocument();
      expect(within(mainRegion).getByRole("link", { name: /Switch account/i })).toHaveAttribute("href", "/login?switch=1");
      expect(within(mainRegion).getByRole("button", { name: /^Sign out$/i })).toBeInTheDocument();
      denied.unmount();

      // (g) Embedded Console via AppRouter (/dashboard -> /app renders StandaloneConsoleEmbedded seamlessly!)
      clearBootPromise();
      mockBootFetch(makeBoot());
      const emb = renderSiteRouter(["/dashboard"]);
      await screen.findByRole("heading", { level: 1, name: "My Apps" });
      expect(screen.getByTestId("location-probe")).toHaveTextContent("/app");
      emb.unmount();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("8. LiveTestingTracker (/app/campaigns/:id): displays 5-step Setup Checklist, Basic Plan Rule (12 accounts / 14 days / Auto-stop), live #1..#12 slot grid, auto-stop confirmation at 12/12, 1-click Run QA Check POST + refresh, live screenshot Lightbox, zero internal jargon, and 0 axe WCAG 2.2 AA violations", async () => {
    const user = userEvent.setup();
    const origCreateObjectUrl = URL.createObjectURL;
    const origRevokeObjectUrl = URL.revokeObjectURL;
    URL.createObjectURL = vi.fn(() => "blob:mock-live-shot");
    URL.revokeObjectURL = vi.fn();

    try {
      // Part A: Active live testing — 5 of 12 accounts completed (42%), Basic Plan, 5-step setup complete
      const activeLiveStatus = makeLiveStatus({
        campaign_id: "camp_basic_01",
        pipeline_stage: "testing_live",
        health_summary: {
          total_runs: 5,
          total_screenshots: 2,
          crashes_detected: 0,
          anrs_detected: 0,
          latest_cold_start_ms: 480,
          latest_memory_mb: 112,
          device_online: true,
          device_last_heartbeat_at: "2026-11-26T12:04:58Z"
        },
        latest_screenshots: [
          {
            id: "art_shot_01",
            case_id: "launch_home",
            opaque_id: "acct_slot_01",
            created_at: "2026-11-26T12:01:00Z",
            byte_size: 48200,
            raw_url: "/api/app/artifacts/art_shot_01/raw"
          },
          {
            id: "art_shot_02",
            case_id: "timer_active",
            opaque_id: "acct_slot_02",
            created_at: "2026-11-26T12:02:00Z",
            byte_size: 51400,
            raw_url: "/api/app/artifacts/art_shot_02/raw"
          }
        ],
        manual_run: { allowed: false, reason: "A QA check is already running.", cooldown_remaining_sec: 0 }
      });

      mockBootFetch(makeBoot(), { liveStatus: activeLiveStatus });
      vi.spyOn(consoleApi, "getCampaignDetail").mockResolvedValue(
        makeCampaignDetail({
          campaign: {
            ...makeCampaignDetail().campaign,
            id: "camp_basic_01",
            tier: "basic",
            target_testers: 12,
            service_days: 14
          }
        })
      );

      const activeView = renderConsole(["/app/campaigns/camp_basic_01"]);

      await screen.findByText(/Live testing in progress · Updating every 3s/i);
      expect(screen.getByText(/Basic Plan · 12 accounts \/ 14 days · Auto-stop/i)).toBeInTheDocument();

      // 5-step Setup Checklist rendered cleanly
      const checklist = screen.getByRole("list", { name: /Setup and launch readiness checklist/i });
      expect(within(checklist).getAllByRole("listitem")).toHaveLength(5);
      expect(within(checklist).getByText("Plan active")).toBeInTheDocument();
      expect(within(checklist).getByText("Opt-in URL verified")).toBeInTheDocument();

      // Live progress & #1..#12 per-account slot grid
      expect(screen.getByText(/5 of 12 accounts completed \(42%\)/i)).toBeInTheDocument();
      const slotGrid = screen.getByRole("list", { name: /Per-account real-time testing status/i });
      const slotItems = within(slotGrid).getAllByRole("listitem");
      expect(slotItems).toHaveLength(12);
      expect(slotItems[0]).toHaveAttribute("data-status", "completed");
      expect(slotItems[4]).toHaveAttribute("data-status", "completed");
      expect(slotItems[5]).toHaveAttribute("data-status", "running");
      expect(slotItems[11]).toHaveAttribute("data-status", "queued");
      expect(within(slotGrid).getByText("#1")).toBeInTheDocument();
      expect(within(slotGrid).getByText("#12")).toBeInTheDocument();

      // Live Device Health Strip
      const healthBar = screen.getByRole("region", { name: /Live device health summary/i });
      expect(within(healthBar).getByText("Online")).toBeInTheDocument();
      expect(within(healthBar).getByText(/Observed Crashes:/i)).toBeInTheDocument();
      expect(within(healthBar).getByText(/Observed ANRs:/i)).toBeInTheDocument();

      // Live screenshot preview opens full-resolution Lightbox & closes on Escape
      const thumbBtn = await screen.findByRole("button", { name: /Open live screenshot 1/i });
      await user.click(thumbBtn);
      const lightbox = await screen.findByRole("dialog", { name: /Device Screenshot 1 of 2/i });
      expect(lightbox).toBeInTheDocument();
      await user.keyboard("{Escape}");
      await waitFor(() => {
        expect(screen.queryByRole("dialog", { name: /Device Screenshot 1 of 2/i })).not.toBeInTheDocument();
      });

      // ZERO internal jargon anywhere in rendered page
      const activeText = activeView.container.textContent || "";
      expect(activeText).not.toMatch(/\bD1\b/);
      expect(activeText).not.toMatch(/\bR2\b/);
      expect(activeText).not.toMatch(/TINNO P780|\bP780\b/i);
      expect(activeText).not.toMatch(/\bINV-01\b|\bC-022\b/);
      expect(activeText).not.toMatch(/counts_toward_human_testers/i);
      expect(activeText).not.toMatch(/\bentitlement\b|\bprovenance\b|\battestation\b/i);

      // WCAG 2.2 AA axe check = 0 violations
      await runAxeCheck(activeView.container);
      activeView.unmount();

      // Part B: 12/12 Auto-stopped at plan limit + 1-click Run QA Check triggers POST /qa-run & refreshes live status
      clearBootPromise();
      let livePollCount = 0;
      let qaRunTriggered = false;
      const completedStatus = makeLiveStatus({
        campaign_id: "camp_basic_01",
        pipeline_stage: "daily_monitoring",
        live_job: {
          id: "job_live_done",
          status: "completed",
          aggregate_outcome: "passed",
          operation_type: "closed_test_verify",
          login_recipe_mode: "google_signin",
          target_accounts: 12,
          plan_limit: 12,
          completed_accounts: 12,
          verified_accounts: 12,
          failed_accounts: 0,
          blocked_accounts: 0,
          anonymous_smoke: 0,
          progress_pct: 100,
          stopped_by_plan_limit: true,
          started_at: "2026-11-26T12:00:00Z",
          updated_at: "2026-11-26T12:12:00Z",
          completed_at: "2026-11-26T12:12:00Z",
          accounts: makeLiveAccountSlots(12, 12)
        },
        manual_run: { allowed: true, reason: null, cooldown_remaining_sec: 0 },
        recommended_poll_ms: 15000
      });

      const queuedStatus = makeLiveStatus({
        campaign_id: "camp_basic_01",
        pipeline_stage: "queued_for_device",
        live_job: {
          ...completedStatus.live_job!,
          id: "job_manual_02",
          status: "queued",
          completed_accounts: 0,
          verified_accounts: 0,
          progress_pct: 0,
          stopped_by_plan_limit: false,
          accounts: makeLiveAccountSlots(12, 0)
        },
        manual_run: { allowed: false, reason: "QA check queued.", cooldown_remaining_sec: 0 },
        recommended_poll_ms: 3000
      });

      const qaRunCalls: string[] = [];
      mockBootFetch(makeBoot(), {
        liveStatus: () => {
          livePollCount += 1;
          return qaRunTriggered ? queuedStatus : completedStatus;
        },
        onQaRun: (cid) => {
          qaRunCalls.push(cid);
          qaRunTriggered = true;
          return { ok: true, job: { id: "job_manual_02", status: "queued" }, selected_accounts_count: 12 };
        }
      });

      const doneView = renderConsole(["/app/campaigns/camp_basic_01"]);

      await screen.findByText(/12 of 12 accounts completed \(100%\)/i);
      expect(screen.getByText(/Auto-stopped at plan limit/i)).toBeInTheDocument();
      expect(screen.getByText(/12\/12 completed — stopped automatically per plan limit/i)).toBeInTheDocument();

      // Click Run QA Check -> POST /api/app/campaigns/camp_basic_01/qa-run & refreshes live status
      const runQaBtn = screen.getByRole("button", { name: /Run QA Check/i });
      expect(runQaBtn).toBeEnabled();
      await user.click(runQaBtn);

      await waitFor(() => {
        expect(qaRunCalls).toEqual(["camp_basic_01"]);
        expect(livePollCount).toBeGreaterThanOrEqual(2);
      });
      await screen.findByText(/Queued for real device · Updating every 3s/i);
      await runAxeCheck(doneView.container);
      doneView.unmount();

      // Part C: Incomplete setup shows 1-click "Finish setup" CTA switching to Play Setup tab & cooldown state
      clearBootPromise();
      mockBootFetch(makeBoot(), {
        liveStatus: makeLiveStatus({
          campaign_id: "camp_basic_01",
          pipeline_stage: "setup_required",
          setup_checklist: {
            all_complete: false,
            completed_count: 3,
            total_count: 5,
            steps: [
              { key: "plan", label: "Plan active", status: "done", detail: "Basic plan ready" },
              { key: "app", label: "App connected", status: "done", detail: "com.indie.focustimer1" },
              { key: "group", label: "Google Group added", status: "done", detail: "Saved in Play Console" },
              { key: "optin", label: "Opt-in URL missing", status: "attention", detail: "Paste Closed Testing link" },
              { key: "review", label: "Launch approval", status: "pending", detail: "Starts after setup" }
            ]
          },
          live_job: null,
          manual_run: { allowed: false, reason: "Cooldown active.", cooldown_remaining_sec: 720 }
        })
      });
      vi.spyOn(consoleApi, "getTesterBrief").mockResolvedValue({ ok: true, tester_brief: null });

      const incompleteView = renderConsole(["/app/campaigns/camp_basic_01"]);
      await screen.findByText(/3 of 5 complete/i);
      expect(screen.getByRole("button", { name: /Next check in 12m/i })).toBeDisabled();
      await user.click(screen.getByRole("button", { name: /Finish setup/i }));
      await waitFor(() => {
        expect(screen.getByRole("tab", { name: "Play Setup" })).toHaveAttribute("aria-selected", "true");
      });
      incompleteView.unmount();
    } finally {
      URL.createObjectURL = origCreateObjectUrl;
      URL.revokeObjectURL = origRevokeObjectUrl;
    }
  });

  it("9. evaluateApkPlayPolicyAudit & parseApkBytesLocally: evaluates 2026 Play policy checks (API 36 pass, API 35 warning, API 34 blocker, debuggable blocker, restricted permissions warning, missing arm64-v8a blocker, cleartext warning) and parses ZIP/Manifest fields locally", async () => {
    // 1. Clean API 36 release APK -> overall pass
    const cleanAudit = evaluateApkPlayPolicyAudit({
      target_sdk: 36,
      debuggable: false,
      uses_cleartext_traffic: false,
      permissions: ["android.permission.INTERNET"],
      native_abis: ["arm64-v8a", "armeabi-v7a"]
    });
    expect(cleanAudit.overall_status).toBe("pass");
    expect(cleanAudit.blocker_count).toBe(0);
    expect(cleanAudit.warning_count).toBe(0);
    expect(cleanAudit.pass_count).toBe(5);
    expect(cleanAudit.restricted_permissions).toEqual([]);
    expect(cleanAudit.checks.find((c) => c.id === "target_sdk_2026")?.status).toBe("pass");

    // 2. API 35 -> warning (meets existing floor, warns for Aug 31, 2026 API 36 mandate)
    const api35Audit = evaluateApkPlayPolicyAudit({
      target_sdk: 35,
      debuggable: false,
      uses_cleartext_traffic: false,
      permissions: [],
      native_abis: []
    });
    expect(api35Audit.overall_status).toBe("warning");
    expect(api35Audit.warning_count).toBe(1);
    expect(api35Audit.blocker_count).toBe(0);
    expect(api35Audit.checks.find((c) => c.id === "target_sdk_2026")?.status).toBe("warning");
    expect(api35Audit.checks.find((c) => c.id === "abi_64bit_support")?.status).toBe("pass");

    // 3. API 34 -> blocker
    const api34Audit = evaluateApkPlayPolicyAudit({
      target_sdk: 34,
      debuggable: null,
      uses_cleartext_traffic: null,
      permissions: [],
      native_abis: []
    });
    expect(api34Audit.overall_status).toBe("blocker");
    expect(api34Audit.blocker_count).toBe(1);
    expect(api34Audit.checks.find((c) => c.id === "target_sdk_2026")?.status).toBe("blocker");

    // 4. Null target_sdk -> info
    const nullSdkAudit = evaluateApkPlayPolicyAudit({
      target_sdk: null,
      debuggable: false,
      uses_cleartext_traffic: false,
      permissions: [],
      native_abis: []
    });
    expect(nullSdkAudit.checks.find((c) => c.id === "target_sdk_2026")?.status).toBe("info");
    expect(nullSdkAudit.overall_status).toBe("pass");

    // 5. Debuggable APK -> blocker
    const debugAudit = evaluateApkPlayPolicyAudit({
      target_sdk: 36,
      debuggable: true,
      uses_cleartext_traffic: false,
      permissions: [],
      native_abis: ["arm64-v8a"]
    });
    expect(debugAudit.overall_status).toBe("blocker");
    expect(debugAudit.checks.find((c) => c.id === "release_build_mode")?.status).toBe("blocker");

    // 6. Restricted permissions -> warning listing short names & App Content declaration
    const restrictedAudit = evaluateApkPlayPolicyAudit({
      target_sdk: 36,
      debuggable: false,
      uses_cleartext_traffic: false,
      permissions: [
        "android.permission.INTERNET",
        "android.permission.READ_SMS",
        "android.permission.QUERY_ALL_PACKAGES"
      ],
      native_abis: ["arm64-v8a"]
    });
    expect(restrictedAudit.overall_status).toBe("warning");
    expect(restrictedAudit.restricted_permissions).toEqual([
      "android.permission.QUERY_ALL_PACKAGES",
      "android.permission.READ_SMS"
    ]);
    const permCheck = restrictedAudit.checks.find((c) => c.id === "restricted_permissions");
    expect(permCheck?.status).toBe("warning");
    expect(permCheck?.detail).toContain("READ_SMS");
    expect(permCheck?.detail).toContain("QUERY_ALL_PACKAGES");
    expect(permCheck?.detail).toMatch(/App Content/i);

    // 7. Missing arm64-v8a when native libs exist -> blocker
    const missing64Audit = evaluateApkPlayPolicyAudit({
      target_sdk: 36,
      debuggable: false,
      uses_cleartext_traffic: false,
      permissions: [],
      native_abis: ["armeabi-v7a"]
    });
    expect(missing64Audit.overall_status).toBe("blocker");
    expect(missing64Audit.checks.find((c) => c.id === "abi_64bit_support")?.status).toBe("blocker");

    // 8. usesCleartextTraffic=true -> warning
    const cleartextAudit = evaluateApkPlayPolicyAudit({
      target_sdk: 36,
      debuggable: false,
      uses_cleartext_traffic: true,
      permissions: [],
      native_abis: ["arm64-v8a"]
    });
    expect(cleartextAudit.overall_status).toBe("warning");
    expect(cleartextAudit.checks.find((c) => c.id === "network_security_cleartext")?.status).toBe("warning");

    // 9. End-to-end parseApkBytesLocally on synthetic stored ZIP with manifest + native ABI
    const xmlManifest = `<?xml version="1.0" encoding="utf-8"?>
      <manifest xmlns:android="http://schemas.android.com/apk/res/android"
        package="com.indie.policytest"
        android:versionCode="7"
        android:versionName="2.1.0">
        <uses-sdk android:minSdkVersion="24" android:targetSdkVersion="35" />
        <uses-permission android:name="android.permission.INTERNET" />
        <uses-permission android:name="android.permission.ACCESS_BACKGROUND_LOCATION" />
        <application android:label="Policy Test App" android:debuggable="true" android:allowBackup="false" android:usesCleartextTraffic="true" />
      </manifest>`;
    const zipBytes = buildStoredZip([
      { name: "AndroidManifest.xml", data: new TextEncoder().encode(xmlManifest) },
      { name: "lib/armeabi-v7a/libcore.so", data: new Uint8Array([0x7f, 0x45, 0x4c, 0x46]) }
    ]);
    const parsed = await parseApkBytesLocally(zipBytes);
    expect(parsed.is_valid).toBe(true);
    expect(parsed.app_package).toBe("com.indie.policytest");
    expect(parsed.target_sdk).toBe(35);
    expect(parsed.min_sdk).toBe(24);
    expect(parsed.debuggable).toBe(true);
    expect(parsed.allow_backup).toBe(false);
    expect(parsed.uses_cleartext_traffic).toBe(true);
    expect(parsed.permissions).toEqual([
      "android.permission.ACCESS_BACKGROUND_LOCATION",
      "android.permission.INTERNET"
    ]);
    expect(parsed.native_abis).toEqual(["armeabi-v7a"]);
    expect(parsed.policy_audit.overall_status).toBe("blocker");
    expect(parsed.policy_audit.blocker_count).toBe(2); // debuggable + missing arm64-v8a
    expect(parsed.policy_audit.warning_count).toBe(3); // API 35 + restricted perm + cleartext

    // 10. Binary AXML manifest decoding (TYPE_INT_BOOLEAN 0x12 + resource map IDs + <uses-permission>)
    const axmlStrings = [
      "name",
      "debuggable",
      "allowBackup",
      "usesCleartextTraffic",
      "targetSdkVersion",
      "manifest",
      "package",
      "com.indie.axmlok",
      "uses-sdk",
      "uses-permission",
      "android.permission.READ_SMS",
      "application"
    ];
    const axmlResIds = [
      0x01010003,
      0x0101000f,
      0x01010280,
      0x010104ec,
      0x01010270
    ];
    const enc = new TextEncoder();
    const encodedStrs = axmlStrings.map((s) => {
      const b = enc.encode(s);
      const out = new Uint8Array(2 + b.length + 1);
      out[0] = s.length;
      out[1] = b.length;
      out.set(b, 2);
      out[2 + b.length] = 0;
      return out;
    });
    const strDataLen = encodedStrs.reduce((sum, b) => sum + b.length, 0);
    const strHeaderSize = 28;
    const strOffsetsLen = axmlStrings.length * 4;
    const stringsStart = strHeaderSize + strOffsetsLen;
    const rawStrChunkLen = stringsStart + strDataLen;
    const strChunkSize = (rawStrChunkLen + 3) & ~3;
    const strChunk = new Uint8Array(strChunkSize);
    const sv = new DataView(strChunk.buffer);
    sv.setUint16(0, 0x0001, true); // RES_STRING_POOL_TYPE
    sv.setUint16(2, strHeaderSize, true);
    sv.setUint32(4, strChunkSize, true);
    sv.setUint32(8, axmlStrings.length, true);
    sv.setUint32(16, 0x00000100, true); // UTF-8 flag
    sv.setUint32(20, stringsStart, true);
    let curOff = 0;
    for (let i = 0; i < encodedStrs.length; i++) {
      sv.setUint32(strHeaderSize + i * 4, curOff, true);
      strChunk.set(encodedStrs[i]!, stringsStart + curOff);
      curOff += encodedStrs[i]!.length;
    }

    const resMapSize = 8 + axmlResIds.length * 4;
    const resMapChunk = new Uint8Array(resMapSize);
    const rv = new DataView(resMapChunk.buffer);
    rv.setUint16(0, 0x0180, true); // RES_XML_RESOURCE_MAP_TYPE
    rv.setUint16(2, 8, true);
    rv.setUint32(4, resMapSize, true);
    for (let i = 0; i < axmlResIds.length; i++) {
      rv.setUint32(8 + i * 4, axmlResIds[i]!, true);
    }

    const makeStartElem = (
      elemIdx: number,
      attrs: Array<{ nameIdx: number; rawValIdx: number; valType: number; valData: number }>
    ) => {
      const chunkSize = 36 + attrs.length * 20;
      const buf = new Uint8Array(chunkSize);
      const dv = new DataView(buf.buffer);
      dv.setUint16(0, 0x0102, true); // RES_XML_START_ELEMENT_TYPE
      dv.setUint16(2, 16, true);
      dv.setUint32(4, chunkSize, true);
      dv.setInt32(16, -1, true);
      dv.setInt32(20, elemIdx, true);
      dv.setUint16(24, 20, true); // attrStart
      dv.setUint16(26, 20, true); // attrSize
      dv.setUint16(28, attrs.length, true);
      for (let i = 0; i < attrs.length; i++) {
        const a = attrs[i]!;
        const base = 36 + i * 20;
        dv.setInt32(base, -1, true);
        dv.setInt32(base + 4, a.nameIdx, true);
        dv.setInt32(base + 8, a.rawValIdx, true);
        dv.setUint16(base + 12, 8, true);
        buf[base + 15] = a.valType;
        dv.setInt32(base + 16, a.valData, true);
      }
      return buf;
    };

    const elemManifest = makeStartElem(5, [{ nameIdx: 6, rawValIdx: 7, valType: 0x03, valData: 7 }]);
    const elemSdk = makeStartElem(8, [{ nameIdx: 4, rawValIdx: -1, valType: 0x10, valData: 36 }]);
    const elemPerm = makeStartElem(9, [{ nameIdx: 0, rawValIdx: 10, valType: 0x03, valData: 10 }]);
    const elemApp = makeStartElem(11, [
      { nameIdx: 1, rawValIdx: -1, valType: 0x12, valData: 0 }, // debuggable=false
      { nameIdx: 2, rawValIdx: -1, valType: 0x12, valData: -1 }, // allowBackup=true
      { nameIdx: 3, rawValIdx: -1, valType: 0x12, valData: 0 } // usesCleartextTraffic=false
    ]);

    const axmlTotal =
      8 + strChunk.length + resMapChunk.length + elemManifest.length + elemSdk.length + elemPerm.length + elemApp.length;
    const axmlBytes = new Uint8Array(axmlTotal);
    const av = new DataView(axmlBytes.buffer);
    av.setUint32(0, 0x00080003, true);
    av.setUint32(4, axmlTotal, true);
    let p = 8;
    for (const chunk of [strChunk, resMapChunk, elemManifest, elemSdk, elemPerm, elemApp]) {
      axmlBytes.set(chunk, p);
      p += chunk.length;
    }

    const axmlZip = buildStoredZip([
      { name: "AndroidManifest.xml", data: axmlBytes },
      { name: "lib/arm64-v8a/libapp.so", data: new Uint8Array([0x7f, 0x45, 0x4c, 0x46]) }
    ]);
    const parsedAxml = await parseApkBytesLocally(axmlZip);
    expect(parsedAxml.is_valid).toBe(true);
    expect(parsedAxml.source_format).toBe("axml");
    expect(parsedAxml.app_package).toBe("com.indie.axmlok");
    expect(parsedAxml.target_sdk).toBe(36);
    expect(parsedAxml.debuggable).toBe(false);
    expect(parsedAxml.allow_backup).toBe(true);
    expect(parsedAxml.uses_cleartext_traffic).toBe(false);
    expect(parsedAxml.permissions).toEqual(["android.permission.READ_SMS"]);
    expect(parsedAxml.native_abis).toEqual(["arm64-v8a"]);
    expect(parsedAxml.policy_audit.overall_status).toBe("warning");
    expect(parsedAxml.policy_audit.blocker_count).toBe(0);
    expect(parsedAxml.policy_audit.warning_count).toBe(1);
    expect(parsedAxml.policy_audit.pass_count).toBe(4);
  });

  it("10. ApkPolicyAuditCard: renders local Play 2026 pre-flight scan cleanly with zero axe-core WCAG violations and integrates into SetupPage & CampaignPage Play Setup", async () => {
    const user = userEvent.setup();
    const blockerAudit = evaluateApkPlayPolicyAudit({
      target_sdk: 34,
      debuggable: true,
      uses_cleartext_traffic: true,
      permissions: ["android.permission.INTERNET", "android.permission.READ_SMS"],
      native_abis: ["armeabi-v7a"]
    });

    const { container, unmount } = render(
      <main>
        <h1>APK Policy Audit</h1>
        <h2>Build Pre-Flight</h2>
        <ApkPolicyAuditCard
          audit={blockerAudit}
          targetSdk={34}
          minSdk={24}
          permissionsCount={2}
          nativeAbis={["armeabi-v7a"]}
          fileName="app-debug.apk"
        />
      </main>
    );

    expect(screen.getByText("Google Play 2026 Pre-Flight Scan")).toBeInTheDocument();
    expect(screen.getByText("Blockers found")).toBeInTheDocument();
    expect(screen.getByText("API 34")).toBeInTheDocument();
    expect(screen.getByText("2 permissions")).toBeInTheDocument();
    expect(screen.getByText("100% local scan")).toBeInTheDocument();
    expect(screen.getByText(/Release Build Mode/i)).toBeInTheDocument();
    expect(screen.getByText(/READ_SMS/i)).toBeInTheDocument();
    await runAxeCheck(container);
    unmount();

    // Verify Play Setup tab shows ApkPolicyAuditCard + blocker alert before Upload
    const debugXml = `<?xml version="1.0" encoding="utf-8"?>
      <manifest xmlns:android="http://schemas.android.com/apk/res/android"
        package="com.indie.focustimer1"
        android:versionCode="15"
        android:versionName="1.5.0">
        <uses-sdk android:minSdkVersion="24" android:targetSdkVersion="36" />
        <application android:label="Focus Timer 1" android:debuggable="true" />
      </manifest>`;
    const debugZip = buildStoredZip([
      { name: "AndroidManifest.xml", data: new TextEncoder().encode(debugXml) },
      { name: "lib/arm64-v8a/libtimer.so", data: new Uint8Array([1, 2, 3, 4]) }
    ]);
    const debugApkFile = new File([debugZip], "focus-debug.apk", {
      type: "application/vnd.android.package-archive"
    });
    Object.defineProperty(debugApkFile, "arrayBuffer", {
      value: () => Promise.resolve(debugZip.buffer.slice(debugZip.byteOffset, debugZip.byteOffset + debugZip.byteLength))
    });

    clearBootPromise();
    mockBootFetch(makeBoot());
    vi.spyOn(consoleApi, "getCampaignDetail").mockResolvedValue(makeCampaignDetail());
    vi.spyOn(consoleApi, "getTesterBrief").mockResolvedValue({ ok: true, tester_brief: null });

    const setupTabView = renderConsole(["/app/campaigns/camp_01?tab=setup"]);
    const apkInput = await screen.findByLabelText(/Choose an APK file to upload/i);
    await user.upload(apkInput, debugApkFile);

    await screen.findByText("Google Play 2026 Pre-Flight Scan");
    expect(screen.getByText("Blockers found")).toBeInTheDocument();
    expect(screen.getByText(/Google Play policy blocker detected/i)).toBeInTheDocument();
    await runAxeCheck(setupTabView.container);
    setupTabView.unmount();
  });

  it("11. PlayReadinessCard: renders score, 6 signals, 14-Day Streak Shield (with auto-replaced testers), Build Iteration Coach, compact Executive Readiness Summary on Production Kit, and zero axe-core WCAG violations", async () => {
    const user = userEvent.setup();
    const readiness = makeReadiness();

    mockBootFetch(makeBoot(), { readiness });
    vi.spyOn(consoleApi, "getCampaignDetail").mockResolvedValue(makeCampaignDetail());
    vi.spyOn(consoleApi, "getTesterBrief").mockResolvedValue({ ok: true, tester_brief: null });
    vi.spyOn(consoleApi, "getProductionAnswers").mockResolvedValue(makeProductionAnswers());
    vi.spyOn(consoleApi, "getRetestRefunds").mockResolvedValue({
      ok: true,
      items: [],
      policy_version: "2026-01",
      owner_approved_policy: true,
      eligibility_summary: "Eligible for retest review."
    });

    const view = renderConsole(["/app/campaigns/camp_01"]);

    // Full mode on Overview tab
    await screen.findByRole("heading", { name: /Google Play Readiness Score/i });
    expect(screen.getByLabelText(/Google Play Readiness Score: 84 out of 100/i)).toBeInTheDocument();
    expect(screen.getByText("On Track")).toBeInTheDocument();
    expect(screen.getByText(/Final approval is always Google Play's decision/i)).toBeInTheDocument();

    // 14-Day Streak Shield
    const shieldRegion = screen.getByRole("region", { name: /14-Day Streak Shield status/i });
    expect(within(shieldRegion).getByText(/14-Day Streak Shield · Protected/i)).toBeInTheDocument();
    expect(within(shieldRegion).getByText(/Auto-replaced 2 dropped testers/i)).toBeInTheDocument();
    expect(within(shieldRegion).getByText(/6/)).toBeInTheDocument();

    // All 6 readiness signals
    const signalsList = screen.getByRole("list", { name: /Google Play readiness signals/i });
    expect(within(signalsList).getAllByRole("listitem")).toHaveLength(6);
    expect(within(signalsList).getByText("Human Tester Buffer")).toBeInTheDocument();
    expect(within(signalsList).getByText("20/20")).toBeInTheDocument();
    expect(within(signalsList).getByText("Device QA Stability")).toBeInTheDocument();

    // Build Iteration Coach
    expect(screen.getByText(/Build Iteration Coach/i)).toBeInTheDocument();
    expect(screen.getByText(/More testing required/i)).toBeInTheDocument();

    // Zero internal jargon
    const overviewText = view.container.textContent || "";
    expect(overviewText).not.toMatch(/\bD1\b|\bR2\b|\bP780\b|\bentitlement\b|\bprovenance\b|\battestation\b/i);

    // Zero WCAG axe violations on Overview with PlayReadinessCard
    await runAxeCheck(view.container);

    // Clicking Build Iteration Coach CTA navigates cleanly to Play Setup tab
    await user.click(screen.getByRole("button", { name: /Upload update/i }));
    await waitFor(() => {
      expect(screen.getByRole("tab", { name: "Play Setup" })).toHaveAttribute("aria-selected", "true");
    });

    // Switch to Production Kit -> compact Executive Readiness Summary + print-ready executive report
    await user.click(screen.getByRole("tab", { name: "Production Kit" }));
    await screen.findByRole("heading", { name: /Executive Readiness Summary/i });
    expect(screen.getByText(/1 build tested/i)).toBeInTheDocument();
    expect(screen.getByText(/GOOtester · Closed Testing Executive Report/i)).toBeInTheDocument();
    await runAxeCheck(view.container);
    view.unmount();

    // Standalone PlayReadinessCard gracefully returns null on 404
    vi.spyOn(consoleApi, "getCampaignReadiness").mockResolvedValueOnce(null);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const nullView = render(
      <QueryClientProvider client={qc}>
        <PlayReadinessCard campaignId="camp_missing" onOpenTab={() => {}} />
      </QueryClientProvider>
    );
    await waitFor(() => {
      expect(nullView.container.textContent).toBe("");
    });
    nullView.unmount();
  });

  it("12. PublicProofPage (/proof/:token): renders unauthenticated Verified Closed Testing Proof Report with Lightbox, honest human vs automated separation, revoked/expired state card, and 0 axe-core WCAG violations", async () => {
    const user = userEvent.setup();
    const readiness = makeReadiness({ score: 91, band: "ready" });
    const proofPayload: PublicProofResponse = {
      ok: true,
      token_label: "Investor & Co-Founder Review",
      expires_at: "2026-12-31T00:00:00Z",
      view_count: 14,
      generated_at: "2026-11-26T12:30:00Z",
      app: {
        app_name: "Focus Timer Pro",
        app_package: "com.indie.focustimerpro",
        plan_tier: "standard",
        version_name: "1.5.0",
        version_code: 15,
        service_state: "ready_for_play_apply"
      },
      readiness: {
        score: readiness.score,
        band: readiness.band,
        signals: readiness.signals,
        streak_shield: readiness.streak_shield,
        iteration_coach: {
          ...readiness.iteration_coach,
          releases_count: 2,
          latest_version_label: "v1.5.0 (15)",
          needs_iteration_update: false
        }
      },
      human_testing: {
        target_testers: 15,
        assigned_count: 17,
        opted_in_count: 15,
        elapsed_days: 14,
        target_days: 14,
        buffer_days: 2
      },
      qa_summary: {
        verified_runs: 18,
        passed_runs: 18,
        failed_runs: 0,
        crashes_detected: 0,
        anrs_detected: 0,
        avg_ram_pss_mb: 118,
        avg_jank_pct: 1.4
      },
      releases: [
        { version_name: "1.5.0", version_code: 15, created_at: "2026-11-20T09:00:00Z" },
        { version_name: "1.4.0", version_code: 14, created_at: "2026-11-12T09:00:00Z" }
      ],
      feedback_summary: {
        total: 6,
        resolved: 5,
        open: 1
      },
      screenshots: [
        {
          id: "shot_pub_01",
          case_id: "home_timer_screen",
          created_at: "2026-11-25T15:00:00Z",
          raw_url: "/api/public/proof/prf_valid_01/screenshots/shot_pub_01"
        }
      ],
      provenance: {
        source: "gootester_public_proof_v16",
        automated_runs_count_as_human_testers: false,
        production_approval_guaranteed: false,
        pii_redacted: true
      }
    };

    // Unauthenticated boot — MUST NOT redirect /proof/:token to /login!
    clearBootPromise();
    mockBootFetch({
      ok: true,
      authenticated: false,
      user: null,
      overview: null,
      default_google_group: null,
      plans: null
    });
    const proofSpy = vi.spyOn(consoleApi, "getPublicProof").mockResolvedValueOnce(proofPayload);

    const view = renderConsole(["/proof/prf_valid_01"]);
    await screen.findByRole("heading", { level: 1, name: "Focus Timer Pro" });
    expect(proofSpy).toHaveBeenCalledWith("prf_valid_01", expect.anything());
    expect(screen.getByText("Verified Read-Only Proof")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Print \/ Save PDF/i })).toBeInTheDocument();
    expect(screen.getByText("com.indie.focustimerpro")).toBeInTheDocument();
    expect(screen.getByText(/14 views/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Google Play Readiness Score: 91 out of 100/i)).toBeInTheDocument();
    expect(screen.getByText(/14-Day Streak Shield · Protected/i)).toBeInTheDocument();
    expect(screen.getByText("Real Human Closed Testing")).toBeInTheDocument();
    expect(screen.getByText("Automated Physical Device Stability")).toBeInTheDocument();
    expect(screen.getByText("Separate from Human Testers")).toBeInTheDocument();
    expect(screen.getByText("15 / 15")).toBeInTheDocument();
    expect(screen.getByText("118 MB")).toBeInTheDocument();
    const releaseTimeline = screen.getByRole("list", { name: /Release iteration timeline/i });
    expect(within(releaseTimeline).getByText("v1.5.0")).toBeInTheDocument();
    expect(within(releaseTimeline).getByText(/versionCode 14/i)).toBeInTheDocument();
    expect(
      screen.getByText(/PII redacted · Automated checks do not count as human testers · Final Production Access decision rests solely with Google Play/i)
    ).toBeInTheDocument();

    // Screenshot lightbox opens cleanly
    const shotBtn = screen.getByRole("button", { name: /Inspect screenshot: Capture home_timer_screen/i });
    await user.click(shotBtn);
    const lightbox = await screen.findByRole("dialog", { name: /Device Screenshot — home_timer_screen/i });
    expect(within(lightbox).getByRole("img")).toHaveAttribute(
      "src",
      "/api/public/proof/prf_valid_01/screenshots/shot_pub_01"
    );
    await user.click(within(lightbox).getByRole("button", { name: /^Close$/i }));

    // Zero internal jargon & 0 axe-core violations
    expect(view.container.textContent || "").not.toMatch(/\bD1\b|\bR2\b|\bP780\b|\bentitlement\b|\bprovenance\b/i);
    await runAxeCheck(view.container);
    view.unmount();

    // Revoked / expired token (returns null on 404/410) -> clean unavailable state + 0 axe violations
    vi.spyOn(consoleApi, "getPublicProof").mockResolvedValueOnce(null);
    const revokedView = renderConsole(["/proof/prf_revoked_99"]);
    await screen.findByRole("heading", { level: 1, name: /This proof link is unavailable/i });
    expect(screen.getByText(/revoked, expired, or mistyped/i)).toBeInTheDocument();
    await runAxeCheck(revokedView.container);
    revokedView.unmount();
  });

  it("13. ShareProofCard in CampaignPage Production Kit: generate link, copy URL, view count, open link with rel=noopener noreferrer, regenerate, revoke, and 0 axe-core WCAG violations", async () => {
    const user = userEvent.setup();
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: writeTextMock }
    });

    let currentActive: CampaignShareLinkItem | null = null;
    vi.spyOn(consoleApi, "getCampaignShareLinks").mockImplementation(async (cid): Promise<CampaignShareLinksResponse> => ({
      ok: true,
      campaign_id: cid,
      active_link: currentActive,
      links: currentActive ? [currentActive] : []
    }));

    const createShareSpy = vi.spyOn(consoleApi, "createCampaignShareLink").mockImplementation(async (cid, payload) => {
      const slug = payload?.regenerate ? "prf_regen_22" : "prf_live_11";
      currentActive = {
        id: payload?.regenerate ? "sh_02" : "sh_01",
        campaign_id: cid,
        public_slug: slug,
        share_url: `/proof/${slug}`,
        label: payload?.label ?? null,
        status: "active",
        include_screenshots: Boolean(payload?.include_screenshots),
        expires_at: null,
        view_count: payload?.regenerate ? 0 : 7,
        last_viewed_at: null,
        created_at: "2026-11-26T12:00:00Z"
      };
      return { ok: true, link: currentActive, share_url: currentActive.share_url };
    });

    const revokeShareSpy = vi.spyOn(consoleApi, "revokeCampaignShareLink").mockImplementation(async (_cid, linkId) => {
      currentActive = null;
      return { ok: true, revoked: true, link_id: linkId };
    });

    clearBootPromise();
    mockBootFetch(makeBoot());
    vi.spyOn(consoleApi, "getCampaignDetail").mockResolvedValue(makeCampaignDetail());
    vi.spyOn(consoleApi, "getTesterBrief").mockResolvedValue({ ok: true, tester_brief: null });
    vi.spyOn(consoleApi, "getProductionAnswers").mockResolvedValue(makeProductionAnswers());
    vi.spyOn(consoleApi, "getRetestRefunds").mockResolvedValue({
      ok: true,
      items: [],
      policy_version: "2026-01",
      owner_approved_policy: true,
      eligibility_summary: "Eligible."
    });

    const view = renderConsole(["/app/campaigns/camp_01?tab=production"]);
    await screen.findByRole("heading", { name: /Shareable Read-Only Proof Link/i });
    expect(screen.getByText("Not shared")).toBeInTheDocument();

    // Generate link
    await user.click(screen.getByRole("button", { name: /Generate Shareable Proof Link/i }));
    await waitFor(() => {
      expect(createShareSpy).toHaveBeenCalledWith("camp_01", { include_screenshots: true, regenerate: false });
    });

    await screen.findByText(/Active link/i);
    const shareSection = screen.getByRole("heading", { name: /Shareable Read-Only Proof Link/i }).closest("section")!;
    expect(within(shareSection).getByText("7")).toBeInTheDocument();
    expect(within(shareSection).getByText(/views/i)).toBeInTheDocument();

    const openLink = screen.getByRole("link", { name: /Open Proof Page/i });
    expect(openLink).toHaveAttribute("target", "_blank");
    expect(openLink).toHaveAttribute("rel", "noopener noreferrer");
    expect(openLink.getAttribute("href")).toContain("/proof/prf_live_11");

    // Copy URL
    await user.click(screen.getByRole("button", { name: /Copy Shareable proof link/i }));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith(expect.stringContaining("/proof/prf_live_11"));
    });

    // 0 axe-core WCAG violations with active link rendered
    await runAxeCheck(view.container);

    // Regenerate link
    await user.click(screen.getByRole("button", { name: /^Regenerate$/i }));
    await waitFor(() => {
      expect(createShareSpy).toHaveBeenCalledWith("camp_01", { include_screenshots: true, regenerate: true });
    });
    await screen.findByText(/prf_regen_22/i);

    // Revoke link
    await user.click(screen.getByRole("button", { name: /^Revoke$/i }));
    await waitFor(() => {
      expect(revokeShareSpy).toHaveBeenCalledWith("camp_01", "sh_02");
    });
    await screen.findByText("Not shared");
    view.unmount();
  });

  it("14. BillingPage Credit Wallet, Refer-a-Dev ($2 Give / $2 Get) claim & plan redemption, Owned Multi-App Bundle slot claim, and 0 axe-core WCAG violations", async () => {
    const user = userEvent.setup();

    let referralsState: ReferralsAndWalletResponse = {
      ok: true,
      referral_code: "GOO-INDIE99",
      share_url: "https://console.gootester.com/register?ref=GOO-INDIE99",
      reward_amount_cents: 200,
      stats: {
        total_referrals: 3,
        rewarded_referrals: 2,
        pending_referrals: 1
      },
      referred_by_code: null,
      can_claim_referral: true,
      wallet: {
        balance_cents: 1200,
        total_earned_cents: 1400,
        total_spent_cents: 200,
        currency: "USD",
        redeemable_tiers: [
          { tier: "basic", name: "Basic", amount_cents: 600, affordable: true },
          { tier: "standard", name: "Standard", amount_cents: 1200, affordable: true },
          { tier: "premium", name: "Premium", amount_cents: 2000, affordable: false }
        ]
      },
      recent_entries: [
        {
          id: "wle_01",
          delta_cents: 1200,
          entry_type: "bundle_cashback",
          note: "5-Pack Standard +20% Credit Bonus",
          created_at: "2026-11-25T10:00:00Z"
        }
      ]
    };

    const ownedBundle: OwnedBundleItem = {
      id: "bnd_owned_01",
      bundle_code: "STANDARD_5PACK",
      plan_tier: "standard",
      total_slots: 5,
      remaining_slots: 4,
      discount_pct: 20,
      total_amount_cents: 6000,
      wallet_bonus_cents: 1200,
      currency: "USD",
      status: "active",
      checkout_url: null,
      created_at: "2026-11-24T08:00:00Z",
      activated_at: "2026-11-24T08:01:00Z"
    };

    clearBootPromise();
    mockBootFetch(makeBoot());
    vi.spyOn(consoleApi, "listPurchases").mockResolvedValue({
      ok: true,
      items: [],
      available_entitlements: [],
      pagination: { limit: 50, offset: 0, total: 0, next_cursor: null },
      as_of: "2026-11-26T12:00:00Z"
    });
    vi.spyOn(consoleApi, "getReferralsAndWallet").mockImplementation(async () => referralsState);
    vi.spyOn(consoleApi, "getBundles").mockResolvedValue({
      ok: true,
      catalog: [],
      owned_bundles: [ownedBundle],
      wallet_balance_cents: 1200
    });

    const claimRefSpy = vi.spyOn(consoleApi, "claimReferralCode").mockImplementation(async ({ code }) => {
      referralsState = {
        ...referralsState,
        can_claim_referral: false,
        referred_by_code: code,
        wallet: {
          ...referralsState.wallet,
          balance_cents: 1400,
          total_earned_cents: 1600
        }
      };
      return {
        ok: true,
        referral_code: code,
        bonus_cents: 200,
        wallet_balance_cents: 1400,
        message: "Welcome credit added."
      };
    });

    const redeemSpy = vi.spyOn(consoleApi, "redeemWalletPlan").mockResolvedValue({
      ok: true,
      order_id: "ord_wal_01",
      entitlement_id: "ent_wal_01",
      tier: "standard",
      spent_cents: 1200,
      remaining_balance_cents: 200,
      next_url: "/app/setup/ent_wal_01"
    });

    const claimSlotSpy = vi.spyOn(consoleApi, "claimBundleSlot").mockResolvedValue({
      ok: true,
      bundle_id: "bnd_owned_01",
      remaining_slots: 3,
      order_id: "ord_bnd_slot_01",
      entitlement_id: "ent_bnd_slot_01",
      next_url: "/app/setup/ent_bnd_slot_01"
    });

    const view1 = renderConsole(["/app/billing"]);
    await screen.findByRole("heading", { name: /Credit Wallet & Refer-a-Dev/i });
    expect(screen.getByText("$12.00")).toBeInTheDocument();
    expect(screen.getByText("GOO-INDIE99")).toBeInTheDocument();
    expect(screen.getByText(/3 invited/i)).toBeInTheDocument();
    expect(screen.getByText(/2 rewarded/i)).toBeInTheDocument();
    expect(screen.getByText(/Standard 5-App Bundle/i)).toBeInTheDocument();
    expect(screen.getByText(/of 5 app slots left/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Redeem Premium/i })).toBeDisabled();

    // Claim friend's referral code (+$2.00)
    await user.type(screen.getByLabelText(/Have a friend's referral code/i), "GOO-FRIEND2");
    await user.click(screen.getByRole("button", { name: /Claim \+\$2\.00/i }));
    await waitFor(() => {
      expect(claimRefSpy).toHaveBeenCalledWith({ code: "GOO-FRIEND2" });
    });
    await screen.findByText("$14.00");

    // 0 axe-core WCAG violations
    await runAxeCheck(view1.container);

    // Redeem Standard Plan from Wallet -> navigates to /app/setup/ent_wal_01
    await user.click(screen.getByRole("button", { name: /Redeem Standard/i }));
    await waitFor(() => {
      expect(redeemSpy).toHaveBeenCalledWith(
        expect.objectContaining({ tier: "standard" }),
        expect.any(String)
      );
      expect(screen.getByTestId("location-probe")).toHaveTextContent("/app/setup/ent_wal_01");
    });
    view1.unmount();

    // Claim 1 App Plan slot from Owned Multi-App Bundle -> navigates to /app/setup/ent_bnd_slot_01
    clearBootPromise();
    mockBootFetch(makeBoot());
    const view2 = renderConsole(["/app/billing"]);
    const claimSlotBtn = await screen.findByRole("button", { name: /Claim 1 App Plan/i });
    await user.click(claimSlotBtn);
    await waitFor(() => {
      expect(claimSlotSpy).toHaveBeenCalledWith(
        "bnd_owned_01",
        expect.objectContaining({ idempotency_key: expect.any(String) }),
        expect.any(String)
      );
      expect(screen.getByTestId("location-probe")).toHaveTextContent("/app/setup/ent_bnd_slot_01");
    });
    view2.unmount();
  });

  it("15. CheckoutPage Single App <-> Multi-App Bundles toggle + Wallet Credit Ready banner + PaymentReturnPage ?bundle_id= verify & Claim Slot #1 + CiCdAutoPushCard GitHub Actions YAML & Gradle copy/download", async () => {
    const user = userEvent.setup();

    const bundleCatalog: BundleCatalogItem[] = [
      {
        bundle_code: "STANDARD_3PACK",
        pack_size: 3,
        plan_tier: "standard",
        name: "3-Pack Standard",
        unit_price_cents: 1200,
        total_amount_cents: 3600,
        bonus_pct: 15,
        wallet_bonus_cents: 540,
        effective_per_app_cents: 1020,
        currency: "USD",
        highlight_badge: null
      },
      {
        bundle_code: "STANDARD_5PACK",
        pack_size: 5,
        plan_tier: "standard",
        name: "5-Pack Standard",
        unit_price_cents: 1200,
        total_amount_cents: 6000,
        bonus_pct: 20,
        wallet_bonus_cents: 1200,
        effective_per_app_cents: 1000,
        currency: "USD",
        highlight_badge: "Best Value"
      }
    ];

    clearBootPromise();
    mockBootFetch(makeBoot());
    vi.spyOn(consoleApi, "getReferralsAndWallet").mockResolvedValue({
      ok: true,
      referral_code: "GOO-CHK01",
      share_url: "/register?ref=GOO-CHK01",
      reward_amount_cents: 200,
      stats: { total_referrals: 0, rewarded_referrals: 0, pending_referrals: 0 },
      referred_by_code: null,
      can_claim_referral: false,
      wallet: {
        balance_cents: 1200,
        total_earned_cents: 1200,
        total_spent_cents: 0,
        currency: "USD",
        redeemable_tiers: [
          { tier: "basic", name: "Basic", amount_cents: 600, affordable: true },
          { tier: "standard", name: "Standard", amount_cents: 1200, affordable: true }
        ]
      },
      recent_entries: []
    });
    vi.spyOn(consoleApi, "getBundles").mockResolvedValue({
      ok: true,
      catalog: bundleCatalog,
      owned_bundles: [],
      wallet_balance_cents: 1200
    });
    const bundleCheckoutSpy = vi.spyOn(consoleApi, "createBundleCheckout").mockResolvedValue({
      ok: true,
      bundle_id: "bnd_new_55",
      status: "pending_payment",
      checkout_url: null,
      total_amount_cents: 6000,
      wallet_bonus_cents: 1200
    });
    const bundleVerifySpy = vi.spyOn(consoleApi, "verifyBundlePurchase").mockResolvedValue({
      ok: true,
      verified: true,
      status: "active",
      bundle: {
        id: "bnd_new_55",
        bundle_code: "STANDARD_5PACK",
        plan_tier: "standard",
        total_slots: 5,
        remaining_slots: 5,
        discount_pct: 20,
        total_amount_cents: 6000,
        wallet_bonus_cents: 1200,
        currency: "USD",
        status: "active",
        checkout_url: null,
        created_at: "2026-11-26T12:00:00Z",
        activated_at: "2026-11-26T12:01:00Z"
      },
      wallet_bonus_credited_cents: 1200,
      wallet_balance_cents: 2400
    });
    const claimSlotSpy = vi.spyOn(consoleApi, "claimBundleSlot").mockResolvedValue({
      ok: true,
      bundle_id: "bnd_new_55",
      remaining_slots: 4,
      order_id: "ord_slot1",
      entitlement_id: "ent_slot1",
      next_url: "/app/setup/ent_slot1"
    });

    // (a) CheckoutPage: Wallet Credit Ready banner + toggle to Multi-App Bundles + Checkout
    const chkView = renderConsole(["/app/start"]);
    await screen.findByText(/Wallet Credit Ready — \$12\.00 available/i);
    const bundlesTab = await screen.findByRole("tab", { name: /Multi-App Bundles/i });
    await user.click(bundlesTab);

    await screen.findByText("5-Pack Standard");
    expect(screen.getByText(/\+\$12 instant wallet credit \(\+20%\) \(= 1 extra Standard app free!\)/i)).toBeInTheDocument();
    expect(screen.getByText("3-Pack Standard")).toBeInTheDocument();
    await runAxeCheck(chkView.container);

    // Accept terms & checkout 5-Pack Standard -> routes to /app/checkout/return?bundle_id=bnd_new_55
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: /Checkout Bundle — \$60/i }));
    await waitFor(() => {
      expect(bundleCheckoutSpy).toHaveBeenCalledWith(
        expect.objectContaining({ bundle_code: "STANDARD_5PACK", accepted_terms: true }),
        expect.any(String)
      );
      expect(bundleVerifySpy).toHaveBeenCalledWith("bnd_new_55");
    });

    // PaymentReturnPage verifies bundle_id and displays activated slots + bonus credited + Claim Slot #1
    await screen.findByRole("heading", { level: 1, name: /Multi-App Bundle activated!/i });
    expect(screen.getByText(/5 of 5 slots ready/i)).toBeInTheDocument();
    expect(screen.getByText(/\+\$12\.00/)).toBeInTheDocument();
    await runAxeCheck(chkView.container);

    await user.click(screen.getByRole("button", { name: /Claim Slot #1 & Connect App/i }));
    await waitFor(() => {
      expect(claimSlotSpy).toHaveBeenCalledWith(
        "bnd_new_55",
        expect.objectContaining({ idempotency_key: expect.any(String) }),
        expect.any(String)
      );
      expect(screen.getByTestId("location-probe")).toHaveTextContent("/app/setup/ent_slot1");
    });
    chkView.unmount();

    // (b) CiCdAutoPushCard in SettingsPage (API & CI tab): GitHub Actions YAML & Gradle Task copy + download
    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: writeTextMock }
    });
    const origCreateObjectUrl = URL.createObjectURL;
    const origRevokeObjectUrl = URL.revokeObjectURL;
    const createObjectUrlMock = vi.fn().mockReturnValue("blob:mock-cicd-download");
    URL.createObjectURL = createObjectUrlMock;
    URL.revokeObjectURL = vi.fn();

    try {
      clearBootPromise();
      mockBootFetch(makeBoot());
      vi.spyOn(consoleApi, "listApiKeys").mockResolvedValue({ ok: true, items: [] });
      vi.spyOn(consoleApi, "listWebhooks").mockResolvedValue({
        ok: true,
        supported_events: ["testing.daily_milestone"],
        webhooks: []
      });
      const mockIdeBundle: IdeBundleResponse = {
        ok: true,
        campaign_id: "camp_01",
        app_package: "com.indie.focustimer1",
        app_name: "Focus Timer 1",
        version_code: 14,
        version_name: "1.4.0",
        mcp_endpoint: "https://console.gootester.com/api/mcp",
        pairing_start_endpoint: "https://console.gootester.com/api/app/agent-pair/start",
        gradle_tasks: ["gootesterUploadRelease"],
        gradle_kts: 'tasks.register("gootesterUploadRelease") { doLast { println("Uploaded!") } }',
        github_actions_yml:
          "name: GOOtester QA Auto-Push\non: [push]\njobs:\n  qa:\n    steps:\n      - run: ./gradlew assembleRelease",
        android_studio_run_config_xml: "<component />",
        mcp_json: "{}",
        agent_guide_md: "# Guide",
        files: {
          ".github/workflows/gootester-qa.yml":
            "name: GOOtester QA Auto-Push\non: [push]\njobs:\n  qa:\n    steps:\n      - run: ./gradlew assembleRelease",
          "gradle/gootester.gradle.kts": 'tasks.register("gootesterUploadRelease") { doLast { println("Uploaded!") } }'
        }
      };
      const ideSpy = vi.spyOn(consoleApi, "getIdeBundle").mockResolvedValue(mockIdeBundle);

      const ciView = renderConsole(["/app/settings?tab=api"]);
      await screen.findByRole("heading", { name: /1-Click CI\/CD Auto-Push/i });
      await waitFor(() => {
        expect(ideSpy).toHaveBeenCalledWith("camp_01", "kotlin_compose", expect.anything());
      });
      await screen.findByText(/name: GOOtester QA Auto-Push/i);
      const cicdSection = screen.getByRole("heading", { name: /1-Click CI\/CD Auto-Push/i }).closest("section")!;
      expect(within(cicdSection).getByText(/in GitHub Secrets/i)).toBeInTheDocument();
      expect(within(cicdSection).getByText(/GOOTESTER_API_KEY/)).toBeInTheDocument();

      // Copy & Download GitHub Actions YAML
      await user.click(within(cicdSection).getByRole("button", { name: /^Copy$/i }));
      await waitFor(() => {
        expect(writeTextMock).toHaveBeenCalledWith(expect.stringContaining("GOOtester QA Auto-Push"));
      });
      await user.click(
        within(cicdSection).getByRole("button", { name: /Download \.github\/workflows\/gootester-qa\.yml/i })
      );
      expect(createObjectUrlMock).toHaveBeenCalled();

      // Switch to Gradle Task tab & Download
      await user.click(within(cicdSection).getByRole("tab", { name: /Gradle Task/i }));
      await within(cicdSection).findByText(/gootesterUploadRelease/i);
      await user.click(within(cicdSection).getByRole("button", { name: /Download gradle\/gootester\.gradle\.kts/i }));
      expect(createObjectUrlMock).toHaveBeenCalledTimes(2);

      await runAxeCheck(ciView.container);
      ciView.unmount();
    } finally {
      URL.createObjectURL = origCreateObjectUrl;
      URL.revokeObjectURL = origRevokeObjectUrl;
    }
  });

  it("16. Wave V16 API Normalizers: seamlessly adapt live growth_v16.js payloads (proof_link/campaign/qa_vitals/screenshots.url, top-level redeemable_tiers/ledger/reward_model, welcome_bonus_cents, discount_pct)", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes("/api/public/proof/gtp_live_tok")) {
        return jsonResponse({
          ok: true,
          pii_redacted: true,
          production_approval_guaranteed: false,
          automated_runs_count_as_human_testers: false,
          proof_link: {
            label: "Agency Client",
            include_screenshots: true,
            expires_at: "2026-12-31T00:00:00Z",
            view_count: 9,
            last_viewed_at: "2026-11-26T12:00:00Z",
            created_at: "2026-11-20T00:00:00Z"
          },
          campaign: {
            id: "camp_v16",
            app_name: "Live Proof App",
            app_package: "com.studio.liveproof",
            version_name: "2.1.0",
            version_code: 21,
            plan_tier: "standard",
            campaign_status: "active_testing",
            elapsed_days: 11,
            target_days: 14,
            total_window_days: 16
          },
          readiness: {
            score: 88,
            max_score: 100,
            band: "on_track",
            signals: [],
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
              standby_pool_available: 4,
              last_replacement_at: null
            },
            iteration_coach: {
              releases_count: 2,
              recommended_min_releases: 2,
              latest_version_label: "v2.1.0",
              needs_iteration_update: false,
              advice: "Great iteration cadence."
            },
            as_of: "2026-11-26T12:00:00Z"
          },
          releases: [{ version_name: "2.1.0", version_code: 21, created_at: "2026-11-22T00:00:00Z" }],
          feedback_summary: { total_count: 4, resolved_count: 3, open_count: 1 },
          qa_vitals: {
            verified_runs_count: 2,
            recent_runs: [
              {
                id: "run_1",
                outcome: "passed",
                ram_status: "measured",
                ram_pss_mb: 100,
                jank_status: "measured",
                jank_pct: 1.0,
                crash_status: "measured",
                crash_count: 0,
                anr_status: "measured",
                anr_count: 0
              },
              {
                id: "run_2",
                outcome: "passed",
                ram_status: "measured",
                ram_pss_mb: 120,
                jank_status: "measured",
                jank_pct: 2.0,
                crash_status: "measured",
                crash_count: 0,
                anr_status: "measured",
                anr_count: 0
              }
            ]
          },
          screenshots: [
            {
              id: "art_1",
              version_name: "2.1.0",
              created_at: "2026-11-25T10:00:00Z",
              url: "/api/public/proof/gtp_live_tok/screenshot/art_1"
            }
          ]
        });
      }
      if (url.endsWith("/api/app/referrals")) {
        return jsonResponse({
          ok: true,
          referral_code: "GOO-LIVE01",
          share_url: "https://console.gootester.com/signup?ref=GOO-LIVE01",
          reward_model: { give_cents: 200, get_cents: 200, currency: "USD" },
          referred_by: { code: "GOO-PEER02", status: "claimed", welcome_bonus_cents: 200 },
          can_claim_referral: false,
          stats: { total_referrals: 2, rewarded_referrals: 1, pending_referrals: 1 },
          wallet: { balance_cents: 800, total_earned_cents: 800, total_spent_cents: 0, currency: "USD" },
          redeemable_tiers: [{ tier: "basic", name: "Basic", amount_cents: 600, affordable: true }],
          ledger: [{ id: "cwl_1", delta_cents: 200, entry_type: "referral_welcome", note: "Welcome", created_at: "2026-11-25T00:00:00Z" }]
        });
      }
      if (url.endsWith("/api/app/referrals/claim")) {
        return jsonResponse({
          ok: true,
          claimed: true,
          referral_code: "GOO-PEER02",
          welcome_bonus_cents: 200,
          wallet_balance_cents: 200
        });
      }
      if (url.endsWith("/api/app/bundles")) {
        return jsonResponse({
          ok: true,
          catalog: [
            {
              bundle_code: "pack_5_standard",
              name: "Studio 5-Pack · Standard",
              plan_tier: "standard",
              pack_size: 5,
              total_slots: 5,
              discount_pct: 20,
              unit_price_cents: 1200,
              total_amount_cents: 6000,
              wallet_bonus_cents: 1200,
              currency: "USD"
            }
          ],
          owned_bundles: [],
          wallet_balance_cents: 800
        });
      }
      return jsonResponse({ ok: false }, 404);
    });

    const proof = await consoleApi.getPublicProof("gtp_live_tok");
    expect(proof).not.toBeNull();
    expect(proof!.app.app_name).toBe("Live Proof App");
    expect(proof!.token_label).toBe("Agency Client");
    expect(proof!.view_count).toBe(9);
    expect(proof!.human_testing.opted_in_count).toBe(15);
    expect(proof!.human_testing.buffer_days).toBe(2);
    expect(proof!.qa_summary.verified_runs).toBe(2);
    expect(proof!.qa_summary.passed_runs).toBe(2);
    expect(proof!.qa_summary.avg_ram_pss_mb).toBe(110);
    expect(proof!.qa_summary.avg_jank_pct).toBe(1.5);
    expect(proof!.feedback_summary).toEqual({ total: 4, resolved: 3, open: 1 });
    expect(proof!.screenshots[0]?.raw_url).toBe("/api/public/proof/gtp_live_tok/screenshot/art_1");

    const refData = await consoleApi.getReferralsAndWallet();
    expect(refData).not.toBeNull();
    expect(refData!.reward_amount_cents).toBe(200);
    expect(refData!.referred_by_code).toBe("GOO-PEER02");
    expect(refData!.wallet.redeemable_tiers).toHaveLength(1);
    expect(refData!.recent_entries).toHaveLength(1);

    const claimed = await consoleApi.claimReferralCode({ code: "GOO-PEER02" });
    expect(claimed.bonus_cents).toBe(200);
    expect(claimed.message).toMatch(/Welcome credit/i);

    const bundles = await consoleApi.getBundles();
    expect(bundles).not.toBeNull();
    expect(bundles!.catalog[0]?.bonus_pct).toBe(20);
    expect(bundles!.catalog[0]?.effective_per_app_cents).toBe(960);
    expect(bundles!.catalog[0]?.highlight_badge).toBe("Best Value");
  });
});
