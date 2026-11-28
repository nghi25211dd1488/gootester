export type CampaignTab = "overview" | "setup" | "qa" | "production";

export function parseCampaignTab(raw: string | null): CampaignTab {
  const v = (raw || "").toLowerCase();
  if (v === "setup" || v === "qa" || v === "production") return v;
  return "overview";
}

export function plainActivityLabel(type: string): string {
  switch (type) {
    case "human_enrollment":
      return "Human tester enrolled";
    case "human_checkin":
      return "Human tester daily check-in";
    case "qa_run":
      return "Automated device QA check";
    case "setup_preflight":
      return "Play Console link check";
    case "google_decision":
      return "Google Play status updated";
    default:
      return "Testing activity recorded";
  }
}

export function plainEnrollmentStatus(
  status: string
): { label: string; tone: "success" | "info" | "warning" | "neutral" } {
  if (status === "opted_in_verified") return { label: "Verified Opt-in", tone: "success" };
  if (status === "opted_in_reported") return { label: "Opted In", tone: "info" };
  if (status === "assigned") return { label: "Invited", tone: "neutral" };
  if (status === "dropped") return { label: "Left Test", tone: "warning" };
  return { label: "Pending", tone: "neutral" };
}

/**
 * Fetches screenshot blobs with a bounded parallel worker pool (default concurrency = 4)
 * so galleries paint up to ~4x faster without flooding the browser connection limit.
 */
export async function fetchWithConcurrency<T>(
  items: readonly T[],
  worker: (item: T) => Promise<void>,
  concurrency = 4
): Promise<void> {
  if (items.length === 0) return;
  const maxWorkers = Math.max(1, Math.min(concurrency, items.length));
  let cursor = 0;
  const runNext = async (): Promise<void> => {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      const item = items[idx];
      if (item === undefined) continue;
      try {
        await worker(item);
      } catch {
        // Individual failure is isolated so remaining screenshots continue loading
      }
    }
  };
  await Promise.all(Array.from({ length: maxWorkers }, () => runNext()));
}
