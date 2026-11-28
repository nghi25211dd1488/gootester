import React, { useId, useState } from "react";
import { AlertTriangle, Check, CheckCheck } from "lucide-react";
import { CANONICAL_GOOGLE_GROUP } from "../../../src/lib/seo_titles.js";
import { BRAND_ASSETS } from "../assets";

type SignalId = "testers" | "v2" | "crashes" | "page16kb" | "feedback" | "draft";
type CopilotTabId = "q1" | "q2" | "q3";

interface ReadinessSignal {
  readonly id: SignalId;
  readonly label: string;
  readonly points: number;
}

const READINESS_SIGNALS: readonly ReadinessSignal[] = [
  { id: "testers", label: "12+ Opted-In (14d)", points: 20 },
  { id: "v2", label: "Iterative v2 AAB", points: 20 },
  { id: "crashes", label: "0 Fatal Crashes", points: 15 },
  { id: "page16kb", label: "16 KB / API 36", points: 15 },
  { id: "feedback", label: "Human Feedback", points: 15 },
  { id: "draft", label: "3-Q Evidence Draft", points: 15 }
] as const;

interface CopilotTab {
  readonly id: CopilotTabId;
  readonly label: string;
  readonly question: string;
  readonly answer: string;
}

const COPILOT_TABS: readonly CopilotTab[] = [
  {
    id: "q1",
    label: "Q1 Recruitment",
    question: "How was it easy or difficult to recruit testers for your app?",
    answer: `Recruited 15 consented Android testers via ${CANONICAL_GOOGLE_GROUP} across 14+ days on real personal phones — zero Play Console credentials shared.`
  },
  {
    id: "q2",
    label: "Q2 Engagement",
    question: "How did testers use your app and how consistent was engagement?",
    answer:
      "Testers opted into the Closed track, exercised onboarding and core flows, and logged attributable notes by versionCode. Separate physical ARM64 QA logged 0 crashes."
  },
  {
    id: "q3",
    label: "Q3 Changes",
    question: "What changes did you make to your app based on what you learned?",
    answer:
      "Version 1.2.0 resolved the Day-4 onboarding crash flagged in tester feedback, verified 16 KB alignment for API 36, and passed clean ARM64 smoke verification."
  }
] as const;

/**
 * Interactive Play Readiness Score (0–100) & 3-Question Production Answer Co-Pilot
 * embedded in the Right Lavender Bento card on LandingPage.
 */
export const BentoReadinessWorkbench: React.FC = () => {
  const baseId = useId();
  const [activeSignals, setActiveSignals] = useState<Record<SignalId, boolean>>({
    testers: true,
    v2: true,
    crashes: true,
    page16kb: true,
    feedback: true,
    draft: true
  });
  const [activeTabId, setActiveTabId] = useState<CopilotTabId>("q1");

  const score = READINESS_SIGNALS.reduce(
    (sum, signal) => (activeSignals[signal.id] ? sum + signal.points : sum),
    0
  );

  const tierInfo =
    score >= 85
      ? { tone: "strong" as const, label: "Strong evidence kit" }
      : score >= 60
        ? { tone: "fixes" as const, label: "Ship fixes first" }
        : { tone: "risk" as const, label: "High rejection risk" };

  const coachingTip = (() => {
    if (score === 100) {
      return "All 6 Play Readiness signals verified — ready to prepare your Play Console submission.";
    }
    if (!activeSignals.testers && !activeSignals.v2) {
      return "Keep 12+ opted-in testers (14d) and ship an iterative v2 build first.";
    }
    if (!activeSignals.v2) {
      return "Ship an iterative v2 AAB fix from tester feedback before applying.";
    }
    if (!activeSignals.testers) {
      return "Maintain 12+ human testers opted in continuously across all 14+ days.";
    }
    if (!activeSignals.crashes) {
      return "Resolve fatal crashes in ARM64 QA before submitting Production Access.";
    }
    if (!activeSignals.page16kb) {
      return "Verify 16 KB / API 36 native .so alignment prior to Play submission.";
    }
    if (!activeSignals.feedback) {
      return "Collect attributable human tester notes tied to your closed release.";
    }
    if (!activeSignals.draft) {
      return "Draft grounded, version-bound answers for all 3 Play questions.";
    }
    return "Resolve remaining readiness gaps before applying in Play Console.";
  })();

  const toggleSignal = (id: SignalId) => {
    setActiveSignals((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const activeTabIdx = Math.max(
    0,
    COPILOT_TABS.findIndex((t) => t.id === activeTabId)
  );
  const currentTab = COPILOT_TABS[activeTabIdx] ?? COPILOT_TABS[0]!;
  const panelId = `${baseId}-copilot-panel`;

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, currentIdx: number) => {
    let nextIdx: number | null = null;
    if (event.key === "ArrowRight") {
      nextIdx = (currentIdx + 1) % COPILOT_TABS.length;
    } else if (event.key === "ArrowLeft") {
      nextIdx = (currentIdx - 1 + COPILOT_TABS.length) % COPILOT_TABS.length;
    } else if (event.key === "Home") {
      nextIdx = 0;
    } else if (event.key === "End") {
      nextIdx = COPILOT_TABS.length - 1;
    }
    if (nextIdx !== null) {
      event.preventDefault();
      const targetTab = COPILOT_TABS[nextIdx];
      if (targetTab) {
        setActiveTabId(targetTab.id);
        const btn = document.getElementById(`${baseId}-tab-${targetTab.id}`);
        btn?.focus();
      }
    }
  };

  return (
    <div
      className="gt-lp-readiness-card"
      aria-label="Illustrative Play Readiness Score and 3-Question Co-Pilot workbench"
    >
      {/* Top Live Readiness Score Header */}
      <div className="gt-lp-readiness-head">
        <div className="gt-lp-gauge-wrap" aria-hidden="true">
          <svg className="gt-lp-gauge-svg" viewBox="0 0 100 100">
            <circle className="gt-lp-gauge-track" cx="50" cy="50" r="42" />
            <circle
              className={`gt-lp-gauge-arc gt-lp-gauge-arc--${score} gt-lp-gauge-arc--${tierInfo.tone}`}
              cx="50"
              cy="50"
              r="42"
            />
          </svg>
          <span className="gt-lp-gauge-num">{score}</span>
        </div>

        <div className="gt-lp-readiness-meta" aria-live="polite">
          <div className="gt-lp-readiness-score-row">
            <strong className="gt-lp-readiness-score">{score}/100</strong>
            <span className={`gt-lp-readiness-badge gt-lp-readiness-badge--${tierInfo.tone}`}>
              {tierInfo.label}
            </span>
          </div>
          <p className="gt-lp-readiness-tip">{coachingTip}</p>
        </div>
      </div>

      {/* Interactive 6-Signal Readiness Toggle Grid */}
      <div className="gt-lp-signals-grid" role="group" aria-label="Play Readiness signals">
        {READINESS_SIGNALS.map((signal) => {
          const isActive = activeSignals[signal.id];
          return (
            <button
              key={signal.id}
              type="button"
              className="gt-lp-signal-btn"
              aria-pressed={isActive}
              onClick={() => toggleSignal(signal.id)}
            >
              <span className="gt-lp-signal-check" aria-hidden="true">
                {isActive ? <Check size={11} strokeWidth={3} /> : null}
              </span>
              <span className="gt-lp-signal-label">{signal.label}</span>
              <span className="gt-lp-signal-pts">+{signal.points}</span>
            </button>
          );
        })}
      </div>

      {/* Interactive 3-Question Production Answer Co-Pilot */}
      <div className="gt-lp-copilot-box">
        <div
          className="gt-lp-copilot-tablist"
          role="tablist"
          aria-label="Production Access readiness questions"
        >
          {COPILOT_TABS.map((tab, idx) => {
            const isSelected = tab.id === currentTab.id;
            return (
              <button
                key={tab.id}
                id={`${baseId}-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-controls={panelId}
                tabIndex={isSelected ? 0 : -1}
                className="gt-lp-copilot-tab"
                onClick={() => setActiveTabId(tab.id)}
                onKeyDown={(ev) => handleTabKeyDown(ev, idx)}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div
          id={panelId}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${currentTab.id}`}
          className="gt-lp-copilot-panel"
        >
          <div className="gt-lp-copilot-q-bubble">{currentTab.question}</div>

          <div className="gt-lp-copilot-a-wrap">
            <div className="gt-lp-copilot-a-card">
              <div className="gt-lp-copilot-a-head">
                <span className="gt-lp-copilot-a-title">Production Answer Co-Pilot</span>
                <span className="gt-lp-copilot-grounded">Grounded in observed events</span>
              </div>

              <p className="gt-lp-copilot-a-body">{currentTab.answer}</p>

              {currentTab.id === "q3" && !activeSignals.v2 ? (
                <div className="gt-lp-copilot-warning" role="status">
                  <AlertTriangle size={14} className="gt-lp-copilot-warning-icon" aria-hidden="true" />
                  <span>
                    Iterative v2 AAB is toggled off — ship a v2 bug-fix build before applying.
                  </span>
                </div>
              ) : null}

              <span className="gt-lp-copilot-read" aria-hidden="true">
                <CheckCheck size={15} />
              </span>
            </div>

            <img
              src={BRAND_ASSETS.mascotGoo3d.src}
              width={BRAND_ASSETS.mascotGoo3d.width}
              height={BRAND_ASSETS.mascotGoo3d.height}
              alt=""
              aria-hidden="true"
              className="gt-lp-copilot-mascot"
              loading="lazy"
              decoding="async"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
