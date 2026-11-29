'use client';

import Image from 'next/image';
import React from 'react';
import { getAssignmentMediaUrl } from '@/features/assignments/api/assignments.api';

export interface SectionMediaDisplay {
  id: string;
  position: number;
  title: string;
  instructions: string | null;
  mediaAssetId: string | null;
  mediaKind: 'IMAGE' | 'AUDIO' | null;
  maxListens: number | null;
}

export function SectionMediaCard({
  assignmentId,
  section,
  audioPlayCount,
  onAudioPlay,
}: {
  assignmentId: string;
  section: SectionMediaDisplay;
  audioPlayCount?: number;
  onAudioPlay?: () => void;
}) {
  const mediaUrl = section.mediaAssetId
    ? getAssignmentMediaUrl(assignmentId, section.mediaAssetId, undefined, section.id)
    : null;
  const maxListens = section.maxListens ?? null;
  const playsUsed = audioPlayCount ?? 0;
  const listensRemaining =
    maxListens !== null ? Math.max(0, maxListens - playsUsed) : null;
  const exhausted = listensRemaining !== null && listensRemaining <= 0;

  return (
    <div
      data-section-id={section.id}
      className="space-y-2.5 rounded-2xl border border-[var(--line)] bg-white p-4 shadow-2xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-[var(--ink)]">{section.title}</h2>
        {section.mediaKind === 'AUDIO' && maxListens !== null ? (
          <span className="num text-xs font-medium text-[var(--ink-2)]">
            Lượt nghe: {playsUsed}/{maxListens}
          </span>
        ) : null}
      </div>

      {section.instructions ? (
        <p className="whitespace-pre-line text-sm text-[var(--ink-2)]">{section.instructions}</p>
      ) : null}

      {mediaUrl && section.mediaKind === 'AUDIO' ? (
        <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-2)]/60 p-3">
          {exhausted ? (
            <p className="text-xs font-semibold text-[var(--red-ink)]">
              Đã hết số lượt nghe cho phép ({maxListens} lượt)
            </p>
          ) : (
            <audio
              key={section.id}
              controls
              preload="metadata"
              crossOrigin="use-credentials"
              src={mediaUrl}
              onPlay={onAudioPlay}
              aria-label={`Âm thanh ${section.title}`}
              className="w-full max-w-md"
            />
          )}
        </div>
      ) : null}

      {mediaUrl && section.mediaKind === 'IMAGE' ? (
        <Image
          src={mediaUrl}
          alt={section.title}
          width={640}
          height={360}
          unoptimized
          crossOrigin="use-credentials"
          className="max-h-72 w-auto rounded-xl border border-[var(--line)] bg-white object-contain"
        />
      ) : null}
    </div>
  );
}
