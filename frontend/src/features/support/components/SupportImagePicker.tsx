'use client';

import Image from 'next/image';
import React, { useEffect, useId, useRef, useState } from 'react';
import {
  MAX_SUPPORT_IMAGES_PER_MESSAGE,
  validateSupportImageSelection,
} from '../utils/support-format.util';

interface SupportImagePickerProps {
  files: File[];
  disabled?: boolean;
  onChange: (nextFiles: File[]) => void;
  onValidationError: (message: string) => void;
}

export function SupportImagePicker({
  files,
  disabled = false,
  onChange,
  onValidationError,
}: SupportImagePickerProps) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [previews, setPreviews] = useState<Array<{ file: File; url: string }>>([]);

  useEffect(() => {
    let cancelled = false;
    let created: Array<{ file: File; url: string }> = [];
    queueMicrotask(() => {
      if (cancelled) return;
      created = files.map((file) => ({
        file,
        url: URL.createObjectURL(file),
      }));
      setPreviews(created);
    });
    return () => {
      cancelled = true;
      for (const item of created) {
        URL.revokeObjectURL(item.url);
      }
    };
  }, [files]);

  const handleFilesSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const incoming = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (incoming.length === 0) return;

    const result = validateSupportImageSelection(files.length, incoming);
    if (result.error) {
      onValidationError(result.error);
      return;
    }
    onValidationError('');
    onChange([...files, ...incoming]);
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept="image/png,image/jpeg"
          multiple
          disabled={disabled || files.length >= MAX_SUPPORT_IMAGES_PER_MESSAGE}
          onChange={handleFilesSelected}
          className="sr-only"
          aria-label="Chọn ảnh đính kèm"
        />
        <button
          type="button"
          disabled={disabled || files.length >= MAX_SUPPORT_IMAGES_PER_MESSAGE}
          onClick={() => inputRef.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--line-2)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--ink-2)] hover:bg-[var(--hover)] hover:text-[var(--ink)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          + Đính kèm ảnh ({files.length}/{MAX_SUPPORT_IMAGES_PER_MESSAGE})
        </button>
        <span className="text-[11px] text-[var(--ink-3)]">
          PNG / JPG · tối đa 5MB mỗi ảnh
        </span>
      </div>

      {previews.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {previews.map((item, idx) => (
            <div
              key={`${item.file.name}-${item.file.size}-${idx}`}
              className="group relative h-16 w-16 overflow-hidden rounded-lg border border-[var(--line)] bg-white"
            >
              <Image
                src={item.url}
                alt={item.file.name || `Ảnh đính kèm ${idx + 1}`}
                width={64}
                height={64}
                unoptimized
                className="h-full w-full object-cover"
              />
              {!disabled ? (
                <button
                  type="button"
                  onClick={() => onChange(files.filter((_, i) => i !== idx))}
                  aria-label={`Xóa ảnh ${idx + 1}`}
                  className="absolute right-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/70 text-[11px] font-bold text-white hover:bg-[var(--red)]"
                >
                  ×
                </button>
              ) : null}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
