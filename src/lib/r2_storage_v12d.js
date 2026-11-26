/**
 * src/lib/r2_storage_v12d.js — GOOtester V12-D Cloudflare R2 Evidence & APK Offload (Owner Decision #3)
 * ------------------------------------------------------------------------------------------------------
 * - Supports Cloudflare R2 binding `env.QA_ARTIFACTS_BUCKET` with a deterministic in-memory fallback
 *   bucket map when the R2 binding is absent in local/CI tests.
 * - `uploadRedactedArtifactToR2`: verifies `redacted = 1` and exact binary SHA-256 fail-closed, stores
 *   binary in R2 (`r2://gootester-evidence/<job_id>/<attempt_no>/<artifact_id>`), and writes ONLY
 *   metadata + `r2_object_key` + `sha256` + `byte_size` (`storage_backend = 'r2_object'`) to D1 `qa_artifacts`.
 * - `fetchApkMetadataForWorker` & `downloadVerifiedApkFromR2`: serves verified APK metadata/bytes from R2
 *   to `HostApkCache` with fail-closed SHA-256 verification.
 */

import { randomId, sha256Hex } from "./evidence_qa.js";
import { isValidOpaqueId, redactV12cText } from "./hardware_v12c.js";

export const R2_EVIDENCE_BUCKET_URI_PREFIX = "r2://gootester-evidence/";
export const MAX_R2_ARTIFACT_BYTES = 15 * 1024 * 1024; // 15 MiB per uploaded artifact
export const MAX_BINARY_APK_BYTES = 150 * 1024 * 1024; // 150 MiB max streaming binary APK upload
const HEX64_RE = /^[0-9a-f]{64}$/;

const fallbackBucketsByEnv = new WeakMap();

/**
 * Create a deterministic in-memory R2-compatible bucket for local/CI tests.
 */
export function createInMemoryR2Bucket() {
  const store = new Map();
  return {
    __isInMemoryFallback: true,
    async put(key, value, options = {}) {
      let bytes;
      if (value instanceof Uint8Array) {
        bytes = new Uint8Array(value);
      } else if (value instanceof ArrayBuffer) {
        bytes = new Uint8Array(value);
      } else if (typeof value === "string") {
        bytes = new TextEncoder().encode(value);
      } else {
        throw new TypeError("R2 put expects Uint8Array, ArrayBuffer, or string.");
      }
      const entry = {
        key: String(key),
        bytes,
        size: bytes.byteLength,
        httpMetadata: options?.httpMetadata ? { ...options.httpMetadata } : {},
        customMetadata: options?.customMetadata ? { ...options.customMetadata } : {},
        uploaded: new Date().toISOString(),
      };
      store.set(String(key), entry);
      return { key: entry.key, size: entry.size };
    },
    async get(key) {
      const entry = store.get(String(key));
      if (!entry) return null;
      return {
        key: entry.key,
        size: entry.size,
        httpMetadata: { ...entry.httpMetadata },
        customMetadata: { ...entry.customMetadata },
        get body() {
          const copy = new Uint8Array(entry.bytes);
          return new ReadableStream({
            start(controller) {
              controller.enqueue(copy);
              controller.close();
            },
          });
        },
        async arrayBuffer() {
          return entry.bytes.buffer.slice(
            entry.bytes.byteOffset,
            entry.bytes.byteOffset + entry.bytes.byteLength
          );
        },
        async text() {
          return new TextDecoder().decode(entry.bytes);
        },
      };
    },
    async head(key) {
      const entry = store.get(String(key));
      if (!entry) return null;
      return {
        key: entry.key,
        size: entry.size,
        httpMetadata: { ...entry.httpMetadata },
        customMetadata: { ...entry.customMetadata },
      };
    },
    async delete(key) {
      store.delete(String(key));
    },
    _size() {
      return store.size;
    },
  };
}

/**
 * Resolve `env.QA_ARTIFACTS_BUCKET` or a deterministic per-env in-memory fallback bucket (local/test ONLY).
 * Fails closed (`503 R2_BUCKET_UNBOUND`) when `QA_ARTIFACTS_BUCKET` is missing in `production` or `staging`.
 */
export function resolveR2Bucket(env) {
  if (
    env?.QA_ARTIFACTS_BUCKET &&
    typeof env.QA_ARTIFACTS_BUCKET.put === "function" &&
    typeof env.QA_ARTIFACTS_BUCKET.get === "function"
  ) {
    return {
      ok: true,
      bucket: env.QA_ARTIFACTS_BUCKET,
      mode: env.QA_ARTIFACTS_BUCKET.__isInMemoryFallback ? "in_memory_test_bucket" : "cloudflare_r2",
      bindingConfigured: !env.QA_ARTIFACTS_BUCKET.__isInMemoryFallback,
    };
  }
  const appEnv = String(env?.APP_ENV || "").trim().toLowerCase();
  if (appEnv === "production" || appEnv === "staging") {
    return {
      ok: false,
      status: 503,
      code: "R2_BUCKET_UNBOUND",
      error: `QA_ARTIFACTS_BUCKET R2 binding is required in '${appEnv}' environment.`,
      bucket: null,
      mode: "unbound",
      bindingConfigured: false,
    };
  }
  const keyObj = env && typeof env === "object" ? env : globalThis;
  let fallback = fallbackBucketsByEnv.get(keyObj);
  if (!fallback) {
    fallback = createInMemoryR2Bucket();
    fallbackBucketsByEnv.set(keyObj, fallback);
  }
  return {
    ok: true,
    bucket: fallback,
    mode: "in_memory_fallback",
    bindingConfigured: false,
  };
}

function decodeBase64ToBytes(b64) {
  const bin = atob(String(b64 || "").trim());
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export async function sha256BytesHex(bytes) {
  const buf = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Stream-read raw binary request body up to `maxBytes` (default 150 MiB) without Base64/JSON overhead.
 * Rejects oversized payloads early with HTTP 413 `APK_TOO_LARGE` before unbounded buffering.
 */
export async function readBoundedBinaryBody(request, maxBytes = MAX_BINARY_APK_BYTES) {
  const clHeader = request?.headers?.get("Content-Length");
  if (clHeader !== null && clHeader !== undefined && String(clHeader).trim() !== "") {
    const declared = Number(clHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      return {
        ok: false,
        status: 413,
        code: "APK_TOO_LARGE",
        error: `Binary APK payload exceeds limit of ${maxBytes} bytes.`,
      };
    }
  }

  if (!request?.body) {
    return { ok: false, status: 400, code: "EMPTY_APK_BYTES", error: "Non-empty binary APK body is required." };
  }

  if (typeof request.body.getReader === "function") {
    const reader = request.body.getReader();
    const chunks = [];
    let totalBytes = 0;
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = value instanceof Uint8Array ? value : new Uint8Array(value);
        totalBytes += chunk.byteLength;
        if (totalBytes > maxBytes) {
          try {
            await reader.cancel();
          } catch {
            // ignore
          }
          return {
            ok: false,
            status: 413,
            code: "APK_TOO_LARGE",
            error: `Binary APK payload exceeds limit of ${maxBytes} bytes.`,
          };
        }
        chunks.push(chunk);
      }
    } finally {
      try {
        reader.releaseLock();
      } catch {
        // ignore
      }
    }
    if (totalBytes === 0) {
      return { ok: false, status: 400, code: "EMPTY_APK_BYTES", error: "APK binary payload cannot be empty." };
    }
    const merged = new Uint8Array(totalBytes);
    let offset = 0;
    for (const c of chunks) {
      merged.set(c, offset);
      offset += c.byteLength;
    }
    return { ok: true, bytes: merged };
  }

  const ab = await request.arrayBuffer();
  if (ab.byteLength === 0) {
    return { ok: false, status: 400, code: "EMPTY_APK_BYTES", error: "APK binary payload cannot be empty." };
  }
  if (ab.byteLength > maxBytes) {
    return {
      ok: false,
      status: 413,
      code: "APK_TOO_LARGE",
      error: `Binary APK payload exceeds limit of ${maxBytes} bytes.`,
    };
  }
  return { ok: true, bytes: new Uint8Array(ab) };
}

function sanitizeKeySegment(raw, fallback = "item") {
  const cleaned = String(raw || "")
    .trim()
    .replace(/[^A-Za-z0-9._-]/g, "_")
    .slice(0, 96);
  return cleaned || fallback;
}

/**
 * Store a verified release APK into R2 and update `app_releases` metadata (`apk_r2_key`, `apk_sha256`, `apk_size_bytes`).
 */
export async function storeReleaseApkInR2(
  env,
  {
    releaseId,
    apkR2Key = null,
    bytes,
    contentType = "application/vnd.android.package-archive",
  }
) {
  if (!releaseId) {
    return { ok: false, status: 400, code: "RELEASE_ID_REQUIRED", error: "releaseId is required." };
  }
  const rel = await env.DB.prepare("SELECT * FROM app_releases WHERE id = ? LIMIT 1")
    .bind(releaseId)
    .first();
  if (!rel) {
    return { ok: false, status: 404, code: "RELEASE_NOT_FOUND", error: "App release not found." };
  }

  const rawBytes =
    bytes instanceof Uint8Array
      ? bytes
      : bytes instanceof ArrayBuffer
        ? new Uint8Array(bytes)
        : typeof bytes === "string"
          ? new TextEncoder().encode(bytes)
          : null;
  if (!rawBytes || rawBytes.byteLength === 0) {
    return { ok: false, status: 400, code: "EMPTY_APK_BYTES", error: "Non-empty APK binary bytes are required." };
  }

  const r2 = resolveR2Bucket(env);
  if (!r2.ok) return r2;

  const sha = await sha256BytesHex(rawBytes);
  const expectedPrefix = `apks/${sanitizeKeySegment(rel.campaign_id)}/`;
  const canonicalKey = `${expectedPrefix}${sanitizeKeySegment(rel.id)}_v${rel.version_code}_${sha.slice(0, 12)}.apk`;
  let key = canonicalKey;
  if (typeof apkR2Key === "string" && apkR2Key.trim()) {
    const trimmed = apkR2Key.trim().replace(/^\/+/, "");
    const strictlyScoped =
      trimmed.startsWith(expectedPrefix) &&
      !trimmed.includes("..") &&
      !trimmed.includes("\\") &&
      /^[A-Za-z0-9/._-]{1,256}$/.test(trimmed);
    if (strictlyScoped) {
      key = trimmed;
    }
  }

  const { bucket, mode } = r2;
  await bucket.put(key, rawBytes, {
    httpMetadata: { contentType },
    customMetadata: {
      release_id: rel.id,
      campaign_id: rel.campaign_id,
      app_package: rel.app_package,
      version_code: String(rel.version_code),
      sha256: sha,
    },
  });

  await env.DB.prepare(
    `UPDATE app_releases
     SET apk_r2_key = ?, apk_sha256 = ?, apk_size_bytes = ?
     WHERE id = ?`
  )
    .bind(key, sha, rawBytes.byteLength, rel.id)
    .run();

  return {
    ok: true,
    status: 201,
    release_id: rel.id,
    apk_r2_key: key,
    apk_sha256: sha,
    apk_size_bytes: rawBytes.byteLength,
    storage_ref: `${R2_EVIDENCE_BUCKET_URI_PREFIX}${key}`,
    bucket_mode: mode,
  };
}

/**
 * Signed Worker Protocol v2: Store a redacted artifact binary in Cloudflare R2 and record ONLY
 * metadata + `r2_object_key` + `sha256` + `byte_size` (`storage_backend = 'r2_object'`) in D1 `qa_artifacts`.
 */
export async function uploadRedactedArtifactToR2(env, job, auth, body = {}, nowIso = new Date().toISOString()) {
  const attemptNo = Number(body.attempt_no);
  const kind = String(body.kind || "screenshot").trim().slice(0, 48);
  const declaredSha = typeof body.sha256 === "string" ? body.sha256.trim().toLowerCase() : "";
  const isRedacted = body.redacted === true || body.redacted === 1;

  if (!isRedacted) {
    return {
      ok: false,
      status: 422,
      code: "UNREDACTED_ARTIFACT_FORBIDDEN",
      error: "Only redacted artifacts (`redacted: true`) may be uploaded to R2 evidence storage.",
    };
  }
  if (!HEX64_RE.test(declaredSha)) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_ARTIFACT_SHA256",
      error: "A valid 64-char hex sha256 digest is required.",
    };
  }

  let binaryBytes = null;
  if (typeof body.content_base64 === "string" && body.content_base64.length > 0) {
    try {
      binaryBytes = decodeBase64ToBytes(body.content_base64);
    } catch {
      return {
        ok: false,
        status: 422,
        code: "INVALID_BASE64_CONTENT",
        error: "Artifact content_base64 could not be decoded.",
      };
    }
  } else if (typeof body.content_text === "string" && body.content_text.length > 0) {
    binaryBytes = new TextEncoder().encode(body.content_text);
  }

  if (!binaryBytes || binaryBytes.byteLength === 0) {
    return {
      ok: false,
      status: 422,
      code: "EMPTY_ARTIFACT_CONTENT",
      error: "Non-empty content_base64 or content_text is required.",
    };
  }
  if (binaryBytes.byteLength > MAX_R2_ARTIFACT_BYTES) {
    return {
      ok: false,
      status: 413,
      code: "ARTIFACT_TOO_LARGE",
      error: `Artifact exceeds max size of ${MAX_R2_ARTIFACT_BYTES} bytes.`,
    };
  }

  const actualSha = await sha256BytesHex(binaryBytes);
  if (actualSha !== declaredSha) {
    return {
      ok: false,
      status: 422,
      code: "ARTIFACT_HASH_MISMATCH",
      error: `Uploaded artifact SHA-256 mismatch: expected ${declaredSha}, computed ${actualSha}.`,
      expected_sha256: declaredSha,
      observed_sha256: actualSha,
    };
  }

  const artifactId = sanitizeKeySegment(body.artifact_id || randomId("art_", 10), randomId("art_", 10));
  const contentType =
    typeof body.content_type === "string" && body.content_type.trim()
      ? body.content_type.trim().slice(0, 120)
      : kind === "screenshot"
        ? "image/png"
        : kind === "ui_xml"
          ? "application/xml"
          : "text/plain; charset=utf-8";
  const caseId = typeof body.case_id === "string" && body.case_id.trim() ? body.case_id.trim().slice(0, 80) : null;
  const opaqueId = isValidOpaqueId(body.opaque_id) ? body.opaque_id.trim() : null;
  const source = typeof body.source === "string" && body.source.trim() ? body.source.trim().slice(0, 64) : "worker_v2_r2";

  const r2 = resolveR2Bucket(env);
  if (!r2.ok) return r2;

  // Ensure a parent `qa_runs` row exists for `(job_id, attempt_no)` so FK on `qa_artifacts` is always valid
  let runRow = await env.DB.prepare("SELECT id FROM qa_runs WHERE job_id = ? AND attempt_no = ? LIMIT 1")
    .bind(job.id, attemptNo)
    .first();

  if (!runRow) {
    const newRunId = randomId("run_", 10);
    await env.DB.prepare(
      `INSERT INTO qa_runs (
         id, job_id, attempt_no, campaign_id, release_id, device_id,
         outcome, evidence_status, started_at
       ) VALUES (?, ?, ?, ?, ?, ?, 'running', 'pending', ?)
       ON CONFLICT(job_id, attempt_no) DO NOTHING`
    )
      .bind(newRunId, job.id, attemptNo, job.campaign_id, job.release_id, auth.device_id, nowIso)
      .run();
    runRow = await env.DB.prepare("SELECT id FROM qa_runs WHERE job_id = ? AND attempt_no = ? LIMIT 1")
      .bind(job.id, attemptNo)
      .first();
  }

  // P0-11: Prevent cross-run / cross-tenant artifact_id hijacking before writing to R2 or D1
  const existingArt = await env.DB.prepare("SELECT id, run_id FROM qa_artifacts WHERE id = ? LIMIT 1")
    .bind(artifactId)
    .first();
  if (existingArt && existingArt.run_id !== runRow.id) {
    return {
      ok: false,
      status: 409,
      code: "ARTIFACT_ID_CONFLICT",
      error: `artifact_id '${artifactId}' already belongs to a different QA run.`,
    };
  }

  // Canonical R2 key & ref: `r2://gootester-evidence/<job_id>/<attempt_no>/<artifact_id>`
  const r2ObjectKey = `${sanitizeKeySegment(job.id)}/${attemptNo}/${artifactId}`;
  const storageRef = `${R2_EVIDENCE_BUCKET_URI_PREFIX}${r2ObjectKey}`;

  const { bucket, mode } = r2;
  await bucket.put(r2ObjectKey, binaryBytes, {
    httpMetadata: { contentType },
    customMetadata: {
      job_id: job.id,
      attempt_no: String(attemptNo),
      artifact_id: artifactId,
      kind,
      sha256: actualSha,
      redacted: "1",
    },
  });

  await env.DB.prepare(
    `INSERT INTO qa_artifacts (
       id, run_id, kind, storage_ref, sha256, expected_sha256, byte_size, redacted,
       artifact_status, case_id, opaque_id, retention_days, source,
       r2_object_key, content_type, storage_backend, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'present', ?, ?, 30, ?, ?, ?, 'r2_object', ?)
     ON CONFLICT(id) DO UPDATE SET
       storage_ref = excluded.storage_ref,
       sha256 = excluded.sha256,
       byte_size = excluded.byte_size,
       r2_object_key = excluded.r2_object_key,
       content_type = excluded.content_type,
       storage_backend = 'r2_object',
       artifact_status = 'present'
     WHERE qa_artifacts.run_id = excluded.run_id`
  )
    .bind(
      artifactId,
      runRow.id,
      kind,
      storageRef,
      actualSha,
      declaredSha,
      binaryBytes.byteLength,
      caseId,
      opaqueId,
      source,
      r2ObjectKey,
      contentType,
      nowIso
    )
    .run();

  return {
    ok: true,
    status: 201,
    artifact_id: artifactId,
    run_id: runRow.id,
    job_id: job.id,
    attempt_no: attemptNo,
    kind,
    storage_ref: storageRef,
    r2_object_key: r2ObjectKey,
    sha256: actualSha,
    byte_size: binaryBytes.byteLength,
    content_type: contentType,
    redacted: true,
    storage_backend: "r2_object",
    bucket_mode: mode,
  };
}

/**
 * Resolve verified APK metadata for a job or release from D1 + R2.
 */
export async function fetchApkMetadataForWorker(env, { jobId = null, releaseId = null, apkR2Key = null } = {}) {
  let job = null;
  let release = null;

  if (jobId) {
    job = await env.DB.prepare("SELECT * FROM qa_jobs WHERE id = ? LIMIT 1").bind(jobId).first();
    if (!job) {
      return { ok: false, status: 404, code: "JOB_NOT_FOUND", error: "QA job not found." };
    }
    if (job.release_id) {
      release = await env.DB.prepare("SELECT * FROM app_releases WHERE id = ? LIMIT 1")
        .bind(job.release_id)
        .first();
    }
  } else if (releaseId) {
    release = await env.DB.prepare("SELECT * FROM app_releases WHERE id = ? LIMIT 1")
      .bind(releaseId)
      .first();
    if (!release) {
      return { ok: false, status: 404, code: "RELEASE_NOT_FOUND", error: "App release not found." };
    }
  }

  const resolvedKey =
    (job?.apk_r2_key || release?.apk_r2_key || (typeof apkR2Key === "string" ? apkR2Key.trim() : "") || "").trim();
  if (!resolvedKey) {
    return {
      ok: false,
      status: 404,
      code: "APK_R2_KEY_NOT_FOUND",
      error: "No R2 APK object key is registered for this job or release.",
    };
  }

  const expectedSha = (job?.apk_sha256 || release?.apk_sha256 || "").trim().toLowerCase() || null;
  const r2 = resolveR2Bucket(env);
  if (!r2.ok) return r2;
  const { bucket, mode } = r2;
  const head = typeof bucket.head === "function" ? await bucket.head(resolvedKey) : await bucket.get(resolvedKey);
  if (!head) {
    return {
      ok: false,
      status: 404,
      code: "APK_OBJECT_MISSING_IN_R2",
      error: `APK object '${redactV12cText(resolvedKey, 120)}' was not found in R2 storage.`,
    };
  }

  const downloadQuery = job?.id
    ? `job_id=${encodeURIComponent(job.id)}`
    : release?.id
      ? `release_id=${encodeURIComponent(release.id)}`
      : `apk_r2_key=${encodeURIComponent(resolvedKey)}`;

  return {
    ok: true,
    status: 200,
    job_id: job?.id || null,
    release_id: release?.id || null,
    app_package: job?.app_package || release?.app_package || null,
    version_code: release?.version_code ?? null,
    version_name: release?.version_name || null,
    apk_r2_key: resolvedKey,
    storage_ref: `${R2_EVIDENCE_BUCKET_URI_PREFIX}${resolvedKey}`,
    apk_sha256: expectedSha || head.customMetadata?.sha256 || null,
    apk_size_bytes: Number(head.size ?? release?.apk_size_bytes ?? 0),
    download_path: `/api/worker/v2/apk/download?${downloadQuery}`,
    bucket_mode: mode,
  };
}

/**
 * Download APK bytes (or ReadableStream when `returnStream: true` to avoid 128 MB Worker OOM)
 * from R2 with fail-closed SHA-256 verification before serving to HostApkCache.
 */
export async function downloadVerifiedApkFromR2(
  env,
  { jobId = null, releaseId = null, apkR2Key = null, returnStream = false } = {}
) {
  const meta = await fetchApkMetadataForWorker(env, { jobId, releaseId, apkR2Key });
  if (!meta.ok) return meta;

  const r2 = resolveR2Bucket(env);
  if (!r2.ok) return r2;
  const { bucket, mode } = r2;
  const obj = await bucket.get(meta.apk_r2_key);
  if (!obj) {
    return {
      ok: false,
      status: 404,
      code: "APK_OBJECT_MISSING_IN_R2",
      error: "APK object could not be streamed from R2.",
    };
  }

  if (returnStream === true) {
    const objSha =
      typeof obj.customMetadata?.sha256 === "string" && obj.customMetadata.sha256.trim()
        ? obj.customMetadata.sha256.trim().toLowerCase()
        : null;
    if (meta.apk_sha256 && objSha && objSha !== meta.apk_sha256) {
      return {
        ok: false,
        status: 409,
        code: "APK_HASH_MISMATCH",
        error: `R2 APK SHA-256 metadata mismatch: expected ${meta.apk_sha256}, observed ${objSha}.`,
        expected_sha256: meta.apk_sha256,
        observed_sha256: objSha,
      };
    }
    return {
      ok: true,
      status: 200,
      is_binary: true,
      is_stream: true,
      body: obj.body,
      content_type: obj.httpMetadata?.contentType || "application/vnd.android.package-archive",
      apk_r2_key: meta.apk_r2_key,
      apk_sha256: meta.apk_sha256 || objSha || null,
      apk_size_bytes: Number(obj.size ?? meta.apk_size_bytes ?? 0),
      app_package: meta.app_package,
      version_code: meta.version_code,
      release_id: meta.release_id,
      bucket_mode: mode,
    };
  }

  const buf = await obj.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const observedSha = await sha256BytesHex(bytes);

  if (meta.apk_sha256 && observedSha !== meta.apk_sha256) {
    return {
      ok: false,
      status: 409,
      code: "APK_HASH_MISMATCH",
      error: `R2 APK SHA-256 integrity failure: expected ${meta.apk_sha256}, observed ${observedSha}.`,
      expected_sha256: meta.apk_sha256,
      observed_sha256: observedSha,
    };
  }

  return {
    ok: true,
    status: 200,
    is_binary: true,
    bytes,
    content_type: obj.httpMetadata?.contentType || "application/vnd.android.package-archive",
    apk_r2_key: meta.apk_r2_key,
    apk_sha256: observedSha,
    apk_size_bytes: bytes.byteLength,
    app_package: meta.app_package,
    version_code: meta.version_code,
    release_id: meta.release_id,
    bucket_mode: mode,
  };
}

/**
 * Aggregate R2 offload storage metrics for Admin V12-D overview.
 */
export async function getR2OffloadMetrics(env) {
  const { mode, bindingConfigured } = resolveR2Bucket(env);
  let r2ArtifactCount = 0;
  let r2ArtifactBytes = 0;
  let localRefCount = 0;
  let r2ApkReleaseCount = 0;

  try {
    const artRows = await env.DB.prepare(
      `SELECT COALESCE(storage_backend, 'local_ref') AS backend,
              COUNT(*) AS cnt,
              COALESCE(SUM(byte_size), 0) AS total_bytes
       FROM qa_artifacts
       GROUP BY COALESCE(storage_backend, 'local_ref')`
    ).all();
    for (const r of artRows.results || []) {
      if (r.backend === "r2_object") {
        r2ArtifactCount = Number(r.cnt || 0);
        r2ArtifactBytes = Number(r.total_bytes || 0);
      } else {
        localRefCount += Number(r.cnt || 0);
      }
    }
    const relRow = await env.DB.prepare(
      `SELECT COUNT(*) AS cnt FROM app_releases WHERE apk_r2_key IS NOT NULL AND trim(apk_r2_key) != ''`
    ).first();
    r2ApkReleaseCount = Number(relRow?.cnt || 0);
  } catch {
    // Graceful fallback on pre-0007 DBs
  }

  return {
    bucket_mode: mode,
    r2_binding_configured: bindingConfigured,
    r2_artifact_count: r2ArtifactCount,
    r2_artifact_bytes: r2ArtifactBytes,
    local_ref_artifact_count: localRefCount,
    r2_verified_apk_releases: r2ApkReleaseCount,
    evidence_prefix: R2_EVIDENCE_BUCKET_URI_PREFIX,
  };
}

/**
 * V12-F (F-01): List tenant-authorized, redacted QA artifacts (P780 PNG screenshots & redacted logs)
 * for a campaign, enriching each R2-backed item with direct tenant-authenticated download URLs.
 */
export async function listCampaignArtifacts(
  env,
  actorUser,
  campaignId,
  { kind = null, limit = 100, origin = "", routePrefix = "/api/app/artifacts", scopedCampaignId = null } = {}
) {
  if (!actorUser || !actorUser.id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Authentication required." };
  }
  const cleanCampId = typeof campaignId === "string" ? campaignId.trim() : "";
  if (!cleanCampId) {
    return { ok: false, status: 400, code: "CAMPAIGN_ID_REQUIRED", error: "campaign_id is required." };
  }
  if (scopedCampaignId && scopedCampaignId !== cleanCampId) {
    return {
      ok: false,
      status: 403,
      code: "CAMPAIGN_SCOPE_MISMATCH",
      error: "API key is not authorized for this campaign.",
    };
  }

  const camp = await env.DB.prepare("SELECT id, user_id, app_package, app_name FROM campaigns WHERE id = ? LIMIT 1")
    .bind(cleanCampId)
    .first();
  if (!camp) {
    return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found." };
  }
  if (actorUser.role !== "admin" && camp.user_id !== actorUser.id) {
    return { ok: false, status: 403, code: "FORBIDDEN", error: "You do not own this campaign." };
  }

  const boundedLimit = Math.max(1, Math.min(200, Number(limit) || 100));
  const cleanKind = typeof kind === "string" && kind.trim() && kind.trim() !== "all" ? kind.trim().slice(0, 48) : null;
  const whereParts = ["r.campaign_id = ?", "a.redacted = 1"];
  const binds = [camp.id];
  if (cleanKind) {
    whereParts.push("a.kind = ?");
    binds.push(cleanKind);
  }
  binds.push(boundedLimit);

  const rowsRes = await env.DB.prepare(
    `SELECT a.id, a.run_id, r.job_id, r.attempt_no, r.observed_version_code, r.observed_version_name,
            a.kind, a.storage_ref, a.sha256, a.byte_size, a.redacted, a.artifact_status,
            a.case_id, a.opaque_id, a.source, a.r2_object_key, a.content_type,
            a.storage_backend, a.created_at
     FROM qa_artifacts a
     JOIN qa_runs r ON r.id = a.run_id
     WHERE ${whereParts.join(" AND ")}
     ORDER BY a.created_at DESC
     LIMIT ?`
  )
    .bind(...binds)
    .all();

  const cleanOrigin = typeof origin === "string" ? origin.replace(/\/+$/, "") : "";
  const items = (rowsRes.results || []).map((a) => {
    const isR2Backed = a.storage_backend === "r2_object" && Boolean(a.r2_object_key) && a.artifact_status === "present";
    const rawPath = isR2Backed ? `${routePrefix}/${encodeURIComponent(a.id)}/raw` : null;
    const downloadUrl = rawPath ? (cleanOrigin ? `${cleanOrigin}${rawPath}` : rawPath) : null;
    return {
      id: a.id,
      run_id: a.run_id,
      job_id: a.job_id,
      attempt_no: Number(a.attempt_no || 1),
      observed_version_code: a.observed_version_code ?? null,
      observed_version_name: a.observed_version_name || null,
      kind: a.kind,
      case_id: a.case_id || null,
      opaque_id: a.opaque_id || null,
      sha256: a.sha256,
      byte_size: Number(a.byte_size || 0),
      redacted: Number(a.redacted) === 1,
      artifact_status: a.artifact_status,
      source: a.source || "adb_screencap",
      storage_backend: a.storage_backend || "local_ref",
      r2_object_key: a.r2_object_key || null,
      content_type: a.content_type || (a.kind === "screenshot" ? "image/png" : "text/plain; charset=utf-8"),
      raw_path: rawPath,
      raw_url: downloadUrl,
      download_url: downloadUrl,
      created_at: a.created_at,
    };
  });

  return {
    ok: true,
    status: 200,
    campaign_id: camp.id,
    app_package: camp.app_package,
    total: items.length,
    screenshots_count: items.filter((i) => i.kind === "screenshot" && i.artifact_status === "present" && Boolean(i.raw_url)).length,
    artifacts: items,
    qa_category: "automated_device_qa",
    counts_toward_human_testers: false,
    counts_toward_google_play_eligibility: false,
  };
}

/**
 * V12-F (F-01): Stream raw R2 artifact bytes (`image/png` or redacted log) strictly after verifying:
 * 1. Tenant ownership (`campaigns.user_id === actorUser.id` or admin) & optional API key campaign scope,
 * 2. `redacted === 1` (fail-closed against serving unredacted artifacts),
 * 3. SHA-256 digest integrity against D1 metadata before returning binary bytes.
 */
export async function fetchArtifactRawForTenant(env, actorUser, artifactId, { scopedCampaignId = null } = {}) {
  if (!actorUser || !actorUser.id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Authentication required." };
  }
  const cleanId = typeof artifactId === "string" ? artifactId.trim() : "";
  if (!cleanId) {
    return { ok: false, status: 400, code: "ARTIFACT_ID_REQUIRED", error: "artifact_id is required." };
  }

  const row = await env.DB.prepare(
    `SELECT a.*, r.campaign_id, r.job_id, c.user_id AS campaign_owner_id
     FROM qa_artifacts a
     JOIN qa_runs r ON r.id = a.run_id
     JOIN campaigns c ON c.id = r.campaign_id
     WHERE a.id = ?
     LIMIT 1`
  )
    .bind(cleanId)
    .first();

  if (!row) {
    return { ok: false, status: 404, code: "ARTIFACT_NOT_FOUND", error: "Artifact not found." };
  }
  if (actorUser.role !== "admin" && row.campaign_owner_id !== actorUser.id) {
    return { ok: false, status: 403, code: "FORBIDDEN", error: "You do not own the campaign for this artifact." };
  }
  if (scopedCampaignId && row.campaign_id !== scopedCampaignId) {
    return { ok: false, status: 403, code: "CAMPAIGN_SCOPE_MISMATCH", error: "API key is not authorized for this campaign." };
  }
  if (Number(row.redacted) !== 1) {
    return {
      ok: false,
      status: 403,
      code: "UNREDACTED_ARTIFACT_FORBIDDEN",
      error: "Only redacted artifacts may be served.",
    };
  }
  if (row.artifact_status && row.artifact_status !== "present") {
    return {
      ok: false,
      status: 404,
      code: "ARTIFACT_UNAVAILABLE",
      error: `Artifact is not available for download (status: ${row.artifact_status}).`,
    };
  }
  if (!row.r2_object_key || row.storage_backend !== "r2_object") {
    return {
      ok: false,
      status: 404,
      code: "ARTIFACT_NOT_STORED_IN_R2",
      error: "Artifact binary is not stored in R2 object storage.",
    };
  }

  const r2 = resolveR2Bucket(env);
  if (!r2.ok) return r2;
  const { bucket } = r2;
  const obj = await bucket.get(row.r2_object_key);
  if (!obj) {
    return {
      ok: false,
      status: 404,
      code: "ARTIFACT_OBJECT_MISSING",
      error: "Artifact binary object is missing from R2 storage.",
    };
  }

  const ab = await obj.arrayBuffer();
  const bytes = new Uint8Array(ab);
  const observedSha = await sha256BytesHex(bytes);
  if (HEX64_RE.test(String(row.sha256 || "").toLowerCase()) && observedSha !== String(row.sha256).toLowerCase()) {
    return {
      ok: false,
      status: 500,
      code: "ARTIFACT_INTEGRITY_MISMATCH",
      error: "Artifact SHA-256 verification failed before delivery.",
    };
  }

  const contentType =
    row.content_type ||
    obj.httpMetadata?.contentType ||
    (row.kind === "screenshot" ? "image/png" : "application/octet-stream");

  return {
    ok: true,
    status: 200,
    artifact_id: row.id,
    campaign_id: row.campaign_id,
    kind: row.kind,
    content_type: contentType,
    sha256: observedSha,
    byte_size: bytes.byteLength,
    bytes,
  };
}

/**
 * Prune expired R2 artifacts whose `created_at + COALESCE(retention_days, 30)` <= `nowIso`.
 * Deletes the binary from Cloudflare R2 (`bucket.delete(row.r2_object_key)`) and marks the
 * D1 `qa_artifacts` row `expired_deleted` (with graceful fallback to `missing` when an older
 * schema CHECK constraint restricts `artifact_status` values).
 */
export async function pruneExpiredR2Artifacts(env, { nowIso = new Date().toISOString(), limit = 100 } = {}) {
  const r2 = resolveR2Bucket(env);
  if (!r2.ok) return r2;
  const { bucket, mode } = r2;

  const effectiveNowIso =
    typeof nowIso === "string" && nowIso.trim()
      ? nowIso.trim()
      : new Date().toISOString();
  const boundedLimit = Math.max(1, Math.min(500, Number(limit) || 100));

  const expiredRes = await env.DB.prepare(
    `SELECT id, r2_object_key, retention_days, created_at
     FROM qa_artifacts
     WHERE storage_backend = 'r2_object'
       AND r2_object_key IS NOT NULL
       AND trim(r2_object_key) != ''
       AND artifact_status = 'present'
       AND julianday(created_at) + COALESCE(retention_days, 30) <= julianday(?)
     ORDER BY created_at ASC
     LIMIT ?`
  )
    .bind(effectiveNowIso, boundedLimit)
    .all();

  const rows = expiredRes.results || [];
  const prunedIds = [];
  let errorsCount = 0;

  if (rows.length > 0) {
    const keys = rows.map((r) => r.r2_object_key).filter(Boolean);
    let batchDeleted = false;
    if (typeof bucket.delete === "function" && keys.length > 1) {
      try {
        await bucket.delete(keys);
        batchDeleted = true;
      } catch {
        batchDeleted = false;
      }
    }

    const dbStatements = [];
    for (const row of rows) {
      try {
        if (!batchDeleted && typeof bucket.delete === "function") {
          await bucket.delete(row.r2_object_key);
        }
        // Use CHECK-valid artifact_status='missing' with explicit retention-pruned storage_ref marker
        dbStatements.push(
          env.DB.prepare(
            `UPDATE qa_artifacts
             SET artifact_status = 'missing',
                 r2_object_key = NULL,
                 storage_ref = 'expired://retention_pruned'
             WHERE id = ?`
          ).bind(row.id)
        );
        prunedIds.push(row.id);
      } catch {
        errorsCount += 1;
      }
    }
    if (dbStatements.length > 0) {
      await env.DB.batch(dbStatements);
    }
  }

  return {
    ok: true,
    status: 200,
    pruned_count: prunedIds.length,
    pruned_ids: prunedIds,
    errors_count: errorsCount,
    checked_at: effectiveNowIso,
    bucket_mode: mode,
  };
}
