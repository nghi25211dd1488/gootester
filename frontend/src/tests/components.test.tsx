import React, { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import axe from "axe-core";
import {
  AccessibleBarChart,
  AdminShell,
  AlertBanner,
  AuthShell,
  Badge,
  BrandMark,
  Button,
  Card,
  ConfirmActionDialog,
  CopyBlock,
  CustomerShell,
  DataTable,
  DayCalendar,
  Drawer,
  DualCounterCard,
  EmptyState,
  EvidenceProgress,
  FormField,
  InlineErrorSummary,
  Modal,
  PasswordField,
  PlanCard,
  ProvenanceBadge,
  PublicFooter,
  PublicHeader,
  SafeLink,
  Skeleton,
  StatCard,
  StatusChip,
  StepTracker,
  Tabs,
  TruthfulMetric
} from "../components";
import { BRAND_ASSETS } from "../assets";

function renderWithRouter(ui: React.ReactElement, initialEntries = ["/"]) {
  return render(<MemoryRouter initialEntries={initialEntries}>{ui}</MemoryRouter>);
}

describe("V12-B Brand Assets & BrandMark", () => {
  it("exports first-party brand assets with explicit dimensions and safe local paths", () => {
    const entries = Object.values(BRAND_ASSETS);
    expect(entries.length).toBeGreaterThanOrEqual(20);
    for (const asset of entries) {
      expect(asset.src.startsWith("/assets/brand/")).toBe(true);
      expect(asset.width).toBeGreaterThan(0);
      expect(asset.height).toBeGreaterThan(0);
    }
  });

  it("renders BrandMark in light, dark, and mark-only variants", () => {
    const { rerender } = render(<BrandMark variant="light" size="md" />);
    expect(screen.getByText(/GOOtester/i)).toBeInTheDocument();

    rerender(<BrandMark variant="dark" size="lg" />);
    expect(screen.getByText(/GOOtester/i)).toBeInTheDocument();

    rerender(<BrandMark variant="mark-only" size="sm" />);
    expect(screen.getByText("GOOtester")).toHaveClass("gt-sr-only");
  });
});

describe("Button primitive", () => {
  it("uses native button type=button by default and prevents duplicate clicks when loading", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const { rerender } = render(<Button onClick={onClick}>Submit Order</Button>);

    const btn = screen.getByRole("button", { name: "Submit Order" });
    expect(btn).toHaveAttribute("type", "button");
    await user.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);

    rerender(
      <Button loading onClick={onClick}>
        Submit Order
      </Button>
    );
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute("aria-busy", "true");
    await user.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("uses distinct red destructive styling rather than electric lime", () => {
    render(<Button variant="destructive">Revoke Device</Button>);
    const btn = screen.getByRole("button", { name: "Revoke Device" });
    expect(btn).toHaveClass("gt-btn--destructive");
    expect(btn).not.toHaveClass("gt-btn--primary");
  });
});

describe("StatusChip, Badge & ProvenanceBadge (non-color-only)", () => {
  const requiredStatuses = [
    "pending",
    "verified",
    "unverified",
    "legacy",
    "failed",
    "inconclusive",
    "review_required",
    "blocked",
    "blocked_capacity"
  ];

  it("renders an icon + explicit text label for every V12 status and never marks unverified/legacy/inconclusive as green", () => {
    const { container } = render(
      <div>
        {requiredStatuses.map((status) => (
          <StatusChip key={status} status={status} />
        ))}
        <Badge status="unknown_future_enum" />
        <ProvenanceBadge provenance="legacy_unverified" />
      </div>
    );

    const chips = container.querySelectorAll(".gt-chip");
    expect(chips.length).toBe(requiredStatuses.length + 1);
    for (const chip of Array.from(chips)) {
      expect(chip.querySelector("svg")).not.toBeNull();
      expect((chip.textContent || "").trim().length).toBeGreaterThan(0);
    }

    const unverifiedEl = container.querySelector('[data-status="unverified"]');
    const legacyEl = container.querySelector('[data-status="legacy"]');
    const inconclusiveEl = container.querySelector('[data-status="inconclusive"]');
    const unknownEl = container.querySelector('[data-status="unknown_future_enum"]');
    expect(unverifiedEl).toHaveClass("gt-chip--neutral");
    expect(legacyEl).toHaveClass("gt-chip--neutral");
    expect(inconclusiveEl).toHaveClass("gt-chip--neutral");
    expect(unknownEl).toHaveClass("gt-chip--neutral");
    expect(screen.getAllByText(/Legacy · Unverified/i).length).toBeGreaterThanOrEqual(2);
  });

  it("formats v12_verified provenance cleanly as V12 verified in both StatusChip and ProvenanceBadge", () => {
    render(
      <div>
        <StatusChip status="verified" provenance="v12_verified" />
        <ProvenanceBadge provenance="v12_verified" />
      </div>
    );
    expect(screen.getAllByText("V12 verified")).toHaveLength(2);
    expect(screen.queryByText("v12_verified")).not.toBeInTheDocument();
  });
});

describe("StatCard / TruthfulMetric (null vs 0 strict invariant)", () => {
  it("strictly renders — and Not measured for null, undefined, NaN, or not_measured status — NEVER 0", () => {
    const { container } = render(
      <div>
        <StatCard label="RAM PSS" value={null} unit="MB" />
        <TruthfulMetric label="Jank Rate" value={undefined} unit="%" />
        <StatCard label="Crash Count" value={0} status="not_measured" />
      </div>
    );

    const cards = container.querySelectorAll('[data-measured="false"]');
    expect(cards.length).toBe(3);
    expect(screen.getAllByText(/Not measured/i).length).toBeGreaterThanOrEqual(3);
    expect(screen.queryByText(/^0$/)).not.toBeInTheDocument();
  });

  it("distinctly renders observed numeric 0 when measured", () => {
    render(<StatCard label="Observed Crashes" value={0} status="verified" unit="crashes" />);
    expect(screen.getByText("0")).toBeInTheDocument();
    expect(screen.queryByText(/Not measured/i)).not.toBeInTheDocument();
  });
});

describe("DualCounterCard (separation of capacity/opt-in and local/Google days)", () => {
  it("separates Assigned Capacity vs Confirmed Opt-In and renders null as Not measured", () => {
    render(
      <DualCounterCard
        title="Tester Participation Pipeline"
        leftLabel="Assigned Capacity"
        leftValue={15}
        leftDenominator={15}
        leftSource="Operations assignment ledger"
        rightLabel="Confirmed Opt-In"
        rightValue={null}
        rightDenominator={15}
        rightSource="Human opt-in evidence"
        footnote="Assigned slots are distinct from confirmed opt-in and automated QA."
      />
    );

    expect(screen.getByText("Assigned Capacity")).toBeInTheDocument();
    expect(screen.getByText("15")).toBeInTheDocument();
    expect(screen.getByText("Confirmed Opt-In")).toBeInTheDocument();
    expect(screen.getByText(/— Not measured/)).toBeInTheDocument();
    expect(screen.getByText(/Assigned slots are distinct/)).toBeInTheDocument();
  });

  it("separates Service Observed Days from Google Reported Consecutive Days", () => {
    render(
      <DualCounterCard
        title="Testing Window Progress"
        leftLabel="Service Observed Days"
        leftValue={6}
        leftDenominator={14}
        leftSource="GOOtester observation log"
        rightLabel="Google Reported Consecutive Days"
        rightValue={null}
        rightDenominator={14}
        rightSource="Customer Play Console report"
      />
    );

    expect(screen.getByText("Service Observed Days")).toBeInTheDocument();
    expect(screen.getByText("Google Reported Consecutive Days")).toBeInTheDocument();
    expect(screen.getByText(/— Not measured/)).toBeInTheDocument();
  });
});

describe("StepTracker (non-color state & locked future steps)", () => {
  it("links only permitted complete/current steps and blocks clicking future pending steps", () => {
    renderWithRouter(
      <StepTracker
        steps={[
          { id: "1", label: "Add App", status: "complete", href: "/app/new" },
          { id: "2", label: "Checkout", status: "current", href: "/app/campaigns/c1/checkout" },
          { id: "3", label: "Play Console Setup", status: "pending", href: "/app/campaigns/c1/setup" },
          { id: "4", label: "Testing", status: "blocked", href: "/app/campaigns/c1" }
        ]}
      />
    );

    expect(screen.getByRole("link", { name: "Add App" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Checkout" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Play Console Setup" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Testing" })).not.toBeInTheDocument();
    expect(screen.getByText("Play Console Setup")).toBeInTheDocument();
  });
});

describe("DataTable (scrollable region, sort, cursor pagination, loading/empty)", () => {
  interface Row {
    id: string;
    app: string;
    status: string;
  }

  const rows: Row[] = [
    { id: "c1", app: "HabitPro", status: "active_testing" },
    { id: "c2", app: "NoteMaster", status: "awaiting_payment" }
  ];

  it("wraps table in keyboard-accessible role=region, supports aria-sort and pagination", async () => {
    const user = userEvent.setup();
    const onSort = vi.fn();
    const onNext = vi.fn();
    const onPrev = vi.fn();

    render(
      <DataTable
        caption="Active Campaigns"
        rows={rows}
        rowKey={(r) => r.id}
        sortKey="app"
        sortDir="asc"
        onSort={onSort}
        columns={[
          { key: "app", header: "Application", sortable: true, render: (r) => r.app },
          { key: "status", header: "Status", render: (r) => <StatusChip status={r.status} /> }
        ]}
        pagination={{
          offset: 0,
          limit: 20,
          total: 25,
          hasNext: true,
          onPrev,
          onNext
        }}
      />
    );

    const region = screen.getByRole("region", { name: "Active Campaigns" });
    expect(region).toHaveAttribute("tabindex", "0");

    const appHeader = screen.getByRole("columnheader", { name: "Application" });
    expect(appHeader).toHaveAttribute("aria-sort", "ascending");

    await user.click(screen.getByRole("button", { name: "Application" }));
    expect(onSort).toHaveBeenCalledWith("app");

    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(onNext).toHaveBeenCalledTimes(1);
  });

  it("renders loading skeleton and true empty state", () => {
    const { rerender } = render(
      <DataTable
        caption="Orders"
        rows={[]}
        rowKey={(_, i) => String(i)}
        isLoading
        columns={[{ key: "id", header: "Order", render: () => null }]}
      />
    );
    expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");

    rerender(
      <DataTable
        caption="Orders"
        rows={[]}
        rowKey={(_, i) => String(i)}
        emptyTitle="No paid orders"
        emptyDescription="Verified orders will appear here."
        columns={[{ key: "id", header: "Order", render: () => null }]}
      />
    );
    expect(screen.getByText("No paid orders")).toBeInTheDocument();
  });
});

describe("Modal, ConfirmActionDialog & Drawer (keyboard focus & Escape)", () => {
  it("traps focus, closes on Escape, and restores focus to the trigger button", async () => {
    const user = userEvent.setup();

    function ModalHarness() {
      const [open, setOpen] = useState(false);
      return (
        <div>
          <Button onClick={() => setOpen(true)}>Open Dialog</Button>
          <Modal
            open={open}
            title="Confirm Waiver"
            description="Requires step-up authentication."
            onClose={() => setOpen(false)}
            footer={<Button onClick={() => setOpen(false)}>Done</Button>}
          >
            <input aria-label="Reason input" />
          </Modal>
        </div>
      );
    }

    render(<ModalHarness />);
    const trigger = screen.getByRole("button", { name: "Open Dialog" });
    await user.click(trigger);

    const dialog = screen.getByRole("dialog", { name: "Confirm Waiver" });
    expect(dialog).toBeInTheDocument();
    expect(dialog.contains(document.activeElement)).toBe(true);

    // Tab cycles inside the modal
    await user.tab();
    expect(dialog.contains(document.activeElement)).toBe(true);
    await user.tab();
    expect(dialog.contains(document.activeElement)).toBe(true);
    await user.tab();
    expect(dialog.contains(document.activeElement)).toBe(true);

    // Escape closes and returns focus to trigger
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(trigger);
  });

  it("enforces mandatory audit reason in ConfirmActionDialog", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();

    render(
      <ConfirmActionDialog
        open
        destructive
        requireReason
        title="Revoke Hardware Device"
        description="This action prevents future job leases."
        confirmLabel="Revoke Device"
        onConfirm={onConfirm}
        onClose={() => {}}
      />
    );

    await user.click(screen.getByRole("button", { name: "Revoke Device" }));
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(/audit reason/i);

    await user.type(screen.getByLabelText(/Audit reason/i), "Device decommissioned by owner");
    await user.click(screen.getByRole("button", { name: "Revoke Device" }));
    expect(onConfirm).toHaveBeenCalledWith("Device decommissioned by owner");
  });

  it("preserves input focus across keystrokes when parent passes an inline onClose to Modal and Drawer", async () => {
    const user = userEvent.setup();

    function ControlledModalAndDrawerHarness() {
      const [modalOpen, setModalOpen] = useState(true);
      const [drawerOpen, setDrawerOpen] = useState(false);
      const [modalText, setModalText] = useState("");
      const [drawerText, setDrawerText] = useState("");

      return (
        <div>
          <Button onClick={() => setDrawerOpen(true)}>Open Controlled Drawer</Button>
          <Modal open={modalOpen} title="Controlled Modal" onClose={() => setModalOpen(false)}>
            <input
              aria-label="Controlled modal input"
              value={modalText}
              onChange={(e) => setModalText(e.target.value)}
            />
          </Modal>
          <Drawer open={drawerOpen} title="Controlled Drawer" onClose={() => setDrawerOpen(false)}>
            <input
              aria-label="Controlled drawer input"
              value={drawerText}
              onChange={(e) => setDrawerText(e.target.value)}
            />
          </Drawer>
        </div>
      );
    }

    render(<ControlledModalAndDrawerHarness />);
    const modalInput = screen.getByLabelText("Controlled modal input");
    await user.click(modalInput);
    await user.type(modalInput, "Audit reason 123");
    expect(modalInput).toHaveValue("Audit reason 123");
    expect(document.activeElement).toBe(modalInput);

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Controlled Modal" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Open Controlled Drawer" }));
    const drawerInput = screen.getByLabelText("Controlled drawer input");
    await user.click(drawerInput);
    await user.type(drawerInput, "Filter text");
    expect(drawerInput).toHaveValue("Filter text");
    expect(document.activeElement).toBe(drawerInput);
  });

  it("opens and closes Drawer via Escape", async () => {
    const onClose = vi.fn();
    render(
      <Drawer open title="Order Audit Trail" onClose={onClose}>
        <p>Audit detail content</p>
      </Drawer>
    );
    expect(screen.getByRole("dialog", { name: "Order Audit Trail" })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe("AlertBanner, FormField, PasswordField, InlineErrorSummary, Tabs & Skeleton", () => {
  it("renders AlertBanner with role=alert and copyable request_id", async () => {
    const user = userEvent.setup();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true
    });

    render(
      <AlertBanner
        tone="error"
        title="Checkout failed"
        message="Payment provider returned an error."
        requestId="req_01JXYZ99"
      />
    );

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByText("req_01JXYZ99")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Copy request ID req_01JXYZ99/i }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith("req_01JXYZ99"));
    expect(screen.getByText("Copied")).toBeInTheDocument();
  });

  it("associates FormField label, aria-invalid, toggles PasswordField visibility, and focuses InlineErrorSummary", async () => {
    const user = userEvent.setup();
    render(
      <form>
        <InlineErrorSummary
          errors={[{ fieldId: "pkg-id", message: "Enter a valid Android package ID." }]}
          requestId="req_form_01"
        />
        <FormField
          id="pkg-id"
          label="Android Package ID"
          hint="Example: com.studio.myapp"
          error="Package ID is required."
          required
        >
          <input id="pkg-id" />
        </FormField>
        <FormField id="pw-field" label="Password">
          <PasswordField id="pw-field" />
        </FormField>
      </form>
    );

    const summary = screen.getByText(/Please review the highlighted issues/i).closest('[role="alert"]');
    expect(summary).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Enter a valid Android package ID." })).toHaveAttribute(
      "href",
      "#pkg-id"
    );

    const pkgInput = screen.getByLabelText(/Android Package ID/i);
    expect(pkgInput).toHaveAttribute("aria-invalid", "true");

    const pwInput = screen.getByLabelText("Password");
    expect(pwInput).toHaveAttribute("type", "password");
    const toggle = screen.getByRole("button", { name: "Show password" });
    await user.click(toggle);
    expect(pwInput).toHaveAttribute("type", "text");
    expect(screen.getByRole("button", { name: "Hide password" })).toHaveAttribute("aria-pressed", "true");
  });

  it("supports keyboard arrow navigation across Tabs", async () => {
    const user = userEvent.setup();
    function TabsHarness() {
      const [active, setActive] = useState("overview");
      return (
        <Tabs
          activeId={active}
          onSelect={setActive}
          tabs={[
            { id: "overview", label: "Overview" },
            { id: "testers", label: "Testers", badge: 12 },
            { id: "qa", label: "Automated QA" }
          ]}
        />
      );
    }

    render(<TabsHarness />);
    const overviewTab = screen.getByRole("tab", { name: "Overview" });
    overviewTab.focus();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: /Testers/i })).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{End}");
    expect(screen.getByRole("tab", { name: "Automated QA" })).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{Home}");
    expect(overviewTab).toHaveAttribute("aria-selected", "true");
  });

  it("renders Skeleton without fabricating numeric metrics", () => {
    const { container } = render(<Skeleton lines={4} variant="card" />);
    expect(container.querySelector('[aria-busy="true"]')).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/\d/);
  });
});

describe("CopyBlock one-time secret memory wipe & zero storage persistence", () => {
  it("wipes one-time API key on dismiss and unmount without writing to localStorage or sessionStorage", async () => {
    const user = userEvent.setup();
    const setItemLocal = vi.spyOn(Storage.prototype, "setItem");
    const onDismiss = vi.fn();
    const rawSecret = "gt_live_ephemeral_test_secret_98765";

    const { unmount } = render(
      <CopyBlock
        label="New CI API Key"
        value={rawSecret}
        oneTimeSecret
        onDismissSecret={onDismiss}
      />
    );

    expect(screen.getByText(rawSecret)).toBeInTheDocument();
    expect(screen.getByText(/Shown once only/i)).toBeInTheDocument();
    expect(setItemLocal).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: /Clear secret from screen/i }));
    expect(screen.queryByText(rawSecret)).not.toBeInTheDocument();
    expect(screen.getByText(/Secret cleared from this screen/i)).toBeInTheDocument();
    expect(onDismiss).toHaveBeenCalledTimes(1);

    unmount();
    expect(setItemLocal).not.toHaveBeenCalled();
    setItemLocal.mockRestore();
  });
});

describe("PlanCard, EvidenceProgress, DayCalendar & AccessibleBarChart", () => {
  it("disables purchase CTA when capacity is unavailable (INV-05)", () => {
    render(
      <PlanCard
        tier="standard"
        name="Standard"
        amountMinor={2400}
        currency="USD"
        testersTarget={15}
        durationDays={14}
        bufferDays={2}
        available={false}
        availabilityNote="Insufficient verified human tester capacity right now."
        onSelect={() => {}}
      />
    );
    expect(screen.getByText("$24")).toBeInTheDocument();
    expect(screen.getByText("Capacity unavailable")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Currently unavailable" })).toBeDisabled();
  });

  it("keeps unmeasured EvidenceProgress neutral and toggles AccessibleBarChart table view", async () => {
    const user = userEvent.setup();
    render(
      <div>
        <EvidenceProgress label="Observed window" observed={null} target={14} />
        <DayCalendar
          days={[
            {
              day_index: 1,
              date_utc: "2026-11-20",
              state: "observed",
              human_checkins_count: 12,
              qa_runs_count: 1,
              source: "human_attested"
            },
            {
              day_index: 2,
              date_utc: "2026-11-21",
              state: "unknown",
              human_checkins_count: null,
              qa_runs_count: null,
              source: "pending"
            }
          ]}
        />
        <AccessibleBarChart
          title="Daily Verified Orders"
          unit="orders"
          data={[
            { label: "Nov 20", value: 4 },
            { label: "Nov 21", value: null }
          ]}
        />
      </div>
    );

    expect(screen.getByRole("progressbar", { name: "Observed window" })).toHaveAttribute(
      "aria-valuetext",
      "Not measured (target: 14 days)"
    );

    await user.click(screen.getByRole("button", { name: /Day 2/i }));
    expect(screen.getByText(/Human check-ins: Not measured/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "View data table" }));
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getByText("— Not measured")).toBeInTheDocument();
  });
});

describe("Shells: PublicHeader, PublicFooter, AuthShell, CustomerShell & AdminShell", () => {
  it("renders PublicHeader with skip link, mobile drawer, and honest PublicFooter disclaimer", async () => {
    const user = userEvent.setup();
    renderWithRouter(
      <div>
        <PublicHeader currentPath="/pricing" />
        <main id="main-content">Content</main>
        <PublicFooter />
      </div>,
      ["/pricing"]
    );

    expect(screen.getByRole("link", { name: "Skip to main content" })).toHaveAttribute(
      "href",
      "#main-content"
    );
    expect(screen.getByText(/not affiliated with, sponsored by, or endorsed by Google LLC/i)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Open navigation menu" }));
    expect(screen.getByRole("dialog", { name: "Navigation" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("renders AuthShell, CustomerShell, and AdminShell with dark sidebar and step-up indicator", () => {
    const { container, unmount } = renderWithRouter(
      <CustomerShell
        title="My Apps"
        subtitle="Track your closed testing progress."
        breadcrumbs={[{ label: "Home", href: "/app" }, { label: "My Apps" }]}
      >
        <p>Workspace body</p>
      </CustomerShell>,
      ["/app"]
    );

    expect(screen.getByRole("heading", { level: 1, name: "My Apps" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Billing" })).toBeInTheDocument();
    expect(container.querySelector(".gt-customer-sidebar")).toBeInTheDocument();
    unmount();

    const adminRender = renderWithRouter(
      <AdminShell title="Operations Dashboard" subtitle="Real-time operational queues.">
        <p>Admin body</p>
      </AdminShell>,
      ["/admin"]
    );
    expect(adminRender.container.querySelector(".gt-admin-sidebar")).toBeInTheDocument();
    expect(screen.getByTestId("admin-stepup-indicator")).toHaveTextContent(
      /Step-up required for sensitive ops/i
    );
    expect(screen.getByRole("link", { name: "Audit Logs" })).toBeInTheDocument();
    adminRender.unmount();

    renderWithRouter(
      <AuthShell title="Welcome back" subtitle="Sign in to manage your apps.">
        <p>Form</p>
      </AuthShell>,
      ["/login"]
    );
    expect(screen.getByRole("heading", { level: 1, name: "Welcome back" })).toBeInTheDocument();
  });
});

describe("Security: XSS inert rendering & unsafe URL neutralization", () => {
  const payload = `<script>window.__xssExecuted=true</script><img src=x onerror="window.__xssExecuted=true">`;

  it("renders hostile HTML/JS strings strictly as inert plain text across shared components", () => {
    const { container } = renderWithRouter(
      <div>
        <Card title={payload} subtitle={payload}>
          <StatCard label={payload} value={payload} />
          <StatusChip status={payload} />
          <AlertBanner tone="warning" title={payload} message={payload} requestId={payload} />
          <DataTable
            caption={payload}
            rows={[{ id: "1", text: payload }]}
            rowKey={(r) => r.id}
            columns={[{ key: "t", header: payload, render: (r) => r.text }]}
          />
          <EmptyState title={payload} description={payload} />
          <SafeLink to="javascript:alert(1)">Malicious Link</SafeLink>
        </Card>
      </div>
    );

    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector('img[src="x"]')).toBeNull();
    expect((window as unknown as Record<string, unknown>).__xssExecuted).toBeUndefined();
    expect(screen.getByRole("link", { name: "Malicious Link" })).toHaveAttribute("href", "#");
    expect(screen.getAllByText(payload).length).toBeGreaterThanOrEqual(5);
  });
});

describe("Accessibility: automated axe-core check on shared component suite", () => {
  it("has zero axe-core WCAG violations across core primitives and shells", async () => {
    const { container } = renderWithRouter(
      <CustomerShell title="Campaign Overview" subtitle="Truthful evidence summary.">
        <AlertBanner tone="info" title="Setup note" message="Group configured." requestId="req_axe_1" />
        <div className="gt-grid-2">
          <StatCard label="Confirmed Opt-Ins" value={null} />
          <StatCard label="Observed Crashes" value={0} status="verified" />
        </div>
        <DualCounterCard
          title="Tester Counts"
          leftLabel="Assigned"
          leftValue={12}
          leftDenominator={12}
          leftSource="Ops"
          rightLabel="Opted In"
          rightValue={null}
          rightDenominator={12}
          rightSource="Human evidence"
        />
        <StepTracker
          steps={[
            { id: "a", label: "Order Verified", status: "complete", href: "/app/billing" },
            { id: "b", label: "Setup Play Console", status: "current" }
          ]}
        />
        <DataTable
          caption="Recent QA Runs"
          rows={[{ id: "r1", outcome: "inconclusive" }]}
          rowKey={(r) => r.id}
          columns={[
            { key: "id", header: "Run ID", render: (r) => r.id },
            { key: "outcome", header: "Outcome", render: (r) => <StatusChip status={r.outcome} /> }
          ]}
        />
      </CustomerShell>,
      ["/app"]
    );

    const results = await axe.run(container, {
      rules: {
        // jsdom does not compute visual CSS color contrast; contrast is verified via token audit & browser E2E
        "color-contrast": { enabled: false }
      }
    });
    expect(results.violations).toEqual([]);
  });

  it("has zero axe-core WCAG violations in AdminShell with dark sidebar and operational table", async () => {
    const { container } = renderWithRouter(
      <AdminShell title="Operations Dashboard" subtitle="Audited operational queues.">
        <Card title="Queue Summary">
          <StatCard label="Pending Setup Reviews" value={0} status="verified" />
        </Card>
        <DataTable
          caption="Registered Hardware Devices"
          rows={[]}
          rowKey={(_, i) => String(i)}
          emptyTitle="No registered devices"
          emptyDescription="Enrolled devices appear once approved by an operator."
          columns={[{ key: "id", header: "Device ID", render: () => null }]}
        />
      </AdminShell>,
      ["/admin"]
    );

    const results = await axe.run(container, {
      rules: {
        "color-contrast": { enabled: false }
      }
    });
    expect(results.violations).toEqual([]);
  });
});
