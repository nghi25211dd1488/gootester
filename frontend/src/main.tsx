import React from "react";
import ReactDOM from "react-dom/client";
import "./design/tokens.css";
import "./design/base.css";
import "./styles/site.css";
import { App } from "./app/App";
import { preloadRouteForPathname } from "./app/router";

const PRELOAD_TIMEOUT_MS = 4000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

// Note: Zod v4 JIT (`new Function`) is disabled via `z.config({ jitless: true })`
// at the top of `src/api/schemas.ts`, and `src/api/client.ts` uses zero-Zod `safeError.ts`
// so public SEO pages never download `vendor-zod` or trigger CSP `eval` violations.
async function bootstrapApp(): Promise<void> {
  const rootEl = document.getElementById("root");
  if (!rootEl) return;

  // Keep Edge SSR HTML 100% intact & visible inside #root while the matched route
  // chunk (and its data slice) preloads — eliminating Googlebot WRS "Loading..." blanking.
  try {
    await Promise.race([
      preloadRouteForPathname(window.location.pathname).catch(() => undefined),
      sleep(PRELOAD_TIMEOUT_MS)
    ]);
  } catch {
    // Non-fatal: React <Suspense> still handles fallback gracefully if preload failed
  }

  ReactDOM.createRoot(rootEl).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}

void bootstrapApp();
