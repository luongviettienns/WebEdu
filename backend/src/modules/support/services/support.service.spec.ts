import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { NotificationType, Role, SupportTicketStatus, UserStatus } from '@prisma/client';
import { describe, expect, it, vi } from 'vitest';
import type { AuthenticatedUser } from '../../../common/auth/auth.types.js';
import type { PrismaService } from '../../../common/prisma/prisma.service.js';
import type { NotificationDispatchService } from '../../notifications/services/notification-dispatch.service.js';
import { SupportService } from './support.service.js';

function makeActor(overrides: Partial<AuthenticatedUser> = {}): AuthenticatedUser {
  return {
    id: 'student-1',
    email: 'hv@webedu.vn',
    phone: '0900000001',
    fullName: 'Nguyễn Minh Anh',
    roles: [Role.STUDENT],
    effectiveRole: Role.STUDENT,
    status: UserStatus.ACTIVE,
    tokenVersion: 0,
    ...overrides,
  };
}

function makeDeps() {
  const tx = {
    supportTicket: {
      create: vi.fn(),
      findUnique: vi.fn(),
      update: vi.fn(),
    },
    supportMessage: {
      create: vi.fn(),
    },
    systemAuditLog: {
      create: vi.fn(async () => ({})),
    },
  };

  const prisma = {
    supportTicket: {
      findMany: vi.fn(async () => []),
      count: vi.fn(async () => 0),
      findUnique: vi.fn(),
    },
    $transaction: vi.fn(async (cb: (client: typeof tx) => Promise<unknown>) => cb(tx)),
  };

  const notifications = {
    resolveActiveAdminRecipientIdsTx: vi.fn(async () => ['admin-1']),
    dispatchManyTx: vi.fn(async () => 1),
  };

  const service = new SupportService(
    prisma as unknown as PrismaService,
    notifications as unknown as NotificationDispatchService,
  );

  return { prisma, tx, notifications, service };
}

describe('SupportService', () => {
  it('creates a ticket with first message, writes audit log, and notifies active admins', async () => {
    const { tx, notifications, service } = makeDeps();
    const actor = makeActor({ id: 'student-1', roles: [Role.STUDENT], effectiveRole: Role.STUDENT });
    const now = new Date('2026-12-03T03:00:00.000Z');

    tx.supportTicket.create.mockResolvedValueOnce({
      id: 'ticket-1',
      senderId: 'student-1',
      senderRole: Role.STUDENT,
      subject: 'Xin đổi email tài khoản',
      status: SupportTicketStatus.OPEN,
      lastMessageAt: now,
      lastMessagePreview: 'Em muốn đổi email giúp bố mẹ.',
      lastRepliedByRole: Role.STUDENT,
      resolvedAt: null,
      resolvedById: null,
      createdAt: now,
      sender: { id: 'student-1', fullName: 'Nguyễn Minh Anh', email: 'hv@webedu.vn' },
      resolvedBy: null,
      messages: [
        {
          id: 'msg-1',
          ticketId: 'ticket-1',
          authorId: 'student-1',
          authorRole: Role.STUDENT,
          body: 'Em muốn đổi email giúp bố mẹ.',
          createdAt: now,
          author: { id: 'student-1', fullName: 'Nguyễn Minh Anh' },
        },
      ],
    });

    const created = await service.createTicket(actor, {
      subject: '  Xin đổi email tài khoản  ',
      body: '  Em muốn đổi email giúp bố mẹ.  ',
    });

    expect(created.id).toBe('ticket-1');
    expect(created.messages).toHaveLength(1);
    expect(tx.systemAuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: 'SUPPORT_TICKET_CREATED',
          targetId: 'ticket-1',
        }),
      }),
    );
    expect(notifications.dispatchManyTx).toHaveBeenCalledWith(
      tx,
      [
        expect.objectContaining({
          recipientId: 'admin-1',
          type: NotificationType.SUPPORT_TICKET_RECEIVED,
          linkPath: '/admin/support?ticket=ticket-1',
        }),
      ],
    );
  });

  it('blocks non-staff from inbox scope and reading or replying to other users tickets (IDOR)', async () => {
    const { prisma, tx, service } = makeDeps();
    const student = makeActor({ id: 'student-1' });
    const otherStudent = makeActor({ id: 'student-2' });

    await expect(service.listTickets(student, { scope: 'inbox' })).rejects.toThrow(
      ForbiddenException,
    );

    prisma.supportTicket.findUnique.mockResolvedValueOnce(null);
    await expect(service.getTicketDetail(student, 'missing')).rejects.toThrow(NotFoundException);

    prisma.supportTicket.findUnique.mockResolvedValueOnce({
      id: 'ticket-1',
      senderId: 'student-1',
      senderRole: Role.STUDENT,
      subject: 'Hỗ trợ lịch',
      status: SupportTicketStatus.OPEN,
      lastMessageAt: new Date(),
      lastMessagePreview: 'Preview',
      lastRepliedByRole: Role.STUDENT,
      resolvedAt: null,
      resolvedById: null,
      createdAt: new Date(),
      sender: { id: 'student-1', fullName: 'Nguyễn Minh Anh', email: 'hv@webedu.vn' },
      resolvedBy: null,
      messages: [],
    });
    await expect(service.getTicketDetail(otherStudent, 'ticket-1')).rejects.toThrow(
      ForbiddenException,
    );

    tx.supportTicket.findUnique.mockResolvedValueOnce({
      id: 'ticket-1',
      senderId: 'student-1',
      senderRole: Role.STUDENT,
      subject: 'Hỗ trợ lịch',
      status: SupportTicketStatus.OPEN,
      sender: { fullName: 'Nguyễn Minh Anh' },
    });
    await expect(
      service.addMessage(otherStudent, 'ticket-1', { body: 'Nhắn ké' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('supports two-way replies, auto-reopens resolved tickets on sender follow-up, and lets staff resolve tickets', async () => {
    const { prisma, tx, notifications, service } = makeDeps();
    const admin = makeActor({
      id: 'admin-1',
      fullName: 'Quản trị viên',
      roles: [Role.ADMIN],
      effectiveRole: Role.ADMIN,
    });
    const student = makeActor({ id: 'student-1' });
    const now = new Date('2026-12-03T04:00:00.000Z');

    prisma.supportTicket.findMany.mockResolvedValueOnce([]);
    prisma.supportTicket.count.mockResolvedValueOnce(5).mockResolvedValueOnce(2);
    const inboxList = await service.listTickets(admin, { scope: 'inbox', search: '100%_test' });
    expect(inboxList.total).toBe(5);
    expect(inboxList.openCount).toBe(2);

    // Admin replies -> sends SUPPORT_REPLY_RECEIVED to sender
    tx.supportTicket.findUnique.mockResolvedValueOnce({
      id: 'ticket-1',
      senderId: 'student-1',
      senderRole: Role.STUDENT,
      subject: 'Xin đổi email',
      status: SupportTicketStatus.OPEN,
      sender: { fullName: 'Nguyễn Minh Anh' },
    });
    tx.supportMessage.create.mockResolvedValueOnce({
      id: 'msg-2',
      ticketId: 'ticket-1',
      authorId: 'admin-1',
      authorRole: Role.ADMIN,
      body: 'Admin đã tiếp nhận nhé.',
      createdAt: now,
      author: { id: 'admin-1', fullName: 'Quản trị viên' },
    });
    tx.supportTicket.update.mockResolvedValueOnce({});

    const reply = await service.addMessage(admin, 'ticket-1', { body: 'Admin đã tiếp nhận nhé.' });
    expect(reply.authorRole).toBe(Role.ADMIN);
    expect(notifications.dispatchManyTx).toHaveBeenCalledWith(
      tx,
      [
        expect.objectContaining({
          recipientId: 'student-1',
          type: NotificationType.SUPPORT_REPLY_RECEIVED,
          linkPath: '/support?ticket=ticket-1',
        }),
      ],
    );

    // Sender follows up on a RESOLVED ticket -> auto-reopens to OPEN & notifies admins
    tx.supportTicket.findUnique.mockResolvedValueOnce({
      id: 'ticket-1',
      senderId: 'student-1',
      senderRole: Role.STUDENT,
      subject: 'Xin đổi email',
      status: SupportTicketStatus.RESOLVED,
      sender: { fullName: 'Nguyễn Minh Anh' },
    });
    tx.supportMessage.create.mockResolvedValueOnce({
      id: 'msg-3',
      ticketId: 'ticket-1',
      authorId: 'student-1',
      authorRole: Role.STUDENT,
      body: 'Em vẫn chưa nhận được mail mới ạ.',
      createdAt: now,
      author: { id: 'student-1', fullName: 'Nguyễn Minh Anh' },
    });
    await service.addMessage(student, 'ticket-1', { body: 'Em vẫn chưa nhận được mail mới ạ.' });
    expect(tx.supportTicket.update).toHaveBeenLastCalledWith({
      where: { id: 'ticket-1' },
      data: expect.objectContaining({
        status: SupportTicketStatus.OPEN,
        resolvedAt: null,
        resolvedById: null,
      }),
    });

    // Superadmin marks RESOLVED
    const superadmin = makeActor({
      id: 'sa-1',
      fullName: 'Superadmin',
      roles: [Role.SUPERADMIN],
      effectiveRole: Role.SUPERADMIN,
    });
    tx.supportTicket.findUnique.mockResolvedValueOnce({
      id: 'ticket-1',
      status: SupportTicketStatus.OPEN,
    });
    tx.supportTicket.update.mockResolvedValueOnce({
      id: 'ticket-1',
      senderId: 'student-1',
      senderRole: Role.STUDENT,
      subject: 'Xin đổi email',
      status: SupportTicketStatus.RESOLVED,
      lastMessageAt: now,
      lastMessagePreview: 'Preview',
      lastRepliedByRole: Role.SUPERADMIN,
      resolvedAt: now,
      resolvedById: 'sa-1',
      createdAt: now,
      sender: { id: 'student-1', fullName: 'Nguyễn Minh Anh', email: 'hv@webedu.vn' },
      resolvedBy: { id: 'sa-1', fullName: 'Superadmin', email: 'sa@webedu.vn' },
    });

    const resolved = await service.updateStatus(superadmin, 'ticket-1', {
      status: SupportTicketStatus.RESOLVED,
    });
    expect(resolved.status).toBe(SupportTicketStatus.RESOLVED);
    expect(resolved.resolvedBy?.id).toBe('sa-1');
  });
});
