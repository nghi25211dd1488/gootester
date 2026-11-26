/**
 * GOOtester V13 — Zero-Nested-Shell Route Gate (`WorkspaceRouteGate`)
 * -------------------------------------------------------------------
 * - When `?view=classic` is set -> immediately renders existing authorized V12.2 route.
 * - Otherwise lazy-loads `<WorkspaceApp>` inside its own `chunk-workspace` Vite chunk.
 * - If server flag `v13_workspace_enabled === false` or DB config fails closed (403/503),
 *   `<WorkspaceApp>` seamlessly renders `classicFallback` with zero dropped query parameters.
 */
import React, { Suspense, lazy } from "react";
import { useLocation } from "react-router-dom";

const WorkspaceApp = lazy(() =>
  import("./WorkspaceApp").then((m) => ({ default: m.WorkspaceApp }))
);

function WorkspaceBootFallback() {
  return (
    <div className="gt-container-workspace" role="status" aria-live="polite">
      <p className="gt-muted">Loading workspace…</p>
    </div>
  );
}

export const WorkspaceRouteGate: React.FC<{ classic: React.ReactNode }> = ({ classic }) => {
  const location = useLocation();
  const qs = new URLSearchParams(location.search);

  // Explicit `?view=classic` escape hatch renders authorized V12.2 classic route immediately (S31, V13-206)
  if (qs.get("view") === "classic") {
    return <>{classic}</>;
  }

  return (
    <Suspense fallback={<WorkspaceBootFallback />}>
      <WorkspaceApp classicFallback={classic} />
    </Suspense>
  );
};
