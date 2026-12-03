'use client';

import React, { useState } from 'react';
import { StatusTag } from '@/features/common/components/StatusTag';
import { formatDateTimeVn } from '@/lib/utils/date';
import type {
  SupportTicketDetailDto,
  SupportTicketScope,
  SupportTicketStatus,
} from '../api/support.api';
import {
  getSupportRoleLabel,
  getSupportStatusMeta,
  isStaffRole,
} from '../utils/support-format.util';
import { SupportAttachmentGallery } from './SupportAttachmentGallery';
import { SupportImagePicker } from './SupportImagePicker';

interface SupportThreadPaneProps {
  mode: SupportTicketScope;
  detail: SupportTicketDetailDto | null;
  loading: boolean;
  mutating: boolean;
  errorMessage: string;
  onBackMobile?: () => void;
  onSendMessage: (ticketId: string, body: string, files: File[]) => Promise<boolean>;
  onUpdateStatus: (ticketId: string, status: SupportTicketStatus) => Promise<boolean>;
}

export function SupportThreadPane({
  mode,
  detail,
  loading,
  mutating,
  errorMessage,
  onBackMobile,
  onSendMessage,
  onUpdateStatus,
}: SupportThreadPaneProps) {
  const [replyText, setReplyText] = useState('');
  const [replyFiles, setReplyFiles] = useState<File[]>([]);
  const [localError, setLocalError] = useState('');

  if (loading && !detail) {
    return (
      <div className="flex min-h-[320px] items-center justify-center rounded-2xl border border-[var(--line)] bg-white p-6 text-sm text-[var(--ink-3)]">
        Đang tải nội dung hội thoại...
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="flex min-h-[320px] flex-col items-center justify-center rounded-2xl border border-[var(--line)] bg-white p-6 text-center">
        <p className="text-sm font-medium text-[var(--ink-2)]">
          {mode === 'inbox'
            ? 'Chọn một thư hỗ trợ bên trái để đọc và phản hồi.'
            : 'Chọn một thư để xem phản hồi hoặc bấm "+ Gửi thư hỗ trợ".'}
        </p>
      </div>
    );
  }

  const statusMeta = getSupportStatusMeta(detail.status);
  const displayError = localError || errorMessage;
  const nextStatus: SupportTicketStatus = detail.status === 'OPEN' ? 'RESOLVED' : 'OPEN';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = replyText.trim();
    if (!trimmed && replyFiles.length === 0) {
      setLocalError('Vui lòng nhập nội dung phản hồi hoặc đính kèm ít nhất 1 ảnh.');
      return;
    }
    setLocalError('');
    const ok = await onSendMessage(detail.id, trimmed, replyFiles);
    if (ok) {
      setReplyText('');
      setReplyFiles([]);
    }
  };

  return (
    <div className="flex flex-col rounded-2xl border border-[var(--line)] bg-white shadow-xs">
      <div className="space-y-2 border-b border-[var(--line)] p-4 sm:p-5">
        {onBackMobile ? (
          <button
            type="button"
            onClick={onBackMobile}
            className="text-xs font-semibold text-[var(--blue)] hover:underline lg:hidden"
          >
            ← Quay lại danh sách thư
          </button>
        ) : null}

        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <h2 className="text-lg font-bold text-[var(--ink)] break-words">
              {detail.subject}
            </h2>
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--ink-2)]">
              <StatusTag tone={statusMeta.tone}>{statusMeta.label}</StatusTag>
              <span>
                Người gửi: <strong>{detail.sender.fullName}</strong> (
                {getSupportRoleLabel(detail.senderRole)})
              </span>
              {mode === 'inbox' ? (
                <span className="text-[var(--ink-3)]">{detail.sender.email}</span>
              ) : null}
              <span className="num text-[var(--ink-3)]">
                · Tạo lúc {formatDateTimeVn(detail.createdAt)}
              </span>
            </div>
          </div>

          {mode === 'inbox' ? (
            <button
              type="button"
              disabled={mutating}
              onClick={() => void onUpdateStatus(detail.id, nextStatus)}
              className={`shrink-0 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                detail.status === 'OPEN'
                  ? 'border-[var(--jade)] bg-[var(--jade-soft)] text-[var(--jade)] hover:opacity-90'
                  : 'border-[var(--line-2)] bg-white text-[var(--ink-2)] hover:bg-[var(--hover)]'
              }`}
            >
              {detail.status === 'OPEN' ? 'Đánh dấu đã xử lý' : 'Mở lại xử lý'}
            </button>
          ) : null}
        </div>
      </div>

      <div className="max-h-[420px] space-y-3 overflow-y-auto bg-[var(--surface-2)]/40 p-4 sm:p-5">
        {detail.messages.map((msg) => {
          const fromStaff = isStaffRole(msg.authorRole);
          return (
            <div
              key={msg.id}
              className={`rounded-xl border p-3.5 text-sm ${
                fromStaff
                  ? 'border-[var(--blue)]/25 bg-[var(--blue-soft)]/50'
                  : 'border-[var(--line)] bg-white'
              }`}
            >
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-[var(--ink)]">{msg.authorName}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                      fromStaff
                        ? 'bg-[var(--blue)]/10 text-[var(--blue)]'
                        : 'bg-[var(--surface-2)] text-[var(--ink-2)]'
                    }`}
                  >
                    {getSupportRoleLabel(msg.authorRole)}
                  </span>
                </div>
                <span className="num text-[11px] text-[var(--ink-3)]">
                  {formatDateTimeVn(msg.createdAt)}
                </span>
              </div>
              <p className="whitespace-pre-line break-words leading-relaxed text-[var(--ink)]">
                {msg.body}
              </p>
              <SupportAttachmentGallery ticketId={detail.id} attachments={msg.attachments} />
            </div>
          );
        })}
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3 border-t border-[var(--line)] p-4 sm:p-5">
        {displayError ? (
          <div
            role="alert"
            className="rounded-lg border border-[var(--red)]/30 bg-[var(--red-soft)] px-3 py-2 text-xs font-medium text-[var(--red-ink)]"
          >
            {displayError}
          </div>
        ) : null}

        {mode === 'mine' && detail.status === 'RESOLVED' ? (
          <p className="text-xs text-[var(--ink-2)]">
            Thư này đã được đánh dấu đã xử lý. Nếu cần hỏi thêm, gửi phản hồi bên dưới để tự động mở lại.
          </p>
        ) : null}

        <textarea
          rows={3}
          maxLength={4000}
          value={replyText}
          onChange={(e) => {
            setLocalError('');
            setReplyText(e.target.value);
          }}
          placeholder={
            mode === 'inbox' ? 'Nhập nội dung phản hồi tới người gửi...' : 'Nhập nội dung phản hồi thêm...'
          }
          aria-label="Nội dung phản hồi"
          disabled={mutating}
          className="w-full rounded-lg border border-[var(--line-2)] bg-white px-3.5 py-2.5 text-sm text-[var(--ink)] focus:border-[var(--red)] focus:outline-none"
        />

        <SupportImagePicker
          files={replyFiles}
          disabled={mutating}
          onChange={setReplyFiles}
          onValidationError={setLocalError}
        />

        <div className="flex items-center justify-between gap-2">
          <span className="num text-[11px] text-[var(--ink-3)]">
            {replyText.length} / 4000 ký tự
          </span>
          <button
            type="submit"
            disabled={mutating}
            className="rounded-lg bg-[var(--red)] px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            {mutating ? 'Đang gửi...' : 'Gửi phản hồi'}
          </button>
        </div>
      </form>
    </div>
  );
}
