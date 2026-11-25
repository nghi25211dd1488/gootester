import { useQuery } from "@tanstack/react-query";
import { apiClient } from "../../api/client";
import type { PlanTier, PricingTierInfo, PublicSummaryResponse } from "../../api/types";
import { useAuth } from "../../hooks/useAuth";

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

export function useCustomerDashboard(params?: { limit?: number; offset?: number }) {
  const { user } = useAuth();
  const tenantId = user?.id ?? "anonymous";
  const limit = params?.limit ?? 20;
  const offset = params?.offset ?? 0;

  return useQuery({
    queryKey: ["customer", tenantId, "dashboard", limit, offset],
    queryFn: ({ signal }) => apiClient.getCustomerDashboard({ limit, offset }, signal),
    enabled: Boolean(user?.id),
    staleTime: 15_000,
    retry: 1
  });
}

export function useCampaignDetail(campaignId: string | undefined) {
  const { user } = useAuth();
  const tenantId = user?.id ?? "anonymous";

  return useQuery({
    queryKey: ["customer", tenantId, "campaign", campaignId || "missing"],
    queryFn: ({ signal }) => {
      if (!campaignId) {
        throw new Error("Campaign ID is missing.");
      }
      return apiClient.getCustomerCampaignDetail(campaignId, signal);
    },
    enabled: Boolean(user?.id && campaignId),
    staleTime: 10_000,
    retry: 1
  });
}

export function isPaymentVerified(paymentState: string | null | undefined): boolean {
  const norm = (paymentState || "").toLowerCase();
  return norm === "paid" || norm === "paid_verified" || norm === "waived_admin";
}

export function maskEmailAddress(email: string | null | undefined): string {
  if (!email || !email.includes("@")) return "your email address";
  const [localPart, domain] = email.split("@");
  if (!localPart || !domain) return "your email address";
  if (localPart.length <= 2) return `${localPart[0] || "*"}***@${domain}`;
  return `${localPart.slice(0, 2)}***@${domain}`;
}

export function useCustomerPlans() {
  const { user } = useAuth();
  const tenantId = user?.id ?? "anonymous";
  return useQuery({
    queryKey: ["customer", tenantId, "plans"],
    queryFn: ({ signal }) => apiClient.getCustomerPlans(undefined, signal),
    enabled: Boolean(user?.id),
    staleTime: 30_000,
    retry: 1
  });
}

export function useCustomerOverview() {
  const { user } = useAuth();
  const tenantId = user?.id ?? "anonymous";
  return useQuery({
    queryKey: ["customer", tenantId, "overview"],
    queryFn: ({ signal }) => apiClient.getCustomerOverview(signal),
    enabled: Boolean(user?.id),
    staleTime: 10_000,
    retry: 1
  });
}

export function usePurchaseIntent(intentId: string | null | undefined) {
  const { user } = useAuth();
  const tenantId = user?.id ?? "anonymous";
  return useQuery({
    queryKey: ["customer", tenantId, "purchase-intent", intentId || "missing"],
    queryFn: ({ signal }) => {
      if (!intentId) throw new Error("Purchase intent ID is missing.");
      return apiClient.getPurchaseIntent(intentId, signal);
    },
    enabled: Boolean(user?.id && intentId),
    staleTime: 5_000,
    retry: 1
  });
}

export function useCustomerPurchases(params?: { status?: string; flow?: string; limit?: number; offset?: number }) {
  const { user } = useAuth();
  const tenantId = user?.id ?? "anonymous";
  return useQuery({
    queryKey: ["customer", tenantId, "purchases", params?.status ?? "", params?.flow ?? "", params?.limit ?? 25, params?.offset ?? 0],
    queryFn: ({ signal }) => apiClient.listCustomerPurchases(params, signal),
    enabled: Boolean(user?.id),
    staleTime: 10_000,
    retry: 1
  });
}

export function useCustomerPurchaseDetail(orderId: string | undefined) {
  const { user } = useAuth();
  const tenantId = user?.id ?? "anonymous";
  return useQuery({
    queryKey: ["customer", tenantId, "purchase-detail", orderId || "missing"],
    queryFn: ({ signal }) => {
      if (!orderId) throw new Error("Order ID is missing.");
      return apiClient.getCustomerPurchaseDetail(orderId, signal);
    },
    enabled: Boolean(user?.id && orderId),
    staleTime: 10_000,
    retry: 1
  });
}

export function useCustomerEntitlements(params?: { state?: string; limit?: number; offset?: number }) {
  const { user } = useAuth();
  const tenantId = user?.id ?? "anonymous";
  return useQuery({
    queryKey: ["customer", tenantId, "entitlements", params?.state ?? "", params?.limit ?? 25, params?.offset ?? 0],
    queryFn: ({ signal }) => apiClient.listCustomerEntitlements(params, signal),
    enabled: Boolean(user?.id),
    staleTime: 10_000,
    retry: 1
  });
}

export function useCustomerEntitlementDetail(entitlementId: string | undefined) {
  const { user } = useAuth();
  const tenantId = user?.id ?? "anonymous";
  return useQuery({
    queryKey: ["customer", tenantId, "entitlement-detail", entitlementId || "missing"],
    queryFn: ({ signal }) => {
      if (!entitlementId) throw new Error("Purchased plan ID is missing.");
      return apiClient.getCustomerEntitlementDetail(entitlementId, signal);
    },
    enabled: Boolean(user?.id && entitlementId),
    staleTime: 10_000,
    retry: 1
  });
}

export function useCampaignArtifacts(campaignId: string | undefined, kind?: string) {
  const { user } = useAuth();
  const tenantId = user?.id ?? "anonymous";

  return useQuery({
    queryKey: ["customer", tenantId, "campaign-artifacts", campaignId || "missing", kind || "all"],
    queryFn: ({ signal }) => {
      if (!campaignId) {
        throw new Error("Campaign ID is missing.");
      }
      return apiClient.getCampaignArtifacts(campaignId, kind, signal);
    },
    enabled: Boolean(user?.id && campaignId),
    staleTime: 15_000,
    retry: false
  });
}
