import React, { useMemo, useState } from "react";
import { Camera, Download, Maximize2, ShieldCheck } from "lucide-react";
import { Button, Card, Modal, StatusChip } from "../../components";
import type { CampaignArtifactItem } from "../../api/types";
import { formatTimestampUtc } from "../../design/tokens";
import { useCampaignArtifacts } from "./hooks";

interface VisualEvidenceGalleryProps {
  campaignId: string | undefined;
}

export const VisualEvidenceGallery: React.FC<VisualEvidenceGalleryProps> = ({ campaignId }) => {
  const artifactsQuery = useCampaignArtifacts(campaignId, "screenshot");
  const [identityFilter, setIdentityFilter] = useState<string>("all");
  const [zoomed, setZoomed] = useState<CampaignArtifactItem | null>(null);

  const screenshots = useMemo(() => {
    const items = artifactsQuery.data?.artifacts ?? [];
    return items.filter(
      (item) => item.kind === "screenshot" && item.artifact_status === "present" && Boolean(item.raw_url)
    );
  }, [artifactsQuery.data?.artifacts]);

  const identities = useMemo(() => {
    const set = new Set<string>();
    for (const s of screenshots) {
      if (s.opaque_id) set.add(s.opaque_id);
    }
    return Array.from(set).sort();
  }, [screenshots]);

  const filtered = useMemo(() => {
    if (identityFilter === "all") return screenshots;
    return screenshots.filter((s) => (s.opaque_id || "unassigned") === identityFilter);
  }, [screenshots, identityFilter]);

  return (
    <Card
      title="Physical P780 Visual Screenshot Gallery"
      subtitle="Real PNG screenshots captured via ADB screencap on physical TINNO P780 hardware and stored in R2 (sensitive/account screens excluded per C-022; separate from human testers)."
    >
      <div className="gt-stack-md">
        <div className="gt-row-between">
          <div className="gt-row">
            <StatusChip status="verified" label={`${screenshots.length} captured PNG${screenshots.length === 1 ? "" : "s"}`} />
            <span className="gt-small gt-muted">
              <ShieldCheck size={14} aria-hidden="true" style={{ verticalAlign: "text-bottom", marginRight: 4 }} />
              Automated hardware QA evidence only (counts_toward_human_testers = false)
            </span>
          </div>

          {identities.length > 1 ? (
            <div>
              <label htmlFor="p780-shot-identity-filter" className="gt-small gt-label-block">
                Filter by test identity
              </label>
              <select
                id="p780-shot-identity-filter"
                className="gt-select"
                value={identityFilter}
                onChange={(e) => setIdentityFilter(e.target.value)}
              >
                <option value="all">All identities ({identities.length})</option>
                {identities.map((oid) => (
                  <option key={oid} value={oid}>
                    {oid}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>

        {artifactsQuery.isLoading ? (
          <p className="gt-small gt-muted gt-m-0">Loading verified P780 visual screenshots…</p>
        ) : filtered.length === 0 ? (
          <div className="gt-stack-xs" style={{ padding: "12px 0" }}>
            <p className="gt-small gt-muted gt-m-0">
              <Camera size={14} aria-hidden="true" style={{ verticalAlign: "text-bottom", marginRight: 6 }} />
              No P780 PNG screenshots recorded yet. When an automated hardware QA run executes on TINNO P780, launch, journey, and failure screenshots appear here automatically.
            </p>
          </div>
        ) : (
          <div className="gt-screenshot-grid" role="list" aria-label="Physical P780 captured screenshots">
            {filtered.map((shot) => {
              const label = `${shot.opaque_id || "device"} · ${shot.case_id || "capture"}`;
              return (
                <article key={shot.id} role="listitem" className="gt-screenshot-card">
                  <button
                    type="button"
                    className="gt-screenshot-thumb-btn"
                    onClick={() => setZoomed(shot)}
                    aria-label={`Inspect P780 screenshot ${label}`}
                  >
                    <img
                      src={shot.raw_url || ""}
                      alt={`TINNO P780 screenshot for ${label}`}
                      loading="lazy"
                      className="gt-screenshot-thumb"
                    />
                  </button>
                  <div className="gt-screenshot-meta">
                    <div className="gt-row-between">
                      <strong className="gt-small gt-mono">{shot.opaque_id || "default"}</strong>
                      <StatusChip
                        status={shot.case_id?.includes("failure") ? "failed" : "passed"}
                        label={shot.case_id || "screenshot"}
                      />
                    </div>
                    <div className="gt-small gt-muted">{formatTimestampUtc(shot.created_at)}</div>
                    <div className="gt-small gt-mono gt-muted" title={shot.sha256}>
                      SHA-256: {shot.sha256.slice(0, 12)}… · {Math.max(1, Math.round(shot.byte_size / 1024))} KB
                    </div>
                    <div className="gt-row" style={{ marginTop: 6 }}>
                      <Button variant="ghost" size="sm" onClick={() => setZoomed(shot)}>
                        <Maximize2 size={13} aria-hidden="true" />
                        <span>Zoom</span>
                      </Button>
                      {shot.download_url ? (
                        <a
                          href={shot.download_url}
                          download={`${shot.opaque_id || "p780"}-${shot.case_id || shot.id}.png`}
                          className="gt-small"
                        >
                          <Download size={13} aria-hidden="true" style={{ verticalAlign: "text-bottom", marginRight: 4 }} />
                          PNG
                        </a>
                      ) : null}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {zoomed ? (
        <Modal
          open={Boolean(zoomed)}
          onClose={() => setZoomed(null)}
          title={`P780 Screenshot — ${zoomed.opaque_id || "device"} / ${zoomed.case_id || zoomed.id}`}
        >
          <div className="gt-stack-md">
            <img
              src={zoomed.raw_url || ""}
              alt={`Full size TINNO P780 screenshot for ${zoomed.opaque_id || "device"} ${zoomed.case_id || ""}`}
              style={{ maxWidth: "100%", maxHeight: "70vh", borderRadius: 8, objectFit: "contain" }}
            />
            <dl className="gt-meta-list">
              <div>
                <dt>Identity</dt>
                <dd className="gt-mono">{zoomed.opaque_id || "—"}</dd>
              </div>
              <div>
                <dt>Case / Stage</dt>
                <dd className="gt-mono">{zoomed.case_id || "—"}</dd>
              </div>
              <div>
                <dt>SHA-256</dt>
                <dd className="gt-mono">{zoomed.sha256}</dd>
              </div>
              <div>
                <dt>Captured (UTC)</dt>
                <dd>{formatTimestampUtc(zoomed.created_at)}</dd>
              </div>
            </dl>
          </div>
        </Modal>
      ) : null}
    </Card>
  );
};
