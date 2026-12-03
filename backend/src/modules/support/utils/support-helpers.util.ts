import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  StreamableFile,
} from '@nestjs/common';
import {
  NotificationType,
  type Prisma,
  type Role,
  SupportTicketStatus,
} from '@prisma/client';
import type { AuthenticatedUser } from '../../../common/auth/auth.types.js';
import type { PrismaService } from '../../../common/prisma/prisma.service.js';
import { openStoredFileStream } from '../../assessments/services/document-extract.js';
import { NotificationDispatchService } from '../../notifications/services/notification-dispatch.service.js';
import { buildNotificationContent } from '../../notifications/utils/notification-message.util.js';
import { escapeLike, isSupportStaff, SUPPORT_MESSAGE_SELECT } from '../mappers/support.mapper.js';
import {
  MAX_ATTACHMENTS_PER_TICKET,
  MAX_MESSAGES_PER_TICKET,
  MAX_OPEN_TICKETS_PER_SENDER,
  type PersistedSupportImage,
} from '../policies/support-security.policy.js';

export function buildSupportListWhere(params: {
  effectiveScope: 'mine' | 'inbox';
  actorId: string;
  status?: 'ALL' | SupportTicketStatus;
  search?: string;
}): { scopeWhere: Prisma.SupportTicketWhereInput; where: Prisma.SupportTicketWhereInput } {
  const scopeWhere: Prisma.SupportTicketWhereInput =
    params.effectiveScope === 'mine' ? { senderId: params.actorId } : {};
  const statusWhere: Prisma.SupportTicketWhereInput =
    params.status && params.status !== 'ALL' ? { status: params.status } : {};

  const trimmed = params.search?.trim();
  const escaped = trimmed ? escapeLike(trimmed) : '';
  const searchWhere: Prisma.SupportTicketWhereInput = escaped
    ? params.effectiveScope === 'inbox'
      ? {
          OR: [
            { subject: { contains: escaped, mode: 'insensitive' } },
            { sender: { fullName: { contains: escaped, mode: 'insensitive' } } },
            { sender: { email: { contains: escaped, mode: 'insensitive' } } },
          ],
        }
      : { subject: { contains: escaped, mode: 'insensitive' } }
    : {};

  return {
    scopeWhere,
    where: { ...scopeWhere, ...statusWhere, ...searchWhere },
  };
}

export async function notifySupportAdminsTx(
  tx: Prisma.TransactionClient,
  notifications: NotificationDispatchService,
  params: {
    ticketId: string;
    senderId: string;
    senderName: string;
    subject: string;
    isFollowUp: boolean;
  },
): Promise<void> {
  const adminIds = await notifications.resolveActiveAdminRecipientIdsTx(tx, params.senderId);
  if (adminIds.length === 0) return;

  const content = buildNotificationContent({
    type: NotificationType.SUPPORT_TICKET_RECEIVED,
    senderName: params.senderName,
    subject: params.subject,
    isFollowUp: params.isFollowUp,
  });

  await notifications.dispatchManyTx(
    tx,
    adminIds.map((recipientId) => ({
      recipientId,
      type: NotificationType.SUPPORT_TICKET_RECEIVED,
      title: content.title,
      body: content.body,
      linkPath: `/admin/support?ticket=${params.ticketId}`,
    })),
  );
}

export async function notifySupportReplyTx(
  tx: Prisma.TransactionClient,
  notifications: NotificationDispatchService,
  params: {
    ticketId: string;
    recipientId: string;
    responderName: string;
    subject: string;
  },
): Promise<void> {
  const content = buildNotificationContent({
    type: NotificationType.SUPPORT_REPLY_RECEIVED,
    responderName: params.responderName,
    subject: params.subject,
  });
  await notifications.dispatchManyTx(tx, [
    {
      recipientId: params.recipientId,
      type: NotificationType.SUPPORT_REPLY_RECEIVED,
      title: content.title,
      body: content.body,
      linkPath: `/support?ticket=${params.ticketId}`,
    },
  ]);
}

export async function createSupportMessageTx(
  tx: Prisma.TransactionClient,
  params: {
    ticketId: string;
    authorId: string;
    authorRole: Role;
    body: string;
    createdAt: Date;
    persisted: ReadonlyArray<PersistedSupportImage>;
  },
) {
  return tx.supportMessage.create({
    data: {
      ticketId: params.ticketId,
      authorId: params.authorId,
      authorRole: params.authorRole,
      body: params.body,
      createdAt: params.createdAt,
      ...(params.persisted.length > 0
        ? {
            attachments: {
              create: params.persisted.map((img) => ({
                ticketId: params.ticketId,
                storageKey: img.storageKey,
                mime: img.mime,
                sizeBytes: img.sizeBytes,
              })),
            },
          }
        : {}),
    },
    select: SUPPORT_MESSAGE_SELECT,
  });
}

export async function openSupportAttachmentStream(
  prisma: PrismaService,
  actor: AuthenticatedUser,
  ticketId: string,
  attachmentId: string,
): Promise<StreamableFile> {
  const attachment = await prisma.supportAttachment.findUnique({
    where: { id: attachmentId },
    select: {
      id: true,
      ticketId: true,
      storageKey: true,
      mime: true,
      ticket: { select: { senderId: true } },
    },
  });
  if (!attachment || attachment.ticketId !== ticketId) {
    throw new NotFoundException('Không tìm thấy tệp đính kèm');
  }
  if (!isSupportStaff(actor) && attachment.ticket.senderId !== actor.id) {
    throw new ForbiddenException('Bạn không có quyền xem tệp đính kèm này');
  }
  const opened = await openStoredFileStream(attachment.storageKey);
  if (!opened) {
    throw new NotFoundException('Không tìm thấy tệp đính kèm');
  }
  const ext = attachment.mime === 'image/png' ? 'png' : 'jpg';
  return new StreamableFile(opened.stream, {
    type: attachment.mime,
    length: opened.size,
    disposition: `inline; filename="support-image.${ext}"`,
  });
}

type SupportQuotaDb = Pick<
  Prisma.TransactionClient,
  'supportTicket' | 'supportAttachment' | 'supportMessage'
>;

export async function assertOpenTicketQuota(
  db: Pick<Prisma.TransactionClient, 'supportTicket'>,
  actorId: string,
): Promise<void> {
  const openCount = await db.supportTicket.count({
    where: { senderId: actorId, status: SupportTicketStatus.OPEN },
  });
  if (openCount >= MAX_OPEN_TICKETS_PER_SENDER) {
    throw new BadRequestException(
      `Bạn đang có quá nhiều thư hỗ trợ chờ xử lý (tối đa ${MAX_OPEN_TICKETS_PER_SENDER} thư). Vui lòng đợi phản hồi hoặc nhắn tiếp trong thư cũ.`,
    );
  }
}

export async function lockSupportSenderTx(
  tx: Prisma.TransactionClient,
  userId: string,
): Promise<void> {
  await tx.$executeRaw`SELECT "id" FROM "users" WHERE "id" = ${userId} FOR UPDATE`;
}

export async function lockSupportTicketTx(
  tx: Prisma.TransactionClient,
  ticketId: string,
): Promise<void> {
  await tx.$executeRaw`SELECT "id" FROM "support_tickets" WHERE "id" = ${ticketId} FOR UPDATE`;
}

export async function loadAndCheckSupportReplyTarget(
  db: SupportQuotaDb,
  actor: AuthenticatedUser,
  ticketId: string,
  incomingAttachments: number,
) {
  const ticket = await db.supportTicket.findUnique({
    where: { id: ticketId },
    select: {
      id: true,
      senderId: true,
      senderRole: true,
      subject: true,
      status: true,
      sender: { select: { fullName: true } },
    },
  });
  if (!ticket) throw new NotFoundException('Không tìm thấy thư hỗ trợ');

  if (!isSupportStaff(actor) && ticket.senderId !== actor.id) {
    throw new ForbiddenException('Bạn không có quyền phản hồi thư hỗ trợ này');
  }

  const msgCount = await db.supportMessage.count({ where: { ticketId: ticket.id } });
  if (msgCount >= MAX_MESSAGES_PER_TICKET) {
    throw new BadRequestException(
      `Thư hỗ trợ đã đạt giới hạn tối đa ${MAX_MESSAGES_PER_TICKET} tin nhắn. Vui lòng tạo thư mới nếu cần hỗ trợ thêm.`,
    );
  }

  if (incomingAttachments > 0) {
    const existingAttachments = await db.supportAttachment.count({
      where: { ticketId: ticket.id },
    });
    if (existingAttachments + incomingAttachments > MAX_ATTACHMENTS_PER_TICKET) {
      throw new BadRequestException(
        `Mỗi thư hỗ trợ chỉ lưu tối đa ${MAX_ATTACHMENTS_PER_TICKET} ảnh đính kèm`,
      );
    }
  }

  return ticket;
}
