"""
agent/account_contract.py — V12-C Operator-Approved Opaque Account Inventory & QA Scope Contract
------------------------------------------------------------------------------------------------
Implements `01_ACCOUNT_CONTRACT.md` (C-001 through C-008, C-025, C-026):
- Strictly separates Android device, OS profile, Google Play identity, application session identity,
  and human tester.
- Inventory contains ONLY operator-approved opaque IDs (e.g. `qa_acct_01`..`qa_acct_20`), NEVER
  raw Google emails, passwords, cookies, tokens, recovery codes, or raw account dumps.
- Selection modes: `explicit_list`, `all_approved` (up to configurable `max_identities`, default 20,
  hard max 20), `single_identity`.
- Validates duplicates, unknown IDs, disabled/revoked IDs, raw emails, and overflow > `max_identities`
  with explicit errors / exclusion records — NEVER silently truncates (unlike legacy `accounts[:2]`).
- Legacy `ALL_8_ACCOUNTS` scope is explicitly rejected with `LEGACY_SCOPE_REQUIRES_MIGRATION` by
  default, or strictly bounded to <= 8 identities when an explicit legacy adapter is opted in —
  NEVER silently broadened to 20.
- Empty inventory yields `blocked` with `completed_count == 0`, NEVER `passed` or `completed`.
- Per-account lifecycle state machine:
    planned -> awaiting_identity -> verified -> running -> completed | failed | skipped | blocked | cancelled
  (with invalidation back to `awaiting_identity` on app restart/PID change and separate tracking
  for authorized `anonymous_smoke` so unverified runs never count as identity-specific QA).
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Mapping, Optional, Sequence, Union

DEFAULT_MAX_IDENTITIES = 20
HARD_MAX_IDENTITIES = 20
MIN_MAX_IDENTITIES = 1

LEGACY_ALL_8_TOKEN = "ALL_8_ACCOUNTS"
LEGACY_ALL_8_MAX = 8

OPAQUE_ID_RE = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9._-]{1,63}$")
EMAIL_LIKE_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")

SELECTION_MODES = frozenset({"explicit_list", "all_approved", "single_identity", "legacy_compat"})

IDENTITY_LIFECYCLE_STATES = frozenset(
    {
        "planned",
        "awaiting_identity",
        "verified",
        "running",
        "completed",
        "failed",
        "skipped",
        "blocked",
        "cancelled",
    }
)

TERMINAL_LIFECYCLE_STATES = frozenset({"completed", "failed", "skipped", "blocked", "cancelled"})

VALID_LIFECYCLE_TRANSITIONS: dict[str, frozenset[str]] = {
    "planned": frozenset({"awaiting_identity", "skipped", "blocked", "cancelled"}),
    "awaiting_identity": frozenset({"verified", "running", "blocked", "skipped", "failed", "cancelled"}),
    "verified": frozenset({"running", "awaiting_identity", "blocked", "failed", "cancelled"}),
    "running": frozenset({"completed", "failed", "blocked", "skipped", "cancelled", "awaiting_identity"}),
    "completed": frozenset(),
    "failed": frozenset(),
    "skipped": frozenset(),
    "blocked": frozenset(),
    "cancelled": frozenset(),
}


class LifecycleTransitionError(ValueError):
    """Raised when an invalid per-identity lifecycle transition is attempted."""


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def is_valid_opaque_id(value: Any) -> bool:
    """Validate an operator-approved opaque identity ID (must never be an email address)."""
    if not isinstance(value, str):
        return False
    stripped = value.strip()
    if "@" in stripped or EMAIL_LIKE_RE.search(stripped):
        return False
    return bool(OPAQUE_ID_RE.match(stripped))


def _contains_email(text: Any) -> bool:
    if not isinstance(text, str):
        return False
    return "@" in text and bool(EMAIL_LIKE_RE.search(text))


@dataclass(frozen=True)
class ApprovedIdentity:
    """Operator-approved opaque QA identity entry."""

    id: str
    enabled: bool = True
    display_label: str = ""
    status: str = "enabled"
    # Local-only binding (e.g. fixture key from gitignored .env.v12c.local).
    # NEVER serialized by `to_public_dict()` or uploaded to cloud/evidence!
    local_selector_ref: Optional[str] = field(default=None, repr=False)

    def __post_init__(self) -> None:
        if not is_valid_opaque_id(self.id):
            raise ValueError(
                f"Invalid opaque identity id (must match {OPAQUE_ID_RE.pattern} and must not contain raw emails)."
            )
        if _contains_email(self.display_label):
            raise ValueError("display_label must not contain raw email addresses.")
        norm_status = (self.status or ("enabled" if self.enabled else "disabled")).strip().lower()
        if norm_status not in ("enabled", "disabled", "revoked"):
            raise ValueError(f"Unsupported identity status '{norm_status}'.")
        object.__setattr__(self, "status", norm_status)
        if norm_status != "enabled" and self.enabled:
            object.__setattr__(self, "enabled", False)
        elif norm_status == "enabled" and not self.enabled:
            object.__setattr__(self, "status", "disabled")
        if not self.display_label:
            object.__setattr__(self, "display_label", self.id)

    @property
    def is_eligible(self) -> bool:
        return bool(self.enabled) and self.status == "enabled"

    def to_public_dict(self) -> dict[str, Any]:
        return {
            "opaque_id": self.id,
            "id": self.id,
            "display_label": self.display_label,
            "enabled": self.is_eligible,
            "status": self.status,
        }


def coerce_approved_identity(item: Union[ApprovedIdentity, Mapping[str, Any]]) -> ApprovedIdentity:
    """Normalize dict or ApprovedIdentity into an ApprovedIdentity instance."""
    if isinstance(item, ApprovedIdentity):
        return item
    if not isinstance(item, Mapping):
        raise ValueError("Inventory entry must be an ApprovedIdentity or mapping.")
    raw_id = str(item.get("opaque_id") or item.get("id") or "").strip()
    raw_status = str(item.get("status") or "").strip().lower()
    if "enabled" in item:
        enabled = bool(item["enabled"])
    elif raw_status:
        enabled = raw_status == "enabled"
    else:
        enabled = True
    status = raw_status if raw_status in ("enabled", "disabled", "revoked") else ("enabled" if enabled else "disabled")
    display_label = str(item.get("display_label") or raw_id).strip()
    local_ref = item.get("local_selector_ref")
    if local_ref is not None:
        local_ref = str(local_ref)
    return ApprovedIdentity(
        id=raw_id,
        enabled=enabled,
        display_label=display_label,
        status=status,
        local_selector_ref=local_ref,
    )


def build_default_counts(
    *,
    requested_count: int = 0,
    eligible_count: int = 0,
    excluded_count: int = 0,
    attempted_count: int = 0,
    verified_count: int = 0,
    completed_count: int = 0,
    anonymous_smoke_count: int = 0,
    skipped_count: int = 0,
    failed_count: int = 0,
    blocked_count: int = 0,
    cancelled_count: int = 0,
) -> dict[str, int]:
    """Return canonical separated account/QA counts (never conflated)."""
    return {
        "requested_count": int(requested_count),
        "eligible_count": int(eligible_count),
        "excluded_count": int(excluded_count),
        "attempted_count": int(attempted_count),
        "verified_count": int(verified_count),
        "completed_count": int(completed_count),
        "anonymous_smoke_count": int(anonymous_smoke_count),
        "skipped_count": int(skipped_count),
        "failed_count": int(failed_count),
        "blocked_count": int(blocked_count),
        "cancelled_count": int(cancelled_count),
    }


@dataclass(frozen=True)
class AccountSelectionPlan:
    """Validated account selection snapshot before physical QA execution."""

    ok: bool
    job_status: str  # "ready" | "blocked" | "invalid"
    reason_code: str
    error_message: Optional[str]
    selection_mode: str
    max_identities: int
    selected_identities: tuple[ApprovedIdentity, ...]
    excluded_identities: tuple[dict[str, Any], ...]
    counts: dict[str, int]
    legacy_adapter_used: bool = False
    migration_guidance: Optional[str] = None

    @property
    def selected_ids(self) -> list[str]:
        return [ident.id for ident in self.selected_identities]

    def to_public_dict(self) -> dict[str, Any]:
        return {
            "ok": self.ok,
            "job_status": self.job_status,
            "reason_code": self.reason_code,
            "error_message": self.error_message,
            "selection_mode": self.selection_mode,
            "max_identities": self.max_identities,
            "selected_identities": [i.to_public_dict() for i in self.selected_identities],
            "excluded_identities": list(self.excluded_identities),
            "counts": dict(self.counts),
            "legacy_adapter_used": self.legacy_adapter_used,
            "migration_guidance": self.migration_guidance,
        }


def resolve_account_selection(
    inventory: Sequence[Union[ApprovedIdentity, Mapping[str, Any]]],
    *,
    selection_mode: str = "all_approved",
    requested_ids: Optional[Sequence[str]] = None,
    single_id: Optional[str] = None,
    legacy_target_email: Optional[str] = None,
    allow_legacy_all_8_adapter: bool = False,
    max_identities: int = DEFAULT_MAX_IDENTITIES,
) -> AccountSelectionPlan:
    """
    Validate operator-approved opaque identity inventory and resolve an execution plan.

    Enforces `01_ACCOUNT_CONTRACT.md` (C-001..C-005):
    - C-001: 1, 2, 5, 8, 20 approved identities all represented with zero silent truncation.
    - C-002: > `max_identities` (e.g., 21 with limit 20) returns explicit validation error &
      `excluded_count` — NEVER silently truncates.
    - C-003: Duplicates, disabled/revoked, unknown IDs, or raw emails are explicitly rejected/reported.
    - C-004: Empty inventory (or zero eligible enabled identities) returns `job_status='blocked'`
      with `completed_count=0`.
    - C-005: Legacy `ALL_8_ACCOUNTS` is rejected with `LEGACY_SCOPE_REQUIRES_MIGRATION` by default,
      or strictly bounded to <= 8 via explicit compatibility adapter (NEVER silently expanded to 20).
    """
    # 1. Validate configurable max_identities (1..20)
    if (
        isinstance(max_identities, bool)
        or not isinstance(max_identities, int)
        or max_identities < MIN_MAX_IDENTITIES
        or max_identities > HARD_MAX_IDENTITIES
    ):
        return AccountSelectionPlan(
            ok=False,
            job_status="invalid",
            reason_code="INVALID_LIMIT",
            error_message=f"max_identities must be an integer between {MIN_MAX_IDENTITIES} and {HARD_MAX_IDENTITIES}.",
            selection_mode=str(selection_mode),
            max_identities=DEFAULT_MAX_IDENTITIES,
            selected_identities=(),
            excluded_identities=(),
            counts=build_default_counts(),
        )

    # 2. Detect legacy ALL_8_ACCOUNTS anywhere in request parameters (C-005)
    is_legacy_all_8 = False
    if isinstance(legacy_target_email, str) and legacy_target_email.strip() == LEGACY_ALL_8_TOKEN:
        is_legacy_all_8 = True
    elif isinstance(single_id, str) and single_id.strip() == LEGACY_ALL_8_TOKEN:
        is_legacy_all_8 = True
    elif requested_ids is not None and any(
        isinstance(rid, str) and rid.strip() == LEGACY_ALL_8_TOKEN for rid in requested_ids
    ):
        is_legacy_all_8 = True
    elif selection_mode == LEGACY_ALL_8_TOKEN:
        is_legacy_all_8 = True

    if is_legacy_all_8 and not allow_legacy_all_8_adapter:
        return AccountSelectionPlan(
            ok=False,
            job_status="invalid",
            reason_code="LEGACY_SCOPE_REQUIRES_MIGRATION",
            error_message=(
                "Legacy target 'ALL_8_ACCOUNTS' is deprecated and will not silently expand to 20 identities. "
                "Migrate job to selection_mode='explicit_list' or 'all_approved' with operator-approved opaque IDs."
            ),
            selection_mode=str(selection_mode),
            max_identities=max_identities,
            selected_identities=(),
            excluded_identities=({"id": LEGACY_ALL_8_TOKEN, "reason": "legacy_scope_requires_migration"},),
            counts=build_default_counts(requested_count=1, excluded_count=1),
            legacy_adapter_used=False,
            migration_guidance=(
                "Replace legacy target_email='ALL_8_ACCOUNTS' with explicit opaque IDs "
                "(e.g. selection_mode='explicit_list', requested_ids=['qa_acct_01', ..., 'qa_acct_08']) "
                "or pass allow_legacy_all_8_adapter=True for documented <=8 legacy compatibility."
            ),
        )

    # 3. Validate selection_mode (unless using explicit legacy ALL_8_ACCOUNTS adapter)
    if not is_legacy_all_8 and selection_mode not in SELECTION_MODES:
        return AccountSelectionPlan(
            ok=False,
            job_status="invalid",
            reason_code="INVALID_SELECTION_MODE",
            error_message=f"selection_mode must be one of {sorted(SELECTION_MODES)}.",
            selection_mode=str(selection_mode),
            max_identities=max_identities,
            selected_identities=(),
            excluded_identities=(),
            counts=build_default_counts(),
        )

    # 4. Parse and validate operator-approved inventory (reject raw emails & duplicate inventory IDs)
    by_id: dict[str, ApprovedIdentity] = {}
    ordered_inventory: list[ApprovedIdentity] = []
    inventory_exclusions: list[dict[str, Any]] = []

    for idx, raw_item in enumerate(inventory or []):
        raw_id_peek = (
            raw_item.id
            if isinstance(raw_item, ApprovedIdentity)
            else str((raw_item or {}).get("opaque_id") or (raw_item or {}).get("id") or "").strip()
            if isinstance(raw_item, Mapping)
            else ""
        )
        if _contains_email(raw_id_peek):
            inventory_exclusions.append({"id": f"[REDACTED_EMAIL_ITEM_{idx + 1}]", "reason": "raw_email_rejected"})
            continue
        try:
            ident = coerce_approved_identity(raw_item)
        except ValueError as exc:
            safe_id = f"[REDACTED_ITEM_{idx + 1}]" if _contains_email(raw_id_peek) else (raw_id_peek or f"item_{idx + 1}")
            inventory_exclusions.append({"id": safe_id, "reason": f"invalid_inventory_entry:{exc}"})
            continue
        if ident.id in by_id:
            inventory_exclusions.append({"id": ident.id, "reason": "duplicate_in_inventory"})
            continue
        by_id[ident.id] = ident
        ordered_inventory.append(ident)

    if inventory_exclusions:
        return AccountSelectionPlan(
            ok=False,
            job_status="invalid",
            reason_code="INVALID_IDENTITY_SELECTION",
            error_message="Operator inventory contains invalid, duplicate, or raw-email identity entries.",
            selection_mode=str(selection_mode),
            max_identities=max_identities,
            selected_identities=(),
            excluded_identities=tuple(inventory_exclusions),
            counts=build_default_counts(
                requested_count=len(inventory or []),
                eligible_count=sum(1 for i in ordered_inventory if i.is_eligible),
                excluded_count=len(inventory_exclusions),
            ),
        )

    enabled_inventory = [ident for ident in ordered_inventory if ident.is_eligible]
    disabled_inventory = [ident for ident in ordered_inventory if not ident.is_eligible]

    # 5. Empty inventory or zero eligible identities -> BLOCKED (C-004)
    if len(ordered_inventory) == 0 or (
        selection_mode == "all_approved" and len(enabled_inventory) == 0 and not is_legacy_all_8
    ):
        disabled_exclusions = tuple({"id": d.id, "reason": d.status} for d in disabled_inventory)
        return AccountSelectionPlan(
            ok=False,
            job_status="blocked",
            reason_code="EMPTY_INVENTORY",
            error_message="No enabled operator-approved QA identities exist in inventory; job is blocked.",
            selection_mode=str(selection_mode),
            max_identities=max_identities,
            selected_identities=(),
            excluded_identities=disabled_exclusions,
            counts=build_default_counts(
                requested_count=len(ordered_inventory),
                eligible_count=0,
                excluded_count=len(disabled_exclusions),
                completed_count=0,
            ),
        )

    # 6. Explicit Legacy ALL_8_ACCOUNTS Compatibility Adapter (C-005: strictly bounded <= 8, NEVER 20)
    if (is_legacy_all_8 and allow_legacy_all_8_adapter) or (selection_mode == "legacy_compat" and requested_ids is None):
        if len(enabled_inventory) == 0:
            return AccountSelectionPlan(
                ok=False,
                job_status="blocked",
                reason_code="EMPTY_INVENTORY",
                error_message="Legacy ALL_8_ACCOUNTS adapter found zero enabled identities; job is blocked.",
                selection_mode="legacy_compat" if selection_mode == "legacy_compat" else "legacy_all_8_adapter",
                max_identities=min(max_identities, LEGACY_ALL_8_MAX),
                selected_identities=(),
                excluded_identities=tuple({"id": d.id, "reason": d.status} for d in disabled_inventory),
                counts=build_default_counts(
                    requested_count=len(ordered_inventory),
                    eligible_count=0,
                    excluded_count=len(disabled_inventory),
                ),
                legacy_adapter_used=True,
            )

        effective_legacy_cap = min(max_identities, LEGACY_ALL_8_MAX)
        selected_legacy = tuple(enabled_inventory[:effective_legacy_cap])
        over_legacy = enabled_inventory[effective_legacy_cap:]
        exclusions = [
            {"id": d.id, "reason": d.status} for d in disabled_inventory
        ] + [
            {"id": o.id, "reason": "legacy_8_bound_no_silent_expansion"} for o in over_legacy
        ]
        return AccountSelectionPlan(
            ok=True,
            job_status="ready",
            reason_code="LEGACY_ALL_8_COMPATIBILITY_BOUNDED",
            error_message=None,
            selection_mode="legacy_compat" if selection_mode == "legacy_compat" else "legacy_all_8_adapter",
            max_identities=effective_legacy_cap,
            selected_identities=selected_legacy,
            excluded_identities=tuple(exclusions),
            counts=build_default_counts(
                requested_count=len(enabled_inventory),
                eligible_count=len(selected_legacy),
                excluded_count=len(exclusions),
            ),
            legacy_adapter_used=True,
            migration_guidance=(
                "Running under bounded legacy ALL_8_ACCOUNTS adapter (capped at 8 identities; "
                "never expanded to 20). Migrate to explicit_list or all_approved."
            ),
        )

    # 7. Mode: `all_approved` (C-001, C-002)
    if selection_mode == "all_approved":
        disabled_exclusions = [{"id": d.id, "reason": d.status} for d in disabled_inventory]
        if len(enabled_inventory) > max_identities:
            overflow = enabled_inventory[max_identities:]
            overflow_exclusions = [{"id": o.id, "reason": "exceeds_limit"} for o in overflow]
            all_exclusions = disabled_exclusions + overflow_exclusions
            return AccountSelectionPlan(
                ok=False,
                job_status="invalid",
                reason_code="IDENTITY_LIMIT_EXCEEDED",
                error_message=(
                    f"Approved enabled inventory has {len(enabled_inventory)} identities, exceeding "
                    f"configured max_identities={max_identities} (excluded_count={len(overflow)}). "
                    "Silent truncation is forbidden; pass selection_mode='explicit_list' within the limit."
                ),
                selection_mode=selection_mode,
                max_identities=max_identities,
                selected_identities=(),
                excluded_identities=tuple(all_exclusions),
                counts=build_default_counts(
                    requested_count=len(enabled_inventory),
                    eligible_count=len(enabled_inventory),
                    excluded_count=len(overflow_exclusions),
                ),
            )
        return AccountSelectionPlan(
            ok=True,
            job_status="ready",
            reason_code="OK",
            error_message=None,
            selection_mode=selection_mode,
            max_identities=max_identities,
            selected_identities=tuple(enabled_inventory),
            excluded_identities=tuple(disabled_exclusions),
            counts=build_default_counts(
                requested_count=len(enabled_inventory),
                eligible_count=len(enabled_inventory),
                excluded_count=len(disabled_exclusions),
            ),
        )

    # 8. Mode: `single_identity` or `explicit_list` (C-001, C-002, C-003)
    if selection_mode == "single_identity":
        if single_id is not None:
            raw_requested = [single_id]
        elif requested_ids is not None:
            raw_requested = list(requested_ids)
        else:
            raw_requested = []
        if len(raw_requested) != 1:
            return AccountSelectionPlan(
                ok=False,
                job_status="invalid",
                reason_code="INVALID_IDENTITY_SELECTION",
                error_message="selection_mode='single_identity' requires exactly one opaque identity ID.",
                selection_mode=selection_mode,
                max_identities=max_identities,
                selected_identities=(),
                excluded_identities=(),
                counts=build_default_counts(requested_count=len(raw_requested), excluded_count=len(raw_requested)),
            )
    else:
        raw_requested = list(requested_ids) if requested_ids is not None else []
        if len(raw_requested) == 0:
            return AccountSelectionPlan(
                ok=False,
                job_status="blocked",
                reason_code="EMPTY_SELECTION",
                error_message="selection_mode='explicit_list' received an empty requested_ids list; job is blocked.",
                selection_mode=selection_mode,
                max_identities=max_identities,
                selected_identities=(),
                excluded_identities=(),
                counts=build_default_counts(requested_count=0, eligible_count=0, excluded_count=0),
            )

    seen_req: set[str] = set()
    valid_selected: list[ApprovedIdentity] = []
    exclusions: list[dict[str, Any]] = []

    for raw_id in raw_requested:
        clean_id = str(raw_id or "").strip()
        if _contains_email(clean_id):
            exclusions.append({"id": "[REDACTED_EMAIL]", "reason": "raw_email_rejected"})
            continue
        if not is_valid_opaque_id(clean_id):
            exclusions.append({"id": clean_id or "<empty>", "reason": "invalid_format"})
            continue
        if clean_id in seen_req:
            exclusions.append({"id": clean_id, "reason": "duplicate"})
            continue
        seen_req.add(clean_id)
        ident = by_id.get(clean_id)
        if ident is None:
            exclusions.append({"id": clean_id, "reason": "unknown"})
            continue
        if not ident.is_eligible:
            exclusions.append({"id": clean_id, "reason": "disabled"})
            continue
        valid_selected.append(ident)

    # Check invalid/duplicate/disabled/unknown entries (C-003)
    if exclusions:
        return AccountSelectionPlan(
            ok=False,
            job_status="invalid",
            reason_code="INVALID_IDENTITY_SELECTION",
            error_message=(
                f"Selection rejected due to {len(exclusions)} invalid/duplicate/disabled/unknown identity ID(s)."
            ),
            selection_mode=selection_mode,
            max_identities=max_identities,
            selected_identities=(),
            excluded_identities=tuple(exclusions),
            counts=build_default_counts(
                requested_count=len(raw_requested),
                eligible_count=len(valid_selected),
                excluded_count=len(exclusions),
            ),
        )

    # Check max_identities limit (C-002 — NEVER silently truncate! For legacy_compat enforce <= 8 cap!)
    effective_limit = min(max_identities, LEGACY_ALL_8_MAX) if selection_mode == "legacy_compat" else max_identities
    if len(valid_selected) > effective_limit:
        overflow = valid_selected[effective_limit:]
        overflow_exclusions = tuple({"id": o.id, "reason": "exceeds_limit"} for o in overflow)
        return AccountSelectionPlan(
            ok=False,
            job_status="invalid",
            reason_code="IDENTITY_LIMIT_EXCEEDED",
            error_message=(
                f"Requested {len(valid_selected)} identities exceeds configured limit {effective_limit} "
                f"(excluded_count={len(overflow)}). Silent truncation is forbidden."
            ),
            selection_mode=selection_mode,
            max_identities=effective_limit,
            selected_identities=(),
            excluded_identities=overflow_exclusions,
            counts=build_default_counts(
                requested_count=len(raw_requested),
                eligible_count=len(valid_selected),
                excluded_count=len(overflow_exclusions),
            ),
            legacy_adapter_used=(selection_mode == "legacy_compat"),
        )

    is_legacy_mode = selection_mode == "legacy_compat"
    return AccountSelectionPlan(
        ok=True,
        job_status="ready",
        reason_code="LEGACY_ALL_8_COMPATIBILITY_BOUNDED" if is_legacy_mode else "OK",
        error_message=None,
        selection_mode=selection_mode,
        max_identities=effective_limit,
        selected_identities=tuple(valid_selected),
        excluded_identities=(),
        counts=build_default_counts(
            requested_count=len(raw_requested),
            eligible_count=len(valid_selected),
            excluded_count=0,
        ),
        legacy_adapter_used=is_legacy_mode,
    )


@dataclass
class IdentityExecutionRecord:
    """Mutable per-identity lifecycle and outcome tracker for one job attempt."""

    opaque_id: str
    sequence_no: int
    state: str = "planned"
    session_verified: bool = False
    anonymous_smoke: bool = False
    verified_pid: Optional[int] = None
    verification_evidence: Optional[dict[str, Any]] = None
    reverification_count: int = 0
    reason_code: Optional[str] = None
    error_message: Optional[str] = None
    case_results: list[dict[str, Any]] = field(default_factory=list)
    started_at: Optional[str] = None
    completed_at: Optional[str] = None
    checkpoint_at: Optional[str] = None

    def transition(
        self,
        next_state: str,
        *,
        reason_code: Optional[str] = None,
        error_message: Optional[str] = None,
        timestamp: Optional[str] = None,
    ) -> None:
        if next_state not in IDENTITY_LIFECYCLE_STATES:
            raise LifecycleTransitionError(f"Unknown lifecycle state '{next_state}'.")
        allowed = VALID_LIFECYCLE_TRANSITIONS.get(self.state, frozenset())
        if next_state not in allowed:
            raise LifecycleTransitionError(
                f"Invalid lifecycle transition for {self.opaque_id}: {self.state} -> {next_state}"
            )
        if next_state == "running" and not self.session_verified and not self.anonymous_smoke:
            raise LifecycleTransitionError(
                f"Cannot enter 'running' for {self.opaque_id} without verified session or authorized anonymous_smoke."
            )
        if next_state == "completed" and not self.session_verified and not self.anonymous_smoke:
            raise LifecycleTransitionError(
                f"Cannot mark {self.opaque_id} 'completed' without session verification (C-006/C-008)."
            )

        ts = timestamp or _utc_now_iso()
        if self.state == "planned" and self.started_at is None:
            self.started_at = ts
        self.state = next_state
        if reason_code is not None:
            self.reason_code = reason_code
        if error_message is not None:
            self.error_message = error_message
        if next_state in TERMINAL_LIFECYCLE_STATES:
            self.completed_at = ts

    def mark_verified(
        self,
        *,
        observed_pid: Optional[int],
        method: str,
        evidence: Optional[dict[str, Any]] = None,
        timestamp: Optional[str] = None,
    ) -> None:
        ts = timestamp or _utc_now_iso()
        if self.verification_evidence is not None:
            self.reverification_count += 1
        self.session_verified = True
        self.anonymous_smoke = False
        self.verified_pid = observed_pid
        self.verification_evidence = {
            "expected_opaque_id": self.opaque_id,
            "observed_opaque_id": self.opaque_id,
            "observed_pid": observed_pid,
            "method": method,
            "verified_at": ts,
            **(evidence or {}),
        }
        self.transition("verified", timestamp=ts)

    def invalidate_verification(self, reason: str = "app_restart_pid_changed", *, timestamp: Optional[str] = None) -> None:
        """Invalidate prior verification on app restart / PID change (C-008)."""
        self.session_verified = False
        self.verified_pid = None
        if self.state in ("verified", "running"):
            self.transition("awaiting_identity", reason_code=reason, timestamp=timestamp)

    @property
    def is_terminal(self) -> bool:
        return self.state in TERMINAL_LIFECYCLE_STATES

    def to_public_dict(self) -> dict[str, Any]:
        return {
            "opaque_id": self.opaque_id,
            "sequence_no": self.sequence_no,
            "lifecycle_state": self.state,
            "session_verified": self.session_verified,
            "anonymous_smoke": self.anonymous_smoke,
            "verified_pid": self.verified_pid,
            "reverification_count": self.reverification_count,
            "verification_evidence": self.verification_evidence,
            "block_or_fail_reason": self.reason_code,
            "reason_code": self.reason_code,
            "error_message": self.error_message,
            "case_results": list(self.case_results),
            "cases": list(self.case_results),
            "started_at": self.started_at,
            "completed_at": self.completed_at,
            "checkpoint_at": self.checkpoint_at,
        }

    @classmethod
    def from_checkpoint_dict(cls, data: Mapping[str, Any]) -> "IdentityExecutionRecord":
        return cls(
            opaque_id=str(data["opaque_id"]),
            sequence_no=int(data.get("sequence_no", 1)),
            state=str(data.get("lifecycle_state") or data.get("state") or "planned"),
            session_verified=bool(data.get("session_verified", False)),
            anonymous_smoke=bool(data.get("anonymous_smoke", False)),
            verified_pid=data.get("verified_pid"),
            verification_evidence=data.get("verification_evidence"),
            reverification_count=int(data.get("reverification_count", 0)),
            reason_code=data.get("reason_code") or data.get("block_or_fail_reason"),
            error_message=data.get("error_message"),
            case_results=list(data.get("case_results") or []),
            started_at=data.get("started_at"),
            completed_at=data.get("completed_at"),
            checkpoint_at=data.get("checkpoint_at"),
        )


class AccountRunLedger:
    """Tracks all planned identities and computes honest separated counts & aggregate job outcome."""

    def __init__(self, plan: AccountSelectionPlan):
        self.plan = plan
        self.records: list[IdentityExecutionRecord] = [
            IdentityExecutionRecord(opaque_id=ident.id, sequence_no=idx + 1)
            for idx, ident in enumerate(plan.selected_identities)
        ]
        self._by_id: dict[str, IdentityExecutionRecord] = {r.opaque_id: r for r in self.records}

    def get(self, opaque_id: str) -> Optional[IdentityExecutionRecord]:
        return self._by_id.get(opaque_id)

    def register_standby_identity(self, opaque_id: str) -> IdentityExecutionRecord:
        """Register a standby failover identity promoted during V12-D auto-quarantine failover."""
        existing = self._by_id.get(opaque_id)
        if existing is not None:
            return existing
        rec = IdentityExecutionRecord(opaque_id=opaque_id, sequence_no=len(self.records) + 1)
        self.records.append(rec)
        self._by_id[opaque_id] = rec
        return rec

    def restore_checkpoint(self, checkpoint_dict: Mapping[str, Any]) -> bool:
        """Restore a terminal checkpoint record so crash recovery never duplicates completed work (C-019)."""
        rec = IdentityExecutionRecord.from_checkpoint_dict(checkpoint_dict)
        if rec.opaque_id not in self._by_id or not rec.is_terminal:
            return False
        idx = next(i for i, r in enumerate(self.records) if r.opaque_id == rec.opaque_id)
        rec.sequence_no = self.records[idx].sequence_no
        self.records[idx] = rec
        self._by_id[rec.opaque_id] = rec
        return True

    def compute_counts(self) -> dict[str, int]:
        attempted = 0
        verified = 0
        completed_verified = 0
        anonymous_smoke = 0
        skipped = 0
        failed = 0
        blocked = 0
        cancelled = 0

        for r in self.records:
            if r.state != "planned":
                attempted += 1
            if r.session_verified:
                verified += 1
            if r.state == "completed":
                if r.session_verified and not r.anonymous_smoke:
                    completed_verified += 1
                elif r.anonymous_smoke:
                    # Separately labeled anonymous smoke NEVER counts as identity-specific QA completion!
                    anonymous_smoke += 1
                else:
                    blocked += 1
            elif r.state == "failed":
                failed += 1
            elif r.state == "skipped":
                skipped += 1
            elif r.state == "blocked":
                blocked += 1
            elif r.state == "cancelled":
                cancelled += 1

        return build_default_counts(
            requested_count=self.plan.counts["requested_count"],
            eligible_count=self.plan.counts["eligible_count"],
            excluded_count=self.plan.counts["excluded_count"],
            attempted_count=attempted,
            verified_count=verified,
            completed_count=completed_verified,
            anonymous_smoke_count=anonymous_smoke,
            skipped_count=skipped,
            failed_count=failed,
            blocked_count=blocked,
            cancelled_count=cancelled,
        )

    def compute_aggregate_outcome(self) -> str:
        """
        Derive honest aggregate job status (`complete` | `partial` | `failed` | `blocked` | `cancelled`)
        strictly from per-identity outcomes (`03_CLOUD_AND_OPERATIONS.md`, C-026).
        """
        counts = self.compute_counts()
        eligible = counts["eligible_count"]
        completed = counts["completed_count"]
        anon = counts["anonymous_smoke_count"]
        failed = counts["failed_count"]
        blocked = counts["blocked_count"]
        skipped = counts["skipped_count"]
        cancelled = counts["cancelled_count"]

        if eligible == 0:
            return "blocked"
        if completed == eligible and failed == 0 and blocked == 0 and skipped == 0 and cancelled == 0:
            return "complete"
        if completed > 0:
            return "partial"
        # Zero verified identity-specific completions (aligned with server hardware_v12c.js:1391):
        # Separately labeled anonymous_smoke runs stay tracked in `anonymous_smoke_count` without
        # upgrading identity-specific aggregate_outcome out of `blocked`.
        if cancelled > 0 and failed == 0 and blocked == 0 and anon == 0:
            return "cancelled"
        if failed > 0:
            return "failed"
        if cancelled > 0 and blocked == 0 and anon == 0:
            return "cancelled"
        return "blocked"


def load_local_identity_mapping(env_file_path: Union[str, Path]) -> dict[str, Any]:
    """
    Load local-only device serial & opaque-ID -> local selector mapping from gitignored `.env.v12c.local`.
    Supports either JSON or KEY=VALUE lines. Returned mapping stays strictly in-memory for local
    hardware runs and must NEVER be written to tracked files, cloud payloads, or logs.
    """
    path = Path(env_file_path)
    if not path.exists():
        return {"adb_serial": None, "identity_map": {}, "raw_secrets_to_redact": []}

    raw_text = path.read_text(encoding="utf-8").strip()
    if not raw_text:
        return {"adb_serial": None, "identity_map": {}, "raw_secrets_to_redact": []}

    parsed_kv: dict[str, str] = {}
    if raw_text.startswith("{"):
        data = json.loads(raw_text)
        serial = str(data.get("adb_serial") or data.get("GOOTESTER_ADB_SERIAL") or "").strip() or None
        raw_map = data.get("identity_map") or {}
        ident_map = {str(k): str(v) for k, v in raw_map.items() if is_valid_opaque_id(str(k))}
    else:
        for line in raw_text.splitlines():
            clean = line.strip()
            if not clean or clean.startswith("#") or "=" not in clean:
                continue
            k, v = clean.split("=", 1)
            parsed_kv[k.strip()] = v.strip().strip('"').strip("'")
        serial = parsed_kv.get("GOOTESTER_ADB_SERIAL") or None
        ident_map = {}
        map_json = parsed_kv.get("GOOTESTER_LOCAL_IDENTITY_MAP_JSON")
        if map_json:
            loaded = json.loads(map_json)
            if isinstance(loaded, dict):
                ident_map = {str(k): str(v) for k, v in loaded.items() if is_valid_opaque_id(str(k))}
        for k, v in parsed_kv.items():
            if k.startswith("QA_ID_"):
                opaque = k[len("QA_ID_"):].lower()
                if is_valid_opaque_id(opaque):
                    ident_map[opaque] = v

    secrets_to_redact: list[str] = []
    if serial:
        secrets_to_redact.append(serial)
    for v in ident_map.values():
        if v:
            secrets_to_redact.append(v)

    return {
        "adb_serial": serial,
        "identity_map": ident_map,
        "raw_secrets_to_redact": secrets_to_redact,
    }
