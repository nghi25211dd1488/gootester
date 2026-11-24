import React from "react";
import type { EmptyStateProps } from "../design/component-contracts";
import { EMPTY_STATE_ASSET_MAP } from "../assets";

/**
 * Accessible empty state with original first-party Goo / spot SVG illustration,
 * truthful explanation, and optional primary action.
 */
export const EmptyState: React.FC<EmptyStateProps> = ({
  title,
  description,
  illustration = "apps",
  action
}) => {
  const asset = EMPTY_STATE_ASSET_MAP[illustration] ?? EMPTY_STATE_ASSET_MAP.apps;

  return (
    <div className="gt-empty">
      <img
        src={asset.src}
        width={asset.width}
        height={asset.height}
        alt=""
        aria-hidden="true"
        loading="lazy"
        className="gt-empty__img"
      />
      <h2 className="gt-empty__title">{title}</h2>
      <p className="gt-empty__desc">{description}</p>
      {action ? <div>{action}</div> : null}
    </div>
  );
};
