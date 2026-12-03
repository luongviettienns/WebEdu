import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { NotificationType, Prisma, SupportTicketStatus } from '@prisma/client';
import { writeAuditLog } from '../../../common/audit/audit-log.util.js';
import type { AuthenticatedUser } from '../../../common/auth/auth.types.js';
import { PrismaService } from '../../../common/prisma/prisma.service.js';
import { resolvePagination } from '../../../common/utils/pagination.util.js';
import { NotificationDispatchService } from '../../notifications/services/notification-dispatch.service.js';
import {
  buildNotificationContent,
  truncateCopy,
} from '../../notifications/utils/notification-message.util.js';
import type {
  CreateSupportMessageDto,
  CreateSupportTicketDto,
  ListSupportTicketsQueryDto,
  UpdateSupportTicketStatusDto,
} from '../dto/support.dto.js';
import {
  escapeLike,
  isSupportStaff,
  resolveSenderRole,
  resolveStaffRole,
  SUPPORT_TICKET_DETAIL_SELECT,
  SUPPORT_TICKET_SUMMARY_SELECT,
  toSupportMessageDto,
  toSupportTicketDetailDto,
  toSupportTicketSummaryDto,
} from '../mappers/support.mapper.js';
import type {
  SupportMessageDto,
  SupportTicketDetailDto,
  SupportTicketListResponseDto,
  SupportTicketSummaryDto,
} from '../support.types.js';

@Injectable()
export class SupportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationDispatchService,
  ) {}

  async createTicket(
    actor: AuthenticatedUser,
    dto: CreateSupportTicketDto,
  ): Promise<SupportTicketDetailDto> {
    const senderRole = resolveSenderRole(actor);
    const subject = dto.subject.trim();
    const body = dto.body.trim();
    const preview = truncateCopy(body, 200);
    const now = new Date();

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.supportTicket.create({
        data: {
          senderId: actor.id,
          senderRole,
          subject,
          status: SupportTicketStatus.OPEN,
          lastMessageAt: now,
          lastMessagePreview: preview,
          lastRepliedByRole: senderRole,
          messages: {
            create: {
              authorId: actor.id,
              authorRole: senderRole,
              body,
              createdAt: now,
            },
          },
        },
        select: SUPPORT_TICKET_DETAIL_SELECT,
      });

      await writeAuditLog(tx, actor, {
        action: 'SUPPORT_TICKET_CREATED',
        targetType: 'SupportTicket',
        targetId: created.id,
        metadata: { senderRole, subjectLength: subject.length },
      });

      await this.notifyAdminsTx(tx, {
        ticketId: created.id,
        senderId: actor.id,
        senderName: created.sender.fullName,
        subject,
        isFollowUp: false,
      });

      return toSupportTicketDetailDto(created);
    });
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
    const search = query.search?.trim();

    const scopeWhere: Prisma.SupportTicketWhereInput =
      effectiveScope === 'mine' ? { senderId: actor.id } : {};

    const statusWhere: Prisma.SupportTicketWhereInput =
      query.status && query.status !== 'ALL' ? { status: query.status } : {};

    const escaped = search ? escapeLike(search) : '';
    const searchWhere: Prisma.SupportTicketWhereInput = escaped
      ? effectiveScope === 'inbox'
        ? {
            OR: [
              { subject: { contains: escaped, mode: 'insensitive' } },
              { sender: { fullName: { contains: escaped, mode: 'insensitive' } } },
              { sender: { email: { contains: escaped, mode: 'insensitive' } } },
            ],
          }
        : { subject: { contains: escaped, mode: 'insensitive' } }
      : {};

    const where: Prisma.SupportTicketWhereInput = {
      ...scopeWhere,
      ...statusWhere,
      ...searchWhere,
    };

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
    if (!row) {
      throw new NotFoundException('Không tìm thấy thư hỗ trợ');
    }
    if (!isSupportStaff(actor) && row.senderId !== actor.id) {
      throw new ForbiddenException('Bạn không có quyền xem thư hỗ trợ này');
    }
    return toSupportTicketDetailDto(row);
  }

  async addMessage(
    actor: AuthenticatedUser,
    ticketId: string,
    dto: CreateSupportMessageDto,
  ): Promise<SupportMessageDto> {
    const body = dto.body.trim();
    const preview = truncateCopy(body, 200);
    const now = new Date();

    return this.prisma.$transaction(async (tx) => {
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
      if (!ticket) {
        throw new NotFoundException('Không tìm thấy thư hỗ trợ');
      }

      const staff = isSupportStaff(actor);
      if (!staff && ticket.senderId !== actor.id) {
        throw new ForbiddenException('Bạn không có quyền phản hồi thư hỗ trợ này');
      }

      const isStaffReply = staff && actor.id !== ticket.senderId;
      const authorRole = isStaffReply ? resolveStaffRole(actor) : ticket.senderRole;

      const message = await tx.supportMessage.create({
        data: {
          ticketId: ticket.id,
          authorId: actor.id,
          authorRole,
          body,
          createdAt: now,
        },
        select: {
          id: true,
          ticketId: true,
          authorId: true,
          authorRole: true,
          body: true,
          createdAt: true,
          author: { select: { id: true, fullName: true } },
        },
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

      if (isStaffReply) {
        const content = buildNotificationContent({
          type: NotificationType.SUPPORT_REPLY_RECEIVED,
          responderName: message.author.fullName,
          subject: ticket.subject,
        });
        await this.notifications.dispatchManyTx(tx, [
          {
            recipientId: ticket.senderId,
            type: NotificationType.SUPPORT_REPLY_RECEIVED,
            title: content.title,
            body: content.body,
            linkPath: `/support?ticket=${ticket.id}`,
          },
        ]);
      } else {
        await this.notifyAdminsTx(tx, {
          ticketId: ticket.id,
          senderId: actor.id,
          senderName: ticket.sender.fullName,
          subject: ticket.subject,
          isFollowUp: true,
        });
      }

      return toSupportMessageDto(message);
    });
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
      if (!existing) {
        throw new NotFoundException('Không tìm thấy thư hỗ trợ');
      }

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

  private async notifyAdminsTx(
    tx: Prisma.TransactionClient,
    params: {
      ticketId: string;
      senderId: string;
      senderName: string;
      subject: string;
      isFollowUp: boolean;
    },
  ): Promise<void> {
    const adminIds = await this.notifications.resolveActiveAdminRecipientIdsTx(tx, params.senderId);
    if (adminIds.length === 0) return;

    const content = buildNotificationContent({
      type: NotificationType.SUPPORT_TICKET_RECEIVED,
      senderName: params.senderName,
      subject: params.subject,
      isFollowUp: params.isFollowUp,
    });

    await this.notifications.dispatchManyTx(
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
}
