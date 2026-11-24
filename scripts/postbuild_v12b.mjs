#!/usr/bin/env node
/**
 * Post-build helper for GOOtester V12-B Vite bundle:
 * - Copies dist/index.html -> dist/v12b-app.html (SPA marker consumed by src/worker.js)
 * - Copies public/styles/editorial.css -> dist/styles/editorial.css (fallback for server 403 HTML)
 * - Verifies dist/index.html has ZERO inline <script>, ZERO inline <style>, ZERO inline style= or on*=
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const DIST = path.join(ROOT, "dist");
const indexPath = path.join(DIST, "index.html");

if (!fs.existsSync(indexPath)) {
  console.error("ERROR: dist/index.html missing after Vite build.");
  process.exit(1);
}

const html = fs.readFileSync(indexPath, "utf8");
const scriptTags = html.match(/<script\b[^>]*>/gi) || [];
for (const tag of scriptTags) {
  if (!/\bsrc\s*=/i.test(tag)) {
    console.error("CSP ERROR: Inline <script> detected in dist/index.html");
    process.exit(1);
  }
}
if (/<style\b/i.test(html) || /\son[a-z]+\s*=/i.test(html) || /\sstyle\s*=/i.test(html)) {
  console.error("CSP ERROR: Inline style or event handler detected in dist/index.html");
  process.exit(1);
}

fs.copyFileSync(indexPath, path.join(DIST, "v12b-app.html"));

const editorialSrc = path.join(ROOT, "public", "styles", "editorial.css");
if (fs.existsSync(editorialSrc)) {
  fs.mkdirSync(path.join(DIST, "styles"), { recursive: true });
  fs.copyFileSync(editorialSrc, path.join(DIST, "styles", "editorial.css"));
}

console.log(JSON.stringify({ ok: true, spa_shell: "dist/v12b-app.html", csp_checked: true }));
