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
export const MAX_CHUNKED_APK_BYTES = 250 * 1024 * 1024; // 250 MiB max chunked multipart APK upload (bypasses Cloudflare 100 MB edge cap)
export const CHUNKED_MULTIPART_PART_BYTES = 32 * 1024 * 1024; // 32 MiB per chunk (under 100 MB proxy cap, above 5 MiB R2 min)
export const R2_MULTIPART_PART_BYTES = 5 * 1024 * 1024; // 5 MiB part buffer (peak RAM <= 6 MiB)
const APK_INSPECT_WINDOW_BYTES = 64 * 1024; // 64 KiB head + 64 KiB rolling tail ring buffer
const HEX64_RE = /^[0-9a-f]{64}$/;
const TE = new TextEncoder();
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const fallbackBucketsByEnv = new WeakMap();

/**
 * Create a deterministic in-memory R2-compatible bucket for local/CI tests.
 * Pass `{ multipart: true }` to enable simulated Cloudflare R2 multipart uploads.
 */
export function createInMemoryR2Bucket({ multipart = false } = {}) {
  const store = new Map();
  const activeMultiparts = new Map();
  const abortedMultiparts = [];
  let uploadCounter = 0;

  const bucket = {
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
    async get(key, options = {}) {
      const entry = store.get(String(key));
      if (!entry) return null;
      let slice = entry.bytes;
      const range = options?.range;
      if (range && typeof range === "object") {
        if (typeof range.suffix === "number" && range.suffix >= 0) {
          const start = Math.max(0, entry.bytes.byteLength - Math.floor(range.suffix));
          slice = entry.bytes.subarray(start);
        } else if (typeof range.offset === "number" || typeof range.length === "number") {
          const start = Math.max(0, Math.floor(Number(range.offset || 0)));
          const end =
            typeof range.length === "number"
              ? Math.min(entry.bytes.byteLength, start + Math.max(0, Math.floor(range.length)))
              : entry.bytes.byteLength;
          slice = entry.bytes.subarray(start, end);
        }
      }
      return {
        key: entry.key,
        size: entry.size,
        httpMetadata: { ...entry.httpMetadata },
        customMetadata: { ...entry.customMetadata },
        get body() {
          const copy = new Uint8Array(slice);
          return new ReadableStream({
            start(controller) {
              controller.enqueue(copy);
              controller.close();
            },
          });
        },
        async arrayBuffer() {
          return slice.buffer.slice(slice.byteOffset, slice.byteOffset + slice.byteLength);
        },
        async text() {
          return new TextDecoder().decode(slice);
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
      if (Array.isArray(key)) {
        for (const k of key) store.delete(String(k));
        return;
      }
      store.delete(String(key));
    },
    _size() {
      return store.size;
    },
    _keys() {
      return Array.from(store.keys());
    },
    _multipartStats() {
      return {
        active_count: activeMultiparts.size,
        aborted_count: abortedMultiparts.length,
        aborted_keys: [...abortedMultiparts],
      };
    },
  };

  if (multipart) {
    const buildMultipartHandle = (record) => ({
      key: record.key,
      uploadId: record.uploadId,
      async uploadPart(partNumber, value) {
        if (record.aborted || record.completed) {
          throw new Error("Multipart upload is no longer active.");
        }
        const num = Number(partNumber);
        if (!Number.isInteger(num) || num < 1 || num > 10000) {
          throw new RangeError("Invalid multipart partNumber.");
        }
        let bytes;
        if (value instanceof Uint8Array) {
          bytes = new Uint8Array(value);
        } else if (value instanceof ArrayBuffer) {
          bytes = new Uint8Array(value);
        } else if (typeof value === "string") {
          bytes = TE.encode(value);
        } else if (value && typeof value.getReader === "function") {
          const chunks = [];
          let total = 0;
          const reader = value.getReader();
          try {
            while (true) {
              const { done, value: chunk } = await reader.read();
              if (done) break;
              const u8 = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk);
              chunks.push(u8);
              total += u8.byteLength;
            }
          } finally {
            try {
              reader.releaseLock();
            } catch {
              // ignore
            }
          }
          bytes = new Uint8Array(total);
          let off = 0;
          for (const c of chunks) {
            bytes.set(c, off);
            off += c.byteLength;
          }
        } else {
          throw new TypeError("uploadPart expects Uint8Array, ArrayBuffer, ReadableStream, or string.");
        }
        const etag = `etag_${record.uploadId}_p${num}_${bytes.byteLength}`;
        record.parts.set(num, { partNumber: num, etag, bytes });
        return { partNumber: num, etag };
      },
      async complete(uploadedParts) {
        if (record.aborted || record.completed) {
          throw new Error("Multipart upload is no longer active.");
        }
        if (!Array.isArray(uploadedParts) || uploadedParts.length === 0) {
          throw new Error("At least one uploaded part is required to complete multipart upload.");
        }
        const ordered = [];
        let total = 0;
        for (const item of uploadedParts) {
          const p = record.parts.get(Number(item.partNumber));
          if (!p || p.etag !== item.etag) {
            throw new Error(`Missing or mismatched part ${item.partNumber}.`);
          }
          ordered.push(p.bytes);
          total += p.bytes.byteLength;
        }
        const merged = new Uint8Array(total);
        let offset = 0;
        for (const partBytes of ordered) {
          merged.set(partBytes, offset);
          offset += partBytes.byteLength;
        }
        record.completed = true;
        activeMultiparts.delete(record.uploadId);
        store.set(record.key, {
          key: record.key,
          bytes: merged,
          size: merged.byteLength,
          httpMetadata: { ...record.httpMetadata },
          customMetadata: { ...record.customMetadata },
          uploaded: new Date().toISOString(),
        });
        return { key: record.key, size: merged.byteLength, etag: `mp_complete_${record.uploadId}` };
      },
      async abort() {
        if (record.aborted || record.completed) return;
        record.aborted = true;
        record.parts.clear();
        activeMultiparts.delete(record.uploadId);
        abortedMultiparts.push(record.key);
      },
    });

    bucket.createMultipartUpload = async (key, options = {}) => {
      const uploadId = `mp_${++uploadCounter}`;
      const record = {
        key: String(key),
        uploadId,
        httpMetadata: options?.httpMetadata ? { ...options.httpMetadata } : {},
        customMetadata: options?.customMetadata ? { ...options.customMetadata } : {},
        parts: new Map(),
        aborted: false,
        completed: false,
      };
      activeMultiparts.set(uploadId, record);
      return buildMultipartHandle(record);
    };

    bucket.resumeMultipartUpload = (key, uploadId) => {
      const record = activeMultiparts.get(String(uploadId));
      if (!record || record.key !== String(key)) {
        throw new Error(`Multipart upload '${uploadId}' for key '${key}' not found.`);
      }
      return buildMultipartHandle(record);
    };
  }

  return bucket;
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

function bytesToHex(bytes) {
  let out = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

export async function sha256BytesHex(bytes) {
  const buf = await crypto.subtle.digest("SHA-256", bytes);
  return bytesToHex(new Uint8Array(buf));
}

function createPureJsSha256() {
  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;
  const block = new Uint8Array(64);
  const W = new Uint32Array(64);
  let blockLen = 0;
  let totalBytes = 0;

  function compress(buf, off) {
    for (let i = 0; i < 16; i++) {
      const j = off + (i << 2);
      W[i] = ((buf[j] << 24) | (buf[j + 1] << 16) | (buf[j + 2] << 8) | buf[j + 3]) >>> 0;
    }
    for (let i = 16; i < 64; i++) {
      const w15 = W[i - 15];
      const w2 = W[i - 2];
      const s0 = ((w15 >>> 7) | (w15 << 25)) ^ ((w15 >>> 18) | (w15 << 14)) ^ (w15 >>> 3);
      const s1 = ((w2 >>> 17) | (w2 << 15)) ^ ((w2 >>> 19) | (w2 << 13)) ^ (w2 >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let a = h0;
    let b = h1;
    let c = h2;
    let d = h3;
    let e = h4;
    let f = h5;
    let g = h6;
    let h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + SHA256_K[i] + W[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }
    h0 = (h0 + a) >>> 0;
    h1 = (h1 + b) >>> 0;
    h2 = (h2 + c) >>> 0;
    h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0;
    h5 = (h5 + f) >>> 0;
    h6 = (h6 + g) >>> 0;
    h7 = (h7 + h) >>> 0;
  }

  return {
    async update(chunk) {
      let offset = 0;
      const len = chunk.byteLength;
      if (len === 0) return;
      totalBytes += len;
      if (blockLen > 0) {
        const need = 64 - blockLen;
        if (len < need) {
          block.set(chunk, blockLen);
          blockLen += len;
          return;
        }
        block.set(chunk.subarray(0, need), blockLen);
        compress(block, 0);
        blockLen = 0;
        offset = need;
      }
      while (offset + 64 <= len) {
        compress(chunk, offset);
        offset += 64;
      }
      if (offset < len) {
        block.set(chunk.subarray(offset), 0);
        blockLen = len - offset;
      }
    },
    async digestHex() {
      block[blockLen++] = 0x80;
      if (blockLen > 56) {
        block.fill(0, blockLen, 64);
        compress(block, 0);
        blockLen = 0;
      }
      block.fill(0, blockLen, 56);
      const totalBits = totalBytes * 8;
      const hi = Math.floor(totalBits / 0x100000000) >>> 0;
      const lo = totalBits >>> 0;
      block[56] = (hi >>> 24) & 0xff;
      block[57] = (hi >>> 16) & 0xff;
      block[58] = (hi >>> 8) & 0xff;
      block[59] = hi & 0xff;
      block[60] = (lo >>> 24) & 0xff;
      block[61] = (lo >>> 16) & 0xff;
      block[62] = (lo >>> 8) & 0xff;
      block[63] = lo & 0xff;
      compress(block, 0);
      return [h0, h1, h2, h3, h4, h5, h6, h7]
        .map((v) => (v >>> 0).toString(16).padStart(8, "0"))
        .join("");
    },
    async abort() {
      // No external resources to release in pure-JS incremental state
    },
  };
}

/**
 * Incremental O(1)-RAM SHA-256 hasher: prefers Cloudflare Workers native `crypto.DigestStream("SHA-256")`
 * when present, falling back cleanly to pure-JS FIPS 180-4 incremental hashing in Node/test runtimes.
 */
export function createStreamingSha256() {
  if (typeof crypto?.DigestStream === "function") {
    const digestStream = new crypto.DigestStream("SHA-256");
    const writer = digestStream.getWriter();
    let closed = false;
    return {
      async update(chunk) {
        if (chunk.byteLength > 0) {
          await writer.write(chunk);
        }
      },
      async digestHex() {
        if (!closed) {
          closed = true;
          await writer.close();
        }
        const buf = await digestStream.digest;
        return bytesToHex(new Uint8Array(buf));
      },
      async abort() {
        if (!closed) {
          closed = true;
          try {
            await writer.abort();
          } catch {
            // ignore abort cleanup errors
          }
        }
      },
    };
  }
  return createPureJsSha256();
}

export function isZipMagicHeader(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 4) return false;
  return (
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    ((bytes[2] === 0x03 && bytes[3] === 0x04) ||
      (bytes[2] === 0x05 && bytes[3] === 0x06) ||
      (bytes[2] === 0x07 && bytes[3] === 0x08))
  );
}

/**
 * Validate APK binary using ONLY bounded 64 KiB head + 64 KiB tail slices (128 KiB peak RAM).
 * Detects invalid/non-ZIP uploads (`INVALID_APK_BINARY`) and Android App Bundles (`AAB_REQUIRES_UNIVERSAL_APK`).
 */
export function validateApkHeadTail(headBytes, tailBytes = null, totalBytes = null) {
  const effectiveBytes =
    typeof totalBytes === "number" && Number.isFinite(totalBytes)
      ? totalBytes
      : headBytes instanceof Uint8Array
        ? headBytes.byteLength
        : 0;
  if (!(headBytes instanceof Uint8Array) || headBytes.byteLength < 4 || effectiveBytes < 4) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_APK_BINARY",
      error: "Uploaded file is empty or too small to be a valid Android APK.",
    };
  }
  if (!isZipMagicHeader(headBytes)) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_APK_BINARY",
      error: "Uploaded binary is not a valid Android APK (ZIP archive header PK\\x03\\x04 missing).",
    };
  }
  const decoder = new TextDecoder("latin1");
  const headText = decoder.decode(
    headBytes.byteLength > APK_INSPECT_WINDOW_BYTES
      ? headBytes.subarray(0, APK_INSPECT_WINDOW_BYTES)
      : headBytes
  );
  const tailText =
    tailBytes instanceof Uint8Array && tailBytes.byteLength > 0
      ? decoder.decode(
          tailBytes.byteLength > APK_INSPECT_WINDOW_BYTES
            ? tailBytes.subarray(tailBytes.byteLength - APK_INSPECT_WINDOW_BYTES)
            : tailBytes
        )
      : "";
  const isAab =
    headText.includes("BundleConfig.pb") ||
    tailText.includes("BundleConfig.pb") ||
    headText.includes("base/manifest/AndroidManifest.xml") ||
    tailText.includes("base/manifest/AndroidManifest.xml");
  if (isAab) {
    return {
      ok: false,
      status: 422,
      code: "AAB_REQUIRES_UNIVERSAL_APK",
      error:
        "Android App Bundles (.aab) cannot be installed directly on physical QA devices. Upload a universal .apk instead (convert via `bundletool build-apks --bundle=app.aab --output=app.apks --mode=universal` or download the Play-signed universal APK from Play Console -> App bundle explorer -> Downloads).",
    };
  }
  return { ok: true };
}

function concatUint8Chunks(chunks, totalBytes) {
  if (chunks.length === 0) return new Uint8Array(0);
  if (chunks.length === 1 && chunks[0].byteLength === totalBytes) {
    return chunks[0];
  }
  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return merged;
}

/**
 * Best-effort cleanup of a staged R2 object after downstream validation/DB failure.
 */
export async function deleteR2ObjectQuietly(env, objectKey) {
  if (!objectKey || typeof objectKey !== "string") return;
  try {
    const r2 = resolveR2Bucket(env);
    if (r2.ok && typeof r2.bucket?.delete === "function") {
      await r2.bucket.delete(objectKey);
    }
  } catch {
    // Ignore cleanup errors so primary failure response is preserved
  }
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
    if (chunks.length === 1) {
      return { ok: true, bytes: chunks[0] };
    }
    return { ok: true, bytes: concatUint8Chunks(chunks, totalBytes) };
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

function buildSafeStagingObjectKey(stagingKeyPrefix) {
  const raw = typeof stagingKeyPrefix === "string" ? stagingKeyPrefix.trim().replace(/^\/+/, "") : "";
  const suffix = `${randomId("apk_", 8)}.apk`;
  if (!raw || raw.includes("..") || raw.includes("\\")) {
    return `apks/_staging/${suffix}`;
  }
  const hasTrailingSlash = raw.endsWith("/");
  const segments = raw
    .split("/")
    .filter(Boolean)
    .map((seg) => sanitizeKeySegment(seg, "seg"));
  if (segments.length === 0) {
    return `apks/_staging/${suffix}`;
  }
  const joined = segments.join("/");
  return hasTrailingSlash ? `${joined}/${suffix}` : `${joined}${suffix}`;
}

/**
 * Zero-OOM bounded-RAM streaming APK uploader to Cloudflare R2 (Wave 2 Hardening).
 * - Uses 5 MiB R2 multipart parts when `bucket.createMultipartUpload` is available (peak RAM <= ~6 MiB even on 150 MiB APKs).
 * - Maintains ONLY 64 KiB head + 64 KiB rolling tail ring buffer (128 KiB total) for ZIP & `.aab` detection.
 * - Computes incremental SHA-256 (`crypto.DigestStream("SHA-256")` on Workers, pure-JS FIPS 180-4 fallback in Node).
 * - Immediately aborts multipart upload and cleans up on size limit (413), non-ZIP/.aab (422), or SHA-256 mismatch (422).
 */
export async function streamUploadApkToR2(
  env,
  request,
  {
    maxBytes = MAX_BINARY_APK_BYTES,
    declaredSha = null,
    stagingKeyPrefix = "apks/_staging/",
    contentType = "application/vnd.android.package-archive",
    customMetadata = {},
    partSizeBytes = R2_MULTIPART_PART_BYTES,
  } = {}
) {
  const cleanDeclaredSha =
    typeof declaredSha === "string" && declaredSha.trim() ? declaredSha.trim().toLowerCase() : null;
  if (cleanDeclaredSha && !HEX64_RE.test(cleanDeclaredSha)) {
    return {
      ok: false,
      status: 422,
      code: "INVALID_APK_SHA256",
      error: "X-Apk-Sha256 must be a valid 64-character hex SHA-256 digest.",
    };
  }

  const clHeader = request?.headers?.get("Content-Length");
  if (clHeader !== null && clHeader !== undefined && String(clHeader).trim() !== "") {
    const declaredLen = Number(clHeader);
    if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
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

  const r2 = resolveR2Bucket(env);
  if (!r2.ok) return r2;
  const { bucket, mode } = r2;

  const objectKey = buildSafeStagingObjectKey(stagingKeyPrefix);
  const supportsMultipart = typeof bucket.createMultipartUpload === "function";
  const effectivePartSize = Math.max(
    64 * 1024,
    Math.min(50 * 1024 * 1024, Number(partSizeBytes) || R2_MULTIPART_PART_BYTES)
  );

  // Non-stream body fallback (synthetic tests passing non-ReadableStream bodies)
  if (typeof request.body.getReader !== "function") {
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
    const bytes = new Uint8Array(ab);
    const headSlice = bytes.subarray(0, Math.min(bytes.byteLength, APK_INSPECT_WINDOW_BYTES));
    const tailSlice =
      bytes.byteLength > APK_INSPECT_WINDOW_BYTES
        ? bytes.subarray(bytes.byteLength - APK_INSPECT_WINDOW_BYTES)
        : null;
    const apkCheck = validateApkHeadTail(headSlice, tailSlice, bytes.byteLength);
    if (!apkCheck.ok) return apkCheck;

    const observedSha = await sha256BytesHex(bytes);
    if (cleanDeclaredSha && cleanDeclaredSha !== observedSha) {
      return {
        ok: false,
        status: 422,
        code: "APK_SHA256_MISMATCH",
        error: `APK SHA-256 mismatch: expected ${cleanDeclaredSha}, computed ${observedSha}.`,
        expected_sha256: cleanDeclaredSha,
        observed_sha256: observedSha,
      };
    }

    await bucket.put(objectKey, bytes, {
      httpMetadata: { contentType },
      customMetadata: { ...customMetadata, sha256: observedSha },
    });
    return {
      ok: true,
      status: 201,
      r2_object_key: objectKey,
      staging_key: objectKey,
      sha256: observedSha,
      byte_size: bytes.byteLength,
      content_type: contentType,
      storage_ref: `${R2_EVIDENCE_BUCKET_URI_PREFIX}${objectKey}`,
      upload_mode: "r2_single_put",
      parts_count: 1,
      bucket_mode: mode,
    };
  }

  const reader = request.body.getReader();
  const headBuf = new Uint8Array(APK_INSPECT_WINDOW_BYTES);
  let headLen = 0;
  let headerChecked = false;

  const tailRing = new Uint8Array(APK_INSPECT_WINDOW_BYTES);
  let tailWritePos = 0;
  let tailFilled = 0;

  let totalBytes = 0;
  let partChunks = [];
  let partBytes = 0;
  let multipart = null;
  let partNumber = 1;
  const uploadedParts = [];

  const useStreamingHasher = supportsMultipart || typeof crypto?.DigestStream === "function";
  const hasher = useStreamingHasher ? createStreamingSha256() : null;

  const abortMultipartQuietly = async () => {
    if (!multipart) return;
    const mp = multipart;
    multipart = null;
    try {
      await mp.abort();
    } catch {
      // Ignore abort errors during failure cleanup
    }
  };

  const flushPartToR2 = async (partData) => {
    if (!multipart) {
      const mpMeta = { ...customMetadata };
      if (cleanDeclaredSha) mpMeta.sha256 = cleanDeclaredSha;
      multipart = await bucket.createMultipartUpload(objectKey, {
        httpMetadata: { contentType },
        customMetadata: mpMeta,
      });
    }
    const uploaded = await multipart.uploadPart(partNumber, partData);
    uploadedParts.push({
      partNumber,
      etag: uploaded?.etag || `part-${partNumber}`,
    });
    partNumber += 1;
  };

  const enqueueChunkToParts = async (chunk) => {
    if (!supportsMultipart) {
      partChunks.push(chunk);
      partBytes += chunk.byteLength;
      return;
    }
    let pos = 0;
    while (pos < chunk.byteLength) {
      const remaining = chunk.byteLength - pos;
      if (partBytes === 0 && remaining >= effectivePartSize) {
        const directSlice = chunk.subarray(pos, pos + effectivePartSize);
        await flushPartToR2(directSlice);
        pos += effectivePartSize;
      } else if (partBytes + remaining >= effectivePartSize) {
        const needed = effectivePartSize - partBytes;
        const partBuf = new Uint8Array(effectivePartSize);
        let writeOff = 0;
        for (const c of partChunks) {
          partBuf.set(c, writeOff);
          writeOff += c.byteLength;
        }
        partBuf.set(chunk.subarray(pos, pos + needed), writeOff);
        partChunks = [];
        partBytes = 0;
        await flushPartToR2(partBuf);
        pos += needed;
      } else {
        partChunks.push(pos === 0 ? chunk : chunk.subarray(pos));
        partBytes += remaining;
        pos = chunk.byteLength;
      }
    }
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = value instanceof Uint8Array ? value : new Uint8Array(value);
      if (chunk.byteLength === 0) continue;

      totalBytes += chunk.byteLength;
      if (totalBytes > maxBytes) {
        try {
          await reader.cancel();
        } catch {
          // ignore
        }
        await abortMultipartQuietly();
        if (hasher) await hasher.abort();
        return {
          ok: false,
          status: 413,
          code: "APK_TOO_LARGE",
          error: `Binary APK payload exceeds limit of ${maxBytes} bytes.`,
        };
      }

      // Maintain 64 KiB head window & fail fast once ZIP magic bytes arrive
      if (headLen < APK_INSPECT_WINDOW_BYTES) {
        const take = Math.min(chunk.byteLength, APK_INSPECT_WINDOW_BYTES - headLen);
        headBuf.set(chunk.subarray(0, take), headLen);
        headLen += take;
        if (!headerChecked && headLen >= 4) {
          headerChecked = true;
          if (!isZipMagicHeader(headBuf)) {
            try {
              await reader.cancel();
            } catch {
              // ignore
            }
            await abortMultipartQuietly();
            if (hasher) await hasher.abort();
            return {
              ok: false,
              status: 422,
              code: "INVALID_APK_BINARY",
              error: "Uploaded binary is not a valid Android APK (ZIP archive header PK\\x03\\x04 missing).",
            };
          }
        }
      }

      // Maintain rolling 64 KiB tail ring buffer (zero full-file retention)
      if (chunk.byteLength >= APK_INSPECT_WINDOW_BYTES) {
        tailRing.set(chunk.subarray(chunk.byteLength - APK_INSPECT_WINDOW_BYTES), 0);
        tailWritePos = 0;
        tailFilled = APK_INSPECT_WINDOW_BYTES;
      } else {
        const firstSpace = APK_INSPECT_WINDOW_BYTES - tailWritePos;
        if (chunk.byteLength <= firstSpace) {
          tailRing.set(chunk, tailWritePos);
          tailWritePos = (tailWritePos + chunk.byteLength) % APK_INSPECT_WINDOW_BYTES;
        } else {
          tailRing.set(chunk.subarray(0, firstSpace), tailWritePos);
          tailRing.set(chunk.subarray(firstSpace), 0);
          tailWritePos = chunk.byteLength - firstSpace;
        }
        tailFilled = Math.min(APK_INSPECT_WINDOW_BYTES, tailFilled + chunk.byteLength);
      }

      if (hasher) {
        await hasher.update(chunk);
      }
      await enqueueChunkToParts(chunk);
    }
  } catch (err) {
    await abortMultipartQuietly();
    if (hasher) await hasher.abort();
    throw err;
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // ignore
    }
  }

  if (totalBytes === 0) {
    await abortMultipartQuietly();
    if (hasher) await hasher.abort();
    return { ok: false, status: 400, code: "EMPTY_APK_BYTES", error: "APK binary payload cannot be empty." };
  }

  // Reconstruct contiguous 64 KiB tail slice from ring buffer
  let tailSlice = null;
  if (totalBytes > APK_INSPECT_WINDOW_BYTES && tailFilled > 0) {
    if (tailFilled < APK_INSPECT_WINDOW_BYTES) {
      tailSlice = tailRing.subarray(0, tailFilled);
    } else if (tailWritePos === 0) {
      tailSlice = tailRing;
    } else {
      tailSlice = new Uint8Array(APK_INSPECT_WINDOW_BYTES);
      const firstLen = APK_INSPECT_WINDOW_BYTES - tailWritePos;
      tailSlice.set(tailRing.subarray(tailWritePos), 0);
      tailSlice.set(tailRing.subarray(0, tailWritePos), firstLen);
    }
  }

  const apkCheck = validateApkHeadTail(headBuf.subarray(0, headLen), tailSlice, totalBytes);
  if (!apkCheck.ok) {
    await abortMultipartQuietly();
    if (hasher) await hasher.abort();
    return apkCheck;
  }

  let singleBytes = null;
  let observedSha;
  if (hasher) {
    observedSha = await hasher.digestHex();
  } else {
    singleBytes = concatUint8Chunks(partChunks, totalBytes);
    observedSha = await sha256BytesHex(singleBytes);
  }

  if (cleanDeclaredSha && cleanDeclaredSha !== observedSha) {
    await abortMultipartQuietly();
    return {
      ok: false,
      status: 422,
      code: "APK_SHA256_MISMATCH",
      error: `APK SHA-256 mismatch: expected ${cleanDeclaredSha}, computed ${observedSha}.`,
      expected_sha256: cleanDeclaredSha,
      observed_sha256: observedSha,
    };
  }

  try {
    if (multipart) {
      if (partBytes > 0) {
        const finalPart = concatUint8Chunks(partChunks, partBytes);
        partChunks = [];
        partBytes = 0;
        const uploaded = await multipart.uploadPart(partNumber, finalPart);
        uploadedParts.push({
          partNumber,
          etag: uploaded?.etag || `part-${partNumber}`,
        });
      }
      await multipart.complete(uploadedParts);
      multipart = null;
      return {
        ok: true,
        status: 201,
        r2_object_key: objectKey,
        staging_key: objectKey,
        sha256: observedSha,
        byte_size: totalBytes,
        content_type: contentType,
        storage_ref: `${R2_EVIDENCE_BUCKET_URI_PREFIX}${objectKey}`,
        upload_mode: "r2_multipart_stream",
        parts_count: uploadedParts.length,
        bucket_mode: mode,
      };
    }

    const finalBytes = singleBytes || concatUint8Chunks(partChunks, totalBytes);
    partChunks = [];
    partBytes = 0;
    await bucket.put(objectKey, finalBytes, {
      httpMetadata: { contentType },
      customMetadata: { ...customMetadata, sha256: observedSha },
    });
    return {
      ok: true,
      status: 201,
      r2_object_key: objectKey,
      staging_key: objectKey,
      sha256: observedSha,
      byte_size: totalBytes,
      content_type: contentType,
      storage_ref: `${R2_EVIDENCE_BUCKET_URI_PREFIX}${objectKey}`,
      upload_mode: "r2_single_put",
      parts_count: 1,
      bucket_mode: mode,
    };
  } catch (err) {
    await abortMultipartQuietly();
    throw err;
  }
}

function rfc3986Encode(str) {
  return encodeURIComponent(String(str)).replace(/[!'()*]/g, (c) =>
    `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

async function hmacSha256Raw(keyBytes, message) {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", cryptoKey, TE.encode(message));
  return new Uint8Array(sig);
}

/**
 * Pure-WebCrypto AWS SigV4 Presigned PUT URL generator for direct-to-Cloudflare-R2 uploads.
 * Returns HTTP 503 `R2_PRESIGNED_UNCONFIGURED` cleanly when S3 credentials or account ID are absent.
 */
export async function generateR2PresignedPutUrl(
  env,
  {
    objectKey,
    contentType = "application/vnd.android.package-archive",
    expiresInSec = 900,
    bucketName = null,
    nowMs = Date.now(),
  } = {}
) {
  const accessKeyId = String(env?.R2_S3_ACCESS_KEY_ID || "").trim();
  const secretAccessKey = String(env?.R2_S3_SECRET_ACCESS_KEY || "").trim();
  const accountId = String(env?.R2_ACCOUNT_ID || "").trim();

  if (!accessKeyId || !secretAccessKey || !accountId) {
    return {
      ok: false,
      status: 503,
      code: "R2_PRESIGNED_UNCONFIGURED",
      error: "Direct R2 presigned uploads require R2_ACCOUNT_ID, R2_S3_ACCESS_KEY_ID, and R2_S3_SECRET_ACCESS_KEY.",
    };
  }
  if (!/^[A-Za-z0-9_-]{6,64}$/.test(accountId)) {
    return {
      ok: false,
      status: 500,
      code: "INVALID_R2_ACCOUNT_ID",
      error: "Configured R2_ACCOUNT_ID contains invalid characters.",
    };
  }

  const cleanKey = typeof objectKey === "string" ? objectKey.trim().replace(/^\/+/, "") : "";
  if (
    !cleanKey ||
    cleanKey.includes("..") ||
    cleanKey.includes("\\") ||
    !/^[A-Za-z0-9/._-]{1,256}$/.test(cleanKey)
  ) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_OBJECT_KEY",
      error: "A valid R2 objectKey without path traversal is required.",
    };
  }

  const defaultBucket =
    String(env?.R2_BUCKET_NAME || "").trim() ||
    (String(env?.APP_ENV || "").trim().toLowerCase() === "staging"
      ? "gootester-evidence-staging"
      : "gootester-evidence");
  const cleanBucket = String(bucketName || defaultBucket).trim();
  if (!/^[a-z0-9][a-z0-9.-]{1,62}$/.test(cleanBucket)) {
    return {
      ok: false,
      status: 400,
      code: "INVALID_BUCKET_NAME",
      error: "Invalid R2 bucket name.",
    };
  }

  const ttlSec = Math.max(60, Math.min(3600, Math.floor(Number(expiresInSec) || 900)));
  const cleanContentType = typeof contentType === "string" ? contentType.trim().slice(0, 128) : "";

  const now = new Date(typeof nowMs === "number" && Number.isFinite(nowMs) ? nowMs : Date.now());
  const isoBasic = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const amzDate = isoBasic; // YYYYMMDDTHHMMSSZ
  const dateStamp = isoBasic.slice(0, 8); // YYYYMMDD
  const region = "auto";
  const service = "s3";
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const host = `${accountId}.r2.cloudflarestorage.com`;

  const encodedKey = cleanKey
    .split("/")
    .map((seg) => rfc3986Encode(seg))
    .join("/");
  const canonicalUri = `/${rfc3986Encode(cleanBucket)}/${encodedKey}`;

  const signedHeaders = cleanContentType ? "content-type;host" : "host";
  const canonicalHeaders = cleanContentType
    ? `content-type:${cleanContentType}\nhost:${host}\n`
    : `host:${host}\n`;

  const queryEntries = [
    ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
    ["X-Amz-Credential", `${accessKeyId}/${credentialScope}`],
    ["X-Amz-Date", amzDate],
    ["X-Amz-Expires", String(ttlSec)],
    ["X-Amz-SignedHeaders", signedHeaders],
  ];
  const canonicalQueryString = queryEntries
    .map(([k, v]) => `${rfc3986Encode(k)}=${rfc3986Encode(v)}`)
    .join("&");

  const canonicalRequest = [
    "PUT",
    canonicalUri,
    canonicalQueryString,
    canonicalHeaders,
    signedHeaders,
    "UNSIGNED-PAYLOAD",
  ].join("\n");

  const canonicalRequestHash = await sha256Hex(canonicalRequest);
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    credentialScope,
    canonicalRequestHash,
  ].join("\n");

  const kDate = await hmacSha256Raw(TE.encode(`AWS4${secretAccessKey}`), dateStamp);
  const kRegion = await hmacSha256Raw(kDate, region);
  const kService = await hmacSha256Raw(kRegion, service);
  const kSigning = await hmacSha256Raw(kService, "aws4_request");
  const signatureBytes = await hmacSha256Raw(kSigning, stringToSign);
  const signatureHex = bytesToHex(signatureBytes);

  const url = `https://${host}${canonicalUri}?${canonicalQueryString}&X-Amz-Signature=${signatureHex}`;

  return {
    ok: true,
    status: 200,
    method: "PUT",
    url,
    object_key: cleanKey,
    bucket_name: cleanBucket,
    content_type: cleanContentType || null,
    expires_in: ttlSec,
    expires_at: new Date(now.getTime() + ttlSec * 1000).toISOString(),
    signed_headers: signedHeaders.split(";"),
    required_headers: cleanContentType ? { "Content-Type": cleanContentType } : {},
  };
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
        : kind === "manifest"
          ? "application/json; charset=utf-8"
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

function isScopedMultipartStagingKey(campaignId, objectKey) {
  const cleanCamp = sanitizeKeySegment(campaignId);
  const cleanKey = String(objectKey || "").trim().replace(/^\/+/, "");
  const expectedPrefix = `apks/${cleanCamp}/mp_`;
  return (
    cleanKey.startsWith(expectedPrefix) &&
    cleanKey.endsWith(".apk") &&
    !cleanKey.includes("..") &&
    !cleanKey.includes("\\") &&
    /^[A-Za-z0-9/._-]{1,256}$/.test(cleanKey)
  );
}

/**
 * Native Cloudflare R2 Chunked Multipart Upload (Init):
 * Enables >100 MB universal APKs (e.g., 137 MB Flutter/React Native APKs like Takolio, up to 250 MiB)
 * to upload cleanly in 32 MiB chunks through Cloudflare Workers without hitting Cloudflare's 100 MB
 * single-request proxy cap and without requiring external S3 access keys.
 */
export async function initChunkedApkMultipartUpload(
  env,
  {
    campaignId,
    versionCode = 1,
    versionName = "1.0.0",
    totalSizeBytes,
    contentType = "application/vnd.android.package-archive",
    maxBytes = MAX_CHUNKED_APK_BYTES,
  }
) {
  const total = Number(totalSizeBytes);
  if (!Number.isFinite(total) || total <= 0) {
    return { ok: false, status: 400, code: "INVALID_TOTAL_SIZE", error: "total_size_bytes must be a positive integer." };
  }
  if (total > maxBytes) {
    return {
      ok: false,
      status: 413,
      code: "APK_TOO_LARGE",
      error: `APK size (${total} bytes) exceeds maximum supported limit of ${maxBytes} bytes.`,
    };
  }
  const r2 = resolveR2Bucket(env);
  if (!r2.ok) return r2;
  const { bucket, mode } = r2;
  if (typeof bucket.createMultipartUpload !== "function" || typeof bucket.resumeMultipartUpload !== "function") {
    return {
      ok: false,
      status: 503,
      code: "R2_MULTIPART_UNAVAILABLE",
      error: "R2 native multipart upload is unavailable in this runtime.",
    };
  }

  const cleanCamp = sanitizeKeySegment(campaignId);
  const vCodeInt = Math.max(1, Math.floor(Number(versionCode) || 1));
  const objectKey = `apks/${cleanCamp}/mp_${randomId("u_", 10)}_v${vCodeInt}.apk`;
  const mp = await bucket.createMultipartUpload(objectKey, {
    httpMetadata: { contentType },
    customMetadata: {
      campaign_id: cleanCamp,
      version_code: String(vCodeInt),
      version_name: String(versionName || "1.0.0").slice(0, 64),
      total_size_bytes: String(Math.floor(total)),
    },
  });

  return {
    ok: true,
    status: 201,
    upload_id: mp.uploadId,
    object_key: objectKey,
    chunk_size_bytes: CHUNKED_MULTIPART_PART_BYTES,
    max_bytes: maxBytes,
    bucket_mode: mode,
  };
}

/**
 * Native Cloudflare R2 Chunked Multipart Upload (Upload Part):
 * Streams a single <= 64 MiB chunk directly to R2 (`resumeMultipartUpload().uploadPart()`).
 */
export async function uploadChunkedApkMultipartPart(
  env,
  {
    campaignId,
    objectKey,
    uploadId,
    partNumber,
    request,
    maxPartBytes = 64 * 1024 * 1024,
  }
) {
  const cleanKey = String(objectKey || "").trim().replace(/^\/+/, "");
  const cleanUploadId = String(uploadId || "").trim();
  const partNum = Number(partNumber);
  if (!cleanUploadId || !isScopedMultipartStagingKey(campaignId, cleanKey)) {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN_MULTIPART_KEY",
      error: "Invalid upload_id or object_key outside campaign scope.",
    };
  }
  if (!Number.isInteger(partNum) || partNum < 1 || partNum > 100) {
    return { ok: false, status: 400, code: "INVALID_PART_NUMBER", error: "part_number must be an integer between 1 and 100." };
  }
  const declaredLen = Number(request?.headers?.get("Content-Length") || 0);
  if (Number.isFinite(declaredLen) && declaredLen > maxPartBytes) {
    return {
      ok: false,
      status: 413,
      code: "CHUNK_TOO_LARGE",
      error: `Multipart chunk exceeds maximum part limit of ${maxPartBytes} bytes.`,
    };
  }
  if (!request?.body) {
    return { ok: false, status: 400, code: "EMPTY_PART_BODY", error: "Part body cannot be empty." };
  }

  const r2 = resolveR2Bucket(env);
  if (!r2.ok) return r2;
  const { bucket } = r2;
  if (typeof bucket.resumeMultipartUpload !== "function") {
    return { ok: false, status: 503, code: "R2_MULTIPART_UNAVAILABLE", error: "R2 multipart resume is unavailable." };
  }

  try {
    const mp = bucket.resumeMultipartUpload(cleanKey, cleanUploadId);
    // Cloudflare R2 `uploadPart` accepts a fixed-length ReadableStream (when Content-Length is known)
    // or an ArrayBuffer; passing `request.body` when Content-Length is set avoids buffering in RAM.
    const bodyPayload =
      Number.isFinite(declaredLen) && declaredLen > 0
        ? request.body
        : await request.arrayBuffer();
    const uploaded = await mp.uploadPart(partNum, bodyPayload);
    return {
      ok: true,
      status: 200,
      part_number: partNum,
      etag: uploaded?.etag || `part-${partNum}`,
      object_key: cleanKey,
    };
  } catch (err) {
    return {
      ok: false,
      status: 400,
      code: "MULTIPART_PART_UPLOAD_FAILED",
      error: String(err?.message || "Failed to upload multipart chunk.").slice(0, 200),
    };
  }
}

/**
 * Native Cloudflare R2 Chunked Multipart Upload (Complete):
 * Finalizes all uploaded parts into a single R2 object so `finalizeUploadedReleaseApk` can verify ZIP/APK & SHA-256.
 */
export async function completeChunkedApkMultipartUpload(
  env,
  { campaignId, objectKey, uploadId, parts }
) {
  const cleanKey = String(objectKey || "").trim().replace(/^\/+/, "");
  const cleanUploadId = String(uploadId || "").trim();
  if (!cleanUploadId || !isScopedMultipartStagingKey(campaignId, cleanKey)) {
    return {
      ok: false,
      status: 403,
      code: "FORBIDDEN_MULTIPART_KEY",
      error: "Invalid upload_id or object_key outside campaign scope.",
    };
  }
  if (!Array.isArray(parts) || parts.length === 0 || parts.length > 100) {
    return { ok: false, status: 400, code: "INVALID_PARTS_LIST", error: "parts must be a non-empty array of { part_number, etag }." };
  }
  const normalizedParts = parts
    .map((p) => ({
      partNumber: Number(p?.partNumber ?? p?.part_number),
      etag: String(p?.etag || "").trim(),
    }))
    .filter((p) => Number.isInteger(p.partNumber) && p.partNumber >= 1 && p.etag.length > 0)
    .sort((a, b) => a.partNumber - b.partNumber);
  if (normalizedParts.length !== parts.length) {
    return { ok: false, status: 400, code: "MALFORMED_PART_ENTRY", error: "Every part entry must have a valid part_number and etag." };
  }

  const r2 = resolveR2Bucket(env);
  if (!r2.ok) return r2;
  const { bucket } = r2;
  try {
    const mp = bucket.resumeMultipartUpload(cleanKey, cleanUploadId);
    const done = await mp.complete(normalizedParts);
    return {
      ok: true,
      status: 200,
      object_key: cleanKey,
      byte_size: Number(done?.size ?? 0),
      parts_count: normalizedParts.length,
    };
  } catch (err) {
    return {
      ok: false,
      status: 400,
      code: "MULTIPART_COMPLETE_FAILED",
      error: String(err?.message || "Failed to complete multipart upload.").slice(0, 200),
    };
  }
}

export async function abortChunkedApkMultipartUpload(env, { campaignId, objectKey, uploadId }) {
  const cleanKey = String(objectKey || "").trim().replace(/^\/+/, "");
  const cleanUploadId = String(uploadId || "").trim();
  if (!cleanUploadId || !isScopedMultipartStagingKey(campaignId, cleanKey)) {
    return { ok: false, status: 403, code: "FORBIDDEN_MULTIPART_KEY", error: "Invalid upload_id or object_key." };
  }
  const r2 = resolveR2Bucket(env);
  if (!r2.ok) return r2;
  try {
    const mp = r2.bucket.resumeMultipartUpload(cleanKey, cleanUploadId);
    await mp.abort();
  } catch {
    // idempotent cleanup
  }
  return { ok: true, status: 200, aborted: true, object_key: cleanKey };
}
