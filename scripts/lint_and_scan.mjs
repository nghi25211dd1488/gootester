#!/usr/bin/env node
/**
 * GOOtester V12 Static Lint, Syntax, Destructive-DDL, XSS/CSP & Redacted Secret/PII Scanner
 * Zero external dependencies; runs deterministically offline and in GitHub Actions CI.
 * Uses irreversible SHA-256 digests + email domain allowlists (zero plaintext PII in scanner).
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";

const ROOT = process.cwd();
const errors = [];
const warnings = [];

function sha256Lower(value) {
  return crypto.createHash("sha256").update(String(value).toLowerCase()).digest("hex");
}

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (
      entry.name === ".git" ||
      entry.name === ".wrangler" ||
      entry.name === "node_modules" ||
      entry.name === "__pycache__" ||
      entry.name === "reports" ||
      entry.name === "dist" ||
      entry.name === "playwright-report" ||
      entry.name === "test-results" ||
      entry.name === "test-artifacts"
    ) {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, out);
    } else {
      out.push(full);
    }
  }
  return out;
}

const allFiles = walk(ROOT);
const rel = (p) => path.relative(ROOT, p).split(path.sep).join("/");

// 1. JS / MJS syntax check via node --check
const jsFiles = allFiles.filter((f) => /\.(m?js)$/.test(f));
for (const file of jsFiles) {
  try {
    execFileSync(process.execPath, ["--check", file], { stdio: "pipe" });
  } catch (err) {
    errors.push(`JS syntax error in ${rel(file)}: ${(err.stderr || err.message).toString().trim()}`);
  }
}

// 2. Python syntax check via python3 -m py_compile
const pyFiles = allFiles.filter((f) => f.endsWith(".py"));
if (pyFiles.length > 0) {
  try {
    execFileSync("python3", ["-m", "py_compile", ...pyFiles], { stdio: "pipe" });
  } catch (err) {
    errors.push(`Python syntax error: ${(err.stderr || err.message).toString().trim()}`);
  }
}

// 3. JSON validity check (excluding untracked local config.json)
const jsonFiles = allFiles.filter((f) => f.endsWith(".json") && rel(f) !== "config.json");
for (const file of jsonFiles) {
  try {
    JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (err) {
    errors.push(`Invalid JSON in ${rel(file)}: ${err.message}`);
  }
}

// 4. Destructive DDL scan on migrations/ and schema.sql (P0-07 / D01)
const sqlFiles = allFiles.filter(
  (f) => f.endsWith(".sql") && (rel(f).startsWith("migrations/") || rel(f) === "schema.sql")
);
for (const file of sqlFiles) {
  const r = rel(file);
  if (r.includes("seed_local")) continue;
  const content = fs.readFileSync(file, "utf8");
  const stripped = content.replace(/--[^\n]*/g, "").replace(/\/\*[\s\S]*?\*\//g, "");
  if (/\bDROP\s+TABLE\b/i.test(stripped)) {
    errors.push(`Destructive DDL (DROP TABLE) prohibited in ${r}`);
  }
  if (/\bTRUNCATE\s+TABLE\b/i.test(stripped)) {
    errors.push(`Destructive DDL (TRUNCATE TABLE) prohibited in ${r}`);
  }
}

// 5. Frontend XSS & strict CSP static scan on public/ (P0-02 / X01-X03)
const publicFiles = allFiles.filter((f) => rel(f).startsWith("public/"));
for (const file of publicFiles) {
  const r = rel(file);
  if (r.endsWith(".html")) {
    const content = fs.readFileSync(file, "utf8");
    const scriptTags = content.match(/<script\b[^>]*>/gi) || [];
    for (const tag of scriptTags) {
      if (!/\bsrc\s*=/i.test(tag)) {
        errors.push(`Inline <script> prohibited under strict CSP in ${r}`);
      }
    }
    if (/<style\b/i.test(content)) {
      errors.push(`Inline <style> block prohibited under strict CSP in ${r}`);
    }
    if (/\son[a-z]+\s*=\s*["']/i.test(content)) {
      errors.push(`Inline event handler (on*=) prohibited under strict CSP in ${r}`);
    }
    if (/\sstyle\s*=\s*["']/i.test(content)) {
      errors.push(`Inline style="..." attribute prohibited under strict CSP in ${r}`);
    }
  }
  if (r.endsWith(".js") || r.endsWith(".mjs")) {
    const content = fs.readFileSync(file, "utf8");
    const forbiddenSinks = [
      { label: "dot innerHTML", regex: /\.\s*innerHTML\b/ },
      { label: "dot outerHTML", regex: /\.\s*outerHTML\b/ },
      { label: "dot insertAdjacentHTML", regex: /\.\s*insertAdjacentHTML\b/ },
      { label: "bracket innerHTML/outerHTML/insertAdjacentHTML", regex: /\[\s*["'`](?:innerHTML|outerHTML|insertAdjacentHTML)["'`]\s*\]/ },
      { label: "setAttribute inline event handler", regex: /\bsetAttribute\s*\(\s*["'`]on[a-z]+["'`]/i },
      { label: "setAttribute inline style", regex: /\bsetAttribute\s*\(\s*["'`]style["'`]/i },
      { label: "document.write", regex: /\bdocument\s*\.\s*write\s*\(/ },
      { label: "eval()", regex: /\beval\s*\(/ },
      { label: "new Function()", regex: /\bnew\s+Function\s*\(/ }
    ];
    for (const sink of forbiddenSinks) {
      if (sink.regex.test(content)) {
        errors.push(`Forbidden DOM/CSP/eval sink (${sink.label}) in ${r}`);
      }
    }
  }
}

// 5b. V12-B Frontend source XSS / Storage / Eval scan on frontend/src/
const v12bSrcFiles = allFiles.filter(
  (f) => rel(f).startsWith("frontend/src/") && /\.(ts|tsx|js|jsx)$/.test(f) && !rel(f).includes("/tests/")
);
for (const file of v12bSrcFiles) {
  const r = rel(file);
  const rawContent = fs.readFileSync(file, "utf8");
  // Strip block and line comments so security-invariant documentation comments don't trigger false positives
  const content = rawContent.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  const v12bForbidden = [
    { label: "dangerouslySetInnerHTML", regex: /\bdangerouslySetInnerHTML\b/ },
    { label: "dot innerHTML", regex: /\.\s*innerHTML\b/ },
    { label: "dot outerHTML", regex: /\.\s*outerHTML\b/ },
    { label: "dot insertAdjacentHTML", regex: /\.\s*insertAdjacentHTML\b/ },
    { label: "document.write", regex: /\bdocument\s*\.\s*write\s*\(/ },
    { label: "eval()", regex: /\beval\s*\(/ },
    { label: "new Function()", regex: /\bnew\s+Function\s*\(/ },
    { label: "localStorage", regex: /\blocalStorage\b/ },
    { label: "sessionStorage", regex: /\bsessionStorage\b/ }
  ];
  for (const sink of v12bForbidden) {
    if (sink.regex.test(content)) {
      errors.push(`Forbidden V12-B frontend sink (${sink.label}) in ${r}`);
    }
  }
}

// 6. Git index check: legacy PII paths must NOT remain tracked in git (S03)
try {
  const trackedSensitive = execFileSync(
    "git",
    ["ls-files", "--", "reports", "config.json", "accounts.json", ".env", ".env.agent", ".env.local", ".env.v12c.local"],
    { encoding: "utf8", cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] }
  )
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  if (trackedSensitive.length > 0) {
    errors.push(
      `Prohibited sensitive/legacy paths tracked in git index (${trackedSensitive.length} file(s); run git rm): ${trackedSensitive
        .map((p) => (p.includes("_at_") ? p.replace(/[^/]+$/, "<redacted-filename>") : p))
        .join(", ")}`
    );
  }
} catch (_) {
  warnings.push("git ls-files check skipped (git unavailable)");
}

// 7. Redacted secret / live credential / hashed legacy PII & email-domain scan (S03)
// Scans ALL tracked/workspace text files INCLUDING scripts/lint_and_scan.mjs itself (no self-skip).
const BLOCKED_TOKEN_SHA256 = new Set([
  // Irreversible SHA-256 digests of legacy personal emails, identifiers, and hardware serial
  "3d9fc947dd0ef6bcd2f8bfa933341a109b69c56197c6462d73e1dfb4c2534bb1",
  "9c6c7423f339e47f85d2d94dd5746e38708a13700251a38052b701a1d484fb79",
  "ca2f6d4bcc7c682338f21e11385bf97f73528c623d19ce235082760f75901274",
  "ed9977b7c2b6bf27f45a9507c6c4f0e8e745d7a1f44c109f5e1510b3028b9b9e",
  "9eb5339429f55056a97ffba4526e54a5bc63b333726acfb89f00c1b6c6a8a325",
  "ae281bc0b914b3c1d3b8995a9bc75aaaa7b92d25712338d74dee480a20a52f14",
  "471578bc34c85b6da05c9151ca15e466d50e6e273e9adc11d0e5e908969ade48"
]);

const ALLOWED_EMAIL_DOMAINS = new Set([
  "example.test",
  "example.com",
  "example.org",
  "gootester.test",
  "gootester.com",
  "googlegroups.com",
  "totentung.tech",
  "users.noreply.github.com"
]);

const LEGACY_FLEET_SYMBOL = ["FLAGSHIP", "FLEET", "PROFILES"].join("_");

const secretPatterns = [
  { label: "Dodo live webhook secret", regex: /\bwhsec_[A-Za-z0-9+/=]{20,}\b/ },
  { label: "GitHub personal access token", regex: /\bgh[pousr]_[A-Za-z0-9]{20,}\b/ },
  { label: "Private key block", regex: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ }
];

const scanTargets = allFiles.filter((f) => {
  const r = rel(f);
  if (r === "config.json" || r.startsWith(".env")) return false;
  if (/\.(png|jpe?g|gif|webp|ico|woff2?|webm|mp4)$/i.test(r)) return false;
  return true;
});

for (const file of scanTargets) {
  const r = rel(file);
  const content = fs.readFileSync(file, "utf8");

  for (const pat of secretPatterns) {
    if (pat.regex.test(content)) {
      errors.push(`Prohibited secret pattern [${pat.label}] detected in ${r} (value redacted)`);
    }
  }

  if (
    /^(?:src|public|agent|migrations)\/|schema\.sql$/.test(r) &&
    content.includes(LEGACY_FLEET_SYMBOL)
  ) {
    errors.push(`Legacy synthetic fleet table reference detected in ${r}`);
  }

  // Check emails against domain allowlist AND hashed legacy PII blocklist
  const emailMatches = content.match(/\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g) || [];
  for (const email of emailMatches) {
    const lower = email.toLowerCase();
    const domain = lower.split("@")[1] || "";
    if (BLOCKED_TOKEN_SHA256.has(sha256Lower(lower))) {
      errors.push(`Blocked legacy personal email detected in ${r} (value redacted)`);
      break;
    }
    if (!ALLOWED_EMAIL_DOMAINS.has(domain)) {
      errors.push(`Non-allowlisted email domain detected in ${r} (domain: ${domain}; value redacted)`);
      break;
    }
  }

  // Check alphanumeric tokens (len 6..32) against hashed legacy identifier/serial blocklist
  const tokens = content.match(/\b[a-zA-Z0-9_]{6,32}\b/g) || [];
  for (const tok of tokens) {
    if (BLOCKED_TOKEN_SHA256.has(sha256Lower(tok))) {
      errors.push(`Blocked legacy personal identifier or hardware serial detected in ${r} (value redacted)`);
      break;
    }
  }
}

// 8. Verify wrangler.toml enforces run_worker_first (full or all-except-hashed-assets) and [env.staging]
const wranglerPath = path.join(ROOT, "wrangler.toml");
if (fs.existsSync(wranglerPath)) {
  const wContent = fs.readFileSync(wranglerPath, "utf8");
  const hasFullWorkerFirst = /run_worker_first\s*=\s*true/.test(wContent);
  const hasSafeAssetsOnlyBypass = /run_worker_first\s*=\s*\[\s*"\/\*",\s*"!\/assets\/\*"\s*\]/.test(wContent);
  if (!hasFullWorkerFirst && !hasSafeAssetsOnlyBypass) {
    errors.push(
      'wrangler.toml must set run_worker_first = true or run_worker_first = ["/*", "!/assets/*"] so HTML/API routes cannot bypass auth/CSP'
    );
  }
  if (!/\[env\.staging\]/.test(wContent)) {
    errors.push("wrangler.toml must define an isolated [env.staging] environment");
  }
}

console.log(
  JSON.stringify(
    {
      ok: errors.length === 0,
      checked: {
        js_files: jsFiles.length,
        py_files: pyFiles.length,
        sql_files: sqlFiles.length,
        public_files: publicFiles.length,
        scanned_files: scanTargets.length
      },
      warnings_count: warnings.length,
      errors_count: errors.length,
      errors
    },
    null,
    2
  )
);

if (errors.length > 0) {
  process.exit(1);
}
