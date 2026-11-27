/**
 * GOOtester V12 — Wave 6 Machine-Readable OpenAPI 3.1 Specification (/openapi.json)
 * & Embeddable GitHub README Dynamic SVG Badge (/badge/closed-testing.svg).
 * Zero inline styles or scripts; 100% compliant with scripts/lint_and_scan.mjs.
 */

import { escapeHtml } from "./crypto_utils.js";

export function buildPublicOpenApiJson({
  publicOrigin = "https://gootester.com",
  dashboardOrigin = "https://dashboard.gootester.com"
} = {}) {
  const pub = String(publicOrigin || "https://gootester.com").replace(/\/+$/, "");
  const dash = String(dashboardOrigin || "https://dashboard.gootester.com").replace(/\/+$/, "");

  return {
    openapi: "3.1.0",
    info: {
      title: "GOOtester Public & Scoped Android Closed Testing CI API",
      version: "12.6.0",
      summary:
        "Machine-readable API for Google Play 12-tester / 14-day closed testing capacity, entity facts, technical blog catalog, and scoped CI/CD Android App Bundle (.aab) release synchronization.",
      description:
        "GOOtester coordinates 12 to 25 real consented human testers across 14 to 24 service days with separate physical-device ARM64 ADB QA diagnostics ($6 Basic, $12 Standard, $20 Premium one-time USD per app). Generate scoped CI API tokens (ci:release, ci:read) inside https://dashboard.gootester.com.",
      contact: {
        name: "GOOtester Engineering & Operations",
        url: `${pub}/support`,
        email: "support@gootester.com"
      },
      license: {
        name: "Proprietary Platform / MIT GitHub Action",
        url: "https://github.com/nghi25211dd1488/gootester-ci-release-action/blob/main/LICENSE"
      }
    },
    externalDocs: {
      description: "Full LLM & Agent Technical Context (llms-full.txt)",
      url: `${pub}/llms-full.txt`
    },
    servers: [
      {
        url: pub,
        description: "Production Edge API & Public Knowledge Hub"
      },
      {
        url: dash,
        description: "Authenticated Developer Console"
      }
    ],
    components: {
      securitySchemes: {
        ScopedCiBearerToken: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "gt_live_<token>",
          description:
            "Scoped, revocable CI API key issued in dashboard.gootester.com with ci:release and/or ci:read scopes."
        }
      }
    },
    paths: {
      "/api/public/summary": {
        get: {
          operationId: "getPublicPricingAndCapacitySummary",
          summary: "Live per-app USD pricing tiers ($6 / $12 / $20) and verified available human tester capacity",
          responses: {
            "200": {
              description: "Current pricing tiers, seat targets, buffer days, managed Google Group, and purchasability status.",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      ok: { type: "boolean" },
                      default_google_group: {
                        type: "string",
                        example: "gootester-community@googlegroups.com"
                      },
                      production_approval_guaranteed: { type: "boolean", const: false },
                      sales_enabled: { type: "boolean" },
                      plans: {
                        type: "object",
                        description: "Per-app one-time USD plan tiers (basic $6, standard $12, premium $20) with verified human supply."
                      },
                      policy_versions: {
                        type: "object",
                        properties: {
                          terms: { type: "string" },
                          privacy: { type: "string" },
                          refund: { type: "string" },
                          owner_approved: { type: "boolean" }
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      },
      "/api/public/facts": {
        get: {
          operationId: "getEntityAndPolicyFacts",
          summary: "Canonical machine-readable entity facts, Google Play 12-tester mandate dates, and provenance invariants",
          responses: {
            "200": {
              description: "Authoritative JSON facts specification (also served at /facts.json)."
            }
          }
        }
      },
      "/api/public/blog": {
        get: {
          operationId: "listEngineeringBlogGuides",
          summary: "List all long-form Google Play Closed Testing & Android Release Engineering guides",
          responses: {
            "200": {
              description: "Catalog of blog categories and article metadata."
            }
          }
        }
      },
      "/api/v1/ci/release": {
        post: {
          operationId: "syncClosedTestingRelease",
          summary: "Register a new signed Android App Bundle (.aab) versionCode release from GitHub Actions or CI",
          security: [{ ScopedCiBearerToken: [] }],
          parameters: [
            {
              name: "Idempotency-Key",
              in: "header",
              required: false,
              schema: { type: "string", maxLength: 128 },
              description: "Deterministic key (e.g. gha-com.example.app-2-<sha>) preventing duplicate release rows."
            }
          ],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["app_package", "version_code", "version_name"],
                  properties: {
                    app_package: { type: "string", example: "com.example.myapp" },
                    version_code: { type: "integer", minimum: 1, example: 2 },
                    version_name: { type: "string", example: "1.0.1" },
                    campaign_id: { type: "string" },
                    aab_sha256: {
                      type: "string",
                      minLength: 64,
                      maxLength: 64,
                      description: "64-char hex SHA-256 digest of the compiled .aab bundle."
                    },
                    release_notes: { type: "string" },
                    commit_sha: { type: "string" }
                  }
                }
              }
            }
          },
          responses: {
            "200": { description: "Release lineage recorded and bound to campaign." },
            "401": { description: "Missing, expired, or revoked CI API key." },
            "403": { description: "Insufficient scope (requires ci:release) or campaign mismatch." }
          }
        }
      },
      "/api/v1/ci/status": {
        get: {
          operationId: "getClosedTestingCampaignStatus",
          summary: "Query observed human tester opt-ins, GOOtester service clock days, and separate physical ARM64 ADB QA status",
          security: [{ ScopedCiBearerToken: [] }],
          parameters: [
            { name: "campaign_id", in: "query", required: false, schema: { type: "string" } },
            { name: "app_package", in: "query", required: false, schema: { type: "string" } }
          ],
          responses: {
            "200": {
              description:
                "Campaign status envelope with strictly separated human_summary, service_clock, google_outcome, and qa_runs."
            }
          }
        }
      }
    }
  };
}

export function buildEmbeddableBadgeSvg({ label = "Google Play Closed Testing", status = "12+ Testers · 14 Days" } = {}) {
  const safeLabel = escapeHtml(String(label).slice(0, 40));
  const safeStatus = escapeHtml(String(status).slice(0, 36));
  const leftW = Math.max(148, Math.round(safeLabel.length * 6.5) + 22);
  const rightW = Math.max(128, Math.round(safeStatus.length * 6.5) + 22);
  const totalW = leftW + rightW;
  const leftCenter = Math.round(leftW / 2);
  const rightCenter = leftW + Math.round(rightW / 2);

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="24" viewBox="0 0 ${totalW} 24" role="img" aria-label="${safeLabel}: ${safeStatus}">`,
    `  <title>${safeLabel}: ${safeStatus} — GOOtester</title>`,
    `  <rect width="${totalW}" height="24" rx="5" fill="#161E19" />`,
    `  <rect x="${leftW}" width="${rightW}" height="24" rx="5" fill="#C1FA45" />`,
    `  <rect x="${leftW}" width="6" height="24" fill="#C1FA45" />`,
    `  <circle cx="11" cy="12" r="4" fill="#C1FA45" />`,
    `  <text x="${leftCenter + 5}" y="16" fill="#F5F7F1" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="11" font-weight="600" text-anchor="middle">${safeLabel}</text>`,
    `  <text x="${rightCenter}" y="16" fill="#151A16" font-family="Inter, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" font-size="11" font-weight="700" text-anchor="middle">${safeStatus}</text>`,
    `</svg>`,
    ""
  ].join("\n");
}
