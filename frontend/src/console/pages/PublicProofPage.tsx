import React, { useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Cpu,
  Eye,
  Image as ImageIcon,
  Info,
  Package,
  Printer,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Users
} from "lucide-react";
import "../console.css";
import { consoleApi } from "../lib/api";
import {
  formatDate,
  formatDateTime,
  formatPlanName,
  getAppMonogram,
  getPlainAppStatus,
  type BadgeTone
} from "../lib/format";
import {
  ConsoleApiError,
  type PublicProofResponse,
  type PublicProofScreenshotItem,
  type ReadinessSignalItem,
  type StreakShieldSummary
} from "../lib/types";
import { Button, Card, Modal, ProgressBar, Skeleton, StatusBadge } from "../components/Primitives";

function getBandPresentation(band: PublicProofResponse["readiness"]["band"]): { label: string; tone: BadgeTone } {
  switch (band) {
    case "ready":
      return { label: "Ready to Apply", tone: "success" };
    case "on_track":
      return { label: "On Track", tone: "info" };
    case "needs_attention":
    default:
      return { label: "Action Recommended", tone: "warning" };
  }
}

function getShieldPresentation(status: StreakShieldSummary["status"]): {
  title: string;
  tone: BadgeTone;
} {
  switch (status) {
    case "protected":
      return { title: "14-Day Streak Shield · Protected", tone: "success" };
    case "standby_ready":
      return { title: "14-Day Streak Shield · Standby Pool Ready", tone: "info" };
    case "attention":
    default:
      return { title: "14-Day Streak Shield · Needs Attention", tone: "warning" };
  }
}

function getSignalStatusText(status: ReadinessSignalItem["status"]): string {
  switch (status) {
    case "pass":
      return "Strong";
    case "warning":
      return "Needs review";
    case "blocker":
      return "Action required";
    case "info":
      return "Info";
    case "not_measured":
    default:
      return "Not measured yet";
  }
}

function isSafeImageUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  return (trimmed.startsWith("/") && !trimmed.startsWith("//")) || /^https:\/\//i.test(trimmed);
}

export const PublicProofPage: React.FC = () => {
  const { token = "" } = useParams<{ token: string }>();
  const cleanToken = token.trim();
  const [activeShot, setActiveShot] = useState<PublicProofScreenshotItem | null>(null);

  const proofQuery = useQuery({
    queryKey: ["public", "proof", cleanToken],
    queryFn: ({ signal }) => consoleApi.getPublicProof(cleanToken, signal),
    enabled: Boolean(cleanToken),
    retry: false
  });

  const data = proofQuery.data ?? null;

  const safeScreenshots = useMemo(
    () => (data?.screenshots ?? []).filter((shot) => isSafeImageUrl(shot.raw_url)),
    [data?.screenshots]
  );

  const isTransientError = Boolean(
    proofQuery.isError &&
      (!(proofQuery.error instanceof ConsoleApiError) ||
        (proofQuery.error.status !== 404 && proofQuery.error.status !== 410 && proofQuery.error.status !== 405))
  );

  const clampedScore = data
    ? Math.max(0, Math.min(100, Math.round(Number.isFinite(data.readiness.score) ? data.readiness.score : 0)))
    : 0;
  const bandInfo = data ? getBandPresentation(data.readiness.band) : null;
  const shieldInfo = data ? getShieldPresentation(data.readiness.streak_shield.status) : null;
  const appStatus = data ? getPlainAppStatus(data.app.service_state) : null;

  return (
    <div className="c-proof-page">
      {/* Brand Topbar */}
      <header className="c-proof-topbar">
        <div className="c-proof-topbar-inner">
          <div className="c-proof-brand-group">
            <a href="/" className="c-brand">
              <span className="c-brand-mark" aria-hidden="true">
                <svg viewBox="0 0 64 64" width="22" height="22" fill="none" focusable="false">
                  <path
                    d="M 43.7 19.9 A 16.8 16.8 0 1 0 48.8 32.0 L 48.8 31.2 L 39.4 31.2"
                    fill="none"
                    stroke="#153325"
                    strokeWidth="6.4"
                    strokeLinecap="butt"
                    strokeLinejoin="miter"
                  />
                  <path
                    d="M 23.6 32.0 L 29.0 37.4 L 39.8 26.6"
                    fill="none"
                    stroke="#153325"
                    strokeWidth="5.6"
                    strokeLinecap="butt"
                    strokeLinejoin="miter"
                  />
                </svg>
              </span>
              <span className="c-brand-word">
                GOOtester<span className="c-brand-dot" aria-hidden="true">.</span>
              </span>
            </a>
            <StatusBadge label="Verified Read-Only Proof" tone="success" />
          </div>

          <div className="c-proof-topbar-actions c-print-hide">
            {data ? (
              <Button size="sm" variant="secondary" onClick={() => window.print()}>
                <Printer size={14} aria-hidden="true" />
                Print / Save PDF
              </Button>
            ) : null}
          </div>
        </div>
      </header>

      <main className="c-proof-main">
        {/* Loading State */}
        {proofQuery.isLoading ? (
          <div className="c-stack" role="status" aria-live="polite" aria-label="Loading closed testing proof report">
            <Skeleton variant="title" />
            <Skeleton variant="card" />
            <Skeleton variant="card" />
            <Skeleton variant="card" />
          </div>
        ) : null}

        {/* Invalid / Revoked / Expired / Error State */}
        {!proofQuery.isLoading && (!cleanToken || !data) ? (
          <Card className="c-proof-invalid-card">
            <div className="c-empty">
              <div className="c-empty-icon">
                <ShieldAlert size={22} aria-hidden="true" />
              </div>
              <h1 className="c-page-title">
                {isTransientError ? "Unable to load proof certificate" : "This proof link is unavailable"}
              </h1>
              <p className="c-muted">
                {isTransientError
                  ? proofQuery.error instanceof ConsoleApiError
                    ? proofQuery.error.message
                    : "A temporary connection error occurred while loading this report."
                  : "This closed testing proof certificate may have been revoked, expired, or mistyped. Ask the app developer for an updated link."}
              </p>
              <div className="c-row">
                {isTransientError ? (
                  <Button variant="primary" onClick={() => void proofQuery.refetch()}>
                    Try again
                  </Button>
                ) : null}
                <a href="/" className="c-btn c-btn-secondary">
                  Visit GOOtester
                </a>
              </div>
            </div>
          </Card>
        ) : null}

        {/* Valid Proof Certificate */}
        {!proofQuery.isLoading && data && bandInfo && shieldInfo && appStatus ? (
          <div className="c-stack">
            {/* 1. App Identity Card */}
            <Card>
              <div className="c-stack">
                <div className="c-proof-identity">
                  <div className="c-proof-app-head">
                    <div className="c-monogram" aria-hidden="true">
                      {getAppMonogram(data.app.app_name, data.app.app_package)}
                    </div>
                    <div className="c-proof-app-copy">
                      <div className="c-row">
                        <h1 className="c-page-title">{data.app.app_name}</h1>
                        <StatusBadge label={appStatus.label} tone={appStatus.tone} />
                      </div>
                      <div className="c-mono c-muted c-proof-pkg">{data.app.app_package}</div>
                    </div>
                  </div>

                  <div className="c-row">
                    <StatusBadge label={`${formatPlanName(data.app.plan_tier)} Plan`} tone="neutral" />
                    {data.token_label ? <StatusBadge label={data.token_label} tone="info" /> : null}
                  </div>
                </div>

                <div className="c-proof-meta">
                  {data.app.version_name || data.app.version_code !== null ? (
                    <span className="c-proof-meta-item">
                      <Package size={14} aria-hidden="true" />
                      <span>
                        Current build:{" "}
                        <strong>
                          {data.app.version_name ? `v${data.app.version_name}` : "Build"}
                          {data.app.version_code !== null ? ` · versionCode ${data.app.version_code}` : ""}
                        </strong>
                      </span>
                    </span>
                  ) : null}
                  <span className="c-proof-meta-item">
                    <span>Generated {formatDateTime(data.generated_at)}</span>
                  </span>
                  <span className="c-proof-meta-item">
                    <Eye size={14} aria-hidden="true" />
                    <span>
                      {data.view_count} {data.view_count === 1 ? "view" : "views"}
                    </span>
                  </span>
                  {data.expires_at ? (
                    <span className="c-proof-meta-item">
                      <span>Expires {formatDate(data.expires_at)}</span>
                    </span>
                  ) : null}
                </div>
              </div>
            </Card>

            {/* 2. Play Readiness Score, Streak Shield & 6 Review Signals */}
            <Card className="c-readiness-card">
              <div className="c-stack">
                <div className="c-readiness-head">
                  <div className="c-readiness-score-wrap">
                    <div
                      className="c-readiness-score-badge"
                      data-band={data.readiness.band}
                      role="img"
                      aria-label={`Google Play Readiness Score: ${clampedScore} out of 100`}
                    >
                      <span className="c-readiness-score-num">{clampedScore}</span>
                      <span className="c-readiness-score-den">/100</span>
                    </div>

                    <div className="c-readiness-title-block">
                      <div className="c-row">
                        <h2 className="c-section-title">Google Play Readiness Score</h2>
                        <StatusBadge label={bandInfo.label} tone={bandInfo.tone} />
                      </div>
                      <p className="c-muted">
                        Evidence-based preparation summary across {data.readiness.signals.length} closed testing review
                        signals. Final Production Access decisions are made solely by Google Play.
                      </p>
                    </div>
                  </div>
                </div>

                <ProgressBar
                  value={clampedScore}
                  max={100}
                  label={`Google Play Readiness progress: ${clampedScore} out of 100`}
                />

                {/* 14-Day Streak Shield */}
                <div
                  className="c-shield-bar"
                  data-status={data.readiness.streak_shield.status}
                  role="region"
                  aria-label="14-Day Streak Shield status"
                >
                  <div className="c-shield-title-group">
                    {data.readiness.streak_shield.status === "protected" ? (
                      <ShieldCheck size={17} className="c-shield-icon" aria-hidden="true" />
                    ) : data.readiness.streak_shield.status === "standby_ready" ? (
                      <Shield size={17} className="c-shield-icon" aria-hidden="true" />
                    ) : (
                      <ShieldAlert size={17} className="c-shield-icon" aria-hidden="true" />
                    )}
                    <span>{shieldInfo.title}</span>
                  </div>

                  <div className="c-shield-metrics">
                    <span>
                      <strong>{data.readiness.streak_shield.active_testers}</strong> active human{" "}
                      {data.readiness.streak_shield.active_testers === 1 ? "tester" : "testers"} (
                      {data.readiness.streak_shield.floor_testers}-tester floor
                      {data.readiness.streak_shield.buffer_above_floor > 0
                        ? `, +${data.readiness.streak_shield.buffer_above_floor} buffer`
                        : ""}
                      )
                    </span>
                    <span>
                      <strong>{data.readiness.streak_shield.standby_pool_available}</strong> standby ready
                    </span>
                    {data.readiness.streak_shield.auto_replaced_count > 0 ? (
                      <span className="c-shield-pill">
                        Auto-replaced {data.readiness.streak_shield.auto_replaced_count} dropped{" "}
                        {data.readiness.streak_shield.auto_replaced_count === 1 ? "tester" : "testers"}
                      </span>
                    ) : null}
                  </div>
                </div>

                {/* 6 Review Signals Grid */}
                <ul className="c-signal-grid" aria-label="Google Play readiness signals">
                  {data.readiness.signals.map((sig) => {
                    const srStatus = getSignalStatusText(sig.status);
                    return (
                      <li key={sig.key} className="c-signal-item" data-status={sig.status}>
                        <div className="c-signal-top">
                          <span className="c-signal-label-wrap">
                            {sig.status === "pass" ? (
                              <CheckCircle2 size={15} className="c-signal-icon" aria-hidden="true" />
                            ) : sig.status === "warning" ? (
                              <AlertTriangle size={15} className="c-signal-icon" aria-hidden="true" />
                            ) : sig.status === "blocker" ? (
                              <ShieldAlert size={15} className="c-signal-icon" aria-hidden="true" />
                            ) : sig.status === "info" ? (
                              <Info size={15} className="c-signal-icon" aria-hidden="true" />
                            ) : (
                              <Circle size={15} className="c-signal-icon" aria-hidden="true" />
                            )}
                            <span className="c-signal-label">
                              {sig.label}
                              <span className="c-sr-only"> ({srStatus})</span>
                            </span>
                          </span>
                          <span className="c-signal-score">
                            {sig.score}/{sig.max_score}
                          </span>
                        </div>
                        <p className="c-signal-detail">{sig.detail}</p>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </Card>

            {/* 3. Honest 2-Column Summary: Human Closed Testing vs Automated Device Stability */}
            <div className="c-grid-2">
              <Card>
                <div className="c-stack">
                  <div className="c-row-between">
                    <div className="c-row">
                      <Users size={17} aria-hidden="true" />
                      <h2 className="c-section-title">Real Human Closed Testing</h2>
                    </div>
                    <StatusBadge label="Human Testers" tone="success" />
                  </div>
                  <p className="c-subtle">
                    Consented human testers participating in Google Play&apos;s closed testing track.
                  </p>
                  <div className="c-proof-stats">
                    <div className="c-proof-stat">
                      <span className="c-stat-label">Opted-In Testers</span>
                      <span className="c-stat-value">
                        {data.human_testing.opted_in_count} / {data.human_testing.target_testers}
                      </span>
                      <span className="c-subtle">{data.human_testing.assigned_count} assigned</span>
                    </div>
                    <div className="c-proof-stat">
                      <span className="c-stat-label">Testing Window</span>
                      <span className="c-stat-value">
                        {data.human_testing.elapsed_days} / {data.human_testing.target_days} days
                      </span>
                      <span className="c-subtle">
                        {data.human_testing.buffer_days > 0
                          ? `Includes +${data.human_testing.buffer_days} safety buffer days`
                          : "14-day closed testing target"}
                      </span>
                    </div>
                    <div className="c-proof-stat">
                      <span className="c-stat-label">Feedback Logged</span>
                      <span className="c-stat-value">{data.feedback_summary.total}</span>
                      <span className="c-subtle">
                        {data.feedback_summary.resolved} resolved · {data.feedback_summary.open} open
                      </span>
                    </div>
                  </div>
                </div>
              </Card>

              <Card>
                <div className="c-stack">
                  <div className="c-row-between">
                    <div className="c-row">
                      <Cpu size={17} aria-hidden="true" />
                      <h2 className="c-section-title">Automated Physical Device Stability</h2>
                    </div>
                    <StatusBadge label="Separate from Human Testers" tone="info" />
                  </div>
                  <p className="c-subtle">
                    Automated real-device QA checks complement — and never count toward — human tester counts.
                  </p>
                  <div className="c-proof-stats">
                    <div className="c-proof-stat">
                      <span className="c-stat-label">Verified Runs</span>
                      <span className="c-stat-value">{data.qa_summary.verified_runs}</span>
                      <span className="c-subtle">
                        {data.qa_summary.passed_runs} passed · {data.qa_summary.failed_runs} failed
                      </span>
                    </div>
                    <div className="c-proof-stat">
                      <span className="c-stat-label">Crashes / ANRs</span>
                      <span className="c-stat-value">
                        {data.qa_summary.crashes_detected} / {data.qa_summary.anrs_detected}
                      </span>
                      <span className="c-subtle">Observed crashes &amp; ANRs</span>
                    </div>
                    <div className="c-proof-stat">
                      <span className="c-stat-label">Avg RAM / Jank</span>
                      <span className="c-stat-value">
                        {data.qa_summary.avg_ram_pss_mb !== null ? `${data.qa_summary.avg_ram_pss_mb} MB` : "—"}
                      </span>
                      <span className="c-subtle">
                        Jank: {data.qa_summary.avg_jank_pct !== null ? `${data.qa_summary.avg_jank_pct}%` : "Not measured"}
                      </span>
                    </div>
                  </div>
                </div>
              </Card>
            </div>

            {/* 4. Release Iteration Timeline */}
            <Card>
              <div className="c-stack-sm">
                <div className="c-row-between">
                  <div>
                    <h2 className="c-section-title">Release Iteration Timeline</h2>
                    <p className="c-subtle">
                      {data.readiness.iteration_coach.releases_count}{" "}
                      {data.readiness.iteration_coach.releases_count === 1 ? "build" : "builds"} recorded during closed
                      testing.
                    </p>
                  </div>
                  <StatusBadge
                    label={`${data.releases.length} ${data.releases.length === 1 ? "release" : "releases"}`}
                    tone="neutral"
                  />
                </div>

                {data.releases.length === 0 ? (
                  <p className="c-muted">No versioned release builds recorded yet.</p>
                ) : (
                  <ol className="c-proof-releases" aria-label="Release iteration timeline">
                    {data.releases.map((rel, idx) => (
                      <li key={`${rel.version_code}-${rel.created_at}-${idx}`} className="c-proof-release-row">
                        <span className="c-mono">
                          <strong>v{rel.version_name}</strong> · versionCode {rel.version_code}
                        </span>
                        <span className="c-subtle">{formatDate(rel.created_at)}</span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </Card>

            {/* 5. Verified Device Screenshots Gallery */}
            {safeScreenshots.length > 0 ? (
              <Card>
                <div className="c-stack-sm">
                  <div className="c-row-between">
                    <div className="c-row">
                      <ImageIcon size={16} aria-hidden="true" />
                      <h2 className="c-section-title">Verified Device Screenshots</h2>
                    </div>
                    <span className="c-subtle">
                      {safeScreenshots.length} {safeScreenshots.length === 1 ? "capture" : "captures"}
                    </span>
                  </div>
                  <div className="c-gallery">
                    {safeScreenshots.map((shot) => {
                      const title = shot.case_id ? `Capture ${shot.case_id}` : "Verified device screenshot";
                      return (
                        <button
                          key={shot.id}
                          type="button"
                          className="c-shot-card"
                          onClick={() => setActiveShot(shot)}
                          aria-label={`Inspect screenshot: ${title}`}
                        >
                          <img
                            src={shot.raw_url}
                            alt={`${data.app.app_name} — ${title}`}
                            className="c-shot-thumb"
                            loading="lazy"
                          />
                          <div className="c-shot-caption">
                            <div>{title}</div>
                            <div className="c-subtle">{formatDateTime(shot.created_at)}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </Card>
            ) : null}
          </div>
        ) : null}
      </main>

      {/* Truthfulness Disclaimer Footer */}
      <footer className="c-proof-footer">
        <div className="c-proof-footer-inner">
          <p className="c-subtle">
            PII redacted · Automated checks do not count as human testers · Final Production Access decision rests
            solely with Google Play
          </p>
        </div>
      </footer>

      {/* Screenshot Lightbox Modal */}
      <Modal
        open={Boolean(activeShot)}
        onClose={() => setActiveShot(null)}
        title={activeShot?.case_id ? `Device Screenshot — ${activeShot.case_id}` : "Device Screenshot"}
        wide
      >
        {activeShot ? (
          <div className="c-stack-sm">
            <img
              src={activeShot.raw_url}
              alt={`${data?.app.app_name || "Android app"} full-size screenshot`}
              className="c-lightbox-img"
            />
            <div className="c-row-between">
              <span className="c-subtle">Captured {formatDateTime(activeShot.created_at)}</span>
              <Button size="sm" variant="secondary" onClick={() => setActiveShot(null)}>
                Close
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
};

export default PublicProofPage;
