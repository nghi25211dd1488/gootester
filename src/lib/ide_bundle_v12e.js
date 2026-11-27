/**
 * src/lib/ide_bundle_v12e.js — GOOtester V12-E Android Studio Direct Bridge & AI Agent Starter Bundle
 * ---------------------------------------------------------------------------------------------------
 * Generates ready-to-drop IDE & AI agent configuration files for a developer's Android project:
 * - `gradle/gootester.gradle.kts` (`gootesterStatus`, `gootesterSyncRelease`, `gootesterVerifyOnP780`)
 * - `.idea/runConfigurations/GOOtester_Physical_P780.xml` (1-click Android Studio toolbar button)
 * - `.mcp.json` (Streamable HTTP `/api/mcp` + local `stdio` bridge for Gemini/Antigravity/Cursor/Claude)
 * - `.gemini/GOOTESTER_AGENT_GUIDE.md` (AI coding agent runbook with compliance invariants)
 * - QA Identity Hook snippets (`kotlin_compose`, `android_views`, `flutter`, `react_native`)
 *
 * Security & Compliance:
 * - Never embeds plaintext API keys or credentials (reads `GOOTESTER_API_KEY` env or `local.properties`).
 * - Preserves `C-025` (`counts_toward_human_testers: false`) and zero Play Store/Google login automation.
 */

import { hasApiKeyScope } from "./auth_security.js";

export const SUPPORTED_QA_HOOK_FRAMEWORKS = Object.freeze([
  "kotlin_compose",
  "android_views",
  "flutter",
  "react_native"
]);

function sanitizeAndroidPackage(raw) {
  const s = String(raw || "").trim();
  if (/^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/.test(s)) return s;
  return "com.example.app";
}

function sanitizeCampaignId(raw) {
  const s = String(raw || "").trim();
  if (/^[A-Za-z0-9_-]{3,80}$/.test(s)) return s;
  return "YOUR_CAMPAIGN_ID";
}

function sanitizeAppName(raw) {
  return String(raw || "Android App").replace(/[\r\n"'<>\\]/g, "").trim().slice(0, 80) || "Android App";
}

function sanitizeOrigin(raw) {
  const s = String(raw || "https://gootester.totentung.tech").trim().replace(/\/+$/, "");
  if (/^https?:\/\/[^/\s]+$/i.test(s)) return s;
  return "https://gootester.totentung.tech";
}

function escapeXmlAttr(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * Generate a non-invasive staging/QA-only QA Identity Hook snippet for `gootester_qa_identity`.
 */
export function buildQaHookSnippetForFramework(framework = "kotlin_compose", appPackage = "com.example.app") {
  const normalized = String(framework || "").trim().toLowerCase();
  const fw = SUPPORTED_QA_HOOK_FRAMEWORKS.includes(normalized) ? normalized : "kotlin_compose";
  const pkg = sanitizeAndroidPackage(appPackage);
  const adbLaunchCommand = `adb shell am start -n ${pkg}/.MainActivity --es gootester_qa_identity qa_acct_01`;

  if (fw === "kotlin_compose") {
    return {
      framework: "kotlin_compose",
      app_package: pkg,
      intent_extra_key: "gootester_qa_identity",
      semantic_tag_prefix: "qa_identity:",
      adb_verify_command: adbLaunchCommand,
      file_hint: "app/src/main/java/.../MainActivity.kt",
      code: `// GOOtester V12-E QA Identity Hook (DEBUG / STAGING BUILDS ONLY — never active in Play release builds)
val qaIdentity = if (BuildConfig.DEBUG || BuildConfig.BUILD_TYPE == "staging") {
    intent?.getStringExtra("gootester_qa_identity")
        ?.takeIf { it.matches(Regex("^[a-zA-Z0-9._-]{2,64}$")) }
} else null

if (qaIdentity != null) {
    QaSessionBootstrap.signInFixture(qaIdentity)
}

// Expose semantic marker in Jetpack Compose so TINNO P780 verifies the active QA session:
// Box(modifier = Modifier.semantics { contentDescription = "qa_identity:$qaIdentity" }) { ... }`
    };
  }

  if (fw === "android_views") {
    return {
      framework: "android_views",
      app_package: pkg,
      intent_extra_key: "gootester_qa_identity",
      semantic_tag_prefix: "qa_identity:",
      adb_verify_command: adbLaunchCommand,
      file_hint: "app/src/main/java/.../MainActivity.kt",
      code: `// GOOtester V12-E QA Identity Hook (DEBUG / STAGING BUILDS ONLY — never active in Play release builds)
override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    if (BuildConfig.DEBUG || BuildConfig.BUILD_TYPE == "staging") {
        val qaIdentity = intent?.getStringExtra("gootester_qa_identity")
        if (!qaIdentity.isNullOrBlank() && Regex("^[a-zA-Z0-9._-]{2,64}$").matches(qaIdentity)) {
            QaSessionBootstrap.signInFixture(qaIdentity)
            findViewById<android.view.View>(android.R.id.content).contentDescription = "qa_identity:$qaIdentity"
        }
    }
}`
    };
  }

  if (fw === "flutter") {
    return {
      framework: "flutter",
      app_package: pkg,
      intent_extra_key: "gootester_qa_identity",
      semantic_tag_prefix: "qa_identity:",
      adb_verify_command: adbLaunchCommand,
      file_hint: "android/app/src/main/kotlin/.../MainActivity.kt + lib/qa_hook.dart",
      code: `// 1) In Android MainActivity.kt (debug/staging only), expose intent.getStringExtra("gootester_qa_identity")
//    via MethodChannel("gootester/qa_hook").
// 2) In Flutter (guarded by !kReleaseMode):
Semantics(
  label: qaIdentity != null ? 'qa_identity:$qaIdentity' : null,
  child: const MyAppHome(),
)`
    };
  }

  return {
    framework: "react_native",
    app_package: pkg,
    intent_extra_key: "gootester_qa_identity",
    semantic_tag_prefix: "qa_identity:",
    adb_verify_command: adbLaunchCommand,
    file_hint: "android/app/src/main/java/.../MainActivity.kt + src/QaIdentityBadge.tsx",
    code: `// 1) Forward intent.getStringExtra("gootester_qa_identity") into initialProps in debug/staging builds.
// 2) Render semantic accessibilityLabel on root container when __DEV__ is true:
export function QaIdentityMarker({ qaIdentity }: { qaIdentity?: string }) {
  if (!__DEV__ || !qaIdentity) return null;
  return <View accessible accessibilityLabel={\`qa_identity:\${qaIdentity}\`} testID="gootester-qa-identity" />;
}`
  };
}

export function buildAllQaHookSnippets(appPackage = "com.example.app") {
  const pkg = sanitizeAndroidPackage(appPackage);
  return {
    kotlin_compose: buildQaHookSnippetForFramework("kotlin_compose", pkg),
    android_views: buildQaHookSnippetForFramework("android_views", pkg),
    flutter: buildQaHookSnippetForFramework("flutter", pkg),
    react_native: buildQaHookSnippetForFramework("react_native", pkg)
  };
}

/**
 * Generate pure Kotlin DSL `gradle/gootester.gradle.kts` (zero external Gradle plugins required).
 */
export function buildGradleBridgeKts({
  origin = "https://gootester.totentung.tech",
  campaignId = "YOUR_CAMPAIGN_ID",
  appPackage = "com.example.app",
  appName = "Android App",
  versionCode = 1,
  versionName = "1.0.0"
} = {}) {
  const baseUrl = sanitizeOrigin(origin);
  const campId = sanitizeCampaignId(campaignId);
  const pkg = sanitizeAndroidPackage(appPackage);
  const safeName = sanitizeAppName(appName);
  const vCode = Number.isInteger(Number(versionCode)) && Number(versionCode) > 0 ? Number(versionCode) : 1;
  const vName = String(versionName || "1.0.0").replace(/["\\\r\n]/g, "").trim() || "1.0.0";

  return `// gradle/gootester.gradle.kts — GOOtester V12-E Android Studio Direct Bridge
// Apply from your root or app build.gradle.kts:  apply(from = rootProject.file("gradle/gootester.gradle.kts"))
// Credentials: set GOOTESTER_API_KEY env var OR add \`gootester.apiKey=gt_live_...\` to gitignored local.properties.
// Compliance: Physical TINNO P780 runs are automated device QA (counts_toward_human_testers = false).

import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.security.MessageDigest
import java.util.Properties

val gootesterApiUrl = providers.gradleProperty("gootester.apiUrl").orNull
    ?: System.getenv("GOOTESTER_API_URL")
    ?: "${baseUrl}"
val gootesterCampaignId = providers.gradleProperty("gootester.campaignId").orNull
    ?: "${campId}"
val gootesterAppPackage = providers.gradleProperty("gootester.appPackage").orNull
    ?: "${pkg}"

fun resolveGootesterApiKey(): String {
    System.getenv("GOOTESTER_API_KEY")?.trim()?.takeIf { it.isNotEmpty() }?.let { return it }
    val localPropsFile = rootProject.file("local.properties")
    if (localPropsFile.exists()) {
        val props = Properties()
        localPropsFile.inputStream().use { props.load(it) }
        props.getProperty("gootester.apiKey")?.trim()?.takeIf { it.isNotEmpty() }?.let { return it }
    }
    throw GradleException(
        "GOOTESTER_API_KEY not found. Pair 1-click at ${baseUrl}/app/integrations or set gootester.apiKey in local.properties."
    )
}

fun sha256HexFile(file: File): String {
    val digest = MessageDigest.getInstance("SHA-256")
    file.inputStream().use { input ->
        val buf = ByteArray(8192)
        var read = input.read(buf)
        while (read > 0) {
            digest.update(buf, 0, read)
            read = input.read(buf)
        }
    }
    return digest.digest().joinToString("") { "%02x".format(it) }
}

fun gootesterHttp(method: String, path: String, apiKey: String, jsonBody: String? = null): Pair<Int, String> {
    val conn = (URL("\${gootesterApiUrl.trimEnd('/')}$path").openConnection() as HttpURLConnection).apply {
        requestMethod = method
        connectTimeout = 15_000
        readTimeout = 60_000
        setRequestProperty("Authorization", "Bearer $apiKey")
        setRequestProperty("Accept", "application/json")
        if (jsonBody != null) {
            doOutput = true
            setRequestProperty("Content-Type", "application/json; charset=utf-8")
        }
    }
    if (jsonBody != null) {
        conn.outputStream.use { it.write(jsonBody.toByteArray(Charsets.UTF_8)) }
    }
    val status = conn.responseCode
    val stream = if (status in 200..299) conn.inputStream else conn.errorStream
    val text = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
    return status to text
}

fun gootesterHttpBinary(
    method: String,
    path: String,
    apiKey: String,
    file: File,
    extraHeaders: Map<String, String> = emptyMap()
): Pair<Int, String> {
    val conn = (URL("\${gootesterApiUrl.trimEnd('/')}$path").openConnection() as HttpURLConnection).apply {
        requestMethod = method
        connectTimeout = 20_000
        readTimeout = 180_000
        doOutput = true
        setFixedLengthStreamingMode(file.length())
        setRequestProperty("Authorization", "Bearer $apiKey")
        setRequestProperty("Accept", "application/json")
        setRequestProperty("Content-Type", "application/vnd.android.package-archive")
        extraHeaders.forEach { (k, v) -> setRequestProperty(k, v) }
    }
    file.inputStream().use { input ->
        conn.outputStream.use { output ->
            input.copyTo(output, bufferSize = 65_536)
        }
    }
    val status = conn.responseCode
    val stream = if (status in 200..299) conn.inputStream else conn.errorStream
    val text = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
    return status to text
}

fun findBuiltApk(projectDir: File): File {
    val customPath = providers.gradleProperty("gootester.apkPath").orNull
    if (!customPath.isNullOrBlank()) {
        val explicit = File(customPath)
        if (explicit.exists()) return explicit
    }
    val candidates = listOf(
        File(projectDir, "app/build/outputs/apk/staging"),
        File(projectDir, "app/build/outputs/apk/debug"),
        File(projectDir, "app/build/outputs/apk/release"),
        File(projectDir, "build/outputs/apk/debug")
    )
    return candidates
        .filter { it.exists() }
        .flatMap { dir -> dir.walkTopDown().filter { it.isFile && it.extension == "apk" }.toList() }
        .maxByOrNull { it.lastModified() }
        ?: throw GradleException("No built .apk found. Run ./gradlew :app:assembleDebug first or pass -Pgootester.apkPath=...")
}

fun jsonStringField(json: String, key: String): String? =
    Regex("\\\"$key\\\"\\\\s*:\\\\s*\\\"([^\\\"]+)\\\"").find(json)?.groupValues?.getOrNull(1)

fun jsonNumberField(json: String, key: String): String? =
    Regex("\\\"$key\\\"\\\\s*:\\\\s*(-?[0-9]+(?:\\\\.[0-9]+)?)").find(json)?.groupValues?.getOrNull(1)

tasks.register("gootesterStatus") {
    group = "gootester"
    description = "Print GOOtester campaign status, daily AI/IDE trigger quota, and TINNO P780 hardware queue depth."
    doLast {
        val apiKey = resolveGootesterApiKey()
        val (status, body) = gootesterHttp("GET", "/api/v1/agent/whoami", apiKey)
        if (status !in 200..299) {
            throw GradleException("GOOtester status failed (HTTP $status): $body")
        }
        println("=== GOOtester Status (${safeName} / $gootesterAppPackage) ===")
        println(body)
    }
}

tasks.register("gootesterSyncRelease") {
    group = "gootester"
    description = "Compute APK SHA-256 and synchronize release version metadata to GOOtester."
    doLast {
        val apiKey = resolveGootesterApiKey()
        val apk = findBuiltApk(rootProject.projectDir)
        val apkSha256 = sha256HexFile(apk)
        val versionCode = providers.gradleProperty("gootester.versionCode").orNull?.toIntOrNull() ?: ${vCode}
        val versionName = providers.gradleProperty("gootester.versionName").orNull ?: "${vName}"
        val payload = """
            {
              "campaign_id": "$gootesterCampaignId",
              "app_package": "$gootesterAppPackage",
              "version_code": $versionCode,
              "version_name": "$versionName",
              "apk_sha256": "$apkSha256"
            }
        """.trimIndent()
        val (status, body) = gootesterHttp("POST", "/api/v1/ci/release", apiKey, payload)
        if (status !in 200..299) {
            throw GradleException("GOOtester release sync failed (HTTP $status): $body")
        }
        println("[GOOtester] Synced release v$versionName ($versionCode) SHA-256=$apkSha256")
        println(body)
    }
}

tasks.register("gootesterVerifyOnP780") {
    group = "gootester"
    description = "Stream raw binary APK (<= 150 MB, zero Base64 bloat) to Cloudflare R2, enqueue L0_express verification on physical TINNO P780, and print Android Studio clickable stacktraces & RAM/Jank vitals."
    doLast {
        val apiKey = resolveGootesterApiKey()
        val apk = findBuiltApk(rootProject.projectDir)
        val apkSha256 = sha256HexFile(apk)
        val versionCode = providers.gradleProperty("gootester.versionCode").orNull?.toIntOrNull() ?: ${vCode}
        val versionName = providers.gradleProperty("gootester.versionName").orNull ?: "${vName}"
        val lane = providers.gradleProperty("gootester.lane").orNull ?: "L0_express"
        val enc = { s: String -> URLEncoder.encode(s, "UTF-8") }

        println("[GOOtester] Streaming binary \${apk.name} (\${apk.length()} bytes, SHA-256=\${apkSha256.take(12)}...) to TINNO P780 ($lane)...")
        val uploadPath = "/api/v1/agent/releases/upload-binary" +
            "?campaign_id=\${enc(gootesterCampaignId)}" +
            "&app_package=\${enc(gootesterAppPackage)}" +
            "&version_code=$versionCode" +
            "&version_name=\${enc(versionName)}" +
            "&queue_lane=\${enc(lane)}" +
            "&rotation_count=1" +
            "&run_qa=1"

        val (status, body) = gootesterHttpBinary(
            "PUT",
            uploadPath,
            apiKey,
            apk,
            mapOf("X-Apk-Sha256" to apkSha256)
        )
        if (status !in 200..299) {
            throw GradleException("GOOtester binary upload-and-run failed (HTTP $status): $body")
        }

        val jobId = jsonStringField(body, "job_id") ?: jsonStringField(body, "id")
            ?: throw GradleException("GOOtester did not return a job_id: $body")
        println("[GOOtester] Queued physical TINNO P780 job: $jobId (counts_toward_human_testers=false)")

        var finalDiag = ""
        for (attempt in 1..30) {
            val (dStatus, dBody) = gootesterHttp("GET", "/api/v1/agent/qa-jobs/$jobId/diagnostics", apiKey)
            if (dStatus in 200..299) {
                finalDiag = dBody
                val jobStatus = jsonStringField(dBody, "job_status") ?: "queued"
                if (jobStatus in setOf("succeeded", "failed", "inconclusive", "canceled", "dead_letter")) {
                    break
                }
            }
            Thread.sleep(3_000)
        }

        val ramPss = jsonNumberField(finalDiag, "ram_pss_mb") ?: "not_measured"
        val leakDelta = jsonNumberField(finalDiag, "session_leak_delta_mb") ?: "not_measured"
        val jankPct = jsonNumberField(finalDiag, "jank_pct") ?: "not_measured"
        val crashes = jsonNumberField(finalDiag, "crash_count") ?: "not_measured"
        val anrs = jsonNumberField(finalDiag, "anr_count") ?: "not_measured"
        val outcome = jsonStringField(finalDiag, "aggregate_outcome") ?: jsonStringField(finalDiag, "job_status") ?: "unknown"

        println("")
        println("=== GOOtester Physical TINNO P780 Vitals ($gootesterAppPackage v$versionName/$versionCode) ===")
        println("Outcome: $outcome | RAM PSS: $ramPss MB | Leak Delta: $leakDelta MB | Jank: $jankPct% | Crashes: $crashes | ANRs: $anrs")
        Regex("\\\"(at [^\\\"]+\\.[a-z]+:[0-9]+[^\\\"]*)\\\"").findAll(finalDiag).forEach { m ->
            println("  \${m.groupValues[1]}")
        }
        println("Full diagnostics JSON:")
        println(finalDiag)
    }
}

tasks.register("gootesterAutoSetupPlayTrack") {
    group = "gootester"
    description = "Zero-Trust Local Play Developer API v3 Sync: discovers Closed Testing track, idempotently merges testers@gootester.com into googleGroups[], commits edit, and notifies GOOtester without ever uploading your Service Account JSON."
    doLast {
        val apiKey = resolveGootesterApiKey()
        val saPath = providers.gradleProperty("gootester.serviceAccountPath").orNull
            ?: System.getenv("GOOGLE_APPLICATION_CREDENTIALS")
            ?: throw GradleException("Set GOOGLE_APPLICATION_CREDENTIALS or pass -Pgootester.serviceAccountPath=/path/to/play-sa.json")
        val track = providers.gradleProperty("gootester.track").orNull
        val cmd = mutableListOf(
            "node",
            "scripts/gootester-play-sync.mjs",
            "--package", gootesterAppPackage,
            "--campaign-id", gootesterCampaignId,
            "--service-account", saPath,
            "--api-url", gootesterApiUrl
        )
        if (!track.isNullOrBlank()) {
            cmd.addAll(listOf("--track", track))
        }
        val proc = ProcessBuilder(cmd)
            .directory(rootProject.projectDir)
            .redirectErrorStream(true)
            .apply { environment()["GOOTESTER_API_KEY"] = apiKey }
            .start()
        val out = proc.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
        val exitCode = proc.waitFor()
        println(out)
        if (exitCode != 0) {
            throw GradleException("gootesterAutoSetupPlayTrack failed (exit $exitCode)")
        }
    }
}

tasks.register("gootesterAutopilot") {
    group = "gootester"
    description = "1-Command GOOtester Autopilot: Bootstrap campaign -> Zero-Trust Play Track & testers@gootester.com Sync -> Stream binary APK to R2 & TINNO P780 -> Download PNG screenshots -> Live tracking feed."
    doLast {
        val apiKey = resolveGootesterApiKey()
        val apk = findBuiltApk(rootProject.projectDir)
        val versionCode = providers.gradleProperty("gootester.versionCode").orNull?.toIntOrNull() ?: ${vCode}
        val versionName = providers.gradleProperty("gootester.versionName").orNull ?: "${vName}"
        val lane = providers.gradleProperty("gootester.lane").orNull ?: "L0_express"
        val saPath = providers.gradleProperty("gootester.serviceAccountPath").orNull
            ?: System.getenv("GOOGLE_APPLICATION_CREDENTIALS")
        val promo = providers.gradleProperty("gootester.promoCode").orNull
        val cmd = mutableListOf(
            "node",
            "scripts/gootester-autopilot.mjs",
            "--package", gootesterAppPackage,
            "--name", "${safeName}",
            "--apk", apk.absolutePath,
            "--version-code", versionCode.toString(),
            "--version-name", versionName,
            "--lane", lane,
            "--api-url", gootesterApiUrl
        )
        if (!saPath.isNullOrBlank()) {
            cmd.addAll(listOf("--service-account", saPath))
        }
        if (!promo.isNullOrBlank()) {
            cmd.addAll(listOf("--promo-code", promo))
        }
        val proc = ProcessBuilder(cmd)
            .directory(rootProject.projectDir)
            .redirectErrorStream(true)
            .apply { environment()["GOOTESTER_API_KEY"] = apiKey }
            .start()
        val out = proc.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
        val exitCode = proc.waitFor()
        println(out)
        if (exitCode != 0) {
            throw GradleException("gootesterAutopilot failed (exit $exitCode)")
        }
    }
}
`;
}

/**
 * Generate JetBrains/Android Studio Run Configuration XML for 1-click toolbar button.
 */
export function buildAndroidStudioRunConfigXml({ appName = "Android App", campaignId = "YOUR_CAMPAIGN_ID" } = {}) {
  const safeName = escapeXmlAttr(sanitizeAppName(appName));
  const safeCamp = escapeXmlAttr(sanitizeCampaignId(campaignId));
  return `<component name="ProjectRunConfigurationManager">
  <configuration default="false" name="GOOtester: Verify on Physical P780" type="GradleRunConfiguration" factoryName="Gradle">
    <ExternalSystemSettings>
      <option name="executionName" value="GOOtester: Verify on Physical P780 (${safeName})" />
      <option name="externalProjectPath" value="$PROJECT_DIR$" />
      <option name="externalSystemIdString" value="GRADLE" />
      <option name="scriptParameters" value="-Pgootester.campaignId=${safeCamp} -Pgootester.lane=L0_express" />
      <option name="taskDescriptions">
        <list />
      </option>
      <option name="taskNames">
        <list>
          <option value=":app:assembleDebug" />
          <option value="gootesterVerifyOnP780" />
        </list>
      </option>
      <option name="vmOptions" value="" />
    </ExternalSystemSettings>
    <ExternalSystemDebugServerProcess>false</ExternalSystemDebugServerProcess>
    <ExternalSystemReattachDebugProcess>false</ExternalSystemReattachDebugProcess>
    <method v="2" />
  </configuration>
</component>
`;
}

/**
 * Generate `.mcp.json` supporting BOTH Streamable HTTP (`/api/mcp`) and stdio fallback (`scripts/gootester-mcp-stdio.mjs`).
 */
export function buildMcpConfigObject({ origin = "https://gootester.totentung.tech" } = {}) {
  const baseUrl = sanitizeOrigin(origin);
  return {
    mcpServers: {
      "gootester-http": {
        type: "http",
        url: `${baseUrl}/api/mcp`,
        headers: {
          Authorization: "Bearer ${GOOTESTER_API_KEY}"
        }
      },
      "gootester-stdio": {
        command: "node",
        args: ["scripts/gootester-mcp-stdio.mjs"],
        env: {
          GOOTESTER_API_URL: baseUrl,
          GOOTESTER_API_KEY: "${GOOTESTER_API_KEY}"
        }
      }
    }
  };
}

/**
 * Generate `.gemini/GOOTESTER_AGENT_GUIDE.md` runbook for the developer's AI coding agent.
 */
export function buildAgentGuideMarkdown({
  origin = "https://gootester.totentung.tech",
  campaignId = "YOUR_CAMPAIGN_ID",
  appPackage = "com.example.app",
  appName = "Android App"
} = {}) {
  const baseUrl = sanitizeOrigin(origin);
  const campId = sanitizeCampaignId(campaignId);
  const pkg = sanitizeAndroidPackage(appPackage);
  const safeName = sanitizeAppName(appName);

  return `# GOOtester AI Agent Guide — ${safeName} (\`${pkg}\`)

> **Campaign ID:** \`${campId}\`  
> **MCP Endpoint:** \`${baseUrl}/api/mcp\`  
> **1-Click Pairing Portal:** \`${baseUrl}/app/integrations\`

## 1. Authenticate Without Copy-Pasting Keys
If \`GOOTESTER_API_KEY\` is not set yet:
1. Call \`POST ${baseUrl}/api/v1/agent/pair/start\` with \`{ "client_name": "Android Studio Gemini", "requested_scopes": ["agent:campaign:read", "agent:campaign:write", "agent:release:write", "agent:qa:trigger", "agent:packet:export"] }\`.
2. Ask the developer to open \`verification_uri\` (\`${baseUrl}/app/integrations?pair_code=GT-XXXX-XX\`) and click **Approve AI Agent**.
3. Poll \`POST ${baseUrl}/api/v1/agent/pair/poll\` once to retrieve the scoped \`gt_live_...\` key and save it to gitignored \`local.properties\` (\`gootester.apiKey=...\`) or environment variable \`GOOTESTER_API_KEY\`.

## 2. Fast Build -> Physical TINNO P780 -> Fix Loop (\`L0_express\`)
1. Call \`gootester_whoami_and_quota\` to verify active entitlement and remaining daily quota.
2. Build the debug/staging APK (\`./gradlew :app:assembleDebug\`) or run \`./gradlew gootesterVerifyOnP780\`.
3. Call \`gootester_upload_release_and_run_p780\` with \`queue_lane: "L0_express"\` and \`rotation_count: 1\`.
4. Poll \`gootester_get_p780_run_diagnostics\` until completion; inspect \`crash_stacktraces\`, \`file_references\`, \`ram_pss_mb\`, \`session_leak_delta_mb\`, and \`jank_pct\`.
5. Fix root causes directly in source code, add tests, bump \`versionCode\`, and re-run on P780.

## 3. Multi-Account Rotation Hook (Staging/Debug Only)
Call \`gootester_get_qa_hook_snippet\` to add the non-invasive \`gootester_qa_identity\` intent hook guarded strictly behind \`BuildConfig.DEBUG || BuildConfig.BUILD_TYPE == "staging"\`, then upload app-scoped test credentials via \`gootester_upsert_test_accounts\` (AES-256-GCM encrypted at rest).

## 4. Closed Testing Progress & Google Play Production Access
- Check 14-day progress via \`gootester_get_14day_progress\`.
- Pull real tester feedback & P780 bugs via \`gootester_list_feedback_and_bugs\`.
- Generate factual Google Play Production Access draft answers via \`gootester_compose_production_packet\`.

## 5. Mandatory Compliance Invariants
- Automated physical TINNO P780 runs are **operational device QA only** (\`counts_toward_human_testers = false\`). Never claim automated runs are human testers.
- Never automate Google Sign-In, Play Store login, or CAPTCHA challenges.
- Never hardcode \`gt_live_...\` API keys or test passwords in git-tracked files.
`;
}

/**
 * Generate production-ready `.github/workflows/gootester-qa.yml` for GitHub Actions CI/CD auto-push.
 * Uses streaming binary upload (`PUT /api/v1/agent/releases/upload-binary?campaign_id=...&auto_run=1`)
 * with SHA-256 verification and GitHub Secrets (zero hardcoded credentials).
 */
export function buildGithubActionsWorkflowYml({
  origin = "https://gootester.totentung.tech",
  campaignId = "YOUR_CAMPAIGN_ID",
  appPackage = "com.example.app",
  appName = "Android App"
} = {}) {
  const baseUrl = sanitizeOrigin(origin);
  const campId = sanitizeCampaignId(campaignId);
  const pkg = sanitizeAndroidPackage(appPackage);
  const safeName = sanitizeAppName(appName);

  return `# .github/workflows/gootester-qa.yml — GOOtester CI/CD Auto-Push & Physical Device QA
# App: ${safeName} (${pkg})
# Campaign ID: ${campId}
# Compliance: Automated physical-device QA runs never count as human testers
# (automated_runs_count_as_human_testers: false; production_approval_guaranteed: false).
# Add your scoped API key as repository secret GOOTESTER_API_KEY — never commit credentials.

name: "GOOtester QA - ${safeName}"

on:
  push:
    branches:
      - main
      - "release/*"
  workflow_dispatch:

permissions:
  contents: read

jobs:
  upload-and-verify:
    runs-on: ubuntu-latest
    env:
      GOOTESTER_CAMPAIGN_ID: "${campId}"
      GOOTESTER_APP_PACKAGE: "${pkg}"
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Set up JDK 17
        uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: "17"

      - name: Set up Gradle
        uses: gradle/actions/setup-gradle@v4

      - name: Assemble Android APK
        run: ./gradlew :app:assembleDebug

      - name: Push APK to GOOtester & Trigger Automated Device QA
        run: |
          set -euo pipefail
          APK_PATH="$(find app/build/outputs/apk -type f -name '*.apk' | head -n 1)"
          if [ -z "$APK_PATH" ] || [ ! -f "$APK_PATH" ]; then
            echo "Error: No built APK found under app/build/outputs/apk." >&2
            exit 1
          fi
          APK_SHA256="$(sha256sum "$APK_PATH" | awk '{print $1}')"
          echo "Uploading $APK_PATH (SHA-256: $APK_SHA256) for $GOOTESTER_APP_PACKAGE..."
          curl -fsSL -X PUT \\
            -H "Authorization: Bearer \${{ secrets.GOOTESTER_API_KEY }}" \\
            -H "Content-Type: application/vnd.android.package-archive" \\
            -H "X-Apk-Sha256: $APK_SHA256" \\
            -H "X-App-Package: $GOOTESTER_APP_PACKAGE" \\
            --data-binary "@$APK_PATH" \\
            "${baseUrl}/api/v1/agent/releases/upload-binary?campaign_id=${campId}&auto_run=1"
`;
}

/**
 * Build the complete Android Studio & AI Agent bundle payload for a campaign (or static template).
 */
export function buildIdeBundlePayload({
  origin = "https://gootester.totentung.tech",
  campaign = null,
  framework = "kotlin_compose"
} = {}) {
  const baseUrl = sanitizeOrigin(origin);
  const campId = campaign?.id ? sanitizeCampaignId(campaign.id) : "YOUR_CAMPAIGN_ID";
  const pkg = campaign?.app_package ? sanitizeAndroidPackage(campaign.app_package) : "com.example.app";
  const appName = campaign?.app_name ? sanitizeAppName(campaign.app_name) : "Android App";
  const versionCode = Number(campaign?.version_code || 1);
  const versionName = String(campaign?.version_name || "1.0.0");

  const gradleKts = buildGradleBridgeKts({
    origin: baseUrl,
    campaignId: campId,
    appPackage: pkg,
    appName,
    versionCode,
    versionName
  });
  const runConfigXml = buildAndroidStudioRunConfigXml({ appName, campaignId: campId });
  const mcpObj = buildMcpConfigObject({ origin: baseUrl });
  const mcpJson = `${JSON.stringify(mcpObj, null, 2)}\n`;
  const agentGuideMd = buildAgentGuideMarkdown({
    origin: baseUrl,
    campaignId: campId,
    appPackage: pkg,
    appName
  });
  const githubActionsYml = buildGithubActionsWorkflowYml({
    origin: baseUrl,
    campaignId: campId,
    appPackage: pkg,
    appName
  });
  const qaHookSnippets = buildAllQaHookSnippets(pkg);
  const selectedFw = SUPPORTED_QA_HOOK_FRAMEWORKS.includes(String(framework || "").trim().toLowerCase())
    ? String(framework).trim().toLowerCase()
    : "kotlin_compose";

  return {
    ok: true,
    status: 200,
    campaign_id: campaign?.id || null,
    app_package: pkg,
    app_name: appName,
    version_code: versionCode,
    version_name: versionName,
    mcp_endpoint: `${baseUrl}/api/mcp`,
    pairing_start_endpoint: `${baseUrl}/api/v1/agent/pair/start`,
    gradle_tasks: [
      "gootesterStatus",
      "gootesterSyncRelease",
      "gootesterVerifyOnP780",
      "gootesterAutoSetupPlayTrack",
      "gootesterAutopilot"
    ],
    gradle_kts: gradleKts,
    android_studio_run_config_xml: runConfigXml,
    mcp_config: mcpObj,
    mcp_json: mcpJson,
    agent_guide_md: agentGuideMd,
    github_actions_yml: githubActionsYml,
    selected_qa_hook: qaHookSnippets[selectedFw],
    qa_hook_snippets: qaHookSnippets,
    files: {
      "gradle/gootester.gradle.kts": gradleKts,
      ".idea/runConfigurations/GOOtester_Physical_P780.xml": runConfigXml,
      ".mcp.json": mcpJson,
      ".gemini/GOOTESTER_AGENT_GUIDE.md": agentGuideMd,
      ".github/workflows/gootester-qa.yml": githubActionsYml
    },
    counts_toward_human_testers: false
  };
}

/**
 * Customer-session handler for `GET /api/app/campaigns/:id/ide-bundle`.
 */
export async function getIdeBundleForCustomer(env, user, campaignId, { origin, framework } = {}) {
  if (!user || !user.id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Authentication required." };
  }
  const cleanId = String(campaignId || "").trim();
  if (!cleanId) {
    return { ok: false, status: 400, code: "CAMPAIGN_ID_REQUIRED", error: "campaign_id is required." };
  }
  const camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? AND user_id = ? LIMIT 1")
    .bind(cleanId, user.id)
    .first();
  if (!camp) {
    return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found." };
  }
  return buildIdeBundlePayload({ origin, campaign: camp, framework });
}

/**
 * API-key handler for `GET /api/v1/agent/ide-bundle` (`agent:campaign:read`).
 */
export async function getIdeBundleForAgent(env, apiKeyCtx, { campaignId = "", appPackage = "", origin, framework } = {}) {
  if (!apiKeyCtx || !apiKeyCtx.user_id) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", error: "Valid Bearer gt_live_ API key required." };
  }
  if (!hasApiKeyScope(apiKeyCtx.scopes || [], "agent:campaign:read")) {
    return { ok: false, status: 403, code: "INSUFFICIENT_SCOPE", error: "API key lacks 'agent:campaign:read' scope." };
  }

  const reqCampId = String(campaignId || "").trim();
  const reqPkg = String(appPackage || "").trim();
  if (apiKeyCtx.campaign_id && reqCampId && apiKeyCtx.campaign_id !== reqCampId) {
    return {
      ok: false,
      status: 403,
      code: "CAMPAIGN_SCOPE_MISMATCH",
      error: "API key is scoped to a different campaign."
    };
  }

  const targetId = reqCampId || apiKeyCtx.campaign_id || "";
  let camp = null;
  if (targetId) {
    camp = await env.DB.prepare("SELECT * FROM campaigns WHERE id = ? AND user_id = ? LIMIT 1")
      .bind(targetId, apiKeyCtx.user_id)
      .first();
    if (!camp) {
      return { ok: false, status: 404, code: "CAMPAIGN_NOT_FOUND", error: "Campaign not found for this API key owner." };
    }
  } else if (reqPkg) {
    camp = await env.DB.prepare(
      "SELECT * FROM campaigns WHERE app_package = ? AND user_id = ? ORDER BY created_at DESC LIMIT 1"
    )
      .bind(reqPkg, apiKeyCtx.user_id)
      .first();
  } else {
    camp = await env.DB.prepare(
      "SELECT * FROM campaigns WHERE user_id = ? ORDER BY created_at DESC LIMIT 1"
    )
      .bind(apiKeyCtx.user_id)
      .first();
  }

  return buildIdeBundlePayload({ origin, campaign: camp, framework });
}
