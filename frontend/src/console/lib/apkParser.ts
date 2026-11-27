/**
 * Pure client-side Android APK / AXML manifest inspector.
 * Zero external dependencies; lazy-loaded only when the user drops or selects a file.
 */

export interface ApkPolicyCheckItem {
  id: string;
  label: string;
  status: "pass" | "warning" | "blocker" | "info";
  detail: string;
}

export interface ApkPlayPolicyAudit {
  overall_status: "pass" | "warning" | "blocker";
  blocker_count: number;
  warning_count: number;
  pass_count: number;
  restricted_permissions: string[];
  checks: ApkPolicyCheckItem[];
}

export interface ApkPolicyAuditInput {
  target_sdk: number | null;
  min_sdk?: number | null;
  debuggable: boolean | null;
  allow_backup?: boolean | null;
  uses_cleartext_traffic: boolean | null;
  permissions: string[];
  native_abis: string[];
}

export interface ParsedApkManifest {
  is_valid: boolean;
  is_aab?: boolean;
  app_package: string;
  app_name: string;
  version_name: string;
  version_code: number | null;
  min_sdk: number | null;
  target_sdk: number | null;
  has_gootester_qa_hook: boolean;
  apk_sha256: string;
  apk_size_bytes: number;
  source_format: "axml" | "xml" | "fallback_scan" | "invalid";
  debuggable: boolean | null;
  allow_backup: boolean | null;
  uses_cleartext_traffic: boolean | null;
  permissions: string[];
  native_abis: string[];
  policy_audit: ApkPlayPolicyAudit;
  error?: string;
}

export const RESTRICTED_PLAY_PERMISSIONS = [
  "android.permission.READ_SMS",
  "android.permission.SEND_SMS",
  "android.permission.RECEIVE_SMS",
  "android.permission.READ_CALL_LOG",
  "android.permission.PROCESS_OUTGOING_CALLS",
  "android.permission.QUERY_ALL_PACKAGES",
  "android.permission.REQUEST_INSTALL_PACKAGES",
  "android.permission.MANAGE_EXTERNAL_STORAGE",
  "android.permission.ACCESS_BACKGROUND_LOCATION",
  "android.permission.SYSTEM_ALERT_WINDOW",
  "android.permission.USE_EXACT_ALARM"
] as const;

const RESTRICTED_PLAY_PERMISSION_SET = new Set<string>(RESTRICTED_PLAY_PERMISSIONS);

const ZIP_LOCAL_HEADER_SIG = 0x04034b50;
const ZIP_CD_HEADER_SIG = 0x02014b50;
const ZIP_EOCD_SIG = 0x06054b50;

const AXML_MAGIC = 0x00080003;
const RES_STRING_POOL_TYPE = 0x0001;
const RES_XML_RESOURCE_MAP_TYPE = 0x0180;
const RES_XML_START_ELEMENT_TYPE = 0x0102;

const ATTR_RES_ID_LABEL = 0x01010001;
const ATTR_RES_ID_NAME = 0x01010003;
const ATTR_RES_ID_DEBUGGABLE = 0x0101000f;
const ATTR_RES_ID_MIN_SDK = 0x0101020c;
const ATTR_RES_ID_VERSION_CODE = 0x0101021b;
const ATTR_RES_ID_VERSION_NAME = 0x0101021c;
const ATTR_RES_ID_TARGET_SDK = 0x01010270;
const ATTR_RES_ID_ALLOW_BACKUP = 0x01010280;
const ATTR_RES_ID_USES_CLEARTEXT_TRAFFIC = 0x010104ec;

const TYPE_STRING = 0x03;
const TYPE_INT_DEC = 0x10;
const TYPE_INT_HEX = 0x11;
const TYPE_INT_BOOLEAN = 0x12;

export function evaluateApkPlayPolicyAudit(input: ApkPolicyAuditInput): ApkPlayPolicyAudit {
  const permissions = Array.from(new Set((input.permissions ?? []).filter(Boolean))).sort();
  const nativeAbis = Array.from(new Set((input.native_abis ?? []).filter(Boolean))).sort();
  const restricted = permissions.filter((perm) => RESTRICTED_PLAY_PERMISSION_SET.has(perm));
  const checks: ApkPolicyCheckItem[] = [];

  // 1. Target SDK (2026 Play Mandate)
  if (input.target_sdk !== null && input.target_sdk >= 36) {
    checks.push({
      id: "target_sdk_2026",
      label: "Target SDK (2026 Play Mandate)",
      status: "pass",
      detail: `Targets API ${input.target_sdk} (Android 16+), meeting Google Play's August 31, 2026 submission requirement.`
    });
  } else if (input.target_sdk === 35) {
    checks.push({
      id: "target_sdk_2026",
      label: "Target SDK (2026 Play Mandate)",
      status: "warning",
      detail:
        "Targets API 35 (Android 15). Meets the existing app floor, but new apps and updates after August 31, 2026 must target API 36 (Android 16)."
    });
  } else if (input.target_sdk !== null && input.target_sdk < 35) {
    checks.push({
      id: "target_sdk_2026",
      label: "Target SDK (2026 Play Mandate)",
      status: "blocker",
      detail: `Targets API ${input.target_sdk}, which is below Google Play's minimum targetSdkVersion floor (API 35+ required now, API 36+ for 2026 updates).`
    });
  } else {
    checks.push({
      id: "target_sdk_2026",
      label: "Target SDK (2026 Play Mandate)",
      status: "info",
      detail: "targetSdkVersion was not declared in AndroidManifest.xml. Verify your build.gradle targets API 36+."
    });
  }

  // 2. Release Build Mode (android:debuggable)
  if (input.debuggable === true) {
    checks.push({
      id: "release_build_mode",
      label: "Release Build Mode (android:debuggable)",
      status: "blocker",
      detail:
        'android:debuggable="true" is enabled. Google Play Console blocks debuggable APKs — generate a signed release build with debuggable disabled.'
    });
  } else {
    checks.push({
      id: "release_build_mode",
      label: "Release Build Mode (android:debuggable)",
      status: "pass",
      detail: "Build is configured in release mode (android:debuggable is not enabled)."
    });
  }

  // 3. Restricted Permissions
  if (restricted.length > 0) {
    const shortNames = restricted.map((p) => p.replace(/^android\.permission\./, ""));
    checks.push({
      id: "restricted_permissions",
      label: "Restricted Permissions",
      status: "warning",
      detail: `Declares ${restricted.length} high-risk permission${restricted.length === 1 ? "" : "s"} (${shortNames.join(", ")}). Complete the Google Play App Content declaration before submitting for review.`
    });
  } else {
    checks.push({
      id: "restricted_permissions",
      label: "Restricted Permissions",
      status: "pass",
      detail:
        permissions.length > 0
          ? `No restricted Play policy permissions found across ${permissions.length} declared permission${permissions.length === 1 ? "" : "s"}.`
          : "No restricted Play policy permissions declared in the manifest."
    });
  }

  // 4. 64-Bit Native ABI Support
  if (nativeAbis.length > 0 && !nativeAbis.includes("arm64-v8a")) {
    checks.push({
      id: "abi_64bit_support",
      label: "64-Bit Native ABI Support",
      status: "blocker",
      detail: `Native libraries found (${nativeAbis.join(", ")}) without 64-bit arm64-v8a. Google Play requires 64-bit native libraries for all APKs shipping .so binaries.`
    });
  } else if (nativeAbis.includes("arm64-v8a")) {
    checks.push({
      id: "abi_64bit_support",
      label: "64-Bit Native ABI Support",
      status: "pass",
      detail: `Includes 64-bit arm64-v8a native libraries (${nativeAbis.join(", ")}).`
    });
  } else {
    checks.push({
      id: "abi_64bit_support",
      label: "64-Bit Native ABI Support",
      status: "pass",
      detail: "No native .so libraries detected (pure bytecode / architecture-independent)."
    });
  }

  // 5. Network Security (usesCleartextTraffic)
  if (input.uses_cleartext_traffic === true) {
    checks.push({
      id: "network_security_cleartext",
      label: "Network Security (usesCleartextTraffic)",
      status: "warning",
      detail:
        'android:usesCleartextTraffic="true" permits unencrypted HTTP connections. Use HTTPS endpoints and a strict Network Security Config for production.'
    });
  } else {
    checks.push({
      id: "network_security_cleartext",
      label: "Network Security (usesCleartextTraffic)",
      status: "pass",
      detail: "Cleartext HTTP traffic is not globally enabled in AndroidManifest.xml."
    });
  }

  const blockerCount = checks.filter((c) => c.status === "blocker").length;
  const warningCount = checks.filter((c) => c.status === "warning").length;
  const passCount = checks.filter((c) => c.status === "pass").length;
  const overallStatus: ApkPlayPolicyAudit["overall_status"] =
    blockerCount > 0 ? "blocker" : warningCount > 0 ? "warning" : "pass";

  return {
    overall_status: overallStatus,
    blocker_count: blockerCount,
    warning_count: warningCount,
    pass_count: passCount,
    restricted_permissions: restricted,
    checks
  };
}

const PACKAGE_ID_RE = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/;
const UTF8_DECODER = new TextDecoder("utf-8", { fatal: false });
const UTF16LE_DECODER = new TextDecoder("utf-16le", { fatal: false });

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i]!.toString(16).padStart(2, "0");
  }
  return out;
}

async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest("SHA-256", copy);
  return bytesToHex(new Uint8Array(digest));
}

function deriveAppNameFromPackage(pkg: string): string {
  if (!pkg) return "";
  const parts = pkg.split(".").filter(Boolean);
  const last = parts[parts.length - 1] || "";
  if (!last) return "";
  return last
    .replace(/[_-]+/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .trim();
}

interface ZipEntryRef {
  name: string;
  compressionMethod: number;
  compressedSize: number;
  dataOffset: number;
}

function findZipEntryFromCentralDirectory(bytes: Uint8Array, view: DataView, targetName: string): ZipEntryRef | null {
  const minEocdOffset = Math.max(0, bytes.byteLength - 65557);
  let eocdOffset = -1;
  for (let i = bytes.byteLength - 22; i >= minEocdOffset; i--) {
    if (view.getUint32(i, true) === ZIP_EOCD_SIG) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) return null;

  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  if (cdOffset + cdSize > bytes.byteLength) return null;

  let pos = cdOffset;
  const cdEnd = cdOffset + cdSize;
  while (pos + 46 <= cdEnd) {
    if (view.getUint32(pos, true) !== ZIP_CD_HEADER_SIG) break;
    const compressionMethod = view.getUint16(pos + 10, true);
    const compressedSize = view.getUint32(pos + 20, true);
    const fileNameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localHeaderOffset = view.getUint32(pos + 42, true);

    const nameBytes = bytes.subarray(pos + 46, pos + 46 + fileNameLen);
    const entryName = UTF8_DECODER.decode(nameBytes);

    if (entryName === targetName) {
      if (localHeaderOffset + 30 > bytes.byteLength) return null;
      if (view.getUint32(localHeaderOffset, true) !== ZIP_LOCAL_HEADER_SIG) return null;
      const localNameLen = view.getUint16(localHeaderOffset + 26, true);
      const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
      const dataOffset = localHeaderOffset + 30 + localNameLen + localExtraLen;
      if (dataOffset + compressedSize > bytes.byteLength) return null;
      return { name: entryName, compressionMethod, compressedSize, dataOffset };
    }

    pos += 46 + fileNameLen + extraLen + commentLen;
  }

  return null;
}

function findZipEntryFromLocalHeaders(bytes: Uint8Array, view: DataView, targetName: string): ZipEntryRef | null {
  let pos = 0;
  while (pos + 30 <= bytes.byteLength) {
    if (view.getUint32(pos, true) !== ZIP_LOCAL_HEADER_SIG) break;
    const compressionMethod = view.getUint16(pos + 8, true);
    const compressedSize = view.getUint32(pos + 18, true);
    const fileNameLen = view.getUint16(pos + 26, true);
    const extraLen = view.getUint16(pos + 28, true);
    const nameStart = pos + 30;
    const dataOffset = nameStart + fileNameLen + extraLen;
    if (dataOffset + compressedSize > bytes.byteLength) break;

    const entryName = UTF8_DECODER.decode(bytes.subarray(nameStart, nameStart + fileNameLen));
    if (entryName === targetName) {
      return { name: entryName, compressionMethod, compressedSize, dataOffset };
    }
    if (compressedSize === 0 && compressionMethod !== 0) break;
    pos = dataOffset + compressedSize;
  }
  return null;
}

function extractNativeAbisFromCentralDirectory(bytes: Uint8Array, view: DataView): string[] | null {
  const minEocdOffset = Math.max(0, bytes.byteLength - 65557);
  let eocdOffset = -1;
  for (let i = bytes.byteLength - 22; i >= minEocdOffset; i--) {
    if (view.getUint32(i, true) === ZIP_EOCD_SIG) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) return null;

  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  if (cdOffset + cdSize > bytes.byteLength) return null;

  const abis = new Set<string>();
  let pos = cdOffset;
  const cdEnd = cdOffset + cdSize;
  while (pos + 46 <= cdEnd) {
    if (view.getUint32(pos, true) !== ZIP_CD_HEADER_SIG) break;
    const fileNameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    if (pos + 46 + fileNameLen > cdEnd) break;

    const entryName = UTF8_DECODER.decode(bytes.subarray(pos + 46, pos + 46 + fileNameLen));
    const match = /^lib\/([^/]+)\//.exec(entryName);
    if (match?.[1]) {
      abis.add(match[1]);
    }
    pos += 46 + fileNameLen + extraLen + commentLen;
  }

  return Array.from(abis).sort();
}

function extractNativeAbisFromLocalHeaders(bytes: Uint8Array, view: DataView): string[] {
  const abis = new Set<string>();
  let pos = 0;
  while (pos + 30 <= bytes.byteLength) {
    if (view.getUint32(pos, true) !== ZIP_LOCAL_HEADER_SIG) break;
    const compressionMethod = view.getUint16(pos + 8, true);
    const compressedSize = view.getUint32(pos + 18, true);
    const fileNameLen = view.getUint16(pos + 26, true);
    const extraLen = view.getUint16(pos + 28, true);
    const nameStart = pos + 30;
    const dataOffset = nameStart + fileNameLen + extraLen;
    if (dataOffset + compressedSize > bytes.byteLength) break;

    const entryName = UTF8_DECODER.decode(bytes.subarray(nameStart, nameStart + fileNameLen));
    const match = /^lib\/([^/]+)\//.exec(entryName);
    if (match?.[1]) {
      abis.add(match[1]);
    }
    if (compressedSize === 0 && compressionMethod !== 0) break;
    pos = dataOffset + compressedSize;
  }
  return Array.from(abis).sort();
}

function extractNativeAbisFromZip(bytes: Uint8Array, view: DataView): string[] {
  const fromCd = extractNativeAbisFromCentralDirectory(bytes, view);
  if (fromCd !== null) return fromCd;
  return extractNativeAbisFromLocalHeaders(bytes, view);
}

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("Browser DecompressionStream('deflate-raw') is unavailable.");
  }
  const ds = new DecompressionStream("deflate-raw");
  const writer = ds.writable.getWriter();
  const copy = new Uint8Array(compressed.byteLength);
  copy.set(compressed);
  const writePromise = writer.write(copy).then(() => writer.close());

  const reader = ds.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      total += value.byteLength;
    }
  }
  await writePromise;

  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

function parseAxmlStringPool(
  bytes: Uint8Array,
  view: DataView,
  chunkStart: number,
  headerSize: number,
  chunkSize: number
): string[] {
  const stringCount = view.getUint32(chunkStart + 8, true);
  const flags = view.getUint32(chunkStart + 16, true);
  const stringsStart = view.getUint32(chunkStart + 20, true);
  const isUtf8 = (flags & 0x00000100) !== 0;

  const offsetsBase = chunkStart + headerSize;
  const dataBase = chunkStart + stringsStart;
  const chunkEnd = Math.min(bytes.byteLength, chunkStart + chunkSize);

  const strings: string[] = [];
  for (let i = 0; i < stringCount; i++) {
    const offPos = offsetsBase + i * 4;
    if (offPos + 4 > chunkEnd) break;
    const relOff = view.getUint32(offPos, true);
    let p = dataBase + relOff;
    if (p >= chunkEnd) {
      strings.push("");
      continue;
    }

    if (isUtf8) {
      const c0 = bytes[p++] ?? 0;
      if ((c0 & 0x80) !== 0) p++;
      let byteLen = bytes[p++] ?? 0;
      if ((byteLen & 0x80) !== 0) {
        const nextByte = bytes[p++] ?? 0;
        byteLen = ((byteLen & 0x7f) << 8) | nextByte;
      }
      const end = Math.min(chunkEnd, p + byteLen);
      strings.push(UTF8_DECODER.decode(bytes.subarray(p, end)));
    } else {
      if (p + 2 > chunkEnd) {
        strings.push("");
        continue;
      }
      let charLen = view.getUint16(p, true);
      p += 2;
      if ((charLen & 0x8000) !== 0) {
        if (p + 2 > chunkEnd) {
          strings.push("");
          continue;
        }
        const low = view.getUint16(p, true);
        p += 2;
        charLen = ((charLen & 0x7fff) << 16) | low;
      }
      const end = Math.min(chunkEnd, p + charLen * 2);
      strings.push(UTF16LE_DECODER.decode(bytes.subarray(p, end)));
    }
  }
  return strings;
}

interface DecodedManifestFields {
  app_package: string;
  app_name: string;
  version_name: string;
  version_code: number | null;
  min_sdk: number | null;
  target_sdk: number | null;
  debuggable: boolean | null;
  allow_backup: boolean | null;
  uses_cleartext_traffic: boolean | null;
  permissions: string[];
  has_gootester_qa_hook: boolean;
  source_format: "axml" | "xml" | "fallback_scan" | "invalid";
}

function decodeAndroidBinaryXml(manifestBytes: Uint8Array): DecodedManifestFields | null {
  if (manifestBytes.byteLength < 12) return null;
  const view = new DataView(manifestBytes.buffer, manifestBytes.byteOffset, manifestBytes.byteLength);
  if (view.getUint32(0, true) !== AXML_MAGIC) return null;

  let stringPool: string[] = [];
  let resourceMap: number[] = [];

  let appPackage = "";
  let appName = "";
  let versionName = "";
  let versionCode: number | null = null;
  let minSdk: number | null = null;
  let targetSdk: number | null = null;
  let debuggable: boolean | null = null;
  let allowBackup: boolean | null = null;
  let usesCleartextTraffic: boolean | null = null;
  const permissionSet = new Set<string>();
  let hasQaHook = false;

  let pos = 8;
  while (pos + 8 <= manifestBytes.byteLength) {
    const chunkType = view.getUint16(pos, true);
    const headerSize = view.getUint16(pos + 2, true);
    const chunkSize = view.getUint32(pos + 4, true);
    if (chunkSize < 8 || pos + chunkSize > manifestBytes.byteLength) break;

    if (chunkType === RES_STRING_POOL_TYPE) {
      stringPool = parseAxmlStringPool(manifestBytes, view, pos, headerSize, chunkSize);
      if (stringPool.some((s) => s.includes("gootester_qa_identity"))) {
        hasQaHook = true;
      }
    } else if (chunkType === RES_XML_RESOURCE_MAP_TYPE) {
      const count = Math.floor((chunkSize - headerSize) / 4);
      resourceMap = [];
      for (let i = 0; i < count; i++) {
        resourceMap.push(view.getUint32(pos + headerSize + i * 4, true));
      }
    } else if (chunkType === RES_XML_START_ELEMENT_TYPE && pos + 36 <= pos + chunkSize) {
      const elemNameIdx = view.getInt32(pos + 20, true);
      const attrStart = view.getUint16(pos + 24, true);
      const attrSize = view.getUint16(pos + 26, true) || 20;
      const attrCount = view.getUint16(pos + 28, true);
      const elemName = elemNameIdx >= 0 && elemNameIdx < stringPool.length ? stringPool[elemNameIdx] || "" : "";

      const attrsOffset = pos + headerSize + attrStart;
      for (let i = 0; i < attrCount; i++) {
        const aOff = attrsOffset + i * attrSize;
        if (aOff + 20 > pos + chunkSize) break;
        const nameIdx = view.getInt32(aOff + 4, true);
        const rawValIdx = view.getInt32(aOff + 8, true);
        const valType = manifestBytes[aOff + 15] ?? 0;
        const valData = view.getInt32(aOff + 16, true);

        const attrName = nameIdx >= 0 && nameIdx < stringPool.length ? stringPool[nameIdx] || "" : "";
        const attrResId = nameIdx >= 0 && nameIdx < resourceMap.length ? resourceMap[nameIdx] || 0 : 0;

        const strVal =
          rawValIdx >= 0 && rawValIdx < stringPool.length
            ? stringPool[rawValIdx] || ""
            : valType === TYPE_STRING && valData >= 0 && valData < stringPool.length
              ? stringPool[valData] || ""
              : "";
        const intVal =
          valType === TYPE_INT_DEC || valType === TYPE_INT_HEX
            ? valData
            : strVal && /^\d+$/.test(strVal.trim())
              ? Number(strVal.trim())
              : null;
        const trimmedLower = strVal.trim().toLowerCase();
        const boolVal: boolean | null =
          valType === TYPE_INT_BOOLEAN || valType === TYPE_INT_DEC || valType === TYPE_INT_HEX
            ? valData !== 0
            : trimmedLower === "true"
              ? true
              : trimmedLower === "false"
                ? false
                : null;

        if (strVal.includes("gootester_qa_identity")) {
          hasQaHook = true;
        }

        if (elemName === "manifest") {
          if (attrName === "package" && PACKAGE_ID_RE.test(strVal.trim())) {
            appPackage = strVal.trim();
          } else if (attrName === "versionCode" || attrResId === ATTR_RES_ID_VERSION_CODE) {
            if (intVal !== null && intVal > 0) versionCode = intVal;
          } else if (attrName === "versionName" || attrResId === ATTR_RES_ID_VERSION_NAME) {
            if (strVal.trim()) versionName = strVal.trim();
          }
        } else if (elemName === "uses-sdk") {
          if (attrName === "minSdkVersion" || attrResId === ATTR_RES_ID_MIN_SDK) {
            if (intVal !== null && intVal > 0) minSdk = intVal;
          } else if (attrName === "targetSdkVersion" || attrResId === ATTR_RES_ID_TARGET_SDK) {
            if (intVal !== null && intVal > 0) targetSdk = intVal;
          }
        } else if (elemName === "uses-permission" || elemName === "uses-permission-sdk-23") {
          if (attrName === "name" || attrResId === ATTR_RES_ID_NAME) {
            const perm = strVal.trim();
            if (perm) permissionSet.add(perm);
          }
        } else if (elemName === "application") {
          if (attrName === "label" || attrResId === ATTR_RES_ID_LABEL) {
            if (strVal.trim() && !strVal.trim().startsWith("@")) {
              appName = strVal.trim();
            }
          } else if (attrName === "debuggable" || attrResId === ATTR_RES_ID_DEBUGGABLE) {
            if (boolVal !== null) debuggable = boolVal;
          } else if (attrName === "allowBackup" || attrResId === ATTR_RES_ID_ALLOW_BACKUP) {
            if (boolVal !== null) allowBackup = boolVal;
          } else if (attrName === "usesCleartextTraffic" || attrResId === ATTR_RES_ID_USES_CLEARTEXT_TRAFFIC) {
            if (boolVal !== null) usesCleartextTraffic = boolVal;
          }
        }
      }
    }

    pos += chunkSize;
  }

  return {
    app_package: appPackage,
    app_name: appName || deriveAppNameFromPackage(appPackage),
    version_name: versionName,
    version_code: versionCode,
    min_sdk: minSdk,
    target_sdk: targetSdk,
    debuggable,
    allow_backup: allowBackup,
    uses_cleartext_traffic: usesCleartextTraffic,
    permissions: Array.from(permissionSet).sort(),
    has_gootester_qa_hook: hasQaHook,
    source_format: "axml"
  };
}

function parseOptionalXmlBool(xml: string, attr: string): boolean | null {
  const appScoped = new RegExp(`<application\\b[^>]*android:${attr}\\s*=\\s*["'](true|false)["']`, "i").exec(xml);
  const fallback = appScoped ?? new RegExp(`android:${attr}\\s*=\\s*["'](true|false)["']`, "i").exec(xml);
  if (!fallback?.[1]) return null;
  return fallback[1].toLowerCase() === "true";
}

function decodePlaintextOrFallbackManifest(manifestBytes: Uint8Array): DecodedManifestFields {
  const utf8Text = UTF8_DECODER.decode(manifestBytes);
  const utf16Text = manifestBytes.byteLength >= 4 ? UTF16LE_DECODER.decode(manifestBytes) : "";
  const combined = `${utf8Text}\n${utf16Text}`;
  const isXml = /<manifest\b/i.test(utf8Text);

  const pkgMatch =
    utf8Text.match(/\bpackage\s*=\s*["']([a-zA-Z][a-zA-Z0-9_]*(?:\.[a-zA-Z][a-zA-Z0-9_]*)+)["']/) ||
    combined.match(/\b([a-z][a-z0-9_]*\.[a-z][a-z0-9_]*(?:\.[a-zA-Z0-9_]+)+)\b/);
  const appPackage = pkgMatch?.[1]?.trim() || "";

  const vNameMatch = utf8Text.match(/android:versionName\s*=\s*["']([^"']+)["']/);
  const vCodeMatch = utf8Text.match(/android:versionCode\s*=\s*["'](\d+)["']/);
  const minSdkMatch = utf8Text.match(/android:minSdkVersion\s*=\s*["'](\d+)["']/);
  const targetSdkMatch = utf8Text.match(/android:targetSdkVersion\s*=\s*["'](\d+)["']/);
  const labelMatch = utf8Text.match(/<application\b[^>]*android:label\s*=\s*["']([^"@'][^"']*)["']/);

  const debuggable = parseOptionalXmlBool(utf8Text, "debuggable");
  const allowBackup = parseOptionalXmlBool(utf8Text, "allowBackup");
  const usesCleartextTraffic = parseOptionalXmlBool(utf8Text, "usesCleartextTraffic");

  const permissionSet = new Set<string>();
  const permRe = /<uses-permission(?:-sdk-23)?\b[^>]*android:name\s*=\s*["']([^"']+)["']/gi;
  let permMatch: RegExpExecArray | null = permRe.exec(utf8Text);
  while (permMatch) {
    const perm = permMatch[1]?.trim();
    if (perm) permissionSet.add(perm);
    permMatch = permRe.exec(utf8Text);
  }

  return {
    app_package: PACKAGE_ID_RE.test(appPackage) ? appPackage : "",
    app_name: labelMatch?.[1]?.trim() || deriveAppNameFromPackage(appPackage),
    version_name: vNameMatch?.[1]?.trim() || "",
    version_code: vCodeMatch ? Number(vCodeMatch[1]) : null,
    min_sdk: minSdkMatch ? Number(minSdkMatch[1]) : null,
    target_sdk: targetSdkMatch ? Number(targetSdkMatch[1]) : null,
    debuggable,
    allow_backup: allowBackup,
    uses_cleartext_traffic: usesCleartextTraffic,
    permissions: Array.from(permissionSet).sort(),
    has_gootester_qa_hook: combined.includes("gootester_qa_identity"),
    source_format: isXml ? "xml" : PACKAGE_ID_RE.test(appPackage) ? "fallback_scan" : "invalid"
  };
}

function containsAsciiPattern(haystack: Uint8Array, needle: string): boolean {
  const nLen = needle.length;
  if (nLen === 0 || haystack.byteLength < nLen) return false;
  const target = new Uint8Array(nLen);
  for (let i = 0; i < nLen; i++) {
    target[i] = needle.charCodeAt(i) & 0xff;
  }
  const first = target[0];
  const limit = haystack.byteLength - nLen;
  for (let i = 0; i <= limit; i++) {
    if (haystack[i] !== first) continue;
    let matched = true;
    for (let j = 1; j < nLen; j++) {
      if (haystack[i + j] !== target[j]) {
        matched = false;
        break;
      }
    }
    if (matched) return true;
  }
  return false;
}

export async function parseApkBytesLocally(input: Uint8Array | ArrayBuffer): Promise<ParsedApkManifest> {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const apkSha256 = await computeSha256Hex(bytes);

  const emptyPolicyAudit = evaluateApkPlayPolicyAudit({
    target_sdk: null,
    min_sdk: null,
    debuggable: null,
    allow_backup: null,
    uses_cleartext_traffic: null,
    permissions: [],
    native_abis: []
  });

  const invalidResult = (error: string, isAab = false): ParsedApkManifest => ({
    is_valid: false,
    is_aab: isAab,
    app_package: "",
    app_name: "",
    version_name: "",
    version_code: null,
    min_sdk: null,
    target_sdk: null,
    has_gootester_qa_hook: false,
    apk_sha256: apkSha256,
    apk_size_bytes: bytes.byteLength,
    source_format: "invalid",
    debuggable: null,
    allow_backup: null,
    uses_cleartext_traffic: null,
    permissions: [],
    native_abis: [],
    policy_audit: emptyPolicyAudit,
    error
  });

  if (bytes.byteLength < 30) {
    return invalidResult("File is too small to be a valid Android package archive.");
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== ZIP_LOCAL_HEADER_SIG) {
    return invalidResult("File does not start with a valid ZIP/APK archive signature.");
  }

  const isAabArchive = Boolean(
    findZipEntryFromCentralDirectory(bytes, view, "BundleConfig.pb") ||
      findZipEntryFromLocalHeaders(bytes, view, "BundleConfig.pb") ||
      findZipEntryFromCentralDirectory(bytes, view, "base/manifest/AndroidManifest.xml") ||
      findZipEntryFromLocalHeaders(bytes, view, "base/manifest/AndroidManifest.xml") ||
      containsAsciiPattern(bytes, "BundleConfig.pb") ||
      containsAsciiPattern(bytes, "base/manifest/AndroidManifest.xml")
  );
  if (isAabArchive) {
    return invalidResult(
      "This is an Android App Bundle (.aab). You can type your package ID below, or drop a universal .apk build to auto-fill.",
      true
    );
  }

  const entry =
    findZipEntryFromCentralDirectory(bytes, view, "AndroidManifest.xml") ||
    findZipEntryFromLocalHeaders(bytes, view, "AndroidManifest.xml");

  if (!entry) {
    return invalidResult("AndroidManifest.xml was not found inside this .apk file.");
  }

  const compressedSlice = bytes.subarray(entry.dataOffset, entry.dataOffset + entry.compressedSize);
  let manifestBytes: Uint8Array;
  try {
    if (entry.compressionMethod === 0) {
      manifestBytes = compressedSlice;
    } else if (entry.compressionMethod === 8) {
      manifestBytes = await inflateRawBytes(compressedSlice);
    } else {
      return invalidResult(`Unsupported archive compression method (${entry.compressionMethod}).`);
    }
  } catch (err) {
    return invalidResult(
      err instanceof Error ? `Could not inspect AndroidManifest.xml: ${err.message}` : "Could not inspect AndroidManifest.xml."
    );
  }

  const decoded = decodeAndroidBinaryXml(manifestBytes) ?? decodePlaintextOrFallbackManifest(manifestBytes);

  let hasQaHook =
    decoded.has_gootester_qa_hook ||
    containsAsciiPattern(manifestBytes, "gootester_qa_identity") ||
    containsAsciiPattern(bytes, "gootester_qa_identity");

  if (!hasQaHook) {
    const dexEntry =
      findZipEntryFromCentralDirectory(bytes, view, "classes.dex") ||
      findZipEntryFromLocalHeaders(bytes, view, "classes.dex");
    if (dexEntry && dexEntry.compressionMethod === 8 && dexEntry.compressedSize <= 16 * 1024 * 1024) {
      try {
        const dexSlice = bytes.subarray(dexEntry.dataOffset, dexEntry.dataOffset + dexEntry.compressedSize);
        const dexBytes = await inflateRawBytes(dexSlice);
        if (containsAsciiPattern(dexBytes, "gootester_qa_identity")) {
          hasQaHook = true;
        }
      } catch {
        // non-fatal
      }
    }
  }

  const nativeAbis = extractNativeAbisFromZip(bytes, view);
  const policyAudit = evaluateApkPlayPolicyAudit({
    target_sdk: decoded.target_sdk,
    min_sdk: decoded.min_sdk,
    debuggable: decoded.debuggable,
    allow_backup: decoded.allow_backup,
    uses_cleartext_traffic: decoded.uses_cleartext_traffic,
    permissions: decoded.permissions,
    native_abis: nativeAbis
  });

  const isValid = PACKAGE_ID_RE.test(decoded.app_package);
  return {
    is_valid: isValid,
    is_aab: false,
    app_package: decoded.app_package,
    app_name: decoded.app_name,
    version_name: decoded.version_name,
    version_code: decoded.version_code,
    min_sdk: decoded.min_sdk,
    target_sdk: decoded.target_sdk,
    has_gootester_qa_hook: hasQaHook,
    apk_sha256: apkSha256,
    apk_size_bytes: bytes.byteLength,
    source_format: isValid ? decoded.source_format : "invalid",
    debuggable: decoded.debuggable,
    allow_backup: decoded.allow_backup,
    uses_cleartext_traffic: decoded.uses_cleartext_traffic,
    permissions: decoded.permissions,
    native_abis: nativeAbis,
    policy_audit: policyAudit,
    error: isValid ? undefined : "Could not extract a valid Android package ID from AndroidManifest.xml."
  };
}

export async function parseApkFileLocally(file: File): Promise<ParsedApkManifest> {
  const buf = await file.arrayBuffer();
  return parseApkBytesLocally(new Uint8Array(buf));
}
