#!/usr/bin/env node
/**
 * scripts/register_worker_device.mjs
 * ----------------------------------------------------------------------------
 * Generates a cryptographically strong Protocol v2 device secret, computes the
 * salted SHA-256 `secret_hash` matching `src/lib/hardware_queue.js`, and prints
 * the exact `wrangler d1 execute` SQL + `WORKER_DEVICE_KEYS_JSON` entry needed
 * to onboard a new parallel 24/7 Cloud Android Runner or SBC USB Host.
 */

import { createHash, randomBytes } from "node:crypto";

const args = process.argv.slice(2);
function getArg(flag, fallback = "") {
  const idx = args.indexOf(flag);
  if (idx >= 0 && idx + 1 < args.length) return String(args[idx + 1]).trim();
  return fallback;
}

const VALID_CLASSES = new Set(["physical_handset", "usb_sbc_handset", "cloud_android_container"]);
const deviceId = getArg("--device-id", "dev_cloud_android_01");
const label = getArg("--label", "Cloud Android ARM64 Runner #1");
const deviceClass = getArg("--device-class", "cloud_android_container");
const dbName = getArg("--db", "gootester-db");
const envFlag = getArg("--env", "");

if (!/^[a-zA-Z0-9_-]{3,64}$/.test(deviceId)) {
  console.error("Error: --device-id must match /^[a-zA-Z0-9_-]{3,64}$/");
  process.exit(2);
}
if (!VALID_CLASSES.has(deviceClass)) {
  console.error(`Error: --device-class must be one of: ${Array.from(VALID_CLASSES).join(", ")}`);
  process.exit(2);
}

const secret = `devsec_${randomBytes(24).toString("hex")}`;
const salt = `dsalt_${randomBytes(12).toString("hex")}`;
const secretHash = createHash("sha256").update(`${salt}:${secret}`).digest("hex");
const nowIso = new Date().toISOString();
const capsJson = JSON.stringify({
  adb_state: "ready",
  device_class: deviceClass,
  v12c_capable: true,
});
const escapedLabel = label.replace(/'/g, "''");
const escapedCaps = capsJson.replace(/'/g, "''");
const envArgs = envFlag ? ` --env ${envFlag}` : "";

const sql = [
  `INSERT INTO registered_devices (device_id, label, secret_hash, secret_salt, key_version, status, owner_approved, capabilities_json, created_at)`,
  `VALUES ('${deviceId}', '${escapedLabel}', '${secretHash}', '${salt}', 1, 'active', 1, '${escapedCaps}', '${nowIso}')`,
  `ON CONFLICT(device_id) DO UPDATE SET`,
  `  label = excluded.label,`,
  `  secret_hash = excluded.secret_hash,`,
  `  secret_salt = excluded.secret_salt,`,
  `  key_version = registered_devices.key_version + 1,`,
  `  status = 'active',`,
  `  owner_approved = 1,`,
  `  capabilities_json = excluded.capabilities_json;`,
].join(" ");

console.log("=== GOOtester Protocol v2 Worker Onboarding ===");
console.log(`Device ID    : ${deviceId}`);
console.log(`Device Class : ${deviceClass}`);
console.log(`Label        : ${label}`);
console.log("");
console.log("1) Save these two lines into your private worker .env (chmod 600, NEVER commit):");
console.log(`GOOTESTER_DEVICE_ID=${deviceId}`);
console.log(`GOOTESTER_DEVICE_SECRET=${secret}`);
console.log(`GOOTESTER_DEVICE_CLASS=${deviceClass}`);
console.log("");
console.log("2) Register the device in Cloudflare D1:");
console.log(`npx wrangler d1 execute ${dbName}${envArgs} --remote --yes --command "${sql}"`);
console.log("");
console.log("3) Merge this key entry into your Cloudflare Worker secret WORKER_DEVICE_KEYS_JSON (do not overwrite existing devices):");
console.log(`"${deviceId}": "${secret}"`);
console.log(`npx wrangler secret put WORKER_DEVICE_KEYS_JSON${envArgs}`);
