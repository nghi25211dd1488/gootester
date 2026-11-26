import { useQuery } from "@tanstack/react-query";
import { apiClient } from "../api/client";
import type { PlanTier, PricingTierInfo, PublicSummaryResponse } from "../api/types";

export function usePublicSummary() {
  return useQuery({
    queryKey: ["public", "summary"],
    queryFn: ({ signal }) => apiClient.getPublicSummary(signal),
    staleTime: 60_000,
    retry: 1
  });
}

export function extractPricingTiers(summary: PublicSummaryResponse | undefined): PricingTierInfo[] {
  if (!summary?.pricing) return [];
  const order: PlanTier[] = ["basic", "standard", "premium"];
  const result: PricingTierInfo[] = [];
  for (const tier of order) {
    const raw = summary.pricing[tier];
    if (!raw) continue;
    const priceUsd =
      typeof raw.price_usd === "number"
        ? raw.price_usd
        : typeof raw.price === "number"
          ? raw.price
          : typeof raw.amount_cents === "number"
            ? raw.amount_cents / 100
            : NaN;
    const amountCents =
      typeof raw.amount_cents === "number"
        ? raw.amount_cents
        : Number.isFinite(priceUsd)
          ? Math.round(priceUsd * 100)
          : NaN;
    if (!Number.isFinite(amountCents) || amountCents <= 0) continue;

    const extended = raw as typeof raw & {
      purchasable?: boolean;
      capacity_status?: string;
      fulfillment_mode?: string;
      availability_note?: string;
      block_reason?: string;
      capacity_reason?: string;
    };
    const isAvailable = raw.available !== false && extended.purchasable !== false;
    const rawReason = extended.block_reason || extended.capacity_reason;
    const capacityStatus = extended.capacity_status;
    const fulfillmentMode = extended.fulfillment_mode;
    const note =
      extended.availability_note ||
      (isAvailable && capacityStatus === "managed_recruitment_open"
        ? "Managed human tester recruitment starts after Play Console setup is confirmed."
        : rawReason === "INSUFFICIENT_VERIFIED_TESTER_CAPACITY"
          ? "Insufficient verified human tester capacity right now (INSUFFICIENT_VERIFIED_TESTER_CAPACITY)."
          : rawReason === "SALES_CAPACITY_PAUSED"
            ? "New campaign sales are temporarily paused for capacity maintenance (SALES_CAPACITY_PAUSED)."
            : rawReason || undefined);

    result.push({
      tier,
      name: raw.name || `${tier.charAt(0).toUpperCase()}${tier.slice(1)}`,
      price_usd: amountCents / 100,
      amount_cents: amountCents,
      currency: (raw.currency || "USD").toUpperCase(),
      testers_target: raw.testers_target ?? raw.testers ?? (tier === "basic" ? 12 : tier === "standard" ? 15 : 25),
      duration_days: raw.duration_days ?? raw.days ?? (tier === "premium" ? 21 : 14),
      buffer_days: raw.buffer_days ?? (tier === "basic" ? 0 : tier === "standard" ? 2 : 3),
      available: isAvailable,
      capacity_status: capacityStatus,
      fulfillment_mode: fulfillmentMode,
      availability_note: note
    });
  }
  return result;
}
