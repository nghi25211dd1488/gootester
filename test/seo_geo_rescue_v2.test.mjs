/**
 * GOOtester SEO/GEO Emergency Rescue & Comprehensive Upgrade (V2) Verification Suite
 * ----------------------------------------------------------------------------------
 * Verifies every P0, P1 & P2 backend/edge/content/schema/GEO invariant end-to-end
 * through src/worker.js + src/lib/seo_meta.js + src/lib/seo_titles.js + src/lib/seo_index_policy.js.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import worker from "../src/worker.js";
import { createMigratedD1 } from "./helpers/local_d1.mjs";
import {
  CANONICAL_GOOGLE_GROUP,
  CORE_ROUTE_SEO,
  EDITORIAL_TEAM_URL
} from "../src/lib/seo_titles.js";
import {
  WAVE_A_CORE_PATHS,
  WAVE_A_INDEXABLE_PATHS,
  WAVE_A_INDEXABLE_SET,
  WAVE_D_REDIRECTS
} from "../src/lib/seo_index_policy.js";
import { BLOG_ARTICLES } from "../src/lib/blog_articles.js";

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
          ETag: '"static-shell-etag-must-be-replaced"',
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

function buildEnv(db, overrides = {}) {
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
      "https://gootester.com,https://www.gootester.com,https://dashboard.gootester.com,https://admin.gootester.com",
    ...overrides
  };
}

function extractJsonLdBlocks(html) {
  const blocks = [];
  for (const m of html.matchAll(/<script\s+type="application\/ld\+json">([\s\S]*?)<\/script>/gi)) {
    blocks.push(JSON.parse(m[1]));
  }
  return blocks;
}

function stripTagsToWords(html) {
  const mainMatch = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  const src = mainMatch ? mainMatch[1] : html;
  const text = src
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text ? text.split(" ").length : 0;
}

test("P0-1: Complete staging.* lockdown (robots.txt Disallow: /, X-Robots-Tag on ALL responses, 404 sitemaps, no GSC token/canonical, wrangler.toml)", async () => {
  const db = createMigratedD1();
  const stagingEnv = buildEnv(db, {
    APP_ENV: "staging",
    PUBLIC_ORIGIN: "https://staging.gootester.com",
    DASHBOARD_ORIGIN: "https://staging-dashboard.gootester.com",
    ADMIN_ORIGIN: "https://staging-admin.gootester.com",
    GSC_VERIFICATION_TOKEN: ""
  });

  try {
    for (const host of [
      "staging.gootester.com",
      "staging-dashboard.gootester.com",
      "staging-admin.gootester.com"
    ]) {
      const r = await worker.fetch(new Request(`https://${host}/robots.txt`), stagingEnv);
      assert.equal(r.status, 200);
      assert.equal(r.headers.get("X-Robots-Tag"), "noindex, nofollow");
      assert.equal((await r.text()).trim(), "User-agent: *\nDisallow: /");
    }

    // All HTML, JSON, Markdown, and GEO responses on staging carry X-Robots-Tag: noindex, nofollow
    for (const stgPath of [
      "/",
      "/pricing",
      "/tools/android-15-16kb-bundle-auditor",
      "/facts.json",
      "/openapi.json",
      "/.well-known/mcp.json",
      "/llms.txt",
      "/llms-full.txt",
      "/pricing.md",
      "/api/public/summary"
    ]) {
      const resp = await worker.fetch(new Request(`https://staging.gootester.com${stgPath}`), stagingEnv);
      assert.equal(resp.status, 200, `Expected 200 on staging ${stgPath}`);
      assert.equal(
        resp.headers.get("X-Robots-Tag"),
        "noindex, nofollow",
        `Staging ${stgPath} missing X-Robots-Tag: noindex, nofollow`
      );
      if (!stgPath.startsWith("/api/") && !stgPath.endsWith(".json") && !stgPath.endsWith(".txt") && !stgPath.endsWith(".md")) {
        const html = await resp.text();
        assert.ok(html.includes('<meta name="robots" content="noindex, nofollow" />'), `Staging HTML ${stgPath} missing noindex meta`);
        assert.ok(!html.includes("google-site-verification"), `Staging HTML ${stgPath} leaked GSC token`);
        assert.ok(!html.includes('rel="canonical"'), `Staging HTML ${stgPath} emitted canonical`);
      }
    }

    // Even if a staging host is somehow hit with prod env vars, staging host guard still locks it down!
    const prodEnvHitByStagingHost = buildEnv(db);
    const leakedHostResp = await worker.fetch(new Request("https://staging.gootester.com/"), prodEnvHitByStagingHost);
    assert.equal(leakedHostResp.headers.get("X-Robots-Tag"), "noindex, nofollow");
    const leakedHtml = await leakedHostResp.text();
    assert.ok(!leakedHtml.includes("google-site-verification"));
    assert.ok(!leakedHtml.includes('rel="canonical"'));

    // Sitemaps on staging MUST return 404 with X-Robots-Tag: noindex, nofollow
    for (const smPath of ["/sitemap-index.xml", "/sitemap.xml", "/sitemap-pages.xml", "/sitemap-blog.xml"]) {
      const smResp = await worker.fetch(new Request(`https://staging.gootester.com${smPath}`), stagingEnv);
      assert.equal(smResp.status, 404, `Staging ${smPath} must return 404`);
      assert.equal(smResp.headers.get("X-Robots-Tag"), "noindex, nofollow");
    }

    // wrangler.toml [env.staging.vars] must not contain GSC_VERIFICATION_TOKEN
    const wranglerText = fs.readFileSync(path.join(process.cwd(), "wrangler.toml"), "utf8");
    const stagingVarsBlock = wranglerText.split("[env.staging.vars]")[1]?.split("[env.local]")[0] || "";
    assert.ok(stagingVarsBlock.includes('APP_ENV = "staging"'));
    assert.ok(!stagingVarsBlock.includes("GSC_VERIFICATION_TOKEN"), "wrangler.toml [env.staging.vars] must not declare GSC_VERIFICATION_TOKEN");
  } finally {
    db.close();
  }
});

test("P0-2: robots.txt /error$ anchor unblocks /errors/*, hardens all AI crawlers & declares only sitemap-index.xml", async () => {
  const db = createMigratedD1();
  const env = buildEnv(db);
  try {
    const resp = await worker.fetch(new Request("https://gootester.com/robots.txt"), env);
    assert.equal(resp.status, 200);
    const text = await resp.text();

    assert.ok(text.includes("Disallow: /*.md$"));
    assert.ok(text.includes("Disallow: /error$"));
    assert.ok(text.includes("Disallow: /403$"));
    assert.ok(text.includes("Disallow: /404$"));
    assert.ok(text.includes("Disallow: /app/"));
    assert.ok(text.includes("Disallow: /app$"));
    assert.ok(!/^Disallow:\s*\/error\s*$/m.test(text), "Unanchored Disallow: /error blocks /errors/*");
    assert.ok(!/^Disallow:\s*\/app\s*$/m.test(text), "Unanchored Disallow: /app blocks /apple-touch-icon.png");

    // Verify all AI crawler user-agent blocks include consistent private disallows
    const blocks = text.split(/\n(?=User-agent:)/);
    for (const bot of [
      "GPTBot",
      "OAI-SearchBot",
      "ChatGPT-User",
      "ClaudeBot",
      "PerplexityBot",
      "Google-Extended",
      "Applebot-Extended"
    ]) {
      const block = blocks.find((b) => b.startsWith(`User-agent: ${bot}\n`));
      assert.ok(block, `Missing User-agent block for ${bot}`);
      for (const reqRule of [
        "Allow: /*.md$",
        "Disallow: /api/",
        "Disallow: /app/",
        "Disallow: /admin/",
        "Disallow: /dashboard/",
        "Disallow: /console/",
        "Disallow: /login",
        "Disallow: /register"
      ]) {
        assert.ok(block.includes(reqRule), `${bot} block missing ${reqRule}`);
      }
    }

    // Only sitemap-index.xml declared
    const sitemapLines = text.split("\n").filter((l) => l.startsWith("Sitemap:"));
    assert.deepEqual(sitemapLines, ["Sitemap: https://gootester.com/sitemap-index.xml"]);
  } finally {
    db.close();
  }
});

test("P0-3: Eliminates String.prototype.replace $' HTML/JSON-LD corruption on /tools/android-15-16kb-bundle-auditor", async () => {
  const db = createMigratedD1();
  const env = buildEnv(db);
  try {
    const resp = await worker.fetch(
      new Request("https://gootester.com/tools/android-15-16kb-bundle-auditor"),
      env
    );
    assert.equal(resp.status, 200);
    const html = await resp.text();
    assert.equal((html.match(/<body\b/gi) || []).length, 1, "Must contain exactly 1 <body> tag");
    assert.equal((html.match(/<\/html>/gi) || []).length, 1, "Must contain exactly 1 </html> closing tag");
    const blocks = extractJsonLdBlocks(html);
    assert.equal(blocks.length, 1, "Expected 1 valid JSON-LD @graph block");
    assert.ok(html.includes("grep"), "Expected shell diagnostic snippet preserved");
  } finally {
    db.close();
  }
});

test("P0-4: Strategic Wave A/B/C/D Indexation Tiering, clean XML Sitemaps & zero broken hreflang", async () => {
  const db = createMigratedD1();
  const env = buildEnv(db);
  try {
    // 1. Sitemap Index contains all 6 non-empty English child sitemaps (GSC quality focus; noindex i18n excluded)
    const idxResp = await worker.fetch(new Request("https://gootester.com/sitemap-index.xml"), env);
    assert.equal(idxResp.status, 200);
    const idxXml = await idxResp.text();
    const childUrls = [...idxXml.matchAll(/<loc>(.*?)<\/loc>/g)].map((m) => m[1]);
    assert.equal(childUrls.length, 6, `Expected 6 non-empty English child sitemaps, got ${childUrls.join(", ")}`);
    assert.ok(!childUrls.some((u) => u.includes("sitemap-i18n.xml")));

    // 2. Union of all child sitemaps equals exact 269 Wave A English canonical URLs with zero non-HTML and zero changefreq/priority
    const allLocs = [];
    for (const childUrl of childUrls) {
      const cResp = await worker.fetch(new Request(childUrl), env);
      assert.equal(cResp.status, 200);
      const cXml = await cResp.text();
      assert.ok(!cXml.includes("<changefreq>"));
      assert.ok(!cXml.includes("<priority>"));
      for (const m of cXml.matchAll(/<loc>(.*?)<\/loc>/g)) {
        allLocs.push(m[1]);
      }
    }
    assert.equal(allLocs.length, WAVE_A_INDEXABLE_PATHS.length);
    assert.equal(WAVE_A_INDEXABLE_PATHS.length, 269);
    assert.equal(new Set(allLocs).size, WAVE_A_INDEXABLE_PATHS.length);
    for (const loc of allLocs) {
      const p = new URL(loc).pathname;
      assert.ok(WAVE_A_INDEXABLE_SET.has(p), `Non-Wave-A URL leaked into sitemap: ${loc}`);
      assert.ok(!/\.(json|xml|txt|md)$/i.test(p), `Non-HTML machine file leaked into sitemap: ${loc}`);
    }

    // 3. Graduated Wave A English canonical routes emit index, follow & NO X-Robots-Tag
    for (const waveAPath of [
      "/",
      "/pricing",
      "/tools/android-15-16kb-bundle-auditor",
      "/blog/google-play-12-testers-14-days-complete-guide",
      "/blog/testers-community-alternatives-google-play-12-testers-2026",
      "/blog/google-play-app-stuck-in-review-7-days-troubleshooting-guide",
      "/blog/google-play-vs-apple-app-store-indie-developer-guide-2026",
      "/blog/complete-2026-google-play-indie-android-launch-master-checklist",
      "/compare/gootester-vs-testers-community",
      "/compare/google-play-vs-apple-app-store-indie-2026",
      "/compare/google-play-closed-testing-vs-testflight",
      "/hire-12-google-play-testers",
      "/android-closed-testing-qa-dashboard",
      "/google-play-closed-testing-bundles",
      "/errors/testers-opted-in-count-stuck-at-zero",
      "/errors/billing-library-version-deprecated-upgrade-required",
      "/errors/app-stuck-in-review-more-than-7-days",
      "/frameworks/replit-agent-android",
      "/frameworks/flutterflow",
      "/frameworks/nativescript",
      "/declarations/health-apps-declaration",
      "/declarations/play-age-signals-and-minor-safety"
    ]) {
      const r = await worker.fetch(new Request(`https://gootester.com${waveAPath}`), env);
      assert.equal(r.status, 200);
      assert.equal(r.headers.get("X-Robots-Tag"), null, `Wave A ${waveAPath} must not emit X-Robots-Tag`);
      const h = await r.text();
      assert.ok(h.includes('content="index, follow'));
    }

    // 3b. Wave C international hubs/guides stay 200 OK for humans with noindex, follow & ZERO hreflang pointers from /
    const rootHtml = await (await worker.fetch(new Request("https://gootester.com/"), env)).text();
    assert.ok(rootHtml.includes('hreflang="en"'), `/ missing hreflang="en"`);
    assert.ok(rootHtml.includes('hreflang="x-default"'), `/ missing hreflang="x-default"`);
    assert.ok(rootHtml.includes("Get 12–25 real"), "SSR / must match React LandingPage H1");
    assert.ok(rootHtml.includes("/assets/brand/mascot-goo-3d.png"), "SSR / must render preloaded mascot-goo-3d.png");
    assert.ok(!rootHtml.includes("hero-closed-testing-console.png"), "SSR / must not render legacy V12-B hero image");
    for (const i18nPath of ["/vi", "/ko", "/de", "/ja/guides/12-testers-14-days", "/ko/guides/12-testers-14-days", "/th/guides/developer-verification-2027"]) {
      const r = await worker.fetch(new Request(`https://gootester.com${i18nPath}`), env);
      assert.equal(r.status, 200, `Wave C ${i18nPath} must stay 200 OK for humans`);
      assert.equal(r.headers.get("X-Robots-Tag"), "noindex, follow");
      const h = await r.text();
      assert.ok(h.includes('content="noindex, follow"'));
      assert.ok(!rootHtml.includes(`href="https://gootester.com${i18nPath}"`), `/ must not emit hreflang to noindexed ${i18nPath}`);
    }

    // 3c. Legacy broken root legal markdown URLs from GSC permanently redirect to canonical HTML legal pages
    for (const [legacyMd, targetHtml] of [
      ["/terms.md", "/legal/terms"],
      ["/privacy.md", "/legal/privacy"],
      ["/cookies.md", "/legal/privacy"]
    ]) {
      const r = await worker.fetch(new Request(`https://gootester.com${legacyMd}`), env);
      assert.equal(r.status, 301, `Legacy ${legacyMd} must 301 redirect`);
      assert.equal(r.headers.get("Location"), `https://gootester.com${targetHtml}`);
    }

    // 4. Wave D literal duplicate blog posts return 301 Permanent Redirect to canonical targets
    for (const [dupPath, targetPath] of Object.entries(WAVE_D_REDIRECTS)) {
      const r = await worker.fetch(new Request(`https://gootester.com${dupPath}`), env);
      assert.equal(r.status, 301, `Wave D duplicate ${dupPath} must return 301`);
      assert.equal(r.headers.get("Location"), `https://gootester.com${targetPath}`);
    }
  } finally {
    db.close();
  }
});

test("P0-5 & P1-1: Zero false approval guarantees, unified Google Group, zero raw markdown leaks, crisp titles & clean JSON-LD @graph", async () => {
  const db = createMigratedD1();
  const env = buildEnv(db);
  try {
    // 1. Zero "100% Approval Guarantee" anywhere across all 80 blog articles
    for (const art of BLOG_ARTICLES) {
      const serialized = JSON.stringify(art);
      assert.ok(
        !/100%\s+approval\s+guarantee/i.test(serialized),
        `False 100% Approval Guarantee found in blog/${art.slug}`
      );
      assert.ok(
        !serialized.includes("testers@gootester.com"),
        `Stale testers@gootester.com found in blog/${art.slug}`
      );
    }

    // 2. All 19 core routes have 50-60 char titles & 135-155 char descriptions
    for (const [p, entry] of Object.entries(CORE_ROUTE_SEO)) {
      assert.ok(
        entry.title.length >= 50 && entry.title.length <= 60,
        `Core title length out of 50-60 range on ${p}: (${entry.title.length}) ${entry.title}`
      );
      assert.ok(
        entry.description.length >= 135 && entry.description.length <= 155,
        `Core description length out of 135-155 range on ${p}: (${entry.description.length}) ${entry.description}`
      );
    }

    // 3. Sweep all 62 Wave A routes for valid JSON-LD, FAQPage ONLY on /faq, 0 HowTo, 0 raw markdown, 0 testers@gootester.com
    for (const p of WAVE_A_INDEXABLE_PATHS) {
      const resp = await worker.fetch(new Request(`https://gootester.com${p}`), env);
      assert.equal(resp.status, 200, `Expected 200 on Wave A ${p}`);
      const html = await resp.text();

      assert.ok(!html.includes("testers@gootester.com"), `Stale testers@gootester.com leaked on ${p}`);
      assert.ok(!html.includes("Free Developer Tools (6)"), `Stale tool count leaked on ${p}`);

      const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
      assert.ok(titleMatch, `Missing <title> on ${p}`);
      const decodedTitle = titleMatch[1]
        .replace(/&amp;/g, "&")
        .replace(/&#39;/g, "'")
        .replace(/&quot;/g, '"');
      assert.ok(decodedTitle.length <= 62, `Title > 62 chars on ${p}: (${decodedTitle.length}) ${decodedTitle}`);

      const proseOnly = html
        .replace(/<head\b[^>]*>[\s\S]*?<\/head>/i, "")
        .replace(/<pre\b[^>]*>[\s\S]*?<\/pre>/gi, "")
        .replace(/<code\b[^>]*>[\s\S]*?<\/code>/gi, "");
      assert.ok(
        !/(^|[^A-Za-z0-9_.])\*\*[^*\s][^\n]*?\*\*/.test(proseOnly),
        `Raw **bold** leaked in SSR HTML on ${p}`
      );
      assert.ok(!/`/.test(proseOnly), `Raw backtick leaked in SSR HTML on ${p}`);

      const blocks = extractJsonLdBlocks(html);
      assert.equal(blocks.length, 1, `Expected 1 JSON-LD block on ${p}`);
      const graphStr = JSON.stringify(blocks[0]);
      assert.ok(graphStr.includes('"@type":"Organization"'), `Missing Organization node on ${p}`);
      assert.ok(graphStr.includes('"@type":"WebSite"'), `Missing WebSite node on ${p}`);
      assert.ok(graphStr.includes('"@type":"BreadcrumbList"'), `Missing BreadcrumbList node on ${p}`);
      assert.ok(!graphStr.includes('"@type":"HowTo"'), `Deprecated HowTo node found on ${p}`);
      if (p === "/faq") {
        assert.ok(graphStr.includes('"@type":"FAQPage"'), "FAQPage must exist on /faq");
      } else {
        assert.ok(!graphStr.includes('"@type":"FAQPage"'), `FAQPage must NOT exist on ${p}`);
      }

      if (p === "/blog") {
        assert.ok(Buffer.byteLength(graphStr, "utf8") < 4096, `/blog JSON-LD must be < 4 KB, got ${Buffer.byteLength(graphStr)}`);
      }
      if (p.startsWith("/blog/") && !p.startsWith("/blog/topic/")) {
        assert.ok(graphStr.includes(EDITORIAL_TEAM_URL), `Blog article ${p} must reference unified editorial team author`);
      }
    }

    // 4. Unified Google Group in /facts.json
    const factsResp = await worker.fetch(new Request("https://gootester.com/facts.json"), env);
    const facts = await factsResp.json();
    assert.equal(facts.entity.managed_google_group, CANONICAL_GOOGLE_GROUP);
  } finally {
    db.close();
  }
});

test("P1-2: Zero Wave-A SSR orphans, rich SSR parity on legal/support/integrations/pricing/how-it-works/faq, dynamic weak ETag & trailing-slash 301", async () => {
  const db = createMigratedD1();
  const env = buildEnv(db);
  try {
    // 1. BFS crawl from / across SSR HTML verifies 0 Wave-A orphans
    const visited = new Set(["/"]);
    const queue = ["/"];
    while (queue.length > 0) {
      const cur = queue.shift();
      const resp = await worker.fetch(new Request(`https://gootester.com${cur}`), env);
      const html = await resp.text();
      for (const m of html.matchAll(/href="https:\/\/gootester\.com(\/[^"#?]*)/g)) {
        const next = m[1] === "" ? "/" : m[1].replace(/\/+$/, "") || "/";
        if (!visited.has(next) && WAVE_A_INDEXABLE_SET.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }
    const orphans = WAVE_A_INDEXABLE_PATHS.filter((p) => !visited.has(p));
    assert.deepEqual(orphans, [], `Found Wave A SSR orphans: ${orphans.join(", ")}`);

    // 2. Previously thin core pages now render rich SSR prose + React-matching H1s
    const expectedMinWordsAndH1 = [
      ["/legal/terms", 220, "Terms of Service"],
      ["/legal/privacy", 160, "Privacy Policy"],
      ["/legal/refund", 190, "Retest &amp; Refund Policy"],
      ["/support", 170, "Support"],
      ["/integrations", 250, "Android Closed Testing CI/CD &amp; GitHub Action"],
      ["/pricing", 300, "One-time per-app pricing"],
      ["/how-it-works", 450, "How Google Play Closed Testing works"],
      ["/faq", 500, "Frequently asked questions"],
      ["/methodology", 300, "Truthful Evidence &amp; Zero-Conflation Methodology"]
    ];
    for (const [p, minW, h1Text] of expectedMinWordsAndH1) {
      const r = await worker.fetch(new Request(`https://gootester.com${p}`), env);
      const html = await r.text();
      const words = stripTagsToWords(html);
      assert.ok(words >= minW, `SSR ${p} too thin: ${words} words < ${minW}`);
      assert.ok(html.includes(h1Text), `SSR ${p} missing expected H1 text: ${h1Text}`);
    }

    // Methodology has #editorial-team anchor
    const methHtml = await (await worker.fetch(new Request("https://gootester.com/methodology"), env)).text();
    assert.ok(methHtml.includes('id="editorial-team"'));

    // Detail pages render visible FAQs in SSR HTML
    for (const detailPath of [
      "/tools/android-15-16kb-bundle-auditor",
      "/frameworks/replit-agent-android",
      "/errors/testers-opted-in-count-stuck-at-zero",
      "/declarations/health-apps-declaration",
      "/compare/best-google-play-closed-testing-services-2026",
      "/google-play-12-testers",
      "/benchmarks/google-play-closed-testing-2026"
    ]) {
      const html = await (await worker.fetch(new Request(`https://gootester.com${detailPath}`), env)).text();
      assert.ok(html.includes("Frequently Asked Questions"), `Missing visible SSR FAQ section on ${detailPath}`);
    }

    // /blog pagination (12 PNG cards on page 1, ?page=2 works with noindex, follow)
    const blogP1Html = await (await worker.fetch(new Request("https://gootester.com/blog"), env)).text();
    assert.equal((blogP1Html.match(/class="gt-plan-card"/g) || []).length, 12, "/blog Page 1 must render 12 cards");
    assert.ok(!blogP1Html.includes("/assets/blog/"), "/blog Page 1 must use PNG heroes, zero /assets/blog/*.svg dump");
    assert.equal((blogP1Html.match(/class="gt-blog-card-img"/g) || []).length, 12, "/blog Page 1 must render 12 PNG card images");
    const blogP2Resp = await worker.fetch(new Request("https://gootester.com/blog?page=2"), env);
    assert.equal(blogP2Resp.status, 200);
    assert.equal(blogP2Resp.headers.get("X-Robots-Tag"), "noindex, follow");

    // 3. Dynamic weak ETag is unique per route (never inherits static shell ETag)
    const etags = new Set();
    for (const p of ["/", "/pricing", "/faq", "/tools"]) {
      const r = await worker.fetch(new Request(`https://gootester.com${p}`), env);
      const etag = r.headers.get("ETag") || "";
      assert.match(etag, /^W\/"[0-9a-f]{16}"$/, `Expected dynamic weak ETag on ${p}, got ${etag}`);
      etags.add(etag);
    }
    assert.equal(etags.size, 4, "Each distinct SSR route must have a unique weak ETag");

    // 4. Trailing-slash 301 redirects on non-root public paths
    for (const [slashPath, cleanPath] of [
      ["/pricing/", "/pricing"],
      ["/blog/", "/blog"],
      ["/tools/", "/tools"]
    ]) {
      const r = await worker.fetch(new Request(`https://gootester.com${slashPath}`), env);
      assert.equal(r.status, 301, `Expected 301 strip trailing slash on ${slashPath}`);
      assert.equal(r.headers.get("Location"), `https://gootester.com${cleanPath}`);
    }
  } finally {
    db.close();
  }
});

test("P1-3: GEO Overhaul — curated /llms.txt (< 10 KB), structured /llms-full.txt, all core *.md mirrors & Accept: text/markdown negotiation", async () => {
  const db = createMigratedD1();
  const env = buildEnv(db);
  try {
    // 1. /llms.txt < 10 KB & /llms-full.txt clean compendium
    const llmsResp = await worker.fetch(new Request("https://gootester.com/llms.txt"), env);
    assert.equal(llmsResp.status, 200);
    assert.equal(llmsResp.headers.get("X-Robots-Tag"), "noindex");
    const llmsText = await llmsResp.text();
    const llmsBytes = Buffer.byteLength(llmsText, "utf8");
    assert.ok(llmsBytes >= 5_000 && llmsBytes < 10_000, `Expected /llms.txt 5-10 KB, got ${llmsBytes} B`);
    assert.ok(llmsText.includes("## Optional"));
    assert.ok(llmsText.includes(CANONICAL_GOOGLE_GROUP));

    const llmsFullResp = await worker.fetch(new Request("https://gootester.com/llms-full.txt"), env);
    assert.equal(llmsFullResp.status, 200);
    assert.equal(llmsFullResp.headers.get("X-Robots-Tag"), "noindex");
    const llmsFullBytes = Buffer.byteLength(await llmsFullResp.text(), "utf8");
    assert.ok(llmsFullBytes >= 18_000 && llmsFullBytes <= 45_000, `Expected /llms-full.txt 18-45 KB, got ${llmsFullBytes} B`);

    // 2. All 19 core routes have working *.md mirrors with X-Robots-Tag: noindex & canonical Link
    for (const corePath of WAVE_A_CORE_PATHS) {
      const mdPath = corePath === "/" ? "/index.md" : `${corePath}.md`;
      const r = await worker.fetch(new Request(`https://gootester.com${mdPath}`), env);
      assert.equal(r.status, 200, `Expected 200 for Markdown mirror ${mdPath}`);
      assert.ok((r.headers.get("Content-Type") || "").includes("text/markdown"));
      assert.equal(r.headers.get("X-Robots-Tag"), "noindex");
      assert.equal(
        r.headers.get("Link"),
        `<https://gootester.com${corePath}>; rel="canonical"`
      );
      const body = await r.text();
      assert.ok(body.startsWith("# "), `Expected Markdown heading in ${mdPath}`);
    }

    // 3. Accept: text/markdown content negotiation + Vary: Accept + Link rel="alternate" on HTML
    for (const p of ["/", "/pricing", "/how-it-works", "/faq", "/blog/google-play-12-testers-14-days-complete-guide"]) {
      const htmlResp = await worker.fetch(new Request(`https://gootester.com${p}`), env);
      assert.equal(htmlResp.status, 200);
      assert.equal(htmlResp.headers.get("Vary"), "Accept");
      const expectedMd = p === "/" ? "/index.md" : `${p}.md`;
      assert.ok(
        (htmlResp.headers.get("Link") || "").includes(
          `<https://gootester.com${expectedMd}>; rel="alternate"; type="text/markdown"`
        ),
        `Missing HTTP Link alternate markdown header on ${p}`
      );

      const mdNegResp = await worker.fetch(
        new Request(`https://gootester.com${p}`, {
          headers: { Accept: "text/markdown, text/html;q=0.8" }
        }),
        env
      );
      assert.equal(mdNegResp.status, 200, `Accept: text/markdown failed on ${p}`);
      assert.ok((mdNegResp.headers.get("Content-Type") || "").includes("text/markdown"));
      assert.equal(mdNegResp.headers.get("Vary"), "Accept");
      assert.equal(mdNegResp.headers.get("X-Robots-Tag"), "noindex");
      assert.equal(mdNegResp.headers.get("Link"), `<https://gootester.com${p}>; rel="canonical"`);
      assert.ok((await mdNegResp.text()).startsWith("# "));
    }

    // 4. Machine JSON endpoints emit X-Robots-Tag: noindex
    for (const mPath of ["/facts.json", "/openapi.json", "/.well-known/mcp.json"]) {
      const r = await worker.fetch(new Request(`https://gootester.com${mPath}`), env);
      assert.equal(r.status, 200);
      assert.equal(r.headers.get("X-Robots-Tag"), "noindex");
    }
  } finally {
    db.close();
  }
});
