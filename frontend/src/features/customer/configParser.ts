export interface LocalParsedConfig {
  is_valid: boolean;
  app_package: string;
  app_name: string;
  version_name: string;
  version_code: number | null;
  play_optin_url: string;
  source_hint: string;
  detected_secrets: string[];
}

const MAX_CONFIG_CHARS = 32_768;

const SECRET_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: "Signing storePassword/keyPassword", regex: /\b(storePassword|keyPassword|keystorePassword)\s*(?:[:=]|\s)\s*["']?[^\s"'\n]+["']?/gi },
  { label: "Private key block", regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g },
  { label: "GOOtester API key", regex: /\bgt_(?:live|test)_[A-Za-z0-9_-]{12,}\b/g },
  { label: "Bearer token", regex: /\bBearer\s+[A-Za-z0-9._-]{16,}\b/gi },
  { label: "Generic secret/token assignment", regex: /\b(api_key|apiKey|client_secret|clientSecret|webhook_secret|GOOGLE_PLAY_JSON|FIREBASE_SECRET)\s*[:=]\s*["']?[A-Za-z0-9_./+=-]{8,}["']?/gi }
];

export function detectPossibleSecrets(raw: string): string[] {
  const found: string[] = [];
  for (const item of SECRET_PATTERNS) {
    item.regex.lastIndex = 0;
    if (item.regex.test(raw)) {
      found.push(item.label);
    }
  }
  return found;
}

export function scrubPossibleSecrets(raw: string): string {
  let cleaned = raw;
  for (const item of SECRET_PATTERNS) {
    item.regex.lastIndex = 0;
    cleaned = cleaned.replace(item.regex, "[REDACTED_BY_USER]");
  }
  return cleaned;
}

function isValidAndroidPackage(pkg: string): boolean {
  return /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/.test(pkg);
}

function deriveAppNameFromPackage(pkg: string): string {
  const parts = pkg.split(".");
  const last = parts[parts.length - 1] || "Android App";
  return last
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Pure local parser for Gradle, AndroidManifest.xml, Expo app.json, Capacitor config,
 * Flutter pubspec.yaml, or Google Play closed-testing URLs.
 * Never executes code and never fetches external URLs.
 */
export function parseConfigLocally(rawInput: string): LocalParsedConfig {
  const bounded = rawInput.slice(0, MAX_CONFIG_CHARS).trim();
  const detected_secrets = detectPossibleSecrets(bounded);

  let app_package = "";
  let app_name = "";
  let version_name = "";
  let version_code: number | null = null;
  let play_optin_url = "";
  let source_hint = "Manual text";

  if (!bounded) {
    return {
      is_valid: false,
      app_package,
      app_name,
      version_name,
      version_code,
      play_optin_url,
      source_hint,
      detected_secrets
    };
  }

  // 1. Direct Google Play opt-in URL
  const playTestingMatch = bounded.match(
    /https:\/\/play\.google\.com\/apps\/testing\/([a-zA-Z][a-zA-Z0-9_.]*)/
  );
  if (playTestingMatch?.[1]) {
    play_optin_url = playTestingMatch[0];
    app_package = playTestingMatch[1];
    source_hint = "Google Play opt-in URL";
  }

  // 2. Play store details URL
  if (!app_package) {
    const detailsMatch = bounded.match(
      /https:\/\/play\.google\.com\/store\/apps\/details\?[^\s]*\bid=([a-zA-Z][a-zA-Z0-9_.]*)/
    );
    if (detailsMatch?.[1]) {
      app_package = detailsMatch[1];
      source_hint = "Google Play details URL";
    }
  }

  // 3. JSON configs (Expo app.json / Capacitor capacitor.config.json)
  if (!app_package && (bounded.startsWith("{") || bounded.includes('"appId"') || bounded.includes('"package"'))) {
    try {
      const parsedJson = JSON.parse(bounded) as Record<string, unknown>;
      const expo = parsedJson.expo as Record<string, unknown> | undefined;
      const androidObj = (expo?.android ?? parsedJson.android) as Record<string, unknown> | undefined;
      if (typeof androidObj?.package === "string") {
        app_package = androidObj.package.trim();
        source_hint = "Expo app.json";
      } else if (typeof parsedJson.appId === "string") {
        app_package = parsedJson.appId.trim();
        source_hint = "Capacitor config";
      }
      if (typeof expo?.name === "string") {
        app_name = expo.name.trim();
      } else if (typeof parsedJson.appName === "string") {
        app_name = parsedJson.appName.trim();
      } else if (typeof parsedJson.name === "string") {
        app_name = parsedJson.name.trim();
      }
      if (typeof expo?.version === "string") {
        version_name = expo.version.trim();
      } else if (typeof parsedJson.version === "string") {
        version_name = parsedJson.version.trim();
      }
      if (typeof androidObj?.versionCode === "number" && Number.isInteger(androidObj.versionCode)) {
        version_code = androidObj.versionCode;
      }
    } catch {
      // Fallback to regex extraction below
    }
  }

  // 4. Gradle (Groovy / Kotlin DSL)
  if (!app_package) {
    const gradlePkg = bounded.match(/applicationId\s*(?:=|\s)\s*["']([a-zA-Z][a-zA-Z0-9_.]*)["']/);
    if (gradlePkg?.[1]) {
      app_package = gradlePkg[1];
      source_hint = "Android Gradle config";
    }
  }
  if (!version_name) {
    const vName = bounded.match(/versionName\s*(?:=|\s)\s*["']([^"'\n]+)["']/);
    if (vName?.[1]) version_name = vName[1].trim();
  }
  if (version_code === null) {
    const vCode = bounded.match(/versionCode\s*(?:=|\s)\s*(\d+)/);
    if (vCode?.[1]) {
      const n = Number.parseInt(vCode[1], 10);
      if (Number.isFinite(n) && n > 0) version_code = n;
    }
  }

  // 5. AndroidManifest.xml
  if (!app_package) {
    const manifestPkg = bounded.match(/\bpackage\s*=\s*["']([a-zA-Z][a-zA-Z0-9_.]*)["']/);
    if (manifestPkg?.[1]) {
      app_package = manifestPkg[1];
      source_hint = "AndroidManifest.xml";
    }
  }
  if (!app_name) {
    const manifestLabel = bounded.match(/android:label\s*=\s*["']([^@"'<\n][^"'<\n]*)["']/);
    if (manifestLabel?.[1]) app_name = manifestLabel[1].trim();
  }

  // 6. Capacitor TS or pubspec.yaml fallback
  if (!app_package) {
    const capTsPkg = bounded.match(/appId\s*:\s*['"]([a-zA-Z][a-zA-Z0-9_.]*)['"]/);
    if (capTsPkg?.[1]) {
      app_package = capTsPkg[1];
      source_hint = "Capacitor TypeScript config";
    }
  }
  if (!app_name) {
    const capTsName = bounded.match(/appName\s*:\s*['"]([^'"\n]+)['"]/);
    if (capTsName?.[1]) app_name = capTsName[1].trim();
  }
  if (!version_name) {
    const pubspecVer = bounded.match(/^version\s*:\s*([0-9]+\.[0-9]+\.[0-9]+)(?:\+(\d+))?/m);
    if (pubspecVer?.[1]) {
      version_name = pubspecVer[1];
      if (pubspecVer[2] && version_code === null) {
        const n = Number.parseInt(pubspecVer[2], 10);
        if (Number.isFinite(n) && n > 0) version_code = n;
      }
      if (source_hint === "Manual text") source_hint = "Flutter pubspec.yaml";
    }
  }

  // 7. Plain single package ID
  if (!app_package && isValidAndroidPackage(bounded)) {
    app_package = bounded;
    source_hint = "Package ID";
  }

  const is_valid = isValidAndroidPackage(app_package);
  if (is_valid && !app_name) {
    app_name = deriveAppNameFromPackage(app_package);
  }

  return {
    is_valid,
    app_package,
    app_name,
    version_name,
    version_code,
    play_optin_url,
    source_hint,
    detected_secrets
  };
}
