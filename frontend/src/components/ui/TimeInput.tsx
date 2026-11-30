'use client';

import React, { useState } from 'react';
import {
  formatTime24hToVietnamese,
  parseVietnameseTimeTo24h,
} from '@/lib/utils/time';

interface TimeInputProps
  extends Omit<
    React.InputHTMLAttributes<HTMLInputElement>,
    'type' | 'value' | 'onChange'
  > {
  value: string;
  onValueChange: (hhmm: string) => void;
}

/**
 * Ô nhập giờ hỗ trợ gõ kiểu Việt (`20h`, `16h`, `20h30`) hoặc `HH:mm`,
 * luôn đồng bộ giá trị chuẩn `HH:mm` về state/API và hiển thị dễ đọc khi rời ô.
 */
export function TimeInput({
  value,
  onValueChange,
  onFocus,
  onBlur,
  placeholder = 'VD: 20h hoặc 20h30',
  ...rest
}: TimeInputProps) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState('');

  const displayValue = focused ? draft : formatTime24hToVietnamese(value);

  return (
    <input
      {...rest}
      type="text"
      inputMode="text"
      placeholder={placeholder}
      value={displayValue}
      onFocus={(e) => {
        setFocused(true);
        setDraft(formatTime24hToVietnamese(value));
        onFocus?.(e);
      }}
      onChange={(e) => {
        const next = e.target.value;
        setDraft(next);
        if (!next.trim()) {
          onValueChange('');
          return;
        }
        const parsed = parseVietnameseTimeTo24h(next);
        if (parsed) {
          onValueChange(parsed);
        }
      }}
      onBlur={(e) => {
        setFocused(false);
        const trimmed = draft.trim();
        if (!trimmed) {
          onValueChange('');
        } else {
          const parsed = parseVietnameseTimeTo24h(trimmed);
          onValueChange(parsed ?? '');
        }
        onBlur?.(e);
      }}
    />
  );
}
