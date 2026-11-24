import React from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import type { DataTableProps } from "../design/component-contracts";
import { Button } from "./Button";
import { EmptyState } from "./EmptyState";
import { Skeleton } from "./Skeleton";
import { cx } from "./utils";

/**
 * Accessible DataTable wrapped in a keyboard-focusable role="region" scroll container
 * so wide operational tables never cause full-page horizontal overflow at 320px/390px.
 * Supports aria-sort column sorting, server cursor/offset pagination, loading & empty states.
 */
export function DataTable<T>({
  caption,
  columns,
  rows,
  rowKey,
  isLoading = false,
  emptyTitle = "No records yet",
  emptyDescription = "Matching records will appear here once available.",
  emptyAction,
  sortKey,
  sortDir,
  onSort,
  pagination
}: DataTableProps<T>) {
  if (isLoading) {
    return (
      <div className="gt-table-wrapper" aria-busy="true">
        <Skeleton lines={4} variant="table" />
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <EmptyState
        title={emptyTitle}
        description={emptyDescription}
        action={emptyAction}
      />
    );
  }

  const pageStart = pagination ? pagination.offset + 1 : 1;
  const pageEnd = pagination ? pagination.offset + rows.length : rows.length;

  return (
    <div className="gt-table-wrapper">
      <div
        className="gt-table-region"
        role="region"
        aria-label={caption}
        tabIndex={0}
      >
        <table className="gt-table">
          <caption className="gt-table__caption">{caption}</caption>
          <thead>
            <tr>
              {columns.map((col) => {
                const isSorted = Boolean(col.sortable && sortKey === col.key);
                const ariaSort: React.AriaAttributes["aria-sort"] = col.sortable
                  ? isSorted
                    ? sortDir === "desc"
                      ? "descending"
                      : "ascending"
                    : "none"
                  : undefined;

                return (
                  <th
                    key={col.key}
                    scope="col"
                    aria-sort={ariaSort}
                    className={cx(col.align === "right" && "gt-table__cell--right")}
                  >
                    {col.sortable && onSort ? (
                      <button
                        type="button"
                        className="gt-table__sort-btn"
                        onClick={() => onSort(col.key)}
                      >
                        <span>{col.header}</span>
                        {isSorted ? (
                          sortDir === "desc" ? (
                            <ArrowDown size={14} aria-hidden="true" />
                          ) : (
                            <ArrowUp size={14} aria-hidden="true" />
                          )
                        ) : (
                          <ArrowUpDown size={13} aria-hidden="true" />
                        )}
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={rowKey(row, index)}>
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={cx(col.align === "right" && "gt-table__cell--right")}
                  >
                    {col.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {pagination ? (
        <div className="gt-table__pagination" aria-label={`${caption} pagination`}>
          <span>
            Showing {pageStart}–{pageEnd}
            {typeof pagination.total === "number" ? ` of ${pagination.total}` : ""}
          </span>
          <div className="gt-row">
            <Button
              variant="secondary"
              size="sm"
              disabled={pagination.offset <= 0}
              onClick={pagination.onPrev}
            >
              Previous
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={!pagination.hasNext}
              onClick={pagination.onNext}
            >
              Next
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
