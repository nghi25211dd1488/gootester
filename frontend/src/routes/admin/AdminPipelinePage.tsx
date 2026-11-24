import React, { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Columns3, List, RefreshCw } from "lucide-react";
import {
  AdminShell,
  AlertBanner,
  Button,
  Card,
  DataTable,
  StatusChip
} from "../../components";
import { apiClient } from "../../api/client";
import type { CampaignSummary } from "../../api/types";
import { formatTimestampUtc } from "../../design/tokens";
import { useAuth } from "../../hooks/useAuth";
import {
  OpsErrorState,
  OpsLoadingState,
  PIPELINE_STAGES,
  formatStatusLabel,
  getOpsStatusTone
} from "../../features/ops";

const PAGE_SIZE = 24;

const KANBAN_LANES = [
  {
    id: "setup_group",
    title: "Payment & Setup",
    stages: ["draft", "awaiting_payment", "setup_incomplete"],
    laneClass: ""
  },
  {
    id: "testing_group",
    title: "Recruiting & Active Testing",
    stages: ["recruiting", "active_testing"],
    laneClass: "ops-kanban-lane-testing"
  },
  {
    id: "review_group",
    title: "Ready / Completed",
    stages: ["ready_for_play_apply", "completed"],
    laneClass: "ops-kanban-lane-review"
  },
  {
    id: "risk_group",
    title: "Review Hold / Paused",
    stages: ["review_hold", "paused"],
    laneClass: "ops-kanban-lane-risk"
  }
] as const;

export const AdminPipelinePage: React.FC = () => {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const stageFilter = searchParams.get("stage") ?? "all";
  const searchQuery = searchParams.get("q") ?? "";
  const viewMode = searchParams.get("view") === "table" ? "table" : "kanban";
  const offset = Math.max(0, Number.parseInt(searchParams.get("offset") ?? "0", 10) || 0);

  const [searchInput, setSearchInput] = useState(searchQuery);
  const [sortKey, setSortKey] = useState<string>("updated_at");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const pipelineQuery = useQuery({
    queryKey: ["admin", user?.id, "pipeline", stageFilter, searchQuery, PAGE_SIZE, offset],
    queryFn: ({ signal }) =>
      apiClient.getAdminPipeline(
        {
          stage: stageFilter !== "all" ? stageFilter : undefined,
          q: searchQuery || undefined,
          limit: PAGE_SIZE,
          offset
        },
        signal
      ),
    enabled: Boolean(user?.id),
    retry: 1
  });

  const updateParams = (updates: Record<string, string>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(updates)) {
      if (value && value !== "all") next.set(key, value);
      else next.delete(key);
    }
    setSearchParams(next);
  };

  const sortedRows = useMemo(() => {
    const items = pipelineQuery.data?.page.items ?? [];
    const copy = [...items];
    copy.sort((a, b) => {
      const aVal = String((a as unknown as Record<string, unknown>)[sortKey] ?? "");
      const bVal = String((b as unknown as Record<string, unknown>)[sortKey] ?? "");
      const cmp = aVal.localeCompare(bVal);
      return sortDir === "asc" ? cmp : -cmp;
    });
    return copy;
  }, [pipelineQuery.data?.page.items, sortKey, sortDir]);

  if (!user?.id || pipelineQuery.isLoading) {
    return (
      <AdminShell title="Campaign Pipeline" subtitle="Loading fulfillment pipeline...">
        <OpsLoadingState cards={4} lines={6} />
      </AdminShell>
    );
  }

  if (pipelineQuery.isError || !pipelineQuery.data) {
    return (
      <AdminShell title="Campaign Pipeline">
        <OpsErrorState error={pipelineQuery.error} onRetry={() => void pipelineQuery.refetch()} />
      </AdminShell>
    );
  }

  const { stage_counts: stageCounts, page, as_of: asOf } = pipelineQuery.data;
  const totalAll = Object.values(stageCounts).reduce((sum, n) => sum + Number(n || 0), 0);

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  };

  return (
    <AdminShell
      title="Campaign Pipeline"
      subtitle={`Server-derived fulfillment stages · Updated ${formatTimestampUtc(asOf)}`}
      actions={
        <div className="ops-toolbar-group">
          <Button
            variant={viewMode === "kanban" ? "primary" : "secondary"}
            size="sm"
            aria-pressed={viewMode === "kanban"}
            onClick={() => updateParams({ view: "kanban" })}
          >
            <Columns3 size={15} aria-hidden="true" />
            Stage Board
          </Button>
          <Button
            variant={viewMode === "table" ? "primary" : "secondary"}
            size="sm"
            aria-pressed={viewMode === "table"}
            onClick={() => updateParams({ view: "table" })}
          >
            <List size={15} aria-hidden="true" />
            Table View
          </Button>
          <Button variant="secondary" size="sm" onClick={() => void pipelineQuery.refetch()}>
            <RefreshCw size={15} aria-hidden="true" />
            Refresh
          </Button>
        </div>
      }
    >
      <div className="ops-page">
        <AlertBanner
          tone="info"
          message="Campaign stages are computed strictly on the server from payment entitlements, setup reviews, and observed evidence. Arbitrary drag-to-verified is disabled; open any campaign to run authorized, audited actions."
        />

        {/* Stage filter pills matching Panel A02 */}
        <div className="ops-toolbar">
          <div className="ops-filter-pills" role="group" aria-label="Filter campaigns by stage">
            {PIPELINE_STAGES.map((st) => {
              const count = st.id === "all" ? totalAll : Number(stageCounts[st.id] ?? 0);
              const active = stageFilter === st.id;
              return (
                <button
                  key={st.id}
                  type="button"
                  className={`ops-pill-btn${active ? " ops-pill-active" : ""}`}
                  aria-pressed={active}
                  onClick={() => updateParams({ stage: st.id, offset: "0" })}
                >
                  <span>{st.label}</span>
                  <span className="ops-pill-count">{count}</span>
                </button>
              );
            })}
          </div>

          <form
            className="ops-toolbar-group"
            onSubmit={(e) => {
              e.preventDefault();
              updateParams({ q: searchInput.trim(), offset: "0" });
            }}
          >
            <label htmlFor="pipeline-search-input" className="gt-sr-only">
              Search campaigns by app name, package ID, or campaign ID
            </label>
            <input
              id="pipeline-search-input"
              type="search"
              className="ops-input"
              placeholder="Search app, package ID, or ID..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
            <Button variant="secondary" size="sm" type="submit">
              Search
            </Button>
          </form>
        </div>

        <div className="gt-row-between gt-small gt-muted">
          <span>
            Showing {sortedRows.length} of {page.total ?? sortedRows.length} matching campaigns (page offset {offset},
            limit {PAGE_SIZE})
          </span>
          <div className="ops-toolbar-group">
            <Button
              variant="secondary"
              size="sm"
              disabled={offset === 0}
              onClick={() => updateParams({ offset: String(Math.max(0, offset - PAGE_SIZE)) })}
            >
              Previous
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={!page.next_cursor}
              onClick={() => updateParams({ offset: String(offset + PAGE_SIZE) })}
            >
              Next
            </Button>
          </div>
        </div>

        {viewMode === "kanban" ? (
          <div className="ops-kanban-grid" role="region" aria-label="Campaign fulfillment lanes">
            {KANBAN_LANES.map((lane) => {
              const laneItems = sortedRows.filter((c) => (lane.stages as readonly string[]).includes(c.service_state));
              const serverLaneCount = lane.stages.reduce((acc, st) => acc + Number(stageCounts[st] ?? 0), 0);
              return (
                <section key={lane.id} className={`ops-kanban-lane ${lane.laneClass}`} aria-label={lane.title}>
                  <div className="ops-kanban-lane-header">
                    <h2 className="ops-kanban-lane-title">{lane.title}</h2>
                    <span className="ops-pill-count">{serverLaneCount}</span>
                  </div>

                  {laneItems.length === 0 ? (
                    <p className="gt-small gt-muted">No campaigns in this lane on the current page.</p>
                  ) : (
                    laneItems.map((camp: CampaignSummary) => (
                      <article key={camp.id} className="ops-kanban-card">
                        <h3 className="ops-kanban-card-title">{camp.app_name}</h3>
                        <span className="gt-mono gt-small gt-muted">{camp.app_package}</span>
                        <div className="gt-small gt-muted">
                          <span className="gt-mono">#{camp.id.slice(0, 12)}</span> · {formatStatusLabel(camp.tier)}
                        </div>
                        <div className="gt-row">
                          <StatusChip
                            status={camp.service_state}
                            label={formatStatusLabel(camp.service_state)}
                            tone={getOpsStatusTone(camp.service_state)}
                          />
                          <StatusChip
                            status={camp.payment_state}
                            label={formatStatusLabel(camp.payment_state)}
                            tone={getOpsStatusTone(camp.payment_state)}
                          />
                        </div>
                        <div className="gt-row-between">
                          <Link
                            to={`/admin/campaigns/${encodeURIComponent(camp.id)}`}
                            className="ops-kanban-card-link"
                          >
                            Open detail
                          </Link>
                          <Link
                            to={`/admin/campaigns/${encodeURIComponent(camp.id)}/setup`}
                            className="ops-kanban-card-link"
                          >
                            Setup
                          </Link>
                        </div>
                      </article>
                    ))
                  )}
                </section>
              );
            })}
          </div>
        ) : (
          <Card padding="sm">
            <DataTable
              caption="Campaign fulfillment pipeline table"
              rows={sortedRows}
              rowKey={(row) => row.id}
              sortKey={sortKey}
              sortDir={sortDir}
              onSort={handleSort}
              emptyTitle="No campaigns match current filter"
              emptyDescription="Reset stage filter or search query to inspect all campaigns."
              pagination={{
                offset,
                limit: PAGE_SIZE,
                total: page.total,
                hasNext: Boolean(page.next_cursor),
                onPrev: () => updateParams({ offset: String(Math.max(0, offset - PAGE_SIZE)) }),
                onNext: () => updateParams({ offset: String(offset + PAGE_SIZE) })
              }}
              columns={[
                {
                  key: "app_name",
                  header: "App & Package",
                  sortable: true,
                  render: (row) => (
                    <div className="gt-stack-xs">
                      <Link to={`/admin/campaigns/${encodeURIComponent(row.id)}`}>
                        <strong>{row.app_name}</strong>
                      </Link>
                      <span className="gt-mono gt-small gt-muted">{row.app_package}</span>
                    </div>
                  )
                },
                {
                  key: "tier",
                  header: "Tier",
                  sortable: true,
                  render: (row) => formatStatusLabel(row.tier)
                },
                {
                  key: "service_state",
                  header: "Service Stage",
                  sortable: true,
                  render: (row) => (
                    <StatusChip
                      status={row.service_state}
                      label={formatStatusLabel(row.service_state)}
                      tone={getOpsStatusTone(row.service_state)}
                    />
                  )
                },
                {
                  key: "payment_state",
                  header: "Payment",
                  render: (row) => (
                    <StatusChip
                      status={row.payment_state}
                      label={formatStatusLabel(row.payment_state)}
                      tone={getOpsStatusTone(row.payment_state)}
                    />
                  )
                },
                {
                  key: "setup_state",
                  header: "Setup",
                  render: (row) => (
                    <StatusChip
                      status={row.setup_state}
                      label={formatStatusLabel(row.setup_state)}
                      tone={getOpsStatusTone(row.setup_state)}
                    />
                  )
                },
                {
                  key: "human_testing_state",
                  header: "Human Testing",
                  render: (row) => (
                    <StatusChip
                      status={row.human_testing_state}
                      label={formatStatusLabel(row.human_testing_state)}
                      tone={getOpsStatusTone(row.human_testing_state)}
                    />
                  )
                },
                {
                  key: "actions",
                  header: "Actions",
                  render: (row) => (
                    <div className="ops-toolbar-group">
                      <Link to={`/admin/campaigns/${encodeURIComponent(row.id)}`} className="ops-inline-link">
                        Detail
                      </Link>
                      <Link to={`/admin/campaigns/${encodeURIComponent(row.id)}/setup`} className="ops-inline-link">
                        Setup
                      </Link>
                      <Link to={`/admin/campaigns/${encodeURIComponent(row.id)}/activity`} className="ops-inline-link">
                        Activity
                      </Link>
                    </div>
                  )
                }
              ]}
            />
          </Card>
        )}
      </div>
    </AdminShell>
  );
};
