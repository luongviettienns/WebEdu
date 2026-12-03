'use client';

import React, { useState } from 'react';
import { PaginationBar } from '@/features/common/components/PaginationBar';
import { StatusTag } from '@/features/common/components/StatusTag';
import { formatDateTimeVn } from '@/lib/utils/date';
import type { SupportStatusFilter, SupportTicketScope } from '../api/support.api';
import { useSupportCenter } from '../hooks/useSupportCenter';
import {
  getSupportReplyStateLabel,
  getSupportRoleLabel,
  getSupportStatusMeta,
} from '../utils/support-format.util';
import { NewSupportTicketModal } from './NewSupportTicketModal';
import { SupportThreadPane } from './SupportThreadPane';

interface SupportWorkspaceProps {
  mode: SupportTicketScope;
  initialTicketId?: string | null;
  onAuthError: (error: unknown) => boolean;
}

const FILTER_TABS: ReadonlyArray<{ key: SupportStatusFilter; label: string }> = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'OPEN', label: 'Chờ xử lý' },
  { key: 'RESOLVED', label: 'Đã xử lý' },
];

export function SupportWorkspace({
  mode,
  initialTicketId,
  onAuthError,
}: SupportWorkspaceProps) {
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [mobileShowingThread, setMobileShowingThread] = useState(Boolean(initialTicketId));
  const center = useSupportCenter({ mode, initialTicketId, onAuthError });

  const handleSelectTicket = (ticketId: string) => {
    center.setSelectedId(ticketId);
    setMobileShowingThread(true);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--ink)]">
            {mode === 'inbox' ? 'Hộp Thư Hỗ Trợ' : 'Gửi Thư Hỗ Trợ'}
          </h1>
          <p className="mt-0.5 text-xs text-[var(--ink-2)]">
            {mode === 'inbox'
              ? `Đang có ${center.openCount} thư chờ xử lý từ học viên và giáo viên.`
              : 'Trao đổi trực tiếp 2 chiều với Quản trị viên / Superadmin ngay trên hệ thống.'}
          </p>
        </div>

        {mode === 'mine' ? (
          <button
            type="button"
            onClick={() => {
              center.setActionError('');
              setCreateModalOpen(true);
            }}
            className="rounded-lg bg-[var(--red)] px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
          >
            + Gửi thư hỗ trợ
          </button>
        ) : null}
      </div>

      {center.errorMessage ? (
        <div
          role="alert"
          className="rounded-xl border border-[var(--red)]/30 bg-[var(--red-soft)] p-3.5 text-sm font-medium text-[var(--red-ink)]"
        >
          {center.errorMessage}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <section
          aria-label="Danh sách thư hỗ trợ"
          className={`overflow-hidden rounded-2xl border border-[var(--line)] bg-white shadow-xs lg:col-span-5 ${
            mobileShowingThread ? 'hidden lg:block' : 'block'
          }`}
        >
          <div className="space-y-3 border-b border-[var(--line)] p-3.5">
            <div className="flex flex-wrap gap-1.5">
              {FILTER_TABS.map((tab) => {
                const active = center.statusFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => center.handleStatusFilterChange(tab.key)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-[var(--red-soft)] text-[var(--red-ink)]'
                        : 'bg-[var(--surface-2)] text-[var(--ink-2)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {tab.label}
                    {tab.key === 'OPEN' && center.openCount > 0 ? ` (${center.openCount})` : ''}
                  </button>
                );
              })}
            </div>

            {mode === 'inbox' ? (
              <input
                type="search"
                value={center.searchInput}
                onChange={(e) => center.setSearchInput(e.target.value)}
                placeholder="Tìm theo tiêu đề, tên hoặc email người gửi..."
                aria-label="Tìm kiếm thư hỗ trợ"
                className="w-full rounded-lg border border-[var(--line-2)] bg-white px-3 py-2 text-xs text-[var(--ink)] focus:border-[var(--blue)] focus:outline-none"
              />
            ) : null}
          </div>

          <div className="divide-y divide-[var(--line)]">
            {center.listLoading && center.items.length === 0 ? (
              <div className="p-6 text-center text-sm text-[var(--ink-3)]">Đang tải danh sách...</div>
            ) : center.items.length === 0 ? (
              <div className="p-6 text-center text-sm text-[var(--ink-3)]">
                {mode === 'inbox'
                  ? 'Chưa có thư hỗ trợ nào phù hợp bộ lọc.'
                  : 'Bạn chưa gửi thư hỗ trợ nào.'}
              </div>
            ) : (
              center.items.map((item) => {
                const isSelected = center.selectedId === item.id;
                const statusMeta = getSupportStatusMeta(item.status);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectTicket(item.id)}
                    className={`block w-full p-3.5 text-left transition-colors ${
                      isSelected
                        ? 'bg-[var(--red-soft)]/50'
                        : 'bg-white hover:bg-[var(--hover)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="line-clamp-1 text-sm font-semibold text-[var(--ink)]">
                        {item.subject}
                      </span>
                      <StatusTag tone={statusMeta.tone}>{statusMeta.label}</StatusTag>
                    </div>
                    {mode === 'inbox' ? (
                      <div className="mt-1 text-xs font-medium text-[var(--ink-2)]">
                        {item.sender.fullName} · {getSupportRoleLabel(item.senderRole)}
                      </div>
                    ) : null}
                    <p className="mt-1 line-clamp-2 text-xs text-[var(--ink-2)]">
                      {item.lastMessagePreview}
                    </p>
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-[var(--ink-3)]">
                      <span>{getSupportReplyStateLabel(item.status, item.lastRepliedByRole)}</span>
                      <span className="num">{formatDateTimeVn(item.lastMessageAt)}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>

          <PaginationBar
            page={center.page}
            limit={15}
            total={center.total}
            loading={center.listLoading}
            itemLabel="thư"
            onPageChange={center.setPage}
          />
        </section>

        <section
          aria-label="Chi tiết hội thoại hỗ trợ"
          className={`lg:col-span-7 ${mobileShowingThread ? 'block' : 'hidden lg:block'}`}
        >
          <SupportThreadPane
            key={center.detail?.id ?? 'empty'}
            mode={mode}
            detail={center.detail}
            loading={center.detailLoading}
            mutating={center.mutating}
            errorMessage={center.actionError}
            onBackMobile={() => setMobileShowingThread(false)}
            onSendMessage={center.handleSendMessage}
            onUpdateStatus={center.handleUpdateStatus}
          />
        </section>
      </div>

      {mode === 'mine' ? (
        <NewSupportTicketModal
          open={createModalOpen}
          busy={center.mutating}
          errorMessage={center.actionError}
          onClose={() => setCreateModalOpen(false)}
          onSubmit={center.handleCreateTicket}
        />
      ) : null}
    </div>
  );
}
