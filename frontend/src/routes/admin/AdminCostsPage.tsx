import React, { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Plus, RefreshCw } from "lucide-react";
import {
  AdminShell,
  AlertBanner,
  Button,
  Card,
  DataTable,
  FormField,
  StatCard,
  StatusChip
} from "../../components";
import { apiClient } from "../../api/client";
import type { CostRecord } from "../../api/types";
import { formatMoneyMinor, formatTimestampUtc } from "../../design/tokens";
import { useAuth } from "../../hooks/useAuth";
import {
  OpsDonutChart,
  OpsErrorState,
  OpsLoadingState,
  OpsStepUpBar,
  StepUpActionModal,
  downloadRedactedCsv,
  formatStatusLabel
} from "../../features/ops";

const CATEGORY_META: Record<
  CostRecord["category"],
  {
    label: string;
    swatchClass: "ops-swatch-success" | "ops-swatch-lime" | "ops-swatch-warning" | "ops-swatch-danger" | "ops-swatch-info" | "ops-swatch-muted";
    strokeColor: string;
  }
> = {
  tester_incentives: { label: "Tester incentives", swatchClass: "ops-swatch-success", strokeColor: "#237A2A" },
  device_hardware: { label: "Devices & hardware", swatchClass: "ops-swatch-lime", strokeColor: "#ACE82E" },
  cloud_infra: { label: "Infrastructure (cloud)", swatchClass: "ops-swatch-info", strokeColor: "#2456B5" },
  payment_fees: { label: "Payment fees", swatchClass: "ops-swatch-warning", strokeColor: "#8A5700" },
  tooling: { label: "Tooling & licenses", swatchClass: "ops-swatch-danger", strokeColor: "#B42318" },
  other: { label: "Other operating costs", swatchClass: "ops-swatch-muted", strokeColor: "#525D54" }
};

export const AdminCostsPage: React.FC = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [category, setCategory] = useState<CostRecord["category"]>("tester_incentives");
  const [description, setDescription] = useState("");
  const [amountMajor, setAmountMajor] = useState("");
  const [currency, setCurrency] = useState("USD");
  const [incurredDate, setIncurredDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [banner, setBanner] = useState<{ tone: "success" | "warning" | "error"; message: string } | null>(null);

  const costsQuery = useQuery({
    queryKey: ["admin", user?.id, "costs"],
    queryFn: ({ signal }) => apiClient.getAdminCosts(signal),
    enabled: Boolean(user?.id),
    retry: 1
  });

  const items = costsQuery.data?.items ?? [];
  const totalsByCurrency = costsQuery.data?.totals_by_currency ?? [];

  // Only plot category donut when records share a single currency (never sum across currencies!)
  const singleCurrency = totalsByCurrency.length === 1 ? totalsByCurrency[0] : null;
  const donutSlices = useMemo(() => {
    if (!singleCurrency) return [];
    const byCat = new Map<CostRecord["category"], number>();
    for (const item of items) {
      if (item.currency.toUpperCase() !== singleCurrency.currency.toUpperCase()) continue;
      byCat.set(item.category, (byCat.get(item.category) ?? 0) + item.amount_minor);
    }
    return (Object.keys(CATEGORY_META) as CostRecord["category"][])
      .map((cat) => {
        const val = byCat.get(cat) ?? 0;
        const meta = CATEGORY_META[cat];
        return {
          id: cat,
          label: meta.label,
          value: val,
          swatchClass: meta.swatchClass,
          strokeColor: meta.strokeColor,
          formattedValue: formatMoneyMinor(val, singleCurrency.currency)
        };
      })
      .filter((s) => s.value > 0);
  }, [items, singleCurrency]);

  if (!user?.id || costsQuery.isLoading) {
    return (
      <AdminShell title="Operating Costs & Unit Economics" subtitle="Loading recorded operating expenses...">
        <OpsLoadingState cards={3} lines={5} />
      </AdminShell>
    );
  }

  if (costsQuery.isError || !costsQuery.data) {
    return (
      <AdminShell title="Operating Costs & Unit Economics">
        <OpsErrorState error={costsQuery.error} onRetry={() => void costsQuery.refetch()} />
      </AdminShell>
    );
  }

  const data = costsQuery.data;

  const handleExportCsv = () => {
    downloadRedactedCsv(
      `gootester-operating-costs-${new Date().toISOString().slice(0, 10)}.csv`,
      ["Date", "Category", "Description", "Amount Minor", "Currency", "Source", "Created UTC"],
      items.map((i) => [
        i.incurred_date,
        i.category,
        i.description,
        i.amount_minor,
        i.currency,
        i.source,
        i.created_at
      ])
    );
  };

  return (
    <AdminShell
      title="Unit Economics & Operating Costs"
      subtitle={`Authorized recorded expense ledger · Updated ${formatTimestampUtc(data.as_of)}`}
      actions={
        <div className="ops-toolbar-group">
          <Button variant="primary" size="sm" onClick={() => setAddModalOpen(true)}>
            <Plus size={15} aria-hidden="true" />
            Record Expense
          </Button>
          <Button variant="secondary" size="sm" disabled={items.length === 0} onClick={handleExportCsv}>
            <Download size={15} aria-hidden="true" />
            Export Redacted CSV
          </Button>
          <Button variant="secondary" size="sm" onClick={() => void costsQuery.refetch()}>
            <RefreshCw size={15} aria-hidden="true" />
            Refresh
          </Button>
        </div>
      }
    >
      <div className="ops-page">
        <OpsStepUpBar />

        <AlertBanner
          tone={data.external_billing_feed_configured ? "info" : "warning"}
          title={
            data.external_billing_feed_configured
              ? "External accounting feed connected"
              : "Feature-gated external billing feed not configured"
          }
          message={
            data.note ||
            "External cloud/accounting billing feeds are not configured. Totals reflect only explicitly recorded authorized expense entries below. Zero cost estimates or gross margins are invented."
          }
        />

        {banner ? (
          <AlertBanner tone={banner.tone} message={banner.message} onDismiss={() => setBanner(null)} />
        ) : null}

        {/* Currency-Separated Totals (never summed across currencies) */}
        <div className="gt-grid-3">
          {totalsByCurrency.length === 0 ? (
            <StatCard
              label="Total Recorded Operating Cost"
              value={null}
              hint="No authorized expenses recorded yet."
            />
          ) : (
            totalsByCurrency.map((row) => (
              <StatCard
                key={row.currency}
                label={`Recorded Operating Cost (${row.currency.toUpperCase()})`}
                value={formatMoneyMinor(row.amount_minor, row.currency)}
                hint="Sum of recorded entries in this currency only"
              />
            ))
          )}
          <StatCard label="Recorded Entries" value={items.length} />
          <StatCard
            label="External Billing Feed"
            value={data.external_billing_feed_configured ? "Configured" : "Not configured"}
            tone={data.external_billing_feed_configured ? "success" : "warning"}
          />
        </div>

        {/* Category Donut Chart matching Panel A11 — only shown when valid single-currency data exists */}
        <Card
          title="Cost Breakdown by Category"
          subtitle={
            totalsByCurrency.length > 1
              ? "Multiple currencies present — cross-currency charting is disabled to avoid misleading sums. Inspect the table below by currency."
              : "Breakdown computed strictly from recorded authorized expenses (with accessible tabular equivalent)"
          }
        >
          {totalsByCurrency.length > 1 ? (
            <AlertBanner
              tone="info"
              message="Multi-currency ledger detected. Cross-currency totals are intentionally not combined into a single chart."
            />
          ) : (
            <OpsDonutChart
              title="Operating Cost Breakdown"
              centerValue={
                singleCurrency ? formatMoneyMinor(singleCurrency.amount_minor, singleCurrency.currency) : "—"
              }
              centerLabel="Recorded Total"
              slices={donutSlices}
              emptyTitle="No recorded operating costs"
              emptyDescription="Record authorized tester incentive, hardware, infrastructure, or payment fee entries to populate this chart."
            />
          )}
        </Card>

        <Card title="Authorized Expense Ledger" subtitle="Immutable audit-tracked operating expenses">
          <DataTable
            caption="Recorded operating expenses"
            rows={items}
            rowKey={(r) => r.id}
            emptyTitle="No operating costs recorded"
            emptyDescription="Use 'Record Expense' to add owner-authorized expense entries."
            columns={[
              { key: "date", header: "Incurred Date", render: (r) => <span className="gt-mono">{r.incurred_date}</span> },
              {
                key: "cat",
                header: "Category",
                render: (r) => CATEGORY_META[r.category]?.label || formatStatusLabel(r.category)
              },
              { key: "desc", header: "Description", render: (r) => <span>{r.description}</span> },
              {
                key: "amount",
                header: "Amount",
                align: "right",
                render: (r) => <span className="gt-mono">{formatMoneyMinor(r.amount_minor, r.currency)}</span>
              },
              {
                key: "source",
                header: "Source",
                render: (r) => (
                  <StatusChip status={r.source} label={formatStatusLabel(r.source)} tone="info" />
                )
              },
              { key: "created", header: "Recorded UTC", render: (r) => formatTimestampUtc(r.created_at) }
            ]}
          />
        </Card>

        <StepUpActionModal
          open={addModalOpen}
          title="Record Authorized Operating Expense"
          description="Adds an owner-approved expense entry to the operating cost ledger in integer minor units."
          confirmLabel="Record Expense"
          requireReason={false}
          onClose={() => {
            setAddModalOpen(false);
            setDescription("");
            setAmountMajor("");
          }}
          extraFields={
            <div className="gt-stack-sm">
              <FormField id="cost-category" label="Cost category" required>
                <select
                  id="cost-category"
                  className="ops-select"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as CostRecord["category"])}
                >
                  {(Object.keys(CATEGORY_META) as CostRecord["category"][]).map((k) => (
                    <option key={k} value={k}>
                      {CATEGORY_META[k].label}
                    </option>
                  ))}
                </select>
              </FormField>

              <FormField id="cost-description" label="Expense description" required>
                <input
                  id="cost-description"
                  type="text"
                  className="ops-input"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="e.g. Cloudflare Workers paid plan invoice"
                  required
                />
              </FormField>

              <div className="gt-grid-3">
                <FormField id="cost-amount" label="Amount (e.g. 25.00)" required>
                  <input
                    id="cost-amount"
                    type="number"
                    min="0.01"
                    step="0.01"
                    className="ops-input"
                    value={amountMajor}
                    onChange={(e) => setAmountMajor(e.target.value)}
                    required
                  />
                </FormField>
                <FormField id="cost-currency" label="Currency" required>
                  <select
                    id="cost-currency"
                    className="ops-select"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                  >
                    <option value="USD">USD</option>
                    <option value="EUR">EUR</option>
                    <option value="GBP">GBP</option>
                  </select>
                </FormField>
                <FormField id="cost-date" label="Incurred Date" required>
                  <input
                    id="cost-date"
                    type="date"
                    className="ops-input"
                    value={incurredDate}
                    onChange={(e) => setIncurredDate(e.target.value)}
                    required
                  />
                </FormField>
              </div>
            </div>
          }
          onConfirm={async () => {
            const parsedMajor = Number(amountMajor);
            if (!Number.isFinite(parsedMajor) || parsedMajor <= 0) {
              throw new Error("Enter a positive monetary amount.");
            }
            const amountMinor = Math.round(parsedMajor * 100);
            await apiClient.adminAddCost({
              category,
              description: description.trim(),
              amount_minor: amountMinor,
              currency,
              incurred_date: incurredDate
            });
            setBanner({ tone: "success", message: "Authorized operating cost recorded." });
            void queryClient.invalidateQueries({ queryKey: ["admin", user?.id, "costs"] });
          }}
        />
      </div>
    </AdminShell>
  );
};
