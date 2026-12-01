'use client';

import React, { useState } from 'react';
import { distributePointsQuarter } from '@/features/assessments/utils/points-distribution';

const FIELD =
  'w-20 rounded-lg border border-[var(--line-2)] bg-white px-2.5 py-1 text-xs text-[var(--ink)] focus:border-[var(--blue)] focus:outline-none disabled:bg-[var(--surface-2)]';

export function PointsDistributeBar({
  label,
  scopeLabel,
  currentTotal,
  questionCount,
  disabled = false,
  compact = false,
  onDistribute,
}: {
  label: string;
  scopeLabel: string;
  currentTotal: number;
  questionCount: number;
  disabled?: boolean;
  compact?: boolean;
  onDistribute: (totalPoints: number) => Promise<string | null>;
}) {
  const [rawTotal, setRawTotal] = useState(() =>
    String(Math.max(10, Math.ceil(questionCount * 0.25))),
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (questionCount === 0) return null;

  const parsed = Number(rawTotal);
  let previewNote = '';
  try {
    const dist = distributePointsQuarter(parsed, questionCount);
    const min = dist[0]!;
    const max = dist[dist.length - 1]!;
    previewNote = min === max ? `${min}đ/câu` : `${min}–${max}đ/câu`;
  } catch {
    previewNote = '';
  }

  const handleApply = async () => {
    setError(null);
    let total: number;
    try {
      distributePointsQuarter(parsed, questionCount);
      total = parsed;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tổng điểm không hợp lệ');
      return;
    }
    setBusy(true);
    try {
      const serverErr = await onDistribute(total);
      if (serverErr) setError(serverErr);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className={`rounded-lg border border-[var(--line)] bg-[var(--surface-2)]/60 ${
        compact ? 'px-2.5 py-1.5' : 'px-3 py-2'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--ink-2)]">
          <span className="font-semibold text-[var(--ink)]">{label}</span>
          <span className="num rounded bg-white px-2 py-0.5 font-semibold text-[var(--blue)]">
            Hiện tại: {currentTotal}đ / {questionCount} câu
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-[var(--ink-2)]">
            <span>{scopeLabel}:</span>
            <input
              type="number"
              min={questionCount * 0.25}
              step="0.25"
              value={rawTotal}
              aria-label={scopeLabel}
              disabled={disabled || busy}
              onChange={(e) => {
                setError(null);
                setRawTotal(e.target.value);
              }}
              className={FIELD}
            />
          </label>
          {previewNote ? (
            <span className="num text-[11px] text-[var(--ink-3)]">({previewNote})</span>
          ) : null}
          <button
            type="button"
            disabled={disabled || busy}
            onClick={() => void handleApply()}
            className="rounded-md bg-[var(--blue)] px-2.5 py-1 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50"
          >
            {busy ? 'Đang chia...' : 'Chia đều'}
          </button>
        </div>
      </div>
      {error ? (
        <p role="alert" className="mt-1 text-xs font-medium text-[var(--red-ink)]">
          {error}
        </p>
      ) : null}
    </div>
  );
}
