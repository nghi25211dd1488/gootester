import React, { useState } from "react";
import { Button, EmptyState } from "../../components";

export interface SeriesPoint {
  label: string;
  value: number;
  secondaryValue?: number;
}

export interface OpsLineChartProps {
  title: string;
  unitLabel: string;
  points: SeriesPoint[];
  formatValue: (v: number) => string;
  secondaryLabel?: string;
  formatSecondary?: (v: number) => string;
  emptyTitle?: string;
  emptyDescription?: string;
}

export const OpsLineChart: React.FC<OpsLineChartProps> = ({
  title,
  unitLabel,
  points,
  formatValue,
  secondaryLabel,
  formatSecondary,
  emptyTitle = "No measured datapoints yet",
  emptyDescription = "Charts render strictly from verified records. No synthetic series are generated."
}) => {
  const [showTable, setShowTable] = useState(false);

  if (points.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} illustration="report" />;
  }

  const width = 560;
  const height = 180;
  const padX = 36;
  const padY = 20;
  const maxVal = Math.max(1, ...points.map((p) => p.value));
  const stepX = points.length > 1 ? (width - padX * 2) / (points.length - 1) : 0;

  const coords = points.map((p, idx) => {
    const x = points.length > 1 ? padX + idx * stepX : width / 2;
    const y = height - padY - (p.value / maxVal) * (height - padY * 2);
    return { x, y, ...p };
  });

  const linePath = coords.map((c, i) => `${i === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(" ");
  const areaPath =
    coords.length > 1
      ? `${linePath} L ${coords[coords.length - 1]!.x.toFixed(1)} ${(height - padY).toFixed(1)} L ${coords[0]!.x.toFixed(1)} ${(height - padY).toFixed(1)} Z`
      : "";

  return (
    <div className="ops-chart-wrap">
      <div className="gt-row-between">
        <span className="gt-small gt-muted">Unit: {unitLabel}</span>
        <Button
          variant="ghost"
          size="sm"
          aria-expanded={showTable}
          aria-label={showTable ? `Hide data table for ${title}` : `View accessible table for ${title}`}
          onClick={() => setShowTable((prev) => !prev)}
        >
          {showTable ? "Hide data table" : "View accessible table"}
        </Button>
      </div>

      <svg
        className="ops-chart-svg"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`${title} chart (${points.length} data points)`}
      >
        <line x1={padX} y1={height - padY} x2={width - padX} y2={height - padY} stroke="#D5D9CE" strokeWidth="1" />
        <line x1={padX} y1={padY} x2={width - padX} y2={padY} stroke="#F0F1E8" strokeWidth="1" />
        {areaPath ? <path d={areaPath} fill="#EBF9CC" opacity="0.7" /> : null}
        {coords.length > 1 ? (
          <path d={linePath} fill="none" stroke="#237A2A" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        ) : null}
        {coords.map((c) => (
          <circle key={c.label} cx={c.x} cy={c.y} r="3.5" fill="#237A2A" stroke="#FFFFFF" strokeWidth="1.5">
            <title>{`${c.label}: ${formatValue(c.value)}`}</title>
          </circle>
        ))}
        <text x={padX} y={height - 4} fontSize="11" fill="#525D54">
          {points[0]?.label}
        </text>
        {points.length > 1 ? (
          <text x={width - padX} y={height - 4} fontSize="11" fill="#525D54" textAnchor="end">
            {points[points.length - 1]?.label}
          </text>
        ) : null}
        <text x={padX - 4} y={padY + 4} fontSize="11" fill="#525D54" textAnchor="end">
          {formatValue(maxVal)}
        </text>
      </svg>

      {showTable ? (
        <div className="gt-table-region">
          <table className="gt-table">
            <caption>{title} — tabular data</caption>
            <thead>
              <tr>
                <th scope="col">Date / Period</th>
                <th scope="col">{unitLabel}</th>
                {secondaryLabel ? <th scope="col">{secondaryLabel}</th> : null}
              </tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.label}>
                  <td className="gt-mono">{p.label}</td>
                  <td>{formatValue(p.value)}</td>
                  {secondaryLabel ? (
                    <td>
                      {p.secondaryValue !== undefined && formatSecondary
                        ? formatSecondary(p.secondaryValue)
                        : p.secondaryValue ?? "—"}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
};

export interface DonutSlice {
  id: string;
  label: string;
  value: number;
  swatchClass: "ops-swatch-success" | "ops-swatch-lime" | "ops-swatch-warning" | "ops-swatch-danger" | "ops-swatch-info" | "ops-swatch-muted";
  strokeColor: string;
  formattedValue?: string;
}

export interface OpsDonutChartProps {
  title: string;
  centerValue: string;
  centerLabel: string;
  slices: DonutSlice[];
  emptyTitle?: string;
  emptyDescription?: string;
}

export const OpsDonutChart: React.FC<OpsDonutChartProps> = ({
  title,
  centerValue,
  centerLabel,
  slices,
  emptyTitle = "No recorded items",
  emptyDescription = "Breakdown appears once verified records exist."
}) => {
  const [showTable, setShowTable] = useState(false);
  const total = slices.reduce((sum, s) => sum + Math.max(0, s.value), 0);

  if (total <= 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} illustration="report" />;
  }

  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="ops-chart-wrap">
      <div className="ops-donut-layout">
        <svg
          width="160"
          height="160"
          viewBox="0 0 160 160"
          role="img"
          aria-label={`${title}: ${centerValue} ${centerLabel}`}
        >
          <circle cx="80" cy="80" r={radius} fill="none" stroke="#F0F1E8" strokeWidth="20" />
          {slices
            .filter((s) => s.value > 0)
            .map((slice) => {
              const frac = slice.value / total;
              const segLen = frac * circumference;
              const dashArray = `${segLen.toFixed(2)} ${(circumference - segLen).toFixed(2)}`;
              const dashOffset = -offset;
              offset += segLen;
              return (
                <circle
                  key={slice.id}
                  cx="80"
                  cy="80"
                  r={radius}
                  fill="none"
                  stroke={slice.strokeColor}
                  strokeWidth="20"
                  strokeDasharray={dashArray}
                  strokeDashoffset={dashOffset.toFixed(2)}
                  transform="rotate(-90 80 80)"
                >
                  <title>{`${slice.label}: ${slice.formattedValue ?? slice.value} (${(frac * 100).toFixed(1)}%)`}</title>
                </circle>
              );
            })}
          <text x="80" y="76" textAnchor="middle" fontSize="20" fontWeight="700" fill="#151A16">
            {centerValue}
          </text>
          <text x="80" y="96" textAnchor="middle" fontSize="12" fill="#525D54">
            {centerLabel}
          </text>
        </svg>

        <ul className="ops-legend-list">
          {slices.map((slice) => {
            const pct = total > 0 ? ((slice.value / total) * 100).toFixed(1) : "0.0";
            return (
              <li key={slice.id} className="ops-legend-row">
                <span className="ops-legend-label">
                  <span className={`ops-swatch ${slice.swatchClass}`} aria-hidden="true" />
                  <span>{slice.label}</span>
                </span>
                <span className="gt-mono">
                  {slice.formattedValue ?? slice.value} ({pct}%)
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="gt-row-between">
        <span className="gt-small gt-muted">Denominator: {total}</span>
        <Button
          variant="ghost"
          size="sm"
          aria-expanded={showTable}
          aria-label={showTable ? `Hide table for ${title}` : `View accessible table for ${title}`}
          onClick={() => setShowTable((p) => !p)}
        >
          {showTable ? "Hide table" : "View accessible table"}
        </Button>
      </div>

      {showTable ? (
        <div className="gt-table-region">
          <table className="gt-table">
            <caption>{title} — tabular breakdown</caption>
            <thead>
              <tr>
                <th scope="col">Category</th>
                <th scope="col">Value</th>
                <th scope="col">Share</th>
              </tr>
            </thead>
            <tbody>
              {slices.map((slice) => (
                <tr key={slice.id}>
                  <td>{slice.label}</td>
                  <td>{slice.formattedValue ?? slice.value}</td>
                  <td>{((slice.value / total) * 100).toFixed(1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
};

export interface OpsBarChartProps {
  title: string;
  unitLabel: string;
  points: SeriesPoint[];
  formatValue: (v: number) => string;
  emptyTitle?: string;
  emptyDescription?: string;
}

export const OpsBarChart: React.FC<OpsBarChartProps> = ({
  title,
  unitLabel,
  points,
  formatValue,
  emptyTitle = "No measured records yet",
  emptyDescription = "Bar chart displays strictly measured records once available."
}) => {
  const [showTable, setShowTable] = useState(false);

  if (points.length === 0) {
    return <EmptyState title={emptyTitle} description={emptyDescription} illustration="report" />;
  }

  const width = 560;
  const height = 180;
  const padX = 36;
  const padY = 20;
  const maxVal = Math.max(1, ...points.map((p) => p.value));
  const innerW = width - padX * 2;
  const slotW = innerW / points.length;
  const barW = Math.max(6, Math.min(28, slotW * 0.65));

  return (
    <div className="ops-chart-wrap">
      <div className="gt-row-between">
        <span className="gt-small gt-muted">Unit: {unitLabel}</span>
        <Button
          variant="ghost"
          size="sm"
          aria-expanded={showTable}
          aria-label={showTable ? `Hide data table for ${title}` : `View accessible table for ${title}`}
          onClick={() => setShowTable((p) => !p)}
        >
          {showTable ? "Hide data table" : "View accessible table"}
        </Button>
      </div>

      <svg
        className="ops-chart-svg"
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`${title} bar chart (${points.length} periods)`}
      >
        <line x1={padX} y1={height - padY} x2={width - padX} y2={height - padY} stroke="#D5D9CE" strokeWidth="1" />
        {points.map((p, idx) => {
          const barH = (p.value / maxVal) * (height - padY * 2);
          const x = padX + idx * slotW + (slotW - barW) / 2;
          const y = height - padY - barH;
          return (
            <rect key={p.label} x={x} y={y} width={barW} height={Math.max(2, barH)} rx="3" fill="#ACE82E" stroke="#237A2A" strokeWidth="1">
              <title>{`${p.label}: ${formatValue(p.value)}`}</title>
            </rect>
          );
        })}
        <text x={padX} y={height - 4} fontSize="11" fill="#525D54">
          {points[0]?.label}
        </text>
        {points.length > 1 ? (
          <text x={width - padX} y={height - 4} fontSize="11" fill="#525D54" textAnchor="end">
            {points[points.length - 1]?.label}
          </text>
        ) : null}
        <text x={padX - 4} y={padY + 4} fontSize="11" fill="#525D54" textAnchor="end">
          {formatValue(maxVal)}
        </text>
      </svg>

      {showTable ? (
        <div className="gt-table-region">
          <table className="gt-table">
            <caption>{title} — tabular data</caption>
            <thead>
              <tr>
                <th scope="col">Date / Period</th>
                <th scope="col">{unitLabel}</th>
              </tr>
            </thead>
            <tbody>
              {points.map((p) => (
                <tr key={p.label}>
                  <td className="gt-mono">{p.label}</td>
                  <td>{formatValue(p.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
};

