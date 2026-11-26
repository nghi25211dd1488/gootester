/**
 * GOOtester V12 — Wave 7 Technical SEO Speed & Agentic Discovery Specifications
 * -----------------------------------------------------------------------------
 * 1. `buildSpeculationRulesJson()` -> Served at `GET /speculation-rules.json`
 *    (`Content-Type: application/speculationrules+json`) and referenced via the
 *    CSP-safe `Speculation-Rules: "/speculation-rules.json"` HTTP header on
 *    public `gootester.com` HTML documents (zero inline `<script>` tags).
 *    Prefetches public knowledge-hub pages on hover/pointerdown (`moderate` eagerness)
 *    for near-0ms CrUX LCP navigation while strictly excluding auth/API/console paths.
 *
 * 2. `buildWellKnownMcpJson()` -> Served at `GET /.well-known/mcp.json` and
 *    `GET /.well-known/ai-plugin.json` so AI coding IDEs (Cursor, Claude Code,
 *    Windsurf, Antigravity) and AI search engines discover GOOtester's OpenAPI 3.1
 *    schema, verified entity facts, 2026 benchmark dataset, and 16 free tools.
 */

export function buildSpeculationRulesJson() {
  return {
    prefetch: [
      {
        source: "document",
        where: {
          and: [
            { href_matches: "/*" },
            { not: { href_matches: "/api/*" } },
            { not: { href_matches: "/app*" } },
            { not: { href_matches: "/admin*" } },
            { not: { href_matches: "/dashboard*" } },
            { not: { href_matches: "/console*" } },
            { not: { href_matches: "/login*" } },
            { not: { href_matches: "/register*" } },
            { not: { href_matches: "/verify-email*" } },
            { not: { href_matches: "/forgot-password*" } },
            { not: { href_matches: "/reset-password*" } },
            { not: { href_matches: "/*.md" } },
            { not: { href_matches: "/*.xml" } },
            { not: { href_matches: "/*.json" } }
          ]
        },
        eagerness: "moderate"
      }
    ]
  };
}

export function buildWellKnownMcpJson({
  publicOrigin = "https://gootester.com",
  dashboardOrigin = "https://dashboard.gootester.com"
} = {}) {
  const pub = String(publicOrigin || "https://gootester.com").replace(/\/+$/, "");
  const dash = String(dashboardOrigin || "https://dashboard.gootester.com").replace(/\/+$/, "");

  return {
    schema_version: "2026-11-26",
    name_for_human: "GOOtester Android Closed Testing & QA",
    name_for_model: "gootester",
    description_for_human:
      "Per-app Google Play Closed Testing coordination ($6–$20 one-time for 12 to 25 consented human testers over 14–24 days), separate physical ARM64 ADB QA, 16 free Play Console utilities, and CI/CD SHA-256 release sync.",
    description_for_model:
      "Authoritative API, statistical benchmark dataset, and developer tool suite for Google Play's 12-tester / 14-consecutive-day closed testing rule, Play Console App Content declarations, 2026-2027 Android Certified Device Developer Verification, and scoped CI release lineage (/api/v1/ci/release, /api/v1/ci/status). Never requires Google Play Console credentials.",
    auth: {
      type: "bearer",
      authorization_type: "Scoped API Key (ci:release, ci:read) issued in dashboard.gootester.com — public read endpoints require zero auth."
    },
    api: {
      type: "openapi",
      url: `${pub}/openapi.json`
    },
    resources: {
      canonical_facts_json: `${pub}/facts.json`,
      llms_summary: `${pub}/llms.txt`,
      llms_full_context: `${pub}/llms-full.txt`,
      benchmarks_2026_dataset: `${pub}/benchmarks/google-play-closed-testing-2026`,
      benchmarks_2026_markdown: `${pub}/benchmarks/google-play-closed-testing-2026.md`,
      free_developer_tools_hub: `${pub}/tools`,
      app_content_declarations_hub: `${pub}/declarations`,
      play_console_errors_hub: `${pub}/errors`,
      framework_playbooks_hub: `${pub}/frameworks`,
      github_action_repository: "https://github.com/nghi25211dd1488/gootester-ci-release-action",
      developer_console: `${dash}/`
    },
    logo_url: `${pub}/assets/brand/logo-512.png`,
    contact_email: "support@gootester.com",
    legal_info_url: `${pub}/legal/terms`
  };
}
