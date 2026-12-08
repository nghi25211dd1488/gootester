import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { z } from "zod";
import { SafeInlineText } from "../components/SafeInlineText";
import {
  apiErrorEnvelopeSchema,
  loginFormSchema,
  playOptInUrlSchema,
  registerFormSchema
} from "../api/schemas";
import { extractSafeApiError } from "../api/safeError";
import { apiClient } from "../api/client";
import type { PublicSummaryResponse } from "../api/types";
import { AuthProvider } from "../hooks/useAuth";
import { AppRouter, preloadRouteForPathname } from "../app/router";
import { isStagingHostname } from "../lib/seoHead";
import {
  BLOG_TOPIC_SEO,
  CANONICAL_GOOGLE_GROUP,
  CORE_ROUTE_SEO,
  EDITORIAL_TEAM_NAME
} from "../../../src/lib/seo_titles.js";
import { FAQ_ITEMS } from "../content/copy";

function renderAppAt(path: string, summaryResponse?: PublicSummaryResponse) {
  vi.spyOn(apiClient, "getMe").mockResolvedValue({ ok: true, authenticated: false, user: null });
  vi.spyOn(apiClient, "getPublicSummary").mockReturnValue(
    summaryResponse ? Promise.resolve(summaryResponse) : new Promise(() => {})
  );
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } }
  });
  return render(
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <MemoryRouter initialEntries={[path]}>
          <AppRouter />
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

describe("SEO/GEO Rescue V2 — Frontend Performance, WRS Hydration, CSP & Content Parity", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("SafeInlineText renders **bold** and `code` as pure React nodes with zero HTML/XSS injection or inline styles", () => {
    const payload =
      "Use **Play Console** and run `adb shell dumpsys meminfo` or **`keytool`** — never inject <img src=x onerror=alert(1)> or <script>evil()</script>.";
    const { container } = render(<SafeInlineText text={payload} />);

    expect(container.querySelectorAll("strong")).toHaveLength(2);
    expect(container.querySelectorAll("code.gt-inline-code")).toHaveLength(2);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("[style]")).toBeNull();
    expect(container.textContent).not.toContain("**");
    expect(container.textContent).not.toContain("`");
    expect(container.textContent).toContain("<img src=x onerror=alert(1)>");
  });

  it("SafeInlineText keeps asterisks inside code spans literal", () => {
    const { container } = render(
      <SafeInlineText text="Run `grep '**pattern**' file.txt` for **exact** matching." />
    );
    const code = container.querySelector("code.gt-inline-code");
    expect(code?.textContent).toBe("grep '**pattern**' file.txt");
    const strong = container.querySelector("strong");
    expect(strong?.textContent).toBe("exact");
  });

  it("Zod v4 configures jitless: true before schema parsing (0 CSP eval violations) and safeError parses envelopes cleanly", () => {
    expect(z.config().jitless).toBe(true);

    expect(loginFormSchema.safeParse({ email: "dev@example.test", password: "password123" }).success).toBe(true);
    expect(
      registerFormSchema.safeParse({
        name: "Indie Dev",
        email: "dev@example.test",
        password: "password123",
        acceptedTerms: true
      }).success
    ).toBe(true);
    expect(
      playOptInUrlSchema.safeParse("https://play.google.com/apps/testing/com.example.demo").success
    ).toBe(true);
    expect(
      apiErrorEnvelopeSchema.safeParse({
        ok: false,
        error: { code: "BAD_INPUT", message: "Invalid payload" }
      }).success
    ).toBe(true);

    const parsedErr = extractSafeApiError(
      400,
      { ok: false, error: { code: "RATE_LIMIT", message: "Slow down", request_id: "req_123" } },
      "req_hdr",
      "60"
    );
    expect(parsedErr).toEqual({
      code: "RATE_LIMIT",
      message: "Slow down",
      requestId: "req_123",
      fieldErrors: undefined,
      retryAfterSec: 60
    });
  });

  it("preloadRouteForPathname eliminates WRS 'Loading...' blanking across all core & detail templates", async () => {
    const paths = [
      "/frameworks/replit-agent-android",
      "/frameworks/flutterflow",
      "/frameworks/nativescript",
      "/tools/android-15-16kb-bundle-auditor",
      "/errors/item-not-found-testing-url",
      "/errors/billing-library-version-deprecated-upgrade-required",
      "/errors/app-stuck-in-review-more-than-7-days",
      "/declarations/health-apps-declaration",
      "/declarations/play-age-signals-and-minor-safety",
      "/compare/gootester-vs-testers-community",
      "/compare/google-play-vs-apple-app-store-indie-2026",
      "/hire-12-google-play-testers",
      "/android-closed-testing-qa-dashboard",
      "/blog",
      "/blog/google-play-12-testers-14-days-complete-guide",
      "/blog/testers-community-alternatives-google-play-12-testers-2026",
      "/blog/google-play-vs-apple-app-store-indie-developer-guide-2026",
      "/blog/topic/policy-compliance",
      "/methodology",
      "/faq",
      "/legal/refund",
      "/vi"
    ];

    for (const p of paths) {
      await preloadRouteForPathname(p);
      const { container, unmount } = renderAppAt(p);
      expect(container.textContent).not.toContain("Loading...");
      const h1 = container.querySelector("h1");
      expect(h1, `Expected synchronous <h1> on ${p}`).not.toBeNull();
      expect((h1?.textContent || "").trim().length).toBeGreaterThan(5);
      // Verify zero raw **bold** markdown leakage in prose (excluding literal <code>/<pre> snippets like `align 2**14`)
      const proseClone = container.cloneNode(true) as HTMLElement;
      proseClone.querySelectorAll("code, pre").forEach((el) => el.remove());
      expect(proseClone.textContent || "", `Raw ** leaked on ${p}`).not.toMatch(/\*\*[^*\n]+\*\*/);
      unmount();
    }
  });

  it("/blog paginates cleanly to 12 guides per page instead of dumping all 80 cards", async () => {
    await preloadRouteForPathname("/blog");
    const { container, unmount } = renderAppAt("/blog");
    const cards = container.querySelectorAll("article.gt-blog-card");
    expect(cards.length).toBeLessThanOrEqual(12);
    expect(cards.length).toBeGreaterThan(0);
    expect(screen.getByRole("navigation", { name: /Blog pagination/i })).toBeInTheDocument();
    expect(document.title).toBe(CORE_ROUTE_SEO["/blog"]?.title);
    expect(document.querySelector('meta[name="description"]')?.getAttribute("content")).toBe(
      CORE_ROUTE_SEO["/blog"]?.description
    );
    unmount();
  });

  it("/faq renders all canonical FAQ answers visibly by default, uses canonical Google Group, and has zero /legal/refunds links", async () => {
    await preloadRouteForPathname("/faq");
    const { container, unmount } = renderAppAt("/faq");
    const panels = container.querySelectorAll(".gt-faq-panel");
    expect(panels.length).toBe(FAQ_ITEMS.length);
    expect(container.textContent).toContain(CANONICAL_GOOGLE_GROUP);
    expect(container.textContent).not.toContain("testers@gootester.com");
    expect(container.querySelectorAll('a[href="/legal/refunds"]').length).toBe(0);
    expect(container.querySelectorAll('a[href="/legal/refund"]').length).toBeGreaterThan(0);
    expect(document.title).toBe(CORE_ROUTE_SEO["/faq"]?.title);
    unmount();
  });

  it("/methodology includes #editorial-team provenance anchor and synced metadata", async () => {
    await preloadRouteForPathname("/methodology");
    const { container, unmount } = renderAppAt("/methodology");
    const teamSection = container.querySelector("#editorial-team");
    expect(teamSection).not.toBeNull();
    expect(teamSection?.textContent).toContain(EDITORIAL_TEAM_NAME);
    expect(teamSection?.textContent).toContain(CANONICAL_GOOGLE_GROUP);
    expect(document.title).toBe(CORE_ROUTE_SEO["/methodology"]?.title);
    unmount();
  });

  it("/legal/refund avoids CLS approval-warning flash while loading and links only to /legal/refund", async () => {
    await preloadRouteForPathname("/legal/refund");
    const { container, unmount } = renderAppAt("/legal/refund");
    expect(container.textContent).not.toContain("Approval-gated legal text");
    expect(container.querySelectorAll('a[href="/legal/refunds"]').length).toBe(0);
    expect(document.title).toBe(CORE_ROUTE_SEO["/legal/refund"]?.title);
    unmount();
  });

  it("/blog/topic/policy-compliance matches shared BLOG_TOPIC_SEO metadata cleanly", async () => {
    await preloadRouteForPathname("/blog/topic/policy-compliance");
    const { unmount } = renderAppAt("/blog/topic/policy-compliance");
    expect(document.title).toBe(BLOG_TOPIC_SEO["policy-compliance"]?.title);
    expect(document.querySelector('meta[name="description"]')?.getAttribute("content")).toBe(
      BLOG_TOPIC_SEO["policy-compliance"]?.description
    );
    unmount();
  });

  it("CLS guard: /legal/privacy isolates policy version on a single nowrap row and places unapproved banner below .gt-split-layout", async () => {
    const unapprovedSummary: PublicSummaryResponse = {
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
      observed_approved_devices: 1,
      total_registered_devices: 1,
      scope_note: "test",
      as_of: "2026-11-27T00:00:00Z",
      policy_versions: {
        terms: "v12-draft-pending-owner-approval",
        privacy: "v12-draft-pending-owner-approval",
        refund: "v12-draft-pending-owner-approval",
        owner_approved: false
      },
      pricing: {
        basic: { name: "Basic", amount_cents: 600, currency: "USD", testers_target: 12, duration_days: 14, buffer_days: 0, available: false },
        standard: { name: "Standard", amount_cents: 1200, currency: "USD", testers_target: 15, duration_days: 14, buffer_days: 2, available: false },
        premium: { name: "Premium", amount_cents: 2000, currency: "USD", testers_target: 25, duration_days: 21, buffer_days: 3, available: false }
      }
    };

    await preloadRouteForPathname("/legal/privacy");
    const { container, unmount } = renderAppAt("/legal/privacy", unapprovedSummary);
    await waitFor(() => {
      expect(container.textContent).toContain("v12-draft-pending-owner-approval");
    });
    expect(container.querySelector(".gt-legal-version-line")).not.toBeNull();
    const splitLayout = container.querySelector(".gt-split-layout");
    const alertBanner = container.querySelector('[role="alert"]');
    expect(splitLayout).not.toBeNull();
    expect(alertBanner).not.toBeNull();
    // AlertBanner must appear AFTER .gt-split-layout in DOM order (zero above-the-fold CLS)
    expect(
      Boolean(
        splitLayout &&
          alertBanner &&
          (splitLayout.compareDocumentPosition(alertBanner) & Node.DOCUMENT_POSITION_FOLLOWING)
      )
    ).toBe(true);
    unmount();

    // Pricing page: keeps all 3 .gt-plan-card cards when allUnavailable=true & places status banners below grid
    await preloadRouteForPathname("/pricing");
    const pricing = renderAppAt("/pricing", unapprovedSummary);
    await waitFor(() => {
      expect(pricing.container.querySelectorAll("article.gt-plan-card").length).toBe(3);
    });
    const grid = pricing.container.querySelector(".gt-grid-3");
    const unavailBanner = pricing.container.querySelector('[role="alert"]');
    const policyBanner = pricing.container.querySelector('[role="status"]');
    expect(grid).not.toBeNull();
    expect(unavailBanner).not.toBeNull();
    expect(policyBanner).not.toBeNull();
    expect(
      Boolean(
        grid &&
          unavailBanner &&
          (grid.compareDocumentPosition(unavailBanner) & Node.DOCUMENT_POSITION_FOLLOWING)
      )
    ).toBe(true);
    expect(
      Boolean(
        grid &&
          policyBanner &&
          (grid.compareDocumentPosition(policyBanner) & Node.DOCUMENT_POSITION_FOLLOWING)
      )
    ).toBe(true);
    pricing.unmount();
  });

  it("isStagingHostname detects staging.* hostnames so CSR never emits staging canonical tags", () => {
    expect(isStagingHostname("staging.gootester.com")).toBe(true);
    expect(isStagingHostname("staging-dashboard.gootester.com")).toBe(true);
    expect(isStagingHostname("staging-admin.gootester.com")).toBe(true);
    expect(isStagingHostname("gootester.com")).toBe(false);
    expect(isStagingHostname("dashboard.gootester.com")).toBe(false);
  });
});
