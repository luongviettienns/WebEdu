'use client';

import Image from 'next/image';
import React, { useState } from 'react';
import { BaseDialog } from '@/features/common/components/BaseDialog';
import {
  getSupportAttachmentUrl,
  type SupportAttachmentDto,
} from '../api/support.api';

interface SupportAttachmentGalleryProps {
  ticketId: string;
  attachments: ReadonlyArray<SupportAttachmentDto>;
}

export function SupportAttachmentGallery({
  ticketId,
  attachments,
}: SupportAttachmentGalleryProps) {
  const [previewId, setPreviewId] = useState<string | null>(null);

  if (!attachments || attachments.length === 0) return null;

  return (
    <>
      <div className="mt-2.5 flex flex-wrap gap-2">
        {attachments.map((att, idx) => {
          const url = getSupportAttachmentUrl(ticketId, att.id);
          return (
            <button
              key={att.id}
              type="button"
              onClick={() => setPreviewId(att.id)}
              aria-label={`Xem ảnh đính kèm ${idx + 1}`}
              className="overflow-hidden rounded-lg border border-[var(--line)] bg-white transition-transform hover:scale-[1.02] focus-visible:outline-2 focus-visible:outline-[var(--blue)]"
            >
              <Image
                src={url}
                alt={`Ảnh đính kèm ${idx + 1}`}
                width={128}
                height={96}
                unoptimized
                crossOrigin="use-credentials"
                referrerPolicy="no-referrer"
                className="h-24 w-32 object-cover"
              />
            </button>
          );
        })}
      </div>

      {previewId ? (
        <BaseDialog
          title="Ảnh đính kèm hỗ trợ"
          onClose={() => setPreviewId(null)}
          maxWidthClass="max-w-3xl"
        >
          <div className="flex justify-center bg-[var(--surface-2)]/40 p-2 rounded-lg">
            <Image
              src={getSupportAttachmentUrl(ticketId, previewId)}
              alt="Ảnh đính kèm phóng to"
              width={1024}
              height={768}
              unoptimized
              crossOrigin="use-credentials"
              referrerPolicy="no-referrer"
              className="max-h-[75vh] w-auto rounded object-contain"
            />
          </div>
        </BaseDialog>
      ) : null}
    </>
  );
}
