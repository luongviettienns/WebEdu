import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  type StreamableFile,
} from '@nestjs/common';
import { SupportTicketStatus } from '@prisma/client';
import { writeAuditLog } from '../../../common/audit/audit-log.util.js';
import type { AuthenticatedUser } from '../../../common/auth/auth.types.js';
import { PrismaService } from '../../../common/prisma/prisma.service.js';
import { resolvePagination } from '../../../common/utils/pagination.util.js';
import { NotificationDispatchService } from '../../notifications/services/notification-dispatch.service.js';
import { truncateCopy } from '../../notifications/utils/notification-message.util.js';
import type {
  CreateSupportMessageDto,
  CreateSupportTicketDto,
  ListSupportTicketsQueryDto,
  UpdateSupportTicketStatusDto,
} from '../dto/support.dto.js';
import {
  isSupportStaff,
  resolveSenderRole,
  resolveStaffRole,
  SUPPORT_TICKET_DETAIL_SELECT,
  SUPPORT_TICKET_SUMMARY_SELECT,
  toSupportMessageDto,
  toSupportTicketDetailDto,
  toSupportTicketSummaryDto,
} from '../mappers/support.mapper.js';
import {
  cleanupSupportStorageKeys,
  MAX_ATTACHMENTS_PER_TICKET,
  MAX_OPEN_TICKETS_PER_SENDER,
  persistSupportImages,
  type UploadedSupportFile,
  validateSupportImageFiles,
} from '../policies/support-security.policy.js';
import type {
  SupportMessageDto,
  SupportTicketDetailDto,
  SupportTicketListResponseDto,
  SupportTicketSummaryDto,
} from '../support.types.js';
import {
  buildSupportListWhere,
  createSupportMessageTx,
  notifySupportAdminsTx,
  notifySupportReplyTx,
  openSupportAttachmentStream,
} from '../utils/support-helpers.util.js';

@Injectable()
export class SupportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationDispatchService,
  ) {}

  async createTicket(
    actor: AuthenticatedUser,
    dto: CreateSupportTicketDto,
    files?: ReadonlyArray<UploadedSupportFile>,
  ): Promise<SupportTicketDetailDto> {
    const openCount = await this.prisma.supportTicket.count({
      where: { senderId: actor.id, status: SupportTicketStatus.OPEN },
    });
    if (openCount >= MAX_OPEN_TICKETS_PER_SENDER) {
      throw new BadRequestException(
        `Bạn đang có quá nhiều thư hỗ trợ chờ xử lý (tối đa ${MAX_OPEN_TICKETS_PER_SENDER} thư). Vui lòng đợi phản hồi hoặc nhắn tiếp trong thư cũ.`,
      );
    }

    const persisted = await persistSupportImages(validateSupportImageFiles(files));
    const senderRole = resolveSenderRole(actor);
    const subject = dto.subject.trim();
    const body = dto.body.trim();
    const preview = truncateCopy(body, 200);
    const now = new Date();

    try {
      return await this.prisma.$transaction(async (tx) => {
        const created = await tx.supportTicket.create({
          data: {
            senderId: actor.id,
            senderRole,
            subject,
            status: SupportTicketStatus.OPEN,
            lastMessageAt: now,
            lastMessagePreview: preview,
            lastRepliedByRole: senderRole,
          },
          select: { id: true },
        });

        await createSupportMessageTx(tx, {
          ticketId: created.id,
          authorId: actor.id,
          authorRole: senderRole,
          body,
          createdAt: now,
          persisted,
        });

        const detail = await tx.supportTicket.findUniqueOrThrow({
          where: { id: created.id },
          select: SUPPORT_TICKET_DETAIL_SELECT,
        });

        await writeAuditLog(tx, actor, {
          action: 'SUPPORT_TICKET_CREATED',
          targetType: 'SupportTicket',
          targetId: detail.id,
          metadata: { senderRole, subjectLength: subject.length, attachmentCount: persisted.length },
        });

        await notifySupportAdminsTx(tx, this.notifications, {
          ticketId: detail.id,
          senderId: actor.id,
          senderName: detail.sender.fullName,
          subject,
          isFollowUp: false,
        });

        return toSupportTicketDetailDto(detail);
      });
    } catch (err) {
      await cleanupSupportStorageKeys(persisted.map((img) => img.storageKey));
      throw err;
    }
  }

  async listTickets(
    actor: AuthenticatedUser,
    query: ListSupportTicketsQueryDto,
  ): Promise<SupportTicketListResponseDto> {
    const staff = isSupportStaff(actor);
    if (query.scope === 'inbox' && !staff) {
      throw new ForbiddenException('Bạn không có quyền xem hộp thư hỗ trợ quản trị');
    }

    const effectiveScope = query.scope ?? (staff ? 'inbox' : 'mine');
    const { page, limit, skip } = resolvePagination(query, 20);
    const cappedLimit = Math.min(limit, 50);
    const { scopeWhere, where } = buildSupportListWhere({
      effectiveScope,
      actorId: actor.id,
      status: query.status,
      search: query.search,
    });

    const [rows, total, openCount] = await Promise.all([
      this.prisma.supportTicket.findMany({
        where,
        orderBy: [{ status: 'asc' }, { lastMessageAt: 'desc' }],
        skip,
        take: cappedLimit,
        select: SUPPORT_TICKET_SUMMARY_SELECT,
      }),
      this.prisma.supportTicket.count({ where }),
      this.prisma.supportTicket.count({
        where: { ...scopeWhere, status: SupportTicketStatus.OPEN },
      }),
    ]);

    return {
      items: rows.map(toSupportTicketSummaryDto),
      total,
      openCount,
      page,
      limit: cappedLimit,
      totalPages: Math.max(1, Math.ceil(total / cappedLimit)),
    };
  }

  async getTicketDetail(
    actor: AuthenticatedUser,
    ticketId: string,
  ): Promise<SupportTicketDetailDto> {
    const row = await this.prisma.supportTicket.findUnique({
      where: { id: ticketId },
      select: SUPPORT_TICKET_DETAIL_SELECT,
    });
    if (!row) throw new NotFoundException('Không tìm thấy thư hỗ trợ');
    if (!isSupportStaff(actor) && row.senderId !== actor.id) {
      throw new ForbiddenException('Bạn không có quyền xem thư hỗ trợ này');
    }
    return toSupportTicketDetailDto(row);
  }

  async addMessage(
    actor: AuthenticatedUser,
    ticketId: string,
    dto: CreateSupportMessageDto,
    files?: ReadonlyArray<UploadedSupportFile>,
  ): Promise<SupportMessageDto> {
    const validated = validateSupportImageFiles(files);
    const cleanBody = (dto.body ?? '').trim();
    if (!cleanBody && validated.length === 0) {
      throw new BadRequestException('Vui lòng nhập nội dung phản hồi hoặc đính kèm ít nhất 1 ảnh');
    }

    const effectiveBody =
      cleanBody || (validated.length === 1 ? '(Đính kèm 1 ảnh)' : `(Đính kèm ${validated.length} ảnh)`);
    const persisted = await persistSupportImages(validated);
    const preview = truncateCopy(effectiveBody, 200);
    const now = new Date();

    try {
      return await this.prisma.$transaction(async (tx) => {
        const ticket = await tx.supportTicket.findUnique({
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

        const staff = isSupportStaff(actor);
        if (!staff && ticket.senderId !== actor.id) {
          throw new ForbiddenException('Bạn không có quyền phản hồi thư hỗ trợ này');
        }

        if (persisted.length > 0) {
          const existingCount = await tx.supportAttachment.count({ where: { ticketId: ticket.id } });
          if (existingCount + persisted.length > MAX_ATTACHMENTS_PER_TICKET) {
            throw new BadRequestException(
              `Mỗi thư hỗ trợ chỉ lưu tối đa ${MAX_ATTACHMENTS_PER_TICKET} ảnh đính kèm`,
            );
          }
        }

        const isStaffReply = staff && actor.id !== ticket.senderId;
        const authorRole = isStaffReply ? resolveStaffRole(actor) : ticket.senderRole;

        const message = await createSupportMessageTx(tx, {
          ticketId: ticket.id,
          authorId: actor.id,
          authorRole,
          body: effectiveBody,
          createdAt: now,
          persisted,
        });

        const shouldReopen = !isStaffReply && ticket.status === SupportTicketStatus.RESOLVED;
        await tx.supportTicket.update({
          where: { id: ticket.id },
          data: {
            lastMessageAt: now,
            lastMessagePreview: preview,
            lastRepliedByRole: authorRole,
            ...(shouldReopen
              ? { status: SupportTicketStatus.OPEN, resolvedAt: null, resolvedById: null }
              : {}),
          },
        });

        await writeAuditLog(tx, actor, {
          action: 'SUPPORT_TICKET_MESSAGE_SENT',
          targetType: 'SupportTicket',
          targetId: ticket.id,
          metadata: { authorRole, attachmentCount: persisted.length, bodyLength: effectiveBody.length },
        });

        if (isStaffReply) {
          await notifySupportReplyTx(tx, this.notifications, {
            ticketId: ticket.id,
            recipientId: ticket.senderId,
            responderName: message.author.fullName,
            subject: ticket.subject,
          });
        } else {
          await notifySupportAdminsTx(tx, this.notifications, {
            ticketId: ticket.id,
            senderId: actor.id,
            senderName: ticket.sender.fullName,
            subject: ticket.subject,
            isFollowUp: true,
          });
        }

        return toSupportMessageDto(message);
      });
    } catch (err) {
      await cleanupSupportStorageKeys(persisted.map((img) => img.storageKey));
      throw err;
    }
  }

  async updateStatus(
    actor: AuthenticatedUser,
    ticketId: string,
    dto: UpdateSupportTicketStatusDto,
  ): Promise<SupportTicketSummaryDto> {
    if (!isSupportStaff(actor)) {
      throw new ForbiddenException('Chỉ Quản trị viên mới được cập nhật trạng thái thư hỗ trợ');
    }

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.supportTicket.findUnique({
        where: { id: ticketId },
        select: { id: true, status: true },
      });
      if (!existing) throw new NotFoundException('Không tìm thấy thư hỗ trợ');

      const isResolved = dto.status === SupportTicketStatus.RESOLVED;
      const updated = await tx.supportTicket.update({
        where: { id: ticketId },
        data: {
          status: dto.status,
          resolvedAt: isResolved ? new Date() : null,
          resolvedById: isResolved ? actor.id : null,
        },
        select: SUPPORT_TICKET_SUMMARY_SELECT,
      });

      await writeAuditLog(tx, actor, {
        action: 'SUPPORT_TICKET_STATUS_UPDATED',
        targetType: 'SupportTicket',
        targetId: ticketId,
        metadata: { previousStatus: existing.status, newStatus: dto.status },
      });

      return toSupportTicketSummaryDto(updated);
    });
  }

  async streamAttachment(
    actor: AuthenticatedUser,
    ticketId: string,
    attachmentId: string,
  ): Promise<StreamableFile> {
    return openSupportAttachmentStream(this.prisma, actor, ticketId, attachmentId);
  }
}
