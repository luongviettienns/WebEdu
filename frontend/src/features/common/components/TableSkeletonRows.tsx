import React from 'react';

interface TableSkeletonRowsProps {
  columnWidths: readonly string[];
  rows?: number;
  cellClassName?: string;
  statusLabel: string;
}

/** Accessible per-column skeleton rows that preserve natural table column sizing without CLS. */
export function TableSkeletonRows({
  columnWidths,
  rows = 5,
  cellClassName = 'px-4 py-3.5',
  statusLabel,
}: TableSkeletonRowsProps) {
  return (
    <>
      <tr role="status" className="sr-only">
        <td colSpan={columnWidths.length}>{statusLabel}</td>
      </tr>
      {Array.from({ length: rows }, (_, rowIndex) => (
        <tr key={rowIndex} aria-hidden="true">
          {columnWidths.map((widthClass, colIndex) => (
            <td key={colIndex} className={cellClassName}>
              <div className={`h-4 animate-pulse rounded bg-[var(--surface-2)] ${widthClass}`} />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}
