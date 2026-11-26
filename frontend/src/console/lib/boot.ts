import type {
  ConsoleBootResponse,
  CustomerOverviewResponse,
  CustomerPlansResponse,
  UserProfile
} from "./types";

async function safeJson<T>(resp: Response): Promise<T | null> {
  try {
    return (await resp.json()) as T;
  } catch {
    return null;
  }
}

async function fetchLegacyFallback(): Promise<ConsoleBootResponse> {
  const meResp = await fetch("/api/auth/me?soft=1", {
    credentials: "include",
    headers: { Accept: "application/json" }
  });
  const meData = await safeJson<{ ok?: boolean; authenticated?: boolean; user?: UserProfile | null }>(meResp);
  const authenticated = Boolean(meData?.authenticated && meData?.user);
  const user = authenticated ? (meData?.user ?? null) : null;

  if (!authenticated || !user) {
    return {
      ok: true,
      authenticated: false,
      user: null,
      overview: null,
      default_google_group: null,
      plans: null
    };
  }

  const verified = Boolean(user.email_verified);
  if (!verified) {
    return {
      ok: true,
      authenticated: true,
      user,
      overview: null,
      default_google_group: null,
      plans: null
    };
  }

  const [ovResp, plansResp, pubResp] = await Promise.all([
    fetch("/api/app/overview", { credentials: "include", headers: { Accept: "application/json" } }).catch(() => null),
    fetch("/api/app/plans", { credentials: "include", headers: { Accept: "application/json" } }).catch(() => null),
    fetch("/api/public/summary", { credentials: "include", headers: { Accept: "application/json" } }).catch(() => null)
  ]);

  const overview = ovResp && ovResp.ok ? await safeJson<CustomerOverviewResponse>(ovResp) : null;
  const plans = plansResp && plansResp.ok ? await safeJson<CustomerPlansResponse>(plansResp) : null;
  const pub = pubResp && pubResp.ok ? await safeJson<{ default_google_group?: string }>(pubResp) : null;

  return {
    ok: true,
    authenticated: true,
    user,
    overview: overview && overview.ok ? overview : null,
    default_google_group: pub?.default_google_group || null,
    plans: plans && plans.ok ? plans : null
  };
}

function normalizeBootPayload(raw: Record<string, unknown>): ConsoleBootResponse {
  const user = (raw.user as UserProfile | null | undefined) ?? null;
  const authenticated = Boolean(raw.authenticated && user);
  const rawOverview = (raw.overview as Record<string, unknown> | null | undefined) ?? null;
  const overview: CustomerOverviewResponse | null = rawOverview
    ? ({ ok: true, ...rawOverview } as CustomerOverviewResponse)
    : null;
  const defaultGoogleGroup =
    typeof raw.default_google_group === "string" && raw.default_google_group.trim()
      ? raw.default_google_group.trim()
      : null;

  let plans: CustomerPlansResponse | null = null;
  if (raw.plans && typeof raw.plans === "object" && !Array.isArray(raw.plans)) {
    const pObj = raw.plans as CustomerPlansResponse;
    if (Array.isArray(pObj.plans) && pObj.plans.length > 0) {
      plans = pObj;
    }
  } else if (Array.isArray(raw.plans) && raw.plans.length > 0) {
    const meta = (raw.plans_meta as Record<string, unknown> | null | undefined) ?? {};
    plans = {
      ok: true,
      plans: raw.plans as CustomerPlansResponse["plans"],
      availability_mode: typeof meta.availability_mode === "string" ? meta.availability_mode : "available",
      sales_enabled: typeof meta.sales_enabled === "boolean" ? meta.sales_enabled : true,
      purchase_first_enabled: typeof meta.purchase_first_enabled === "boolean" ? meta.purchase_first_enabled : true,
      capacity_policy_approved: typeof meta.capacity_policy_approved === "boolean" ? meta.capacity_policy_approved : true,
      environment: meta.environment === "test" ? "test" : "live",
      terms_version: typeof meta.terms_version === "string" ? meta.terms_version : "2026-01",
      catalog_version: typeof meta.catalog_version === "string" ? meta.catalog_version : "1",
      as_of: typeof meta.as_of === "string" ? meta.as_of : new Date().toISOString()
    };
  }

  return {
    ok: true,
    authenticated,
    user,
    overview,
    default_google_group: defaultGoogleGroup,
    plans
  };
}

async function fetchBootPayload(): Promise<ConsoleBootResponse> {
  try {
    const resp = await fetch("/api/app/boot", {
      credentials: "include",
      headers: { Accept: "application/json" }
    });

    if (resp.status === 404 || resp.status === 405) {
      return await fetchLegacyFallback();
    }

    if (resp.status === 401) {
      return {
        ok: true,
        authenticated: false,
        user: null,
        overview: null,
        default_google_group: null,
        plans: null
      };
    }

    const parsed = await safeJson<Record<string, unknown>>(resp);
    if (resp.ok && parsed && typeof parsed === "object") {
      return normalizeBootPayload(parsed);
    }

    // Any unexpected error falls back cleanly to /api/auth/me?soft=1 + /api/app/overview
    return await fetchLegacyFallback();
  } catch {
    return await fetchLegacyFallback().catch(
      (): ConsoleBootResponse => ({
        ok: true,
        authenticated: false,
        user: null,
        overview: null,
        default_google_group: null,
        plans: null
      })
    );
  }
}

function readEmbeddedHtmlBoot(): ConsoleBootResponse | null {
  if (typeof document === "undefined") return null;
  const rootEl = document.getElementById("root");
  if (!rootEl) return null;
  const rawAttr = rootEl.getAttribute("data-gt-boot");
  if (!rawAttr) return null;
  rootEl.removeAttribute("data-gt-boot");
  try {
    const parsed = JSON.parse(rawAttr) as Record<string, unknown>;
    if (parsed && typeof parsed === "object") {
      return normalizeBootPayload(parsed);
    }
  } catch {
    // Malformed attribute falls back cleanly to /api/app/boot fetch
  }
  return null;
}

let syncBootSnapshot: ConsoleBootResponse | null = readEmbeddedHtmlBoot();

let eagerBootPromise: Promise<ConsoleBootResponse> | null = syncBootSnapshot
  ? Promise.resolve(syncBootSnapshot)
  : typeof window !== "undefined" && typeof fetch === "function"
    ? fetchBootPayload()
    : null;

/**
 * Returns the synchronous server-embedded boot payload if present on <div id="root" data-gt-boot="...">.
 * Enables zero-waterfall, Frame-1 interactive rendering with ZERO initial /api/app/boot roundtrip.
 */
export function getSyncBootPayload(): ConsoleBootResponse | null {
  return syncBootSnapshot;
}

/**
 * Returns the eager in-flight boot request started at module evaluation time
 * (or synchronously resolved server-embedded boot payload).
 */
export function consumeBootPromise(): Promise<ConsoleBootResponse> {
  if (!eagerBootPromise) {
    eagerBootPromise = fetchBootPayload();
  }
  return eagerBootPromise;
}

/**
 * Forces a fresh boot fetch (used after profile updates, logout, or in unit tests).
 */
export function refreshBootPromise(): Promise<ConsoleBootResponse> {
  syncBootSnapshot = null;
  eagerBootPromise = fetchBootPayload();
  return eagerBootPromise;
}

export function clearBootPromise(): void {
  syncBootSnapshot = null;
  eagerBootPromise = null;
}
