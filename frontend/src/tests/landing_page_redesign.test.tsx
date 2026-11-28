import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import axe from "axe-core";
import { apiClient } from "../api/client";
import type { PublicSummaryResponse } from "../api/types";
import { AuthProvider } from "../hooks/useAuth";
import { LandingPage } from "../routes/public/LandingPage";
import { CANONICAL_GOOGLE_GROUP } from "../../../src/lib/seo_titles.js";
import { FAQ_ITEMS } from "../content/copy";

function makeSummaryResponse(overrides: Partial<PublicSummaryResponse> = {}): PublicSummaryResponse {
  return {
    ok: true,
    platform: "gootester",
    api_version: "12.2",
    payment_provider: "dodo",
    payment_environment: "test",
    default_google_group: CANONICAL_GOOGLE_GROUP,
    capabilities: {
      automated_device_qa: true,
      human_closed_testing_coordination: true,
      automated_runs_count_as_human_testers: false,
      production_approval_guaranteed: false
    },
    observed_approved_devices: 2,
    total_registered_devices: 2,
    scope_note: "Capacity assigned from verified availability.",
    as_of: "2026-11-28T08:00:00Z",
    pricing: {
      basic: {
        name: "Basic",
        amount_cents: 600,
        currency: "USD",
        testers_target: 12,
        duration_days: 14,
        buffer_days: 0,
        available: true
      },
      standard: {
        name: "Standard",
        amount_cents: 1200,
        currency: "USD",
        testers_target: 15,
        duration_days: 14,
        buffer_days: 2,
        available: true
      },
      premium: {
        name: "Premium",
        amount_cents: 2000,
        currency: "USD",
        testers_target: 25,
        duration_days: 21,
        buffer_days: 3,
        available: true
      }
    },
    ...overrides
  };
}

function renderLanding(summaryImpl?: () => Promise<PublicSummaryResponse>) {
  vi.spyOn(apiClient, "getMe").mockResolvedValue({ ok: true, authenticated: false, user: null });
  vi.spyOn(apiClient, "getPublicSummary").mockImplementation(
    summaryImpl ?? (async () => makeSummaryResponse())
  );
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false, retryDelay: 0 }, mutations: { retry: false } }
  });
  return render(
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <MemoryRouter initialEntries={["/"]}>
          <LandingPage />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

describe("LandingPage Redesign — 12tester Visual Architecture & GOOtester Contracts", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders synchronous <h1 id='landing-hero-heading'>, zero Loading... flash, zero inline [style], zero raw markdown, and truthful disclaimers", async () => {
    const { container } = renderLanding();

    const h1 = container.querySelector("h1#landing-hero-heading");
    expect(h1).not.toBeNull();
    expect(h1?.textContent).toMatch(/12–25 real/i);
    expect(container.textContent).not.toContain("Loading...");

    await waitFor(() => {
      expect(screen.getByText("$12")).toBeInTheDocument();
    });

    // Strict CSP invariant: ZERO inline style attributes across the entire rendered DOM
    expect(container.querySelectorAll("[style]")).toHaveLength(0);

    // 3D mascot image renders cleanly in Hero / Bento / Finale with non-empty alt on primary cards
    const mascot3dImgs = Array.from(
      container.querySelectorAll('img[src="/assets/brand/mascot-goo-3d.png"]')
    ) as HTMLImageElement[];
    expect(mascot3dImgs.length).toBeGreaterThanOrEqual(2);
    const heroMascot = container.querySelector(
      '.gt-lp-phone-card img[src="/assets/brand/mascot-goo-3d.png"]'
    ) as HTMLImageElement | null;
    expect(heroMascot).not.toBeNull();
    expect((heroMascot?.getAttribute("alt") || "").trim().length).toBeGreaterThan(5);
    const finaleMascot = container.querySelector(
      '.gt-lp-finale-badge img[src="/assets/brand/mascot-goo-3d.png"]'
    ) as HTMLImageElement | null;
    expect(finaleMascot).not.toBeNull();
    expect((finaleMascot?.getAttribute("alt") || "").trim().length).toBeGreaterThan(5);

    // Zero raw **bold** markdown leakage in prose
    const proseClone = container.cloneNode(true) as HTMLElement;
    proseClone.querySelectorAll("code, pre").forEach((el) => el.remove());
    expect(proseClone.textContent || "").not.toMatch(/\*\*[^*\n]+\*\*/);

    // Canonical Google Group, Vibe-Coding hub link & Refund link invariants
    const text = container.textContent || "";
    expect(text).toContain(CANONICAL_GOOGLE_GROUP);
    expect(text).toContain("Illustrative");
    expect(container.querySelectorAll('a[href="/vibe-coding-android-publishing"]').length).toBeGreaterThanOrEqual(1);
    expect(container.querySelectorAll('a[href="/legal/refund"]').length).toBeGreaterThan(0);
    expect(container.querySelectorAll('a[href="/legal/refunds"]')).toHaveLength(0);

    // Forbidden truthfulness & competitor strings
    const lower = text.toLowerCase();
    for (const forbidden of [
      "guaranteed approval",
      "100% approval",
      "money-back guarantee",
      "applime",
      "12tester.com",
      "razorpay",
      "10,000 apps",
      "testers@gootester.com"
    ]) {
      expect(lower).not.toContain(forbidden);
    }
  });

  it("hydrates live server pricing (Basic, highlighted Standard, Premium) and degrades cleanly on error without fake prices", async () => {
    const first = renderLanding();

    await waitFor(() => {
      expect(screen.getByText("$6")).toBeInTheDocument();
      expect(screen.getByText("$12")).toBeInTheDocument();
      expect(screen.getByText("$20")).toBeInTheDocument();
    });

    // Hero primary CTA & Finale CTA hydrate truthfully to "Get testers from $6"
    const liveCtas = screen.getAllByRole("link", { name: /Get testers from \$6/i });
    expect(liveCtas).toHaveLength(2);

    expect(screen.getByText("Best value")).toBeInTheDocument();
    const featuredCard = first.container.querySelector(".gt-lp-tier-card--featured");
    expect(featuredCard).not.toBeNull();
    expect(featuredCard?.textContent).toContain("Standard");
    expect(featuredCard?.textContent).toContain("15 testers");
    first.unmount();

    // Loading state shows 3 CLS-safe skeleton cards & falls back to "Get started" (no $6)
    const pending = renderLanding(() => new Promise(() => {}));
    expect(pending.container.querySelectorAll(".gt-plan-card--skeleton")).toHaveLength(3);
    expect(pending.container.querySelector(".gt-lp-hero .gt-lp-pill-primary")?.textContent).toContain("Get started");
    expect(pending.container.querySelector(".gt-lp-hero .gt-lp-pill-primary")?.textContent).not.toContain("$6");
    pending.unmount();

    // Error state: zero fake fallback plan prices rendered & Hero CTA falls back to "Get started"
    const errored = renderLanding(() => Promise.reject(new Error("Network offline")));
    await waitFor(
      () => {
        expect(screen.getByText(/Live pricing temporarily unavailable/i)).toBeInTheDocument();
      },
      { timeout: 3000 }
    );
    const pricingSection = errored.container.querySelector("section#pricing");
    expect(pricingSection?.textContent || "").not.toMatch(/\$6\b|\$12\b|\$20\b/);
    const erroredHeroCta = errored.container.querySelector(".gt-lp-hero .gt-lp-pill-primary");
    expect(erroredHeroCta?.textContent).toContain("Get started");
    expect(erroredHeroCta?.textContent).not.toContain("$6");
    errored.unmount();

    // Capacity-paused tier renders unavailable CTA honestly
    const paused = renderLanding(async () =>
      makeSummaryResponse({
        pricing: {
          basic: { name: "Basic", amount_cents: 600, currency: "USD", testers_target: 12, duration_days: 14, buffer_days: 0, available: true },
          standard: { name: "Standard", amount_cents: 1200, currency: "USD", testers_target: 15, duration_days: 14, buffer_days: 2, available: false },
          premium: { name: "Premium", amount_cents: 2000, currency: "USD", testers_target: 25, duration_days: 21, buffer_days: 3, available: true }
        }
      })
    );
    await waitFor(() => {
      expect(screen.getByRole("link", { name: /Capacity unavailable · Contact support/i })).toBeInTheDocument();
    });
    paused.unmount();
  });

  it("switches interactive Day-by-Day timeline tabs and toggles Pause motion, Marquee Pause, and Pause timeline", async () => {
    const user = userEvent.setup();
    const { container } = renderLanding();

    // Hero Pause motion toggle + InteractiveEarthGlobe canvas verification
    const heroPauseBtn = screen.getByRole("button", { name: /Pause motion/i });
    const heroVisual = container.querySelector(".gt-lp-hero-visual");
    const globeCanvas = container.querySelector(".gt-lp-hero-visual canvas.gt-lp-globe-canvas");
    expect(globeCanvas).not.toBeNull();
    expect(globeCanvas).toHaveAttribute("width", "840");
    expect(globeCanvas).toHaveAttribute("height", "840");
    expect(globeCanvas).toHaveAttribute("data-paused", "false");
    expect(heroPauseBtn).toHaveAttribute("aria-pressed", "false");
    expect(heroVisual).toHaveAttribute("data-paused", "false");

    // Pointer drag interaction works safely without throwing or injecting inline styles
    if (globeCanvas) {
      fireEvent.pointerDown(globeCanvas, { clientX: 120, pointerId: 1 });
      fireEvent.pointerMove(globeCanvas, { clientX: 165, pointerId: 1 });
      fireEvent.pointerUp(globeCanvas, { clientX: 165, pointerId: 1 });
    }

    await user.click(heroPauseBtn);
    expect(heroPauseBtn).toHaveAttribute("aria-pressed", "true");
    expect(heroVisual).toHaveAttribute("data-paused", "true");
    expect(globeCanvas).toHaveAttribute("data-paused", "true");
    expect(container.querySelectorAll("[style]")).toHaveLength(0);

    // Marquee Pause toggle
    const marqueePauseBtn = screen.getByRole("button", { name: /Pause stack and capability marquee/i });
    const marqueeStack = container.querySelector(".gt-lp-marquee-stack");
    expect(marqueePauseBtn).toHaveAttribute("aria-pressed", "false");
    expect(marqueeStack).toHaveAttribute("data-paused", "false");
    await user.click(marqueePauseBtn);
    expect(marqueePauseBtn).toHaveAttribute("aria-pressed", "true");
    expect(marqueeStack).toHaveAttribute("data-paused", "true");

    // Timeline Pause toggle
    const timelinePauseBtn = screen.getByRole("button", { name: /Pause timeline/i });
    const timelineBox = container.querySelector(".gt-lp-timeline-box");
    expect(timelinePauseBtn).toHaveAttribute("aria-pressed", "false");
    expect(timelineBox).toHaveAttribute("data-paused", "false");
    await user.click(timelinePauseBtn);
    expect(timelinePauseBtn).toHaveAttribute("aria-pressed", "true");
    expect(timelineBox).toHaveAttribute("data-paused", "true");

    // Interactive Day-by-Day tabs & 16-day tile activation
    const tab1 = screen.getByRole("tab", { name: /Day 1 Setup/i });
    const tab2 = screen.getByRole("tab", { name: /Day 7 Real feedback/i });
    const tab4 = screen.getByRole("tab", { name: /Day 16\+ Built-in buffer/i });
    expect(tab1).toHaveAttribute("aria-selected", "true");
    expect(container.querySelectorAll('.gt-lp-cal-tile[data-active="true"]')).toHaveLength(1);

    await user.click(tab2);
    expect(tab2).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel", { name: /Day 7 Real feedback/i })).toHaveTextContent(
      /Review real feedback and ship an iterative v2 build/i
    );
    expect(container.querySelectorAll('.gt-lp-cal-tile[data-active="true"]')).toHaveLength(7);

    // Keyboard End key jumps to Day 16+ buffer stage
    tab2.focus();
    await user.keyboard("{End}");
    expect(tab4).toHaveAttribute("aria-selected", "true");
    expect(container.querySelectorAll('.gt-lp-cal-tile[data-active="true"]')).toHaveLength(16);
  });

  it("drives BentoCohortWorkbench simulation modes, Streak Shield backfill, and device slot inspector", async () => {
    const user = userEvent.setup();
    const { container } = renderLanding();

    // Window header & default Standard (15) mode
    expect(screen.getByText("Closed Track Cohort")).toBeInTheDocument();
    expect(screen.getByText("com.yourapp.android")).toBeInTheDocument();
    expect(screen.getByText("Zero Passwords")).toBeInTheDocument();

    const basicBtn = screen.getByRole("button", { name: "Basic (12)" });
    const standardBtn = screen.getByRole("button", { name: "Standard (15)" });
    const dropoutBtn = screen.getByRole("button", { name: "Simulate Dropout" });

    expect(standardBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/15 \/ 12 min · \+3 Buffer Active/i)).toBeInTheDocument();
    expect(container.querySelectorAll(".gt-lp-cohort-matrix .gt-lp-slot-btn")).toHaveLength(15);

    // Switch to Basic (12) -> standby slots #13-#15 show Buffer locked state
    await user.click(basicBtn);
    expect(basicBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/12 \/ 12 min · Exact threshold/i)).toBeInTheDocument();
    const standby13Btn = screen.getByRole("button", { name: /#13.*Standby #13/i });
    await user.click(standby13Btn);
    expect(standby13Btn).toHaveAttribute("aria-pressed", "true");
    const inspector = container.querySelector(".gt-lp-cohort-inspector");
    expect(inspector).not.toBeNull();
    expect(inspector?.textContent).toContain("Standby #13");
    expect(inspector?.textContent).toContain("Basic (12)");
    expect(inspector?.textContent).toContain("Physical ARM64 QA: Tracked apart");

    // Switch back to Standard (15)
    await user.click(standardBtn);
    expect(standardBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/15 \/ 12 min · \+3 Buffer Active/i)).toBeInTheDocument();

    // Switch to Simulate Dropout -> #07 Dropped Day 6, Streak Shield Banner + #13 Auto-Backfill
    await user.click(dropoutBtn);
    expect(dropoutBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/14 \/ 12 min · Streak Protected/i)).toBeInTheDocument();
    expect(screen.getByText(/Streak Shield -> Standby #13 auto-activated/i)).toBeInTheDocument();

    const slot07Btn = screen.getByRole("button", { name: /#07.*Moto Edge/i });
    expect(slot07Btn.textContent).toContain("Dropped Day 6");
    expect(standby13Btn.textContent).toContain("Auto-Backfill");

    await user.click(slot07Btn);
    expect(slot07Btn).toHaveAttribute("aria-pressed", "true");
    expect(inspector?.textContent).toContain("#07 · Moto Edge");
    expect(inspector?.textContent).toContain("Android 14");
    expect(inspector?.textContent).toContain(CANONICAL_GOOGLE_GROUP);
    expect(inspector?.textContent).toContain("Backfilled by Standby #13");
    expect(container.querySelectorAll("[style]")).toHaveLength(0);
  });

  it("drives BentoReadinessWorkbench live gauge, signal toggles, Q1/Q2/Q3 Co-Pilot tabs, and tactile mini-cards", async () => {
    const user = userEvent.setup();
    const { container } = renderLanding();

    // Default 100/100 Strong evidence kit
    expect(screen.getByText("100/100")).toBeInTheDocument();
    expect(screen.getByText("Strong evidence kit")).toBeInTheDocument();
    expect(container.querySelector(".gt-lp-gauge-arc--100")).not.toBeNull();

    // Toggle Iterative v2 AAB off -> score drops 100 -> 80 and badge switches to Ship fixes first
    const v2Toggle = screen.getByRole("button", { name: /Iterative v2 AAB/i });
    expect(v2Toggle).toHaveAttribute("aria-pressed", "true");
    await user.click(v2Toggle);
    expect(v2Toggle).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("80/100")).toBeInTheDocument();
    expect(screen.getByText("Ship fixes first")).toBeInTheDocument();
    expect(container.querySelector(".gt-lp-gauge-arc--80")).not.toBeNull();

    // Switch Q1 -> Q2 -> Q3 Co-Pilot tabs
    const q1Tab = screen.getByRole("tab", { name: "Q1 Recruitment" });
    const q2Tab = screen.getByRole("tab", { name: "Q2 Engagement" });
    const q3Tab = screen.getByRole("tab", { name: "Q3 Changes" });
    const copilotPanel = screen.getByRole("tabpanel", { name: /Q1 Recruitment/i });
    expect(q1Tab).toHaveAttribute("aria-selected", "true");
    expect(copilotPanel).toHaveTextContent(CANONICAL_GOOGLE_GROUP);

    await user.click(q2Tab);
    expect(q2Tab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel", { name: /Q2 Engagement/i })).toHaveTextContent(
      /attributable notes by versionCode/i
    );

    await user.click(q3Tab);
    expect(q3Tab).toHaveAttribute("aria-selected", "true");
    const q3Panel = screen.getByRole("tabpanel", { name: /Q3 Changes/i });
    expect(q3Panel).toHaveTextContent(/Version 1\.2\.0 resolved the Day-4 onboarding crash/i);
    // Inline warning appears when Iterative v2 AAB is toggled off on Q3 Changes
    expect(q3Panel).toHaveTextContent(/Iterative v2 AAB is toggled off/i);

    // Toggling additional signals below 60 triggers High rejection risk
    await user.click(screen.getByRole("button", { name: /0 Fatal Crashes/i }));
    await user.click(screen.getByRole("button", { name: /16 KB \/ API 36/i }));
    expect(screen.getByText("50/100")).toBeInTheDocument();
    expect(screen.getByText("High rejection risk")).toBeInTheDocument();
    expect(container.querySelector(".gt-lp-gauge-arc--50")).not.toBeNull();

    // Upgraded tactile Bento mini-dashboard cards underneath
    expect(screen.getByText("Auto-Backfill")).toBeInTheDocument();
    expect(screen.getByText("12/12 min protected")).toBeInTheDocument();
    expect(screen.getByText("15 Standard +2d")).toBeInTheDocument();
    expect(
      container.querySelector('.gt-lp-subfeature-link[href="/tools/android-15-16kb-bundle-auditor"]')
    ).not.toBeNull();
    expect(container.querySelectorAll("[style]")).toHaveLength(0);
  });

  it("toggles FAQ accordion items cleanly and updates Account Eligibility Quick-Check", async () => {
    const user = userEvent.setup();
    renderLanding();

    const firstFaqBtn = screen.getByRole("button", { name: FAQ_ITEMS[0]!.question });
    const secondFaqBtn = screen.getByRole("button", { name: FAQ_ITEMS[1]!.question });
    expect(firstFaqBtn).toHaveAttribute("aria-expanded", "true");
    expect(secondFaqBtn).toHaveAttribute("aria-expanded", "false");

    await user.click(secondFaqBtn);
    expect(secondFaqBtn).toHaveAttribute("aria-expanded", "true");
    expect(firstFaqBtn).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText(/As long as your project builds a valid Android App Bundle/i)).toBeInTheDocument();

    // Collapse active FAQ item
    await user.click(secondFaqBtn);
    expect(secondFaqBtn).toHaveAttribute("aria-expanded", "false");

    // Eligibility advisor updates recommendation
    await user.click(screen.getByRole("button", { name: /Organization \(D-U-N-S\)/i }));
    expect(screen.getByText(/Exempt from mandatory 12-tester gate/i)).toBeInTheDocument();
  });

  it("passes axe-core WCAG 2.2 AA check with 0 violations", async () => {
    const { container } = renderLanding();

    await waitFor(() => {
      expect(screen.getByText("$12")).toBeInTheDocument();
    });

    const results = await axe.run(container, {
      rules: {
        // jsdom does not compute visual CSS color contrast; contrast is enforced in design tokens & site.css
        "color-contrast": { enabled: false }
      }
    });
    expect(results.violations).toEqual([]);
  });
});
