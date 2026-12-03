'use client';

import React from 'react';
import { formatDateDdMmYyyy } from '@/lib/utils/date';

interface FarSessionDateWarningProps {
  warning: string;
  sessionDate: string;
  checked: boolean;
  onChangeChecked: (checked: boolean) => void;
}

export function FarSessionDateWarning({
  warning,
  sessionDate,
  checked,
  onChangeChecked,
}: FarSessionDateWarningProps) {
  return (
    <div
      role="alert"
      className="space-y-2 rounded-lg border border-[var(--amber)]/40 bg-[var(--amber-soft)] p-3 text-xs text-[var(--amber)]"
    >
      <p className="font-medium leading-relaxed">{warning}</p>
      <label className="flex cursor-pointer items-start gap-2 font-semibold text-[var(--ink)]">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChangeChecked(e.target.checked)}
          className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[var(--amber)]"
        />
        <span>Tôi đã kiểm tra kỹ ngày {formatDateDdMmYyyy(sessionDate)} và xác nhận lưu ngày này</span>
      </label>
    </div>
  );
}
