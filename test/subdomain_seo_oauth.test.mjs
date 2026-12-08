/**
 * GOOtester V12 — Subdomain Routing, Google OAuth Cross-Subdomain Session,
 * Edge SEO Metadata, JSON-LD Structured Data, Sitemap & GSC Verification Tests.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import worker from "../src/worker.js";
import { createMigratedD1 } from "./helpers/local_d1.mjs";
import { bootstrapInitialAdmin } from "../src/lib/auth_security.js";

const DIST_DIR = path.join(process.cwd(), "dist");
const PUBLIC_DIR = path.join(process.cwd(), "public");

function createAssetsBinding(dir = PUBLIC_DIR) {
  return {
    async fetch(req) {
      const u = new URL(req.url);
      const rel = u.pathname === "/" ? "/index.html" : u.pathname;
      const safeRel = path.normalize(rel).replace(/^(\.\.[/\\])+/, "");
      let abs = path.join(DIST_DIR, safeRel);
      if (!abs.startsWith(DIST_DIR) || !fs.existsSync(abs) || fs.statSync(abs).isDirectory()) {
        abs = path.join(dir, safeRel);
        if (!abs.startsWith(dir) || !fs.existsSync(abs) || fs.statSync(abs).isDirectory()) {
          return new Response("Not Found", { status: 404 });
        }
      }
      return new Response(fs.readFileSync(abs), {
        status: 200,
        headers: {
          "Content-Type": safeRel.endsWith(".html")
            ? "text/html; charset=utf-8"
            : safeRel.endsWith(".css")
              ? "text/css; charset=utf-8"
              : "application/javascript; charset=utf-8"
        }
      });
    }
  };
}

function buildProdLikeEnv(db, overrides = {}) {
  const delivered = [];
  return {
    DB: db,
    ASSETS: createAssetsBinding(),
    APP_ENV: "production",
    DODO_ENV: "test",
    PUBLIC_ORIGIN: "https://gootester.com",
    DASHBOARD_ORIGIN: "https://dashboard.gootester.com",
    ADMIN_ORIGIN: "https://admin.gootester.com",
    COOKIE_DOMAIN: ".gootester.com",
    GSC_VERIFICATION_TOKEN: "ytrMS-apUyXuT6sQHMmQWT1U1WMI53W-5wmYw-_V1sI",
    ALLOWED_ORIGINS:
      "https://gootester.com,https://www.gootester.com,https://dashboard.gootester.com,https://admin.gootester.com,https://totentung.tech,https://gootester.totentung.tech",
    GOOGLE_CLIENT_ID: "synthetic-google-client-id.apps.googleusercontent.com",
    GOOGLE_CLIENT_SECRET: "synthetic-google-secret",
    GITHUB_CLIENT_ID: "synthetic-github-client-id",
    GITHUB_CLIENT_SECRET: "synthetic-github-secret",
    EMAIL_DELIVERY_HOOK: async (m) => delivered.push(m),
    __delivered: delivered,
    ...overrides
  };
}

function getSetCookies(resp) {
  if (typeof resp.headers.getSetCookie === "function") {
    return resp.headers.getSetCookie();
  }
  const single = resp.headers.get("Set-Cookie");
  return single ? [single] : [];
}

function getCookiePair(resp, name) {
  for (const sc of getSetCookies(resp)) {
    if (sc && sc.startsWith(`${name}=`)) return sc.split(";")[0];
  }
  return "";
}

test("SUBDOMAIN-1: Host isolation, legacy 301 cutover, and cross-subdomain redirects across gootester.com, dashboard.gootester.com, and admin.gootester.com", async () => {
  const db = createMigratedD1();
  const env = buildProdLikeEnv(db);
  try {
    // 1. www.gootester.com -> 301 to gootester.com
    const wwwResp = await worker.fetch(new Request("https://www.gootester.com/pricing?ref=nav"), env);
    assert.equal(wwwResp.status, 301);
    assert.equal(wwwResp.headers.get("Location"), "https://gootester.com/pricing?ref=nav");

    // 2. Legacy totentung.tech -> 301 cutover to gootester.com / dashboard.gootester.com / admin.gootester.com
    const legRoot = await worker.fetch(new Request("https://totentung.tech/how-it-works"), env);
    assert.equal(legRoot.status, 301);
    assert.equal(legRoot.headers.get("Location"), "https://gootester.com/how-it-works");

    const legApp = await worker.fetch(
      new Request("https://gootester.totentung.tech/app?checkout=return&order_id=ord_123"),
      env
    );
    assert.equal(legApp.status, 301);
    assert.equal(
      legApp.headers.get("Location"),
      "https://dashboard.gootester.com/app?checkout=return&order_id=ord_123"
    );

    const legAdmin = await worker.fetch(new Request("https://totentung.tech/admin/orders"), env);
    assert.equal(legAdmin.status, 301);
    assert.equal(legAdmin.headers.get("Location"), "https://admin.gootester.com/admin/orders");

    // 3. gootester.com redirects /app* -> dashboard.gootester.com (301) and /admin* -> admin.gootester.com (302)
    const mainToDash = await worker.fetch(
      new Request("https://gootester.com/app/campaigns/cmp_1?tab=qa"),
      env
    );
    assert.equal(mainToDash.status, 301);
    assert.equal(mainToDash.headers.get("Location"), "https://dashboard.gootester.com/app/campaigns/cmp_1?tab=qa");

    const mainAliasDash = await worker.fetch(new Request("https://gootester.com/dashboard?plan=standard"), env);
    assert.equal(mainAliasDash.status, 301);
    assert.equal(mainAliasDash.headers.get("Location"), "https://dashboard.gootester.com/app?plan=standard");

    const mainToAdmin = await worker.fetch(new Request("https://gootester.com/admin"), env);
    assert.equal(mainToAdmin.status, 302);
    assert.equal(mainToAdmin.headers.get("Location"), "https://admin.gootester.com/admin");

    // 4. gootester.com and dashboard.gootester.com block /api/admin/* with 403 ADMIN_HOST_REQUIRED
    const adminApiOnMain = await worker.fetch(new Request("https://gootester.com/api/admin/overview"), env);
    assert.equal(adminApiOnMain.status, 403);
    const adminApiMainJson = await adminApiOnMain.json();
    assert.equal(adminApiMainJson.error.code, "ADMIN_HOST_REQUIRED");

    const adminApiOnDash = await worker.fetch(new Request("https://dashboard.gootester.com/api/admin/overview"), env);
    assert.equal(adminApiOnDash.status, 403);
    const adminApiDashJson = await adminApiOnDash.json();
    assert.equal(adminApiDashJson.error.code, "ADMIN_HOST_REQUIRED");

    // 5. dashboard.gootester.com root -> /app, marketing -> gootester.com, /admin -> admin.gootester.com
    const dashRoot = await worker.fetch(
      new Request("https://dashboard.gootester.com/?checkout=return&order_id=ord_99"),
      env
    );
    assert.equal(dashRoot.status, 302);
    assert.equal(
      dashRoot.headers.get("Location"),
      "https://dashboard.gootester.com/app?checkout=return&order_id=ord_99"
    );

    const dashPricing = await worker.fetch(new Request("https://dashboard.gootester.com/pricing"), env);
    assert.equal(dashPricing.status, 301);
    assert.equal(dashPricing.headers.get("Location"), "https://gootester.com/pricing");

    const dashToAdmin = await worker.fetch(new Request("https://dashboard.gootester.com/admin/users"), env);
    assert.equal(dashToAdmin.status, 302);
    assert.equal(dashToAdmin.headers.get("Location"), "https://admin.gootester.com/admin/users");

    // 6. admin.gootester.com root -> /admin, /register -> dashboard.gootester.com/register, /api/app/* -> 403 CUSTOMER_HOST_REQUIRED
    const adminRoot = await worker.fetch(new Request("https://admin.gootester.com/"), env);
    assert.equal(adminRoot.status, 302);
    assert.equal(adminRoot.headers.get("Location"), "https://admin.gootester.com/admin");

    const adminReg = await worker.fetch(new Request("https://admin.gootester.com/register?plan=basic"), env);
    assert.equal(adminReg.status, 302);
    assert.equal(adminReg.headers.get("Location"), "https://dashboard.gootester.com/register?plan=basic");

    const appApiOnAdmin = await worker.fetch(new Request("https://admin.gootester.com/api/app/dashboard"), env);
    assert.equal(appApiOnAdmin.status, 403);
    const appApiAdminJson = await appApiOnAdmin.json();
    assert.equal(appApiAdminJson.error.code, "CUSTOMER_HOST_REQUIRED");
  } finally {
    db.close();
  }
});

test("SUBDOMAIN-2: Google OAuth flow across subdomains sets Domain=.gootester.com session cookie and enforces admin vs customer portals", async () => {
  const db = createMigratedD1();
  const env = buildProdLikeEnv(db);
  try {
    // 1. Start Google OAuth on dashboard.gootester.com
    const startResp = await worker.fetch(
      new Request("https://dashboard.gootester.com/api/auth/google/start?next=%2Fapp%2Fnew&plan=standard"),
      env
    );
    assert.equal(startResp.status, 302);
    const googleAuthUrl = new URL(startResp.headers.get("Location"));
    assert.equal(googleAuthUrl.origin, "https://accounts.google.com");
    assert.equal(
      googleAuthUrl.searchParams.get("redirect_uri"),
      "https://dashboard.gootester.com/api/auth/google/callback"
    );
    const state = googleAuthUrl.searchParams.get("state");
    assert.ok(state);

    const bindSetCookies = getSetCookies(startResp);
    assert.ok(
      bindSetCookies.some((c) => c.startsWith("gootester_oauth_bind=") && c.includes("Domain=.gootester.com")),
      "OAuth bind cookie must include Domain=.gootester.com"
    );
    const bindPair = getCookiePair(startResp, "gootester_oauth_bind");

    // 2. Complete Google OAuth callback on dashboard.gootester.com
    const envWithMockGoogle = {
      ...env,
      APP_ENV: "test",
      __TEST_FETCH: async (url) => {
        const u = String(url);
        if (u.includes("oauth2.googleapis.com/token")) {
          return new Response(JSON.stringify({ access_token: "goog_access_tok_123" }), { status: 200 });
        }
        if (u.includes("googleapis.com/oauth2/v3/userinfo")) {
          return new Response(
            JSON.stringify({
              sub: "google-sub-prod-user-01",
              email: "oauth_dev@example.test",
              email_verified: true,
              name: "OAuth Indie Dev"
            }),
            { status: 200 }
          );
        }
        throw new Error(`Unexpected fetch: ${u}`);
      }
    };

    const cbResp = await worker.fetch(
      new Request(
        `https://dashboard.gootester.com/api/auth/google/callback?code=goog_code_01&state=${encodeURIComponent(state)}`,
        {
          headers: { Cookie: bindPair }
        }
      ),
      envWithMockGoogle
    );
    assert.equal(cbResp.status, 302);
    assert.equal(cbResp.headers.get("Location"), "https://dashboard.gootester.com/app/new");

    const cbCookies = getSetCookies(cbResp);
    const sessionSetCookie = cbCookies.find((c) => c.startsWith("gootester_session="));
    assert.ok(sessionSetCookie, "Must issue gootester_session cookie");
    assert.ok(sessionSetCookie.includes("Domain=.gootester.com"), "Session cookie must be scoped to .gootester.com");
    assert.ok(sessionSetCookie.includes("HttpOnly"));
    assert.ok(sessionSetCookie.includes("Secure"));
    assert.ok(sessionSetCookie.includes("SameSite=Lax"));

    const sessionPair = getCookiePair(cbResp, "gootester_session");

    // 3. Verify same session cookie works on gootester.com, dashboard.gootester.com, and is blocked with 403 on admin.gootester.com (customer role)
    const meOnMain = await worker.fetch(
      new Request("https://gootester.com/api/auth/me", { headers: { Cookie: sessionPair } }),
      env
    );
    assert.equal(meOnMain.status, 200);
    const meJson = await meOnMain.json();
    assert.equal(meJson.authenticated, true);
    assert.equal(meJson.user.email, "oauth_dev@example.test");

    const dashHtmlResp = await worker.fetch(
      new Request("https://dashboard.gootester.com/app", { headers: { Cookie: sessionPair } }),
      env
    );
    assert.equal(dashHtmlResp.status, 200);
    assert.equal(dashHtmlResp.headers.get("X-Robots-Tag"), "noindex, nofollow");

    const adminForbiddenResp = await worker.fetch(
      new Request("https://admin.gootester.com/admin", { headers: { Cookie: sessionPair } }),
      env
    );
    assert.equal(adminForbiddenResp.status, 403);
    const forbiddenHtml = await adminForbiddenResp.text();
    assert.ok(forbiddenHtml.includes("https://dashboard.gootester.com/app"));
    assert.ok(forbiddenHtml.includes("https://gootester.com/"));

    // 4. Elevate user to admin via bootstrapInitialAdmin, re-authenticate on admin.gootester.com via Google OAuth
    const bootRes = await bootstrapInitialAdmin(env, {
      userId: meJson.user.id,
      approvalRef: "OWNER-SUBDOMAIN-TEST"
    });
    assert.equal(bootRes.ok, true);

    const adminStartResp = await worker.fetch(
      new Request("https://admin.gootester.com/api/auth/google/start?next=%2Fadmin%2Forders"),
      env
    );
    assert.equal(adminStartResp.status, 302);
    const adminAuthUrl = new URL(adminStartResp.headers.get("Location"));
    assert.equal(
      adminAuthUrl.searchParams.get("redirect_uri"),
      "https://admin.gootester.com/api/auth/google/callback"
    );
    const adminState = adminAuthUrl.searchParams.get("state");
    const adminBindPair = getCookiePair(adminStartResp, "gootester_oauth_bind");

    const adminCbResp = await worker.fetch(
      new Request(
        `https://admin.gootester.com/api/auth/google/callback?code=goog_code_admin&state=${encodeURIComponent(adminState)}`,
        { headers: { Cookie: adminBindPair } }
      ),
      envWithMockGoogle
    );
    assert.equal(adminCbResp.status, 302);
    assert.equal(adminCbResp.headers.get("Location"), "https://admin.gootester.com/admin/orders");
    const adminSessionPair = getCookiePair(adminCbResp, "gootester_session");

    const adminPortalOk = await worker.fetch(
      new Request("https://admin.gootester.com/admin", { headers: { Cookie: adminSessionPair } }),
      env
    );
    assert.equal(adminPortalOk.status, 200);
    assert.equal(adminPortalOk.headers.get("X-Robots-Tag"), "noindex, nofollow");

    // 5. GitHub OAuth started on dashboard.gootester.com or admin.gootester.com uses canonical https://gootester.com/api/auth/github/callback
    const ghStartDash = await worker.fetch(
      new Request("https://dashboard.gootester.com/api/auth/github/start?next=%2Fapp%2Fbilling"),
      env
    );
    assert.equal(ghStartDash.status, 302);
    const ghDashUrl = new URL(ghStartDash.headers.get("Location"));
    assert.equal(ghDashUrl.searchParams.get("redirect_uri"), "https://gootester.com/api/auth/github/callback");
    const ghState = ghDashUrl.searchParams.get("state");
    const ghBindPair = getCookiePair(ghStartDash, "gootester_oauth_bind");

    const envWithMockGithub = {
      ...env,
      APP_ENV: "test",
      __TEST_FETCH: async (url) => {
        const u = String(url);
        if (u.includes("github.com/login/oauth/access_token")) {
          return new Response(JSON.stringify({ access_token: "gh_tok_prod_1" }), { status: 200 });
        }
        if (u === "https://api.github.com/user") {
          return new Response(JSON.stringify({ id: 44556677, login: "ghproddev", name: "GH Prod Dev" }), {
            status: 200
          });
        }
        if (u === "https://api.github.com/user/emails") {
          return new Response(
            JSON.stringify([{ email: "gh_prod@example.test", primary: true, verified: true }]),
            { status: 200 }
          );
        }
        throw new Error(`Unexpected fetch: ${u}`);
      }
    };

    const ghCbOnMain = await worker.fetch(
      new Request(`https://gootester.com/api/auth/github/callback?code=gh_code_1&state=${encodeURIComponent(ghState)}`, {
        headers: { Cookie: ghBindPair }
      }),
      envWithMockGithub
    );
    assert.equal(ghCbOnMain.status, 302);
    assert.equal(ghCbOnMain.headers.get("Location"), "https://dashboard.gootester.com/app/billing");
  } finally {
    db.close();
  }
});

test("SUBDOMAIN-3: SEO metadata, canonical tags, JSON-LD structured data, robots.txt, sitemap.xml & GSC verification tag", async () => {
  const db = createMigratedD1();
  const env = buildProdLikeEnv(db);
  try {
    // 1. Landing page SEO head transformation
    const homeResp = await worker.fetch(new Request("https://gootester.com/"), env);
    assert.equal(homeResp.status, 200);
    assert.equal(homeResp.headers.get("X-Robots-Tag"), null);
    const homeHtml = await homeResp.text();
    assert.ok(homeHtml.includes('<meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" />'));
    assert.ok(
      homeHtml.includes(
        "<title>GOOtester: Google Play Closed Testing (12 Testers, 14 Days)</title>"
      )
    );
    assert.ok(homeHtml.includes('<link rel="canonical" href="https://gootester.com/" />'));
    assert.ok(homeHtml.includes('<link rel="alternate" hreflang="en" href="https://gootester.com/" />'));
    assert.ok(homeHtml.includes('<link rel="alternate" hreflang="x-default" href="https://gootester.com/" />'));
    assert.ok(homeHtml.includes('<link rel="alternate" hreflang="vi" href="https://gootester.com/vi" />'));
    assert.ok(homeHtml.includes('<link rel="alternate" hreflang="ko" href="https://gootester.com/ko" />'));
    assert.ok(homeHtml.includes('<link rel="alternate" hreflang="ja" href="https://gootester.com/ja" />'));
    assert.ok(
      homeHtml.includes('<link rel="alternate" type="text/plain" title="LLMs Context" href="https://gootester.com/llms.txt" />')
    );
    assert.ok(
      homeHtml.includes(
        '<meta name="google-site-verification" content="ytrMS-apUyXuT6sQHMmQWT1U1WMI53W-5wmYw-_V1sI" />'
      )
    );
    assert.ok(homeHtml.includes('<script type="application/ld+json">'));
    assert.ok(homeHtml.includes('"@type":"Organization"'));
    assert.ok(homeHtml.includes('"@type":"SoftwareApplication"'));
    assert.ok(!homeHtml.includes('"@type":"FAQPage"'), "FAQPage schema must be restricted to /faq only");

    // 2. Pricing page SEO head transformation
    const pricingResp = await worker.fetch(new Request("https://gootester.com/pricing"), env);
    assert.equal(pricingResp.status, 200);
    const pricingHtml = await pricingResp.text();
    assert.ok(
      pricingHtml.includes(
        "<title>Google Play Closed Testing Pricing ($6–$20/App) — GOOtester</title>"
      )
    );
    assert.ok(pricingHtml.includes('<link rel="canonical" href="https://gootester.com/pricing" />'));
    assert.ok(pricingHtml.includes('"@type":"OfferCatalog"'));

    // 3. FAQ page JSON-LD FAQPage
    const faqResp = await worker.fetch(new Request("https://gootester.com/faq"), env);
    assert.equal(faqResp.status, 200);
    const faqHtml = await faqResp.text();
    assert.ok(faqHtml.includes('"@type":"FAQPage"'));
    assert.ok(faqHtml.includes("20 testers to 12 testers"));

    // 4. /legal/refunds redirects 301 to canonical /legal/refund
    const legalRedirect = await worker.fetch(new Request("https://gootester.com/legal/refunds"), env);
    assert.equal(legalRedirect.status, 301);
    assert.equal(legalRedirect.headers.get("Location"), "https://gootester.com/legal/refund");

    // 5. robots.txt per host (including GEO AI search crawlers & anchored /error$ fix)
    const pubRobots = await worker.fetch(new Request("https://gootester.com/robots.txt"), env);
    assert.equal(pubRobots.status, 200);
    const pubRobotsText = await pubRobots.text();
    assert.ok(pubRobotsText.includes("Allow: /"));
    assert.ok(pubRobotsText.includes("Disallow: /error$"));
    assert.ok(!/^Disallow:\s*\/error\s*$/m.test(pubRobotsText), "Unanchored Disallow: /error must not exist");
    assert.ok(pubRobotsText.includes("User-agent: GPTBot"));
    assert.ok(pubRobotsText.includes("User-agent: ClaudeBot"));
    assert.ok(pubRobotsText.includes("User-agent: PerplexityBot"));
    assert.ok(pubRobotsText.includes("Sitemap: https://gootester.com/sitemap-index.xml"));
    assert.ok(!pubRobotsText.includes("Sitemap: https://gootester.com/sitemap.xml"));

    // 5b. GEO /llms.txt (< 10 KB curated llmstxt.org index) and /llms-full.txt compendium
    const llmsResp = await worker.fetch(new Request("https://gootester.com/llms.txt"), env);
    assert.equal(llmsResp.status, 200);
    assert.equal(llmsResp.headers.get("X-Robots-Tag"), "noindex");
    const llmsText = await llmsResp.text();
    assert.ok(llmsText.startsWith("# GOOtester\n"));
    assert.ok(llmsText.includes("gootester-community@googlegroups.com"));
    assert.ok(llmsText.includes("## Optional"));
    assert.ok(Buffer.byteLength(llmsText, "utf8") < 10_000, `Expected /llms.txt < 10 KB, got ${Buffer.byteLength(llmsText)}`);

    const llmsFullResp = await worker.fetch(new Request("https://gootester.com/llms-full.txt"), env);
    assert.equal(llmsFullResp.status, 200);
    assert.equal(llmsFullResp.headers.get("X-Robots-Tag"), "noindex");
    const llmsFullText = await llmsFullResp.text();
    assert.ok(llmsFullText.includes("Basic Plan ($6.00 USD / app)"));
    assert.ok(llmsFullText.includes("Standard Plan ($12.00 USD / app"));
    assert.ok(llmsFullText.includes("Why Google Play Rejects Production Access"));
    assert.ok(llmsFullText.includes("Troubleshooting Google Play Closed Testing Opt-In URL HTTP 404"));

    const dashLlmsRedirect = await worker.fetch(new Request("https://dashboard.gootester.com/llms.txt"), env);
    assert.equal(dashLlmsRedirect.status, 301);
    assert.equal(dashLlmsRedirect.headers.get("Location"), "https://gootester.com/llms.txt");

    const dashRobots = await worker.fetch(new Request("https://dashboard.gootester.com/robots.txt"), env);
    assert.equal(dashRobots.status, 200);
    assert.equal((await dashRobots.text()).trim(), "User-agent: *\nDisallow: /");

    const adminRobots = await worker.fetch(new Request("https://admin.gootester.com/robots.txt"), env);
    assert.equal(adminRobots.status, 200);
    assert.equal((await adminRobots.text()).trim(), "User-agent: *\nDisallow: /");

    // 6. Wave-A clean sitemap.xml (HTML only, zero non-HTML machine files, zero changefreq/priority)
    const sitemapResp = await worker.fetch(new Request("https://gootester.com/sitemap.xml"), env);
    assert.equal(sitemapResp.status, 200);
    assert.ok((sitemapResp.headers.get("Content-Type") || "").includes("application/xml"));
    const sitemapXml = await sitemapResp.text();
    for (const expectedLoc of [
      "https://gootester.com/",
      "https://gootester.com/pricing",
      "https://gootester.com/how-it-works",
      "https://gootester.com/faq",
      "https://gootester.com/blog",
      "https://gootester.com/blog/google-play-12-testers-14-days-complete-guide",
      "https://gootester.com/blog/fix-google-play-closed-testing-item-not-found-404-error",
      "https://gootester.com/support",
      "https://gootester.com/legal/terms",
      "https://gootester.com/legal/privacy",
      "https://gootester.com/legal/refund"
    ]) {
      assert.ok(sitemapXml.includes(`<loc>${expectedLoc}</loc>`), `Sitemap missing ${expectedLoc}`);
    }
    assert.ok(!sitemapXml.includes("/facts.json"), "Non-HTML machine endpoints must not be in XML sitemap");
    assert.ok(!sitemapXml.includes("/llms.txt"), "Non-HTML machine endpoints must not be in XML sitemap");
    assert.ok(!sitemapXml.includes("<changefreq>"), "Ignored <changefreq> must be omitted");
    assert.ok(!sitemapXml.includes("<priority>"), "Ignored <priority> must be omitted");

    // 7. /blog index (paginated CollectionPage + ItemList) and /blog/:slug Edge SSR, BlogPosting JSON-LD, API & 404 handling
    const blogIndexResp = await worker.fetch(new Request("https://gootester.com/blog"), env);
    assert.equal(blogIndexResp.status, 200);
    const blogIndexHtml = await blogIndexResp.text();
    assert.ok(blogIndexHtml.includes('<link rel="canonical" href="https://gootester.com/blog" />'));
    assert.ok(blogIndexHtml.includes('"@type":"CollectionPage"'));
    assert.ok(blogIndexHtml.includes('"@type":"ItemList"'));
    assert.ok(blogIndexHtml.includes("Google Play Closed Testing &amp; Android Release Engineering Hub"));

    const blogArticleResp = await worker.fetch(
      new Request("https://gootester.com/blog/google-play-12-testers-14-days-complete-guide"),
      env
    );
    assert.equal(blogArticleResp.status, 200);
    const blogArticleHtml = await blogArticleResp.text();
    assert.ok(
      blogArticleHtml.includes(
        '<link rel="canonical" href="https://gootester.com/blog/google-play-12-testers-14-days-complete-guide" />'
      )
    );
    assert.ok(
      blogArticleHtml.includes(
        '<meta property="og:image" content="https://gootester.com/assets/og/og-blog-policy.png" />'
      )
    );
    assert.ok(blogArticleHtml.includes('<meta property="og:image:type" content="image/png" />'));
    assert.ok(blogArticleHtml.includes('<meta property="og:image:width" content="1200" />'));
    assert.ok(blogArticleHtml.includes('"BlogPosting"'));
    assert.ok(!blogArticleHtml.includes('"@type":"FAQPage"'), "FAQPage schema must be omitted on blog posts");
    assert.ok(blogArticleHtml.includes("https://gootester.com/methodology#editorial-team"));
    assert.ok(blogArticleHtml.includes("/assets/blog/google-play-12-testers-14-days-complete-guide-diagram.svg"));

    const blogUnknownResp = await worker.fetch(
      new Request("https://gootester.com/blog/unknown-nonexistent-article-slug"),
      env
    );
    assert.equal(blogUnknownResp.status, 404);
    assert.equal(blogUnknownResp.headers.get("X-Robots-Tag"), "noindex, nofollow");

    const blogApiResp = await worker.fetch(new Request("https://gootester.com/api/public/blog"), env);
    assert.equal(blogApiResp.status, 200);
    const blogApiJson = await blogApiResp.json();
    assert.equal(blogApiJson.data.total_articles, 120);
    assert.equal(blogApiJson.data.categories.length, 6);

    // 8. Phase 2 SEO/GEO v2: RSS 2.0, .md Markdown Mirrors, Tools, Compare, Glossary, BOFU & Wave C i18n Hubs
    const rssResp = await worker.fetch(new Request("https://gootester.com/blog/rss.xml"), env);
    assert.equal(rssResp.status, 200);
    assert.ok((rssResp.headers.get("Content-Type") || "").includes("application/rss+xml"));
    const rssXml = await rssResp.text();
    assert.ok(rssXml.includes('<rss version="2.0"'));

    const mdResp = await worker.fetch(
      new Request("https://gootester.com/blog/google-play-12-testers-14-days-complete-guide.md"),
      env
    );
    assert.equal(mdResp.status, 200);
    assert.equal(mdResp.headers.get("X-Robots-Tag"), "noindex");
    assert.ok((mdResp.headers.get("Content-Type") || "").includes("text/markdown"));
    assert.equal(
      mdResp.headers.get("Link"),
      '<https://gootester.com/blog/google-play-12-testers-14-days-complete-guide>; rel="canonical"'
    );
    assert.ok((await mdResp.text()).includes("## Executive Summary & Citation-Ready Key Takeaways"));

    const toolResp = await worker.fetch(
      new Request("https://gootester.com/tools/closed-testing-timeline-calculator"),
      env
    );
    assert.equal(toolResp.status, 200);
    const toolHtml = await toolResp.text();
    assert.ok(toolHtml.includes('"@type":"WebApplication"'));
    assert.ok(!toolHtml.includes('"@type":"HowTo"'));

    const compResp = await worker.fetch(
      new Request("https://gootester.com/compare/best-google-play-closed-testing-services-2026"),
      env
    );
    assert.equal(compResp.status, 200);

    const glossaryResp = await worker.fetch(new Request("https://gootester.com/glossary"), env);
    assert.equal(glossaryResp.status, 200);
    assert.ok((await glossaryResp.text()).includes('"@type":"DefinedTermSet"'));

    // Graduated global i18n hub (/vi) is index, follow with reciprocal hreflang across all 16 active locales
    const viResp = await worker.fetch(new Request("https://gootester.com/vi"), env);
    assert.equal(viResp.status, 200);
    assert.equal(viResp.headers.get("X-Robots-Tag"), null);
    const viHtml = await viResp.text();
    assert.ok(viHtml.includes('<html lang="vi"'));
    assert.ok(viHtml.includes('content="index, follow'));
    assert.ok(viHtml.includes('hreflang="pt"'));
    assert.ok(viHtml.includes('hreflang="ko"'));

    assert.ok(sitemapXml.includes("xmlns:image="));
    assert.ok(sitemapXml.includes("<image:loc>https://gootester.com/assets/blog/"));
    assert.ok(sitemapXml.includes('hreflang="vi"'));
    assert.ok(sitemapXml.includes('hreflang="ko"'));

    // 9. Wave 3 Silo Hubs, Framework Playbooks, Error Guides, /facts.json & /sitemap-index.xml
    const topicResp = await worker.fetch(
      new Request("https://gootester.com/blog/topic/policy-compliance"),
      env
    );
    assert.equal(topicResp.status, 200);
    assert.ok((await topicResp.text()).includes('"@type":"CollectionPage"'));

    const fwResp = await worker.fetch(new Request("https://gootester.com/frameworks/flutter"), env);
    assert.equal(fwResp.status, 200);
    assert.ok((await fwResp.text()).includes('"@type":"TechArticle"'));

    const errResp = await worker.fetch(
      new Request("https://gootester.com/errors/google-sign-in-api-exception-10"),
      env
    );
    assert.equal(errResp.status, 200);
    const errHtml = await errResp.text();
    assert.ok(errHtml.includes('"@type":"TechArticle"'));
    assert.ok(!errHtml.includes('"@type":"HowTo"'), "Deprecated HowTo schema must not be emitted");

    const factsResp = await worker.fetch(new Request("https://gootester.com/facts.json"), env);
    assert.equal(factsResp.status, 200);
    assert.equal(factsResp.headers.get("X-Robots-Tag"), "noindex");
    const factsJson = await factsResp.json();
    assert.equal(factsJson.entity.managed_google_group, "gootester-community@googlegroups.com");
    assert.equal(factsJson.entity.production_approval_guaranteed, false);
    assert.equal(factsJson.knowledge_hubs.blog_guides_count, 120);
    assert.equal(factsJson.knowledge_hubs.free_tools_count, 16);
    assert.equal(factsJson.knowledge_hubs.framework_playbooks_count, 28);
    assert.equal(factsJson.knowledge_hubs.error_diagnostics_count, 36);
    assert.equal(factsJson.knowledge_hubs.app_content_declarations_count, 12);
    assert.equal(factsJson.knowledge_hubs.compare_guides_count, 20);
    assert.equal(factsJson.knowledge_hubs.bofu_solutions_count, 15);
    assert.equal(factsJson.knowledge_hubs.i18n_pillar_guides_count, 60);
    assert.equal(factsJson.knowledge_hubs.supported_locales.length, 16);
    assert.equal(factsJson.knowledge_hubs.wave_a_indexed_urls_count, 344);

    const smIdxResp = await worker.fetch(new Request("https://gootester.com/sitemap-index.xml"), env);
    assert.equal(smIdxResp.status, 200);
    const smIdxXml = await smIdxResp.text();
    assert.ok(smIdxXml.includes("<sitemapindex"));
    assert.ok(smIdxXml.includes("sitemap-i18n.xml"), "Graduated Tier-1 i18n sitemap must appear in sitemap-index.xml");

    // 10. Wave 5 Knowledge Graph sameAs, PNG Organization Logo, Early Hints + Markdown Alternate Link & /integrations Hub
    const homeLinkHeader = homeResp.headers.get("Link") || "";
    assert.ok(homeLinkHeader.includes("</assets/landing/hero-closed-testing-console.png>; rel=preload; as=image"));
    assert.ok(homeLinkHeader.includes('<https://gootester.com/index.md>; rel="alternate"; type="text/markdown"'));
    assert.equal(homeResp.headers.get("Vary"), "Accept");
    assert.ok(homeHtml.includes("https://github.com/nghi25211dd1488/gootester-ci-release-action"));
    assert.ok(homeHtml.includes("/assets/brand/logo-512.png"));
    assert.ok(!homeHtml.includes("hero-phone-checklist.svg"));

    const intResp = await worker.fetch(new Request("https://gootester.com/integrations"), env);
    assert.equal(intResp.status, 200);
    const intHtml = await intResp.text();
    assert.ok(intHtml.includes('"@type":"SoftwareSourceCode"'));
    assert.ok(intHtml.includes("gootester-ci-release-action"));

    // 11. Full Global Internationalization Hubs (all 16 locales graduated to index, follow with reciprocal hreflang)
    for (const lang of ["ko", "de", "fr", "hi", "tr"]) {
      const lResp = await worker.fetch(new Request(`https://gootester.com/${lang}`), env);
      assert.equal(lResp.status, 200, `Expected 200 for /${lang}`);
      assert.equal(lResp.headers.get("X-Robots-Tag"), null);
      const lHtml = await lResp.text();
      assert.ok(lHtml.includes(`<html lang="${lang}"`));
      assert.ok(lHtml.includes('content="index, follow'));
      assert.ok(lHtml.includes('hreflang="en"'));
    }

    const koGuideResp = await worker.fetch(
      new Request("https://gootester.com/ko/guides/12-testers-14-days"),
      env
    );
    assert.equal(koGuideResp.status, 200);
    assert.equal(koGuideResp.headers.get("X-Robots-Tag"), null);
    const koGuideHtml = await koGuideResp.text();
    assert.ok(koGuideHtml.includes('<html lang="ko"'));
    assert.ok(koGuideHtml.includes('"@type":"TechArticle"'));
    assert.ok(blogArticleHtml.includes('hreflang="ko"'), "Graduated English pillar guide must emit reciprocal hreflang to /ko guide");

    const benchResp = await worker.fetch(
      new Request("https://gootester.com/benchmarks/google-play-closed-testing-2026"),
      env
    );
    assert.equal(benchResp.status, 200);
    assert.ok((await benchResp.text()).includes('"@type":"Dataset"'));

    const benchMdResp = await worker.fetch(
      new Request("https://gootester.com/benchmarks/google-play-closed-testing-2026.md"),
      env
    );
    assert.equal(benchMdResp.status, 200);
    assert.equal(
      benchMdResp.headers.get("Link"),
      '<https://gootester.com/benchmarks/google-play-closed-testing-2026>; rel="canonical"'
    );

    const openApiResp = await worker.fetch(new Request("https://gootester.com/openapi.json"), env);
    assert.equal(openApiResp.status, 200);
    const openApiJson = await openApiResp.json();
    assert.equal(openApiJson.openapi, "3.1.0");

    const badgeResp = await worker.fetch(new Request("https://gootester.com/badge/closed-testing.svg"), env);
    assert.equal(badgeResp.status, 200);
    assert.ok((badgeResp.headers.get("Content-Type") || "").includes("image/svg+xml"));
    assert.ok((await badgeResp.text()).includes("<svg"));

    for (const w6Path of [
      "/tools/google-play-privacy-policy-data-deletion-generator",
      "/errors/closed-testing-days-counter-not-updating",
      "/for-agencies-and-freelancers",
      "/google-play-closed-testing-cost",
      "/declarations",
      "/declarations/health-apps-declaration",
      "/tools/google-play-pre-submission-readiness-audit",
      "/frameworks/replit-agent-android",
      "/errors/testers-opted-in-count-stuck-at-zero",
      "/compare/gootester-vs-reddit-r-androidclosedtesting-swaps",
      "/compare/gootester-vs-testers-community",
      "/compare/gootester-vs-12tester",
      "/compare/gootester-vs-ontest-app",
      "/frameworks/flutterflow",
      "/frameworks/unreal-engine-android",
      "/errors/billing-library-version-deprecated-upgrade-required",
      "/errors/android-16-edge-to-edge-system-bar-overlap",
      "/declarations/play-age-signals-and-minor-safety",
      "/hire-12-google-play-testers",
      "/no-code-android-closed-testing",
      "/blog/testers-community-alternatives-google-play-12-testers-2026",
      "/blog/flutterflow-google-play-closed-testing-12-testers-guide",
      "/blog/google-play-billing-library-8-migration-guide-2026-deadline",
      "/blog/google-play-app-stuck-in-review-7-days-troubleshooting-guide",
      "/blog/google-play-vs-apple-app-store-indie-developer-guide-2026",
      "/blog/complete-2026-google-play-indie-android-launch-master-checklist",
      "/compare/google-play-vs-apple-app-store-indie-2026",
      "/compare/google-play-closed-testing-vs-testflight",
      "/frameworks/nativescript",
      "/errors/app-stuck-in-review-more-than-7-days",
      "/android-closed-testing-qa-dashboard",
      "/google-play-closed-testing-bundles",
      "/pl",
      "/it",
      "/nl",
      "/th",
      "/zh",
      "/th/guides/developer-verification-2027"
    ]) {
      const r = await worker.fetch(new Request(`https://gootester.com${w6Path}`), env);
      assert.equal(r.status, 200, `Expected 200 for ${w6Path}`);
    }

    assert.equal(homeResp.headers.get("Speculation-Rules"), '"/speculation-rules.json"');
    const specResp = await worker.fetch(new Request("https://gootester.com/speculation-rules.json"), env);
    assert.equal(specResp.status, 200);
    assert.ok((specResp.headers.get("Content-Type") || "").includes("application/speculationrules+json"));

    const mcpResp = await worker.fetch(new Request("https://gootester.com/.well-known/mcp.json"), env);
    assert.equal(mcpResp.status, 200);
    const mcpJson = await mcpResp.json();
    assert.equal(mcpJson.name_for_model, "gootester");
  } finally {
    db.close();
  }
});

test("SUBDOMAIN-4: Staging custom domains (staging.gootester.com, staging-dashboard.gootester.com, staging-admin.gootester.com) enforce 1:1 host isolation & Wave 7 SEO", async () => {
  const db = createMigratedD1();
  const env = buildProdLikeEnv(db, {
    APP_ENV: "staging",
    PUBLIC_ORIGIN: "https://staging.gootester.com",
    DASHBOARD_ORIGIN: "https://staging-dashboard.gootester.com",
    ADMIN_ORIGIN: "https://staging-admin.gootester.com",
    COOKIE_DOMAIN: ".gootester.com",
    ALLOWED_ORIGINS: "https://staging.gootester.com,https://staging-dashboard.gootester.com,https://staging-admin.gootester.com"
  });

  try {
    // 1. staging.gootester.com enforces strict noindex/nofollow SEO lockdown while preserving routing & functional pages
    const stgHome = await worker.fetch(new Request("https://staging.gootester.com/"), env);
    assert.equal(stgHome.status, 200);
    assert.equal(stgHome.headers.get("X-Robots-Tag"), "noindex, nofollow");
    assert.equal(stgHome.headers.get("Speculation-Rules"), '"/speculation-rules.json"');
    const stgHomeHtml = await stgHome.text();
    assert.ok(stgHomeHtml.includes('<meta name="robots" content="noindex, nofollow" />'));
    assert.ok(!stgHomeHtml.includes("google-site-verification"), "Staging must never emit google-site-verification");
    assert.ok(!stgHomeHtml.includes('rel="canonical"'), "Staging must never emit self-canonical");

    const stgRobots = await worker.fetch(new Request("https://staging.gootester.com/robots.txt"), env);
    assert.equal(stgRobots.status, 200);
    assert.equal(stgRobots.headers.get("X-Robots-Tag"), "noindex, nofollow");
    assert.equal((await stgRobots.text()).trim(), "User-agent: *\nDisallow: /");

    const stgSmIdx = await worker.fetch(new Request("https://staging.gootester.com/sitemap-index.xml"), env);
    assert.equal(stgSmIdx.status, 404);
    assert.equal(stgSmIdx.headers.get("X-Robots-Tag"), "noindex, nofollow");

    const stgDecl = await worker.fetch(new Request("https://staging.gootester.com/declarations"), env);
    assert.equal(stgDecl.status, 200);
    assert.equal(stgDecl.headers.get("X-Robots-Tag"), "noindex, nofollow");

    const stgAppRedir = await worker.fetch(new Request("https://staging.gootester.com/app?plan=basic"), env);
    assert.equal(stgAppRedir.status, 301);
    assert.equal(stgAppRedir.headers.get("Location"), "https://staging-dashboard.gootester.com/app?plan=basic");

    const stgAdmRedir = await worker.fetch(new Request("https://staging.gootester.com/admin"), env);
    assert.equal(stgAdmRedir.status, 302);
    assert.equal(stgAdmRedir.headers.get("Location"), "https://staging-admin.gootester.com/admin");

    // 2. staging-dashboard.gootester.com isolates customer APIs, blocks /api/admin/* (403), and redirects / -> /app
    const dashRoot = await worker.fetch(new Request("https://staging-dashboard.gootester.com/"), env);
    assert.equal(dashRoot.status, 302);
    assert.equal(dashRoot.headers.get("Location"), "https://staging-dashboard.gootester.com/app");

    const dashAdminBlocked = await worker.fetch(new Request("https://staging-dashboard.gootester.com/api/admin/overview"), env);
    assert.equal(dashAdminBlocked.status, 403);

    // 3. staging-admin.gootester.com isolates admin portal, blocks /api/app/* (403), and redirects / -> /admin
    const admRoot = await worker.fetch(new Request("https://staging-admin.gootester.com/"), env);
    assert.equal(admRoot.status, 302);
    assert.equal(admRoot.headers.get("Location"), "https://staging-admin.gootester.com/admin");

    const admCustBlocked = await worker.fetch(new Request("https://staging-admin.gootester.com/api/app/overview"), env);
    assert.equal(admCustBlocked.status, 403);
  } finally {
    db.close();
  }
});
