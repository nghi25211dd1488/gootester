import React, { useState } from "react";
import { Cpu, Lock, ShieldCheck, Smartphone } from "lucide-react";
import { CANONICAL_GOOGLE_GROUP } from "../../../src/lib/seo_titles.js";

export interface BentoCohortWorkbenchProps {
  paused?: boolean;
}

type CohortMode = "basic" | "standard" | "dropout";
type SlotVariant = "active" | "buffer-active" | "locked" | "dropped" | "backfill";

interface CohortSlot {
  readonly id: string;
  readonly model: string;
  readonly osTag: "A15" | "A14";
  readonly osLabel: string;
  readonly isBuffer: boolean;
}

const COHORT_SLOTS: readonly CohortSlot[] = [
  { id: "01", model: "Pixel 8", osTag: "A15", osLabel: "Android 15", isBuffer: false },
  { id: "02", model: "Galaxy S24", osTag: "A15", osLabel: "Android 15", isBuffer: false },
  { id: "03", model: "OnePlus 12", osTag: "A15", osLabel: "Android 15", isBuffer: false },
  { id: "04", model: "Xiaomi 14", osTag: "A14", osLabel: "Android 14", isBuffer: false },
  { id: "05", model: "Galaxy A55", osTag: "A14", osLabel: "Android 14", isBuffer: false },
  { id: "06", model: "Pixel 7a", osTag: "A15", osLabel: "Android 15", isBuffer: false },
  { id: "07", model: "Moto Edge", osTag: "A14", osLabel: "Android 14", isBuffer: false },
  { id: "08", model: "Nothing 2a", osTag: "A14", osLabel: "Android 14", isBuffer: false },
  { id: "09", model: "Vivo V30", osTag: "A14", osLabel: "Android 14", isBuffer: false },
  { id: "10", model: "Oppo Reno", osTag: "A14", osLabel: "Android 14", isBuffer: false },
  { id: "11", model: "Realme GT", osTag: "A15", osLabel: "Android 15", isBuffer: false },
  { id: "12", model: "Xperia 10", osTag: "A14", osLabel: "Android 14", isBuffer: false },
  { id: "13", model: "Standby #13", osTag: "A15", osLabel: "Android 15", isBuffer: true },
  { id: "14", model: "Standby #14", osTag: "A14", osLabel: "Android 14", isBuffer: true },
  { id: "15", model: "Standby #15", osTag: "A14", osLabel: "Android 14", isBuffer: true }
] as const;

interface SlotPresentation {
  readonly variant: SlotVariant;
  readonly statusLabel: string;
  readonly optInState: string;
}

function resolveSlotPresentation(slot: CohortSlot, mode: CohortMode): SlotPresentation {
  if (mode === "basic") {
    if (slot.isBuffer) {
      return {
        variant: "locked",
        statusLabel: "Buffer",
        optInState: `Standby buffer locked on Basic (12) · ${CANONICAL_GOOGLE_GROUP} ready on Standard`
      };
    }
    return {
      variant: "active",
      statusLabel: "Active",
      optInState: `Opted in via ${CANONICAL_GOOGLE_GROUP} · Active`
    };
  }

  if (mode === "dropout") {
    if (slot.id === "07") {
      return {
        variant: "dropped",
        statusLabel: "Dropped Day 6",
        optInState: `Opt-in lost Day 6 (${CANONICAL_GOOGLE_GROUP}) · Backfilled by Standby #13`
      };
    }
    if (slot.id === "13") {
      return {
        variant: "backfill",
        statusLabel: "Auto-Backfill",
        optInState: `Auto-Backfill active via ${CANONICAL_GOOGLE_GROUP} · Streak Shield`
      };
    }
    if (slot.isBuffer) {
      return {
        variant: "buffer-active",
        statusLabel: "Buffer Active",
        optInState: `Standby buffer opted in via ${CANONICAL_GOOGLE_GROUP} · Active`
      };
    }
    return {
      variant: "active",
      statusLabel: "Active",
      optInState: `Opted in via ${CANONICAL_GOOGLE_GROUP} · Active`
    };
  }

  if (slot.isBuffer) {
    return {
      variant: "buffer-active",
      statusLabel: "Buffer Active",
      optInState: `Standby buffer opted in via ${CANONICAL_GOOGLE_GROUP} · +3 Margin`
    };
  }
  return {
    variant: "active",
    statusLabel: "Active",
    optInState: `Opted in via ${CANONICAL_GOOGLE_GROUP} · Active`
  };
}

/**
 * Interactive 15-slot Closed Track Cohort & 14-Day Streak Shield Simulator
 * embedded in the Left Sage Bento card on LandingPage.
 */
export const BentoCohortWorkbench: React.FC<BentoCohortWorkbenchProps> = ({ paused = false }) => {
  const [mode, setMode] = useState<CohortMode>("standard");
  const [selectedSlotId, setSelectedSlotId] = useState<string>("01");

  const selectedSlot = COHORT_SLOTS.find((s) => s.id === selectedSlotId) ?? COHORT_SLOTS[0]!;
  const selectedPres = resolveSlotPresentation(selectedSlot, mode);

  const continuityMeta =
    mode === "basic"
      ? { label: "12 / 12 min · Exact threshold", tone: "exact" as const }
      : mode === "dropout"
        ? { label: "14 / 12 min · Streak Protected", tone: "protected" as const }
        : { label: "15 / 12 min · +3 Buffer Active", tone: "protected" as const };

  return (
    <div
      className="gt-lp-cohort-window"
      data-paused={paused ? "true" : "false"}
      aria-label="Illustrative Closed Track Cohort and 14-Day Streak Shield simulator"
    >
      {/* Window Header Bar */}
      <div className="gt-lp-cohort-topbar">
        <div className="gt-lp-cohort-title-wrap">
          <span className="gt-lp-cohort-led" aria-hidden="true" />
          <span className="gt-lp-cohort-title">Closed Track Cohort</span>
        </div>
        <div className="gt-lp-cohort-badges">
          <code className="gt-lp-cohort-pkg">com.yourapp.android</code>
          <span className="gt-lp-cohort-nopass">
            <Lock size={11} aria-hidden="true" />
            <span>Zero Passwords</span>
          </span>
        </div>
      </div>

      {/* Console Body */}
      <div className="gt-lp-cohort-body">
        <div className="gt-lp-cohort-controls">
          <div className="gt-lp-cohort-modes" role="group" aria-label="Cohort simulation mode">
            <button
              type="button"
              className="gt-lp-cohort-mode-btn"
              aria-pressed={mode === "basic"}
              onClick={() => setMode("basic")}
            >
              Basic (12)
            </button>
            <button
              type="button"
              className="gt-lp-cohort-mode-btn"
              aria-pressed={mode === "standard"}
              onClick={() => setMode("standard")}
            >
              Standard (15)
            </button>
            <button
              type="button"
              className="gt-lp-cohort-mode-btn"
              aria-pressed={mode === "dropout"}
              onClick={() => setMode("dropout")}
            >
              Simulate Dropout
            </button>
          </div>

          <div
            className={`gt-lp-cohort-continuity gt-lp-cohort-continuity--${continuityMeta.tone}`}
            aria-live="polite"
          >
            <span className="gt-lp-cohort-continuity-dot" aria-hidden="true" />
            <span>{continuityMeta.label}</span>
          </div>
        </div>

        {mode === "dropout" ? (
          <div className="gt-lp-cohort-shield-banner" role="status">
            <ShieldCheck size={15} className="gt-lp-cohort-shield-icon" aria-hidden="true" />
            <span>Streak Shield -&gt; Standby #13 auto-activated</span>
          </div>
        ) : null}

        <div className="gt-lp-cohort-matrix" role="group" aria-label="Android cohort device slots">
          {COHORT_SLOTS.map((slot) => {
            const pres = resolveSlotPresentation(slot, mode);
            const isSelected = slot.id === selectedSlot.id;
            return (
              <button
                key={slot.id}
                type="button"
                className={`gt-lp-slot-btn gt-lp-slot-btn--${pres.variant}`}
                aria-pressed={isSelected}
                onClick={() => setSelectedSlotId(slot.id)}
              >
                <span className="gt-lp-slot-top">
                  <span className="gt-lp-slot-id">#{slot.id}</span>
                  <span className="gt-lp-slot-meta">
                    <span className="gt-lp-slot-os">{slot.osTag}</span>
                    <span className={`gt-lp-slot-dot gt-lp-slot-dot--${pres.variant}`} aria-hidden="true" />
                  </span>
                </span>
                <span className="gt-lp-slot-model">{slot.model}</span>
                <span className={`gt-lp-slot-state gt-lp-slot-state--${pres.variant}`}>
                  {pres.statusLabel}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Device Inspector Footer Strip */}
      <div className="gt-lp-cohort-inspector" aria-live="polite">
        <div className="gt-lp-cohort-inspector-head">
          <span className="gt-lp-cohort-inspector-device">
            <Smartphone size={13} aria-hidden="true" />
            <strong>
              #{selectedSlot.id} · {selectedSlot.model}
            </strong>
            <span className="gt-lp-cohort-inspector-os">{selectedSlot.osLabel}</span>
          </span>
          <span className="gt-lp-cohort-arm64-chip">
            <Cpu size={11} aria-hidden="true" />
            <span>Physical ARM64 QA: Tracked apart</span>
          </span>
        </div>
        <p className="gt-lp-cohort-inspector-optin">{selectedPres.optInState}</p>
      </div>
    </div>
  );
};
