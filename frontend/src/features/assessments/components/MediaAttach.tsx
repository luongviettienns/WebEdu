'use client';

import Image from 'next/image';
import React, { useEffect, useState } from 'react';
import { fetchMedia } from '@/features/assessments/api/assessments.api';
import { validateExtraFile } from '@/features/assessments/utils/question-payload';
import { extractErrorMessage } from '@/lib/api-client';

export type MediaItem = { id: string; kind: string; mime: string };

const FIELD =
  'w-full min-w-0 max-w-full rounded-lg border border-[var(--line-2)] bg-white px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--blue)] focus:outline-none';

export function MediaThumb({
  assessmentId,
  mediaId,
  className = 'max-h-28 w-full object-contain',
}: {
  assessmentId: string;
  mediaId: string;
  className?: string;
}) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let objectUrl = '';
    const controller = new AbortController();
    void fetchMedia(assessmentId, mediaId, controller.signal)
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => undefined);
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [assessmentId, mediaId]);
  if (!url) return <span className="text-xs text-[var(--ink-3)]">Đã gắn ảnh minh họa</span>;
  return (
    <Image
      src={url}
      alt="Ảnh đính kèm"
      width={320}
      height={160}
      unoptimized
      className={className}
    />
  );
}

export function MediaAudioPlayer({
  assessmentId,
  mediaId,
}: {
  assessmentId: string;
  mediaId: string;
}) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    let objectUrl = '';
    const controller = new AbortController();
    void fetchMedia(assessmentId, mediaId, controller.signal)
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch(() => undefined);
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [assessmentId, mediaId]);

  if (!url) return <span className="text-xs text-[var(--ink-3)]">Đang tải file âm thanh...</span>;
  return (
    <audio
      controls
      preload="metadata"
      src={url}
      aria-label="Trình phát âm thanh"
      className="w-full max-w-md"
    />
  );
}

export function MediaAttach({
  kind,
  value,
  library,
  assessmentId,
  onChange,
  onUpload,
}: {
  kind: 'AUDIO' | 'IMAGE';
  value: string;
  library: MediaItem[];
  assessmentId?: string;
  onChange: (id: string) => void;
  onUpload?: (file: File) => Promise<string>;
}) {
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const items = library.filter((m) => m.kind === kind);
  const accept = kind === 'AUDIO' ? '.mp3,.m4a,.wav' : '.jpg,.jpeg,.png';
  const label = kind === 'AUDIO' ? 'Tải audio' : 'Tải ảnh';
  const actionText = uploading
    ? 'Đang tải lên...'
    : value
      ? kind === 'AUDIO'
        ? 'Đổi file nghe'
        : 'Đổi ảnh khác'
      : kind === 'AUDIO'
        ? '+ Chọn hoặc kéo thả file nghe'
        : '+ Chọn hoặc kéo thả ảnh';
  const hintText =
    kind === 'AUDIO' ? '.mp3, .wav, .m4a · tối đa 20MB' : '.png, .jpg, .jpeg · tối đa 5MB';

  const processFile = async (file: File | undefined) => {
    if (!file || !onUpload || uploading) return;
    const validationError = validateExtraFile(file, kind);
    if (validationError) {
      setUploadError(validationError);
      return;
    }
    setUploadError('');
    setUploading(true);
    try {
      const nextId = await onUpload(file);
      onChange(nextId);
    } catch (err) {
      setUploadError(extractErrorMessage(err, 'Không thể tải tệp lên'));
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="min-w-0 max-w-full space-y-2 overflow-hidden">
      {value && assessmentId && kind === 'IMAGE' ? <MediaThumb assessmentId={assessmentId} mediaId={value} /> : null}
      {value && assessmentId && kind === 'AUDIO' ? (
        <MediaAudioPlayer assessmentId={assessmentId} mediaId={value} />
      ) : value && kind === 'AUDIO' ? (
        <p className="text-xs text-[var(--ink-3)]">Đã gắn audio</p>
      ) : null}
      {items.length > 0 ? (
        <select
          className={FIELD}
          value={value}
          aria-label={kind === 'AUDIO' ? 'Chọn audio có sẵn' : 'Chọn ảnh có sẵn'}
          onChange={(e) => {
            setUploadError('');
            onChange(e.target.value);
          }}
        >
          <option value="">Chọn file đã tải</option>
          {items.map((m, i) => (
            <option key={m.id} value={m.id}>{kind === 'AUDIO' ? `Audio ${i + 1}` : `Ảnh ${i + 1}`}</option>
          ))}
        </select>
      ) : null}
      {onUpload ? (
        <label
          onDragOver={(e) => {
            e.preventDefault();
            if (!uploading) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            void processFile(e.dataTransfer.files[0]);
          }}
          className={`relative flex w-full max-w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed px-3 py-2.5 text-center transition-colors focus-within:ring-2 focus-within:ring-inset focus-within:ring-[var(--blue)] ${
            uploading
              ? 'cursor-wait border-[var(--line-2)] bg-[var(--surface-2)] opacity-70'
              : dragging
                ? 'cursor-copy border-[var(--blue)] bg-[var(--blue-soft)]'
                : 'cursor-pointer border-[var(--line-2)] bg-[var(--surface-2)]/70 hover:border-[var(--blue)] hover:bg-[var(--blue-soft)]/30'
          }`}
        >
          <input
            type="file"
            accept={accept}
            aria-label={label}
            disabled={uploading}
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              void processFile(file);
            }}
          />
          <span className="inline-flex items-center rounded-md border border-[var(--line-2)] bg-white px-2.5 py-1 text-xs font-semibold text-[var(--blue)] shadow-2xs">
            {actionText}
          </span>
          <span className="text-[11px] text-[var(--ink-3)]">{hintText}</span>
        </label>
      ) : null}
      {uploadError ? (
        <p role="alert" className="text-xs font-medium text-[var(--red-ink)]">
          {uploadError}
        </p>
      ) : null}
    </div>
  );
}
