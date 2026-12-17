"use client";

import { useState, useEffect, useCallback, useMemo, Fragment } from "react";
import PropTypes from "prop-types";
import Card from "@/shared/components/Card";
import Badge from "@/shared/components/Badge";
import { USAGE_VALUE_COLUMNS } from "@/shared/utils/usageGrouping";

const fmt = (n) => new Intl.NumberFormat().format(n || 0);
const fmtCost = (n) => `$${(n || 0).toFixed(2)}`;

function fmtTime(iso) {
  if (!iso) return "Never";
  const diffMins = Math.floor((Date.now() - new Date(iso)) / 60000);
  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffMins < 1440) return `${Math.floor(diffMins / 60)}h ago`;
  return new Date(iso).toLocaleDateString();
}

function SortIcon({ field, currentSort, currentOrder }) {
  if (currentSort !== field) return <span className="ml-0.5 shrink-0 text-[10px] opacity-25">↕</span>;
  return <span className="ml-0.5 shrink-0 text-[10px]">{currentOrder === "asc" ? "↑" : "↓"}</span>;
}

SortIcon.propTypes = {
  field: PropTypes.string.isRequired,
  currentSort: PropTypes.string.isRequired,
  currentOrder: PropTypes.string.isRequired,
};

const CELL = "px-3 py-2.5";
const FIXED_COL_WIDTHS = { provider: 12, requests: 9, lastUsed: 10 };
const VALUE_COL_WIDTH = 10;

/**
 * Render 3 token or cost cells based on viewMode
 */
function ValueCells({ item, viewMode, isSummary = false }) {
  if (viewMode === "tokens") {
    return (
      <>
        <td className={`${CELL} text-right text-text-muted`}>
          {isSummary && item.promptTokens === undefined ? "—" : fmt(item.promptTokens)}
        </td>
        <td className={`${CELL} text-right text-text-muted`}>
          {item.cachedTokens ? fmt(item.cachedTokens) : "—"}
        </td>
        <td className={`${CELL} text-right text-text-muted`}>
          {isSummary && item.completionTokens === undefined ? "—" : fmt(item.completionTokens)}
        </td>
        <td className={`${CELL} text-right font-semibold`}>
          {fmt(item.totalTokens)}
        </td>
      </>
    );
  }
  return (
    <>
      <td className={`${CELL} text-right text-text-muted`}>
        {isSummary && item.inputCost === undefined ? "—" : fmtCost(item.inputCost)}
      </td>
      <td className={`${CELL} text-right text-text-muted`}>
        {item.cachedCost ? fmtCost(item.cachedCost) : "—"}
      </td>
      <td className={`${CELL} text-right text-text-muted`}>
        {isSummary && item.outputCost === undefined ? "—" : fmtCost(item.outputCost)}
      </td>
      <td className={`${CELL} text-right`}>
        <span className="text-[13px] font-semibold text-warning">
          {fmtCost(item.totalCost || item.cost)}
        </span>
      </td>
    </>
  );
}

ValueCells.propTypes = {
  item: PropTypes.object.isRequired,
  viewMode: PropTypes.string.isRequired,
  isSummary: PropTypes.bool,
};

/**
 * Reusable sortable usage table with expandable group rows.
 *
 * @param {object} props
 * @param {string} props.title - Table title
 * @param {Array} props.columns - Column definitions [{field, label}]
 * @param {Array} props.groupedData - Grouped data from groupDataByKey
 * @param {string} props.tableType - Table type key for sort URL params
 * @param {string} props.sortBy - Current sort field
 * @param {string} props.sortOrder - Current sort order
 * @param {function} props.onToggleSort - Sort toggle handler
 * @param {string} props.viewMode - "tokens" or "costs"
 * @param {string} props.storageKey - localStorage key for expanded state
 * @param {function} props.renderGroupLabel - Render group summary first cell content
 * @param {function} props.renderDetailCells - Render detail row custom cells (before value cells)
 * @param {function} props.renderSummaryCells - Render summary row cells after group label (placeholder cols)
 * @param {string} props.emptyMessage - Empty state message
 */
export default function UsageTable({
  title,
  columns,
  groupedData,
  tableType,
  sortBy,
  sortOrder,
  onToggleSort,
  viewMode,
  storageKey,
  renderDetailCells,
  renderSummaryCells,
  emptyMessage,
}) {
  const [expanded, setExpanded] = useState(new Set());

  // Load expanded state from localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) setExpanded(new Set(JSON.parse(saved)));
    } catch (e) {
      console.error(`Failed to load ${storageKey}:`, e);
    }
  }, [storageKey]);

  // Save expanded state to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify([...expanded]));
    } catch (e) {
      console.error(`Failed to save ${storageKey}:`, e);
    }
  }, [expanded, storageKey]);

  const toggleGroup = useCallback((groupKey) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      next.has(groupKey) ? next.delete(groupKey) : next.add(groupKey);
      return next;
    });
  }, []);

  const valueColumns = viewMode === "tokens" ? USAGE_VALUE_COLUMNS.tokens : USAGE_VALUE_COLUMNS.costs;

  const totalColSpan = columns.length + valueColumns.length;

  // Percentage widths keep the table inside its frame at any viewport width.
  const colWidths = useMemo(() => {
    const fixedTotal = columns.reduce((sum, col) => sum + (FIXED_COL_WIDTHS[col.field] ?? 0), 0);
    const flexible = columns.filter((col) => FIXED_COL_WIDTHS[col.field] === undefined);
    const share = flexible.length ? (100 - fixedTotal - VALUE_COL_WIDTH * valueColumns.length) / flexible.length : 0;
    return [
      ...columns.map((col) => FIXED_COL_WIDTHS[col.field] ?? share),
      ...valueColumns.map(() => VALUE_COL_WIDTH),
    ];
  }, [columns, valueColumns]);

  return (
    <Card className="overflow-hidden">
      <div className="p-4 border-b border-border bg-bg-subtle/50">
        <h3 className="font-semibold">{title}</h3>
      </div>
      {/* Overview tables become readable, expandable cards below the md breakpoint. */}
      <div className="space-y-3 p-3 md:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="flex min-w-0 items-center gap-2 text-xs text-text-muted">
            Sort by
            <select
              value={sortBy}
              onChange={(event) => onToggleSort(tableType, event.target.value)}
              className="max-w-[180px] rounded-lg border border-border bg-surface p-2 text-base text-text-main"
            >
              {[...columns, ...valueColumns].map((column) => (
                <option key={column.field} value={column.field}>{column.label}</option>
              ))}
            </select>
          </label>
          <button type="button" onClick={() => onToggleSort(tableType, sortBy)}
            className="flex min-h-10 items-center gap-1 rounded-lg border border-border px-3 text-sm text-text-main"
            aria-label="Toggle sort order">
            {sortOrder === "asc" ? "↑ Asc" : "↓ Desc"}
          </button>
        </div>
        {groupedData.length === 0 ? (
          <p className="p-6 text-center text-sm text-text-muted">{emptyMessage}</p>
        ) : groupedData.map((group) => (
          <section key={group.groupKey} className="min-w-0 overflow-hidden rounded-xl border border-border-subtle bg-surface-2/30">
            <button type="button" onClick={() => toggleGroup(group.groupKey)}
              aria-expanded={expanded.has(group.groupKey)}
              className="flex min-h-12 w-full items-center justify-between gap-3 px-3 py-2 text-left">
              <span className="min-w-0 flex-1 break-all text-sm font-semibold text-text-main">{group.groupKey}</span>
              <span className="shrink-0 text-right font-mono text-sm font-semibold text-primary">
                {viewMode === "tokens" ? fmt(group.summary.totalTokens) : fmtCost(group.summary.cost)}
              </span>
              <span className="material-symbols-outlined text-lg text-text-muted">
                {expanded.has(group.groupKey) ? "expand_less" : "expand_more"}
              </span>
            </button>
            <div className="grid grid-cols-3 gap-2 border-t border-border-subtle px-3 py-2 text-xs">
              <div><span className="block text-text-muted">Requests</span><span className="font-medium">{fmt(group.summary.requests)}</span></div>
              <div><span className="block text-text-muted">Input</span><span className="font-medium">{viewMode === "tokens" ? fmt(group.summary.promptTokens) : fmtCost(group.summary.inputCost)}</span></div>
              <div><span className="block text-text-muted">Output</span><span className="font-medium">{viewMode === "tokens" ? fmt(group.summary.completionTokens) : fmtCost(group.summary.outputCost)}</span></div>
            </div>
            {expanded.has(group.groupKey) && (
              <div className="space-y-2 border-t border-border-subtle bg-bg-subtle/30 p-2">
                {group.items.map((item) => (
                  <div key={item.key} className="min-w-0 rounded-lg border border-border-subtle bg-surface p-3">
                    <div className="flex items-start justify-between gap-2">
                      <span className="min-w-0 break-all text-xs font-medium text-text-main">{item.rawModel || item.model || item.accountName || item.keyName || item.key}</span>
                      <span className="shrink-0 font-mono text-xs text-primary">
                        {viewMode === "tokens" ? fmt(item.totalTokens) : fmtCost(item.cost)}
                      </span>
                    </div>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-muted">
                      <span>{fmt(item.requests)} requests</span>
                      <span>Input {viewMode === "tokens" ? fmt(item.promptTokens) : fmtCost(item.inputCost)}</span>
                      <span>Output {viewMode === "tokens" ? fmt(item.completionTokens) : fmtCost(item.outputCost)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        ))}
      </div>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-sm text-left">
          <thead className="bg-bg-subtle/30 text-text-muted uppercase text-xs">
            <tr>
              {columns.map((col) => (
                <th
                  key={col.field}
                  aria-sort={sortBy === col.field ? (sortOrder === "asc" ? "ascending" : "descending") : "none"}
                  className={`whitespace-nowrap border-b border-border-subtle px-3 py-2 font-medium ${col.align === "right" ? "text-right" : ""}`}
                >
                  <button
                    type="button"
                    onClick={() => onToggleSort(tableType, col.field)}
                    className={`inline-flex w-full items-center gap-1 whitespace-nowrap rounded-md px-1 py-0.5 transition-colors hover:bg-black/[0.04] dark:hover:bg-white/[0.06] ${col.align === "right" ? "justify-end" : "justify-start"}`}
                  >
                    {col.label}
                    <SortIcon field={col.field} currentSort={sortBy} currentOrder={sortOrder} />
                  </button>
                </th>
              ))}
              {valueColumns.map((col) => (
                <th
                  key={col.field}
                  aria-sort={sortBy === col.field ? (sortOrder === "asc" ? "ascending" : "descending") : "none"}
                  className="whitespace-nowrap border-b border-border-subtle px-3 py-2 text-right font-medium"
                >
                  <button
                    type="button"
                    onClick={() => onToggleSort(tableType, col.field)}
                    className="inline-flex w-full items-center justify-end gap-1 whitespace-nowrap rounded-md px-1 py-0.5 transition-colors hover:bg-black/[0.04] dark:hover:bg-white/[0.06]"
                  >
                    {col.label}
                    <SortIcon field={col.field} currentSort={sortBy} currentOrder={sortOrder} />
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border-subtle">
            {groupedData.map((group) => (
              <Fragment key={group.groupKey}>
                {/* Group summary row */}
                <tr
                  className="group-summary cursor-pointer transition-colors hover:bg-white/40 dark:hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                  tabIndex={0}
                  aria-expanded={expanded.has(group.groupKey)}
                  onClick={() => toggleGroup(group.groupKey)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      toggleGroup(group.groupKey);
                    }
                  }}
                >
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-2">
                      <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full lg-inset transition-transform ${expanded.has(group.groupKey) ? "rotate-90" : ""}`}>
                        <span className="material-symbols-outlined text-[15px] leading-none text-text-muted">
                          chevron_right
                        </span>
                      </span>
                      <span
                        title={group.groupKey}
                        className={`min-w-0 truncate font-medium transition-colors ${group.summary.pending > 0 ? "text-primary" : ""}`}
                      >
                        {group.groupKey}
                      </span>
                    </div>
                  </td>
                  {renderSummaryCells(group)}
                  <ValueCells item={group.summary} viewMode={viewMode} isSummary />
                </tr>
                {/* Detail rows */}
                {expanded.has(group.groupKey) && group.items.map((item) => (
                  <tr
                    key={`detail-${item.key}`}
                    className="group-detail transition-colors hover:bg-white/25 dark:hover:bg-white/[0.03] [&>td:first-child]:pl-11"
                  >
                    {renderDetailCells(item)}
                    <ValueCells item={item} viewMode={viewMode} />
                  </tr>
                ))}
              </Fragment>
            ))}
            {groupedData.length === 0 && (
              <tr>
                <td colSpan={totalColSpan} className="px-3 py-8 text-center text-text-muted">
                  {emptyMessage}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

UsageTable.propTypes = {
  title: PropTypes.string.isRequired,
  columns: PropTypes.arrayOf(PropTypes.shape({
    field: PropTypes.string.isRequired,
    label: PropTypes.string.isRequired,
    align: PropTypes.string,
  })).isRequired,
  groupedData: PropTypes.array.isRequired,
  tableType: PropTypes.string.isRequired,
  sortBy: PropTypes.string.isRequired,
  sortOrder: PropTypes.string.isRequired,
  onToggleSort: PropTypes.func.isRequired,
  viewMode: PropTypes.string.isRequired,
  storageKey: PropTypes.string.isRequired,
  renderDetailCells: PropTypes.func.isRequired,
  renderSummaryCells: PropTypes.func.isRequired,
  emptyMessage: PropTypes.string.isRequired,
};

// Re-export utilities for use in UsageStats orchestrator
export { fmt, fmtCost, fmtTime };
