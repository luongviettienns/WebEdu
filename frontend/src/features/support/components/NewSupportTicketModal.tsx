'use client';

import React, { useState } from 'react';
import { BaseDialog } from '@/features/common/components/BaseDialog';
import type { CreateSupportTicketPayload } from '../api/support.api';
import { SupportImagePicker } from './SupportImagePicker';

interface NewSupportTicketModalProps {
  open: boolean;
  busy: boolean;
  errorMessage: string;
  onClose: () => void;
  onSubmit: (payload: CreateSupportTicketPayload, files: File[]) => Promise<boolean>;
}

const INPUT_CLS =
  'w-full rounded-lg border border-[var(--line-2)] bg-white px-3.5 py-2.5 text-sm text-[var(--ink)] focus:border-[var(--red)] focus:outline-none';

export function NewSupportTicketModal({
  open,
  busy,
  errorMessage,
  onClose,
  onSubmit,
}: NewSupportTicketModalProps) {
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [localError, setLocalError] = useState('');

  if (!open) return null;

  const displayError = localError || errorMessage;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSubject = subject.trim();
    const cleanBody = body.trim();
    if (cleanSubject.length < 3) {
      setLocalError('Tiêu đề cần ít nhất 3 ký tự.');
      return;
    }
    if (cleanBody.length < 5) {
      setLocalError('Nội dung thư cần ít nhất 5 ký tự.');
      return;
    }
    setLocalError('');
    const ok = await onSubmit({ subject: cleanSubject, body: cleanBody }, files);
    if (ok) {
      setSubject('');
      setBody('');
      setFiles([]);
      onClose();
    }
  };

  return (
    <BaseDialog
      title="Gửi thư hỗ trợ đến Quản trị viên"
      onClose={onClose}
      busy={busy}
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <p className="text-xs text-[var(--ink-2)]">
          Quản trị viên hoặc Superadmin sẽ đọc và phản hồi trực tiếp trong mục Hỗ trợ này.
        </p>

        {displayError ? (
          <div
            role="alert"
            className="rounded-lg border border-[var(--red)]/30 bg-[var(--red-soft)] px-3 py-2 text-xs font-medium text-[var(--red-ink)]"
          >
            {displayError}
          </div>
        ) : null}

        <div className="space-y-1.5">
          <label htmlFor="support-subject" className="block text-xs font-semibold text-[var(--ink)]">
            Tiêu đề
          </label>
          <input
            id="support-subject"
            type="text"
            maxLength={180}
            value={subject}
            onChange={(e) => {
              setLocalError('');
              setSubject(e.target.value);
            }}
            placeholder="Ví dụ: Xin đổi email tài khoản / Hỏi về lịch học"
            className={INPUT_CLS}
            disabled={busy}
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="support-body" className="block text-xs font-semibold text-[var(--ink)]">
            Nội dung chi tiết
          </label>
          <textarea
            id="support-body"
            rows={5}
            maxLength={4000}
            value={body}
            onChange={(e) => {
              setLocalError('');
              setBody(e.target.value);
            }}
            placeholder="Mô tả vấn đề bạn đang gặp phải..."
            className={INPUT_CLS}
            disabled={busy}
          />
          <div className="num text-right text-[11px] text-[var(--ink-3)]">
            {body.length} / 4000 ký tự
          </div>
        </div>

        <SupportImagePicker
          files={files}
          disabled={busy}
          onChange={setFiles}
          onValidationError={setLocalError}
        />

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-lg border border-[var(--line-2)] bg-white px-4 py-2 text-sm font-semibold text-[var(--ink-2)] hover:bg-[var(--hover)] disabled:opacity-50"
          >
            Hủy
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-[var(--red)] px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            {busy ? 'Đang gửi...' : 'Gửi thư hỗ trợ'}
          </button>
        </div>
      </form>
    </BaseDialog>
  );
}
