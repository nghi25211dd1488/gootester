import React, { useId } from "react";
import { AlertTriangle, CheckCircle2, Info, ShieldAlert } from "lucide-react";
import type { ApkPlayPolicyAudit, ApkPolicyCheckItem } from "../lib/apkParser";
import type { BadgeTone } from "../lib/format";
import { StatusBadge } from "./Primitives";

export interface ApkPolicyAuditCardProps {
  audit: ApkPlayPolicyAudit;
  targetSdk?: number | null;
  minSdk?: number | null;
  permissionsCount?: number;
  nativeAbis?: string[];
  fileName?: string;
}

function getAuditBadge(status: ApkPlayPolicyAudit["overall_status"]): { label: string; tone: BadgeTone } {
  if (status === "blocker") return { label: "Blockers found", tone: "danger" };
  if (status === "warning") return { label: "Warnings to review", tone: "warning" };
  return { label: "Ready for Play", tone: "success" };
}

function getCheckStatusText(status: ApkPolicyCheckItem["status"]): string {
  switch (status) {
    case "pass":
      return "Pass";
    case "warning":
      return "Warning";
    case "blocker":
      return "Blocker";
    case "info":
    default:
      return "Info";
  }
}

export const ApkPolicyAuditCard: React.FC<ApkPolicyAuditCardProps> = ({
  audit,
  targetSdk = null,
  minSdk = null,
  permissionsCount = 0,
  nativeAbis = [],
  fileName
}) => {
  const titleId = useId();
  const badge = getAuditBadge(audit.overall_status);
  const permLabel = `${permissionsCount} ${permissionsCount === 1 ? "permission" : "permissions"}`;

  return (
    <section className="c-policy-card" data-status={audit.overall_status} aria-labelledby={titleId}>
      <div className="c-stack-sm">
        <div className="c-policy-head">
          <div className="c-row">
            <h3 id={titleId} className="c-section-title">
              Google Play 2026 Pre-Flight Scan
            </h3>
            <StatusBadge label={badge.label} tone={badge.tone} />
          </div>

          <div className="c-policy-meta" role="group" aria-label="APK scan metadata">
            <span className="c-policy-pill">
              {targetSdk !== null ? `API ${targetSdk}` : "Target SDK n/a"}
            </span>
            {minSdk !== null ? <span className="c-policy-pill">Min API {minSdk}</span> : null}
            <span className="c-policy-pill">{permLabel}</span>
            {nativeAbis.length > 0 ? (
              <span className="c-policy-pill">{nativeAbis.join(", ")}</span>
            ) : null}
            <span className="c-policy-pill">100% local scan</span>
          </div>
        </div>

        {fileName ? (
          <p className="c-subtle">
            Scanned <span className="c-mono">{fileName}</span> on-device — no binary uploaded during inspection.
          </p>
        ) : null}

        <ul className="c-policy-list" aria-label="Google Play 2026 policy checks">
          {audit.checks.map((check) => {
            const srStatus = getCheckStatusText(check.status);
            return (
              <li key={check.id} className="c-policy-item" data-status={check.status}>
                {check.status === "pass" ? (
                  <CheckCircle2 size={16} className="c-policy-icon" aria-hidden="true" />
                ) : check.status === "warning" ? (
                  <AlertTriangle size={16} className="c-policy-icon" aria-hidden="true" />
                ) : check.status === "blocker" ? (
                  <ShieldAlert size={16} className="c-policy-icon" aria-hidden="true" />
                ) : (
                  <Info size={16} className="c-policy-icon" aria-hidden="true" />
                )}
                <div className="c-policy-copy">
                  <span className="c-policy-label">
                    {check.label}
                    <span className="c-sr-only"> ({srStatus})</span>
                  </span>
                  <span className="c-policy-detail">{check.detail}</span>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
};
