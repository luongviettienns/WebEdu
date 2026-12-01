'use client';

import React, { useState } from 'react';
import type { TeacherAssessmentSectionDto } from '@/features/assessments/api/assessments.api';
import { MediaAttach, type MediaItem } from '@/features/assessments/components/MediaAttach';

const FIELD_CLS =
  'w-full min-w-0 rounded-lg border border-[var(--line-2)] bg-white px-3 py-1.5 text-sm text-[var(--ink)] focus:border-[var(--blue)] focus:outline-none disabled:bg-[var(--surface-2)]';

export function AssessmentSectionMetaForm({
  section,
  sectionIndex,
  disabled,
  saving,
  assessmentId,
  mediaLibrary,
  onUploadMedia,
  onUpdateSection,
}: {
  section: TeacherAssessmentSectionDto;
  sectionIndex: number;
  disabled: boolean;
  saving: boolean;
  assessmentId: string;
  mediaLibrary: MediaItem[];
  onUploadMedia?: (file: File) => Promise<string>;
  onUpdateSection: (
    sectionId: string,
    patch: { title?: string; instructions?: string | null; mediaAssetId?: string | null; maxListens?: number | null },
  ) => Promise<string | null>;
}) {
  const [title, setTitle] = useState(section.title);
  const [instructions, setInstructions] = useState(section.instructions ?? '');
  const [mediaKind, setMediaKind] = useState<'NONE' | 'AUDIO' | 'IMAGE'>(section.mediaKind ?? 'NONE');
  const [mediaAssetId, setMediaAssetId] = useState(section.mediaAssetId ?? '');
  const [maxListens, setMaxListens] = useState(section.maxListens ? String(section.maxListens) : '');
  const [sectionError, setSectionError] = useState<string | null>(null);

  const sectionDirty =
    title !== section.title ||
    instructions !== (section.instructions ?? '') ||
    (mediaKind === 'NONE' ? '' : mediaAssetId) !== (section.mediaAssetId ?? '') ||
    (mediaKind === 'AUDIO' ? maxListens : '') !== (section.maxListens ? String(section.maxListens) : '');

  const handleSaveSection = async (
    overrideMediaId?: string | null,
    overrideKind?: 'NONE' | 'AUDIO' | 'IMAGE',
  ) => {
    setSectionError(null);
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setSectionError('Tên bài / phần không được để trống');
      return;
    }
    const kindToSave = overrideKind ?? mediaKind;
    const rawMediaId = overrideMediaId !== undefined ? (overrideMediaId ?? '') : mediaAssetId;
    const resolvedMediaId = kindToSave === 'NONE' ? null : rawMediaId.trim() || null;
    let resolvedMaxListens: number | null = null;
    if (kindToSave === 'AUDIO' && resolvedMediaId && maxListens.trim()) {
      const parsed = Number(maxListens);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 20) {
        setSectionError('Số lượt nghe tối đa phải là số nguyên từ 1 đến 20');
        return;
      }
      resolvedMaxListens = parsed;
    }
    const err = await onUpdateSection(section.id, {
      title: trimmedTitle,
      instructions: instructions.trim() || null,
      mediaAssetId: resolvedMediaId,
      maxListens: resolvedMaxListens,
    });
    if (err) setSectionError(err);
  };

  return (
    <div className="space-y-2.5 rounded-lg bg-[var(--surface)] p-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <input
          aria-label={`Tên bài ${sectionIndex + 1}`}
          placeholder="Tên bài (VD: Bài 1: Nghe hiểu)"
          value={title}
          disabled={disabled || saving}
          onChange={(e) => { setSectionError(null); setTitle(e.target.value); }}
          className={FIELD_CLS}
        />
        <select
          aria-label={`Media chung bài ${sectionIndex + 1}`}
          value={mediaKind}
          disabled={disabled || saving}
          onChange={(e) => {
            const nextKind = e.target.value as 'NONE' | 'AUDIO' | 'IMAGE';
            setSectionError(null);
            setMediaKind(nextKind);
            if (nextKind === 'NONE') {
              setMediaAssetId('');
              setMaxListens('');
              if (section.mediaAssetId && title.trim()) {
                void handleSaveSection(null, 'NONE');
              }
            } else if (nextKind !== mediaKind) {
              setMediaAssetId('');
            }
          }}
          className={FIELD_CLS}
        >
          <option value="NONE">Không gắn file chung</option>
          <option value="AUDIO">Audio chung cho cả bài</option>
          <option value="IMAGE">Hình ảnh chung cho cả bài</option>
        </select>
      </div>
      <textarea
        rows={2}
        aria-label={`Hướng dẫn bài ${sectionIndex + 1}`}
        placeholder="Hướng dẫn làm bài hoặc đoạn văn chung (tuỳ chọn)..."
        value={instructions}
        disabled={disabled || saving}
        onChange={(e) => { setSectionError(null); setInstructions(e.target.value); }}
        className={FIELD_CLS}
      />
      {mediaKind !== 'NONE' && !disabled ? (
        <div className="space-y-2 rounded-lg border border-[var(--line)] bg-white p-2.5">
          <MediaAttach
            kind={mediaKind}
            value={mediaAssetId}
            library={mediaLibrary}
            assessmentId={assessmentId}
            onChange={(id) => {
              setSectionError(null);
              setMediaAssetId(id);
              if (title.trim() && (id || section.mediaAssetId)) {
                void handleSaveSection(id || null, mediaKind);
              }
            }}
            onUpload={onUploadMedia}
          />
          {mediaKind === 'AUDIO' ? (
            <label className="flex items-center gap-2 text-xs text-[var(--ink-2)]">
              <span>Số lượt nghe tối đa (tuỳ chọn):</span>
              <input
                type="number"
                min={1}
                max={20}
                value={maxListens}
                disabled={saving}
                onChange={(e) => { setSectionError(null); setMaxListens(e.target.value); }}
                className="w-20 rounded border border-[var(--line-2)] px-2 py-1 text-xs text-[var(--ink)]"
              />
            </label>
          ) : null}
        </div>
      ) : null}
      {sectionError ? (
        <p role="alert" className="text-xs font-medium text-[var(--red-ink)]">{sectionError}</p>
      ) : null}
      {sectionDirty && !disabled ? (
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSaveSection()}
          className="rounded-md bg-[var(--blue)] px-3 py-1 text-xs font-semibold text-white disabled:opacity-50"
        >
          Lưu bài
        </button>
      ) : null}
    </div>
  );
}
