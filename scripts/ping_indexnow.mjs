#!/usr/bin/env node
/**
 * GOOtester IndexNow Batch Submission CLI
 * ---------------------------------------
 * Submits all canonical indexable URLs from `src/lib/seo_index_policy.js`
 * to IndexNow (`https://api.indexnow.org/indexnow`), notifying Bing, Yandex,
 * Seznam, Naver, and Bing-backed AI search crawlers immediately after deploy.
 *
 * Usage:
 *   node scripts/ping_indexnow.mjs
 *   node scripts/ping_indexnow.mjs --dry-run
 */

import { WAVE_A_INDEXABLE_PATHS } from "../src/lib/seo_index_policy.js";
import { CANONICAL_PUBLIC_ORIGIN, INDEXNOW_KEY } from "../src/lib/seo_meta.js";

const dryRun = process.argv.includes("--dry-run");
const origin = String(process.env.PUBLIC_ORIGIN || CANONICAL_PUBLIC_ORIGIN).replace(/\/+$/, "");
const host = new URL(origin).host;
const keyLocation = `${origin}/${INDEXNOW_KEY}.txt`;
const urlList = WAVE_A_INDEXABLE_PATHS.map((p) => `${origin}${p === "/" ? "/" : p}`);

if (dryRun) {
  console.log(
    JSON.stringify(
      {
        ok: true,
        dry_run: true,
        host,
        keyLocation,
        urls_count: urlList.length,
        sample: urlList.slice(0, 5)
      },
      null,
      2
    )
  );
  process.exit(0);
}

const keyCheck = await fetch(keyLocation);
const keyBody = (await keyCheck.text()).trim();
if (!keyCheck.ok || keyBody !== INDEXNOW_KEY) {
  console.error(
    JSON.stringify({
      ok: false,
      error: "INDEXNOW_KEY_VERIFICATION_FAILED",
      status: keyCheck.status,
      keyLocation
    })
  );
  process.exit(1);
}

const resp = await fetch("https://api.indexnow.org/indexnow", {
  method: "POST",
  headers: { "Content-Type": "application/json; charset=utf-8" },
  body: JSON.stringify({
    host,
    key: INDEXNOW_KEY,
    keyLocation,
    urlList
  })
});

const respBody = await resp.text();
if (resp.status !== 200 && resp.status !== 202) {
  console.error(
    JSON.stringify({
      ok: false,
      error: "INDEXNOW_SUBMIT_FAILED",
      status: resp.status,
      body: respBody.slice(0, 300)
    })
  );
  process.exit(1);
}

console.log(
  JSON.stringify(
    {
      ok: true,
      endpoint: "https://api.indexnow.org/indexnow",
      status: resp.status,
      host,
      urls_submitted: urlList.length
    },
    null,
    2
  )
);
