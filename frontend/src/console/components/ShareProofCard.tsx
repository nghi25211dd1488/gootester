import React, { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, Eye, Link2, RefreshCw, Share2, Trash2 } from "lucide-react";
import { consoleApi } from "../lib/api";
import { formatDate, resolveShareUrl } from "../lib/format";
import { ConsoleApiError } from "../lib/types";
import { Alert, Button, Card, CopyBox, StatusBadge, useToast } from "./Primitives";

export interface ShareProofCardProps {
  campaignId: string;
}

export const ShareProofCard: React.FC<ShareProofCardProps> = ({ campaignId }) => {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const [includeScreenshots, setIncludeScreenshots] = useState(true);
  const [busyAction, setBusyAction] = useState<"create" | "regenerate" | "revoke" | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const shareQuery = useQuery({
    queryKey: ["console", "share-links", campaignId],
    queryFn: ({ signal }) => consoleApi.getCampaignShareLinks(campaignId, signal),
    enabled: Boolean(campaignId)
  });

  const activeLink = shareQuery.data?.active_link ?? null;

  useEffect(() => {
    if (activeLink) {
      setIncludeScreenshots(Boolean(activeLink.include_screenshots));
    }
  }, [activeLink?.id, activeLink?.include_screenshots]);

  if (shareQuery.isLoading || shareQuery.isError || !shareQuery.data) {
    return null;
  }

  const fullShareUrl = activeLink ? resolveShareUrl(activeLink.share_url || `/proof/${activeLink.public_slug}`) : "";

  const handleGenerate = async (regenerate: boolean) => {
    setBusyAction(regenerate ? "regenerate" : "create");
    setErrMsg(null);
    try {
      await consoleApi.createCampaignShareLink(campaignId, {
        include_screenshots: includeScreenshots,
        regenerate
      });
      await queryClient.invalidateQueries({ queryKey: ["console", "share-links", campaignId] });
      pushToast({
        title: regenerate ? "Shareable proof link regenerated" : "Shareable proof link ready",
        description: regenerate
          ? "The previous link has been disabled and replaced."
          : "Anyone with this link can view your read-only closed testing proof.",
        tone: "success"
      });
    } catch (err) {
      setErrMsg(
        err instanceof ConsoleApiError ? err.message : "Could not generate a shareable proof link right now."
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleRevoke = async () => {
    if (!activeLink) return;
    setBusyAction("revoke");
    setErrMsg(null);
    try {
      await consoleApi.revokeCampaignShareLink(campaignId, activeLink.id);
      await queryClient.invalidateQueries({ queryKey: ["console", "share-links", campaignId] });
      pushToast({
        title: "Shareable proof link revoked",
        description: "The public URL is now permanently disabled.",
        tone: "success"
      });
    } catch (err) {
      setErrMsg(err instanceof ConsoleApiError ? err.message : "Could not revoke this share link right now.");
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <Card tight className="c-print-hide c-share-card">
      <div className="c-stack-sm">
        <div className="c-row-between">
          <div className="c-stack-xs">
            <div className="c-row">
              <Share2 size={16} aria-hidden="true" />
              <h2 className="c-section-title">Shareable Read-Only Proof Link</h2>
              <StatusBadge
                label={activeLink ? "Active link" : "Not shared"}
                tone={activeLink ? "success" : "neutral"}
              />
            </div>
            <p className="c-subtle">
              Share a verified, PII-redacted closed testing proof certificate with clients, co-founders, or partners —
              no login required.
            </p>
          </div>
        </div>

        <label className="c-checkbox-row">
          <input
            type="checkbox"
            checked={includeScreenshots}
            disabled={busyAction !== null}
            onChange={(e) => setIncludeScreenshots(e.target.checked)}
          />
          <span>
            Include verified device screenshots
            {activeLink && includeScreenshots !== activeLink.include_screenshots ? (
              <span className="c-subtle"> (click Regenerate to apply)</span>
            ) : null}
          </span>
        </label>

        {errMsg ? <Alert tone="danger">{errMsg}</Alert> : null}

        {!activeLink ? (
          <div>
            <Button
              variant="primary"
              size="sm"
              loading={busyAction === "create"}
              disabled={busyAction !== null}
              onClick={() => void handleGenerate(false)}
            >
              <Link2 size={14} aria-hidden="true" />
              Generate Shareable Proof Link
            </Button>
          </div>
        ) : (
          <div className="c-stack-sm">
            <CopyBox value={fullShareUrl} label="Shareable proof link" />

            <div className="c-share-meta">
              <span className="c-share-meta-item">
                <Eye size={14} aria-hidden="true" />
                <span>
                  <strong>{activeLink.view_count}</strong> {activeLink.view_count === 1 ? "view" : "views"}
                </span>
              </span>
              <span className="c-subtle">
                {activeLink.include_screenshots ? "Screenshots included" : "Screenshots hidden"}
              </span>
              <span className="c-subtle">Created {formatDate(activeLink.created_at)}</span>
              {activeLink.expires_at ? (
                <span className="c-subtle">Expires {formatDate(activeLink.expires_at)}</span>
              ) : null}
            </div>

            <div className="c-share-actions">
              <a
                href={fullShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="c-btn c-btn-secondary c-btn-sm"
              >
                <ExternalLink size={14} aria-hidden="true" />
                Open Proof Page
              </a>
              <Button
                size="sm"
                variant="secondary"
                loading={busyAction === "regenerate"}
                disabled={busyAction !== null}
                onClick={() => void handleGenerate(true)}
              >
                <RefreshCw size={14} aria-hidden="true" />
                Regenerate
              </Button>
              <Button
                size="sm"
                variant="danger"
                loading={busyAction === "revoke"}
                disabled={busyAction !== null}
                onClick={() => void handleRevoke()}
              >
                <Trash2 size={14} aria-hidden="true" />
                Revoke
              </Button>
            </div>
          </div>
        )}
      </div>
    </Card>
  );
};
