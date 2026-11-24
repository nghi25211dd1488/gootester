import React, { useRef } from "react";
import type { TabsProps } from "../design/component-contracts";
import { SafeLink, cx } from "./utils";

/**
 * Accessible Tabs component supporting both route-based navigation (when tabs have href)
 * and interactive WAI-ARIA tablists (role="tablist" + ArrowLeft/ArrowRight/Home/End keys).
 */
export const Tabs: React.FC<TabsProps> = ({
  tabs,
  activeId,
  onSelect,
  ariaLabel = "Section navigation"
}) => {
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const isRouteNav = tabs.some((tab) => Boolean(tab.href));

  if (isRouteNav) {
    return (
      <nav aria-label={ariaLabel} className="gt-tabs">
        {tabs.map((tab) => {
          const isActive = tab.id === activeId;
          return (
            <SafeLink
              key={tab.id}
              to={tab.href || "#"}
              className={cx("gt-tab", isActive && "gt-tab--active")}
              aria-current={isActive ? "page" : undefined}
            >
              <span>{tab.label}</span>
              {tab.badge !== undefined ? <span className="gt-tab__badge">{tab.badge}</span> : null}
            </SafeLink>
          );
        })}
      </nav>
    );
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, currentIndex: number) => {
    if (tabs.length === 0) return;
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") {
      nextIndex = (currentIndex + 1) % tabs.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = tabs.length - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      const targetTab = tabs[nextIndex];
      if (targetTab) {
        onSelect?.(targetTab.id);
        tabRefs.current[nextIndex]?.focus();
      }
    }
  };

  return (
    <div role="tablist" aria-label={ariaLabel} className="gt-tabs">
      {tabs.map((tab, index) => {
        const isActive = tab.id === activeId;
        return (
          <button
            key={tab.id}
            ref={(el) => {
              tabRefs.current[index] = el;
            }}
            type="button"
            role="tab"
            id={`tab-${tab.id}`}
            aria-selected={isActive}
            tabIndex={isActive ? 0 : -1}
            className={cx("gt-tab", isActive && "gt-tab--active")}
            onClick={() => onSelect?.(tab.id)}
            onKeyDown={(e) => handleKeyDown(e, index)}
          >
            <span>{tab.label}</span>
            {tab.badge !== undefined ? <span className="gt-tab__badge">{tab.badge}</span> : null}
          </button>
        );
      })}
    </div>
  );
};
