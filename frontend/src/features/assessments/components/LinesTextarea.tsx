'use client';

import React, { useEffect, useRef, useState } from 'react';
import { splitTeacherLines } from '@/features/assessments/utils/question-payload';

/**
 * Controlled textarea for delimiter-or-newline teacher inputs (`|` or `/`).
 * Keeps raw typing state locally so spaces, delimiters, and initial `['', '']`
 * placeholders aren't overwritten mid-keystroke.
 */
export function LinesTextarea({
  values,
  delim,
  onValuesChange,
  ...props
}: Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'> & {
  values: string[];
  delim: '|' | '/';
  onValuesChange: (next: string[]) => void;
}) {
  const canonical = values.every((v) => !v) ? '' : values.join('\n');
  const [text, setText] = useState(canonical);
  const lastCommitted = useRef(canonical);

  useEffect(() => {
    if (canonical !== lastCommitted.current) {
      lastCommitted.current = canonical;
      setText(canonical);
    }
  }, [canonical]);

  return (
    <textarea
      {...props}
      value={text}
      onChange={(e) => {
        const nextText = e.target.value;
        setText(nextText);
        const parsed = splitTeacherLines(nextText, delim);
        lastCommitted.current = parsed.every((v) => !v) ? '' : parsed.join('\n');
        onValuesChange(parsed);
      }}
    />
  );
}
