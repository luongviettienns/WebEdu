import { Readable } from 'node:stream';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { NotificationType, Role, SupportTicketStatus, UserStatus } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthenticatedUser } from '../../../common/auth/auth.types.js';
import type { PrismaService } from '../../../common/prisma/prisma.service.js';
import type { NotificationDispatchService } from '../../notifications/services/notification-dispatch.service.js';
import { MAX_ATTACHMENTS_PER_TICKET, MAX_OPEN_TICKETS_PER_SENDER } from '../policies/support-security.policy.js';
import { SupportService } from './support.service.js';

const { persistMediaBytesMock, unlinkStoredFileMock, openStoredFileStreamMock } = vi.hoisted(() => ({
  persistMediaBytesMock: vi.fn(async () => 'uploads/media/mock-uuid.png'),
  unlinkStoredFileMock: vi.fn(async () => undefined),
  openStoredFileStreamMock: vi.fn(),
}));

vi.mock('../../assessments/services/document-extract.js', () => ({
  persistMediaBytes: persistMediaBytesMock,
  unlinkStoredFile: unlinkStoredFileMock,
  openStoredFileStream: openStoredFileStreamMock,
}));

const PNG_BUF = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);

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
    $executeRaw: vi.fn(async () => 1),
    supportTicket: {
      create: vi.fn(async () => ({ id: 'ticket-1' })),
      count: vi.fn(async () => 0),
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      update: vi.fn(),
    },
    supportMessage: {
      create: vi.fn(),
      count: vi.fn(async () => 0),
    },
    supportAttachment: {
      count: vi.fn(async () => 0),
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
    supportMessage: {
      count: vi.fn(async () => 0),
    },
    supportAttachment: {
      findUnique: vi.fn(),
      count: vi.fn(async () => 0),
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
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('creates a ticket with attachments, writes audit log, and notifies active admins', async () => {
    const { tx, notifications, service } = makeDeps();
    const actor = makeActor({ id: 'student-1', roles: [Role.STUDENT], effectiveRole: Role.STUDENT });
    const now = new Date('2026-12-03T03:00:00.000Z');

    tx.supportTicket.findUniqueOrThrow.mockResolvedValueOnce({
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
          attachments: [{ id: 'att-1', mime: 'image/png', sizeBytes: PNG_BUF.byteLength }],
        },
      ],
    });

    const created = await service.createTicket(
      actor,
      { subject: '  Xin đổi email tài khoản  ', body: '  Em muốn đổi email giúp bố mẹ.  ' },
      [{ originalname: 'screen.png', buffer: PNG_BUF }],
    );

    expect(created.id).toBe('ticket-1');
    expect(created.messages[0]?.attachments).toHaveLength(1);
    expect(persistMediaBytesMock).toHaveBeenCalledTimes(1);
    expect(tx.systemAuditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'SUPPORT_TICKET_CREATED', targetId: 'ticket-1' }),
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

  it('enforces open-ticket limit, cleans up files on DB failure, and enforces attachment cap per ticket', async () => {
    const { prisma, tx, service } = makeDeps();
    const student = makeActor({ id: 'student-1' });

    prisma.supportTicket.count.mockResolvedValueOnce(MAX_OPEN_TICKETS_PER_SENDER);
    await expect(
      service.createTicket(student, { subject: 'Spam', body: 'Nội dung test dài hơn 5 ký tự' }),
    ).rejects.toThrow(BadRequestException);

    // Cleans up persisted file if transaction throws
    prisma.supportTicket.count.mockResolvedValueOnce(0);
    tx.supportTicket.create.mockRejectedValueOnce(new Error('DB failure'));
    await expect(
      service.createTicket(
        student,
        { subject: 'Lỗi DB', body: 'Nội dung test dài hơn 5 ký tự' },
        [{ originalname: 'a.png', buffer: PNG_BUF }],
      ),
    ).rejects.toThrow('DB failure');
    expect(unlinkStoredFileMock).toHaveBeenCalledWith('uploads/media/mock-uuid.png');

    // Pre-check rejects exceeding MAX_ATTACHMENTS_PER_TICKET without touching disk
    const openTicketRow = {
      id: 'ticket-1',
      senderId: 'student-1',
      senderRole: Role.STUDENT,
      subject: 'Hỗ trợ',
      status: SupportTicketStatus.OPEN,
      sender: { fullName: 'Nguyễn Minh Anh' },
    };
    const persistsBefore = persistMediaBytesMock.mock.calls.length;
    prisma.supportTicket.findUnique.mockResolvedValueOnce(openTicketRow);
    prisma.supportAttachment.count.mockResolvedValueOnce(MAX_ATTACHMENTS_PER_TICKET);
    await expect(
      service.addMessage(student, 'ticket-1', { body: '' }, [{ originalname: 'b.png', buffer: PNG_BUF }]),
    ).rejects.toThrow(BadRequestException);
    expect(persistMediaBytesMock).toHaveBeenCalledTimes(persistsBefore);

    // Locked tx re-check catches concurrent race and cleans up persisted file
    prisma.supportTicket.findUnique.mockResolvedValueOnce(openTicketRow);
    prisma.supportAttachment.count.mockResolvedValueOnce(0);
    tx.supportTicket.findUnique.mockResolvedValueOnce(openTicketRow);
    tx.supportAttachment.count.mockResolvedValueOnce(MAX_ATTACHMENTS_PER_TICKET);
    await expect(
      service.addMessage(student, 'ticket-1', { body: '' }, [{ originalname: 'b.png', buffer: PNG_BUF }]),
    ).rejects.toThrow(BadRequestException);
    expect(unlinkStoredFileMock).toHaveBeenCalledTimes(2);
  });

  it('blocks IDOR across tickets, messages, and attachment streams', async () => {
    const { prisma, service } = makeDeps();
    const student = makeActor({ id: 'student-1' });
    const otherStudent = makeActor({ id: 'student-2' });

    await expect(service.listTickets(student, { scope: 'inbox' })).rejects.toThrow(ForbiddenException);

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
    await expect(service.getTicketDetail(otherStudent, 'ticket-1')).rejects.toThrow(ForbiddenException);

    prisma.supportTicket.findUnique.mockResolvedValueOnce({
      id: 'ticket-1',
      senderId: 'student-1',
      senderRole: Role.STUDENT,
      subject: 'Hỗ trợ lịch',
      status: SupportTicketStatus.OPEN,
      sender: { fullName: 'Nguyễn Minh Anh' },
    });
    await expect(
      service.addMessage(otherStudent, 'ticket-1', { body: 'Nhắn ké' }, [
        { originalname: 'idor.png', buffer: PNG_BUF },
      ]),
    ).rejects.toThrow(ForbiddenException);

    // Attachment anti-IDOR & cross-ticket protection
    prisma.supportAttachment.findUnique.mockResolvedValueOnce({
      id: 'att-1',
      ticketId: 'ticket-1',
      storageKey: 'uploads/media/mock-uuid.png',
      mime: 'image/png',
      ticket: { senderId: 'student-1' },
    });
    await expect(service.streamAttachment(student, 'ticket-other', 'att-1')).rejects.toThrow(
      NotFoundException,
    );

    prisma.supportAttachment.findUnique.mockResolvedValueOnce({
      id: 'att-1',
      ticketId: 'ticket-1',
      storageKey: 'uploads/media/mock-uuid.png',
      mime: 'image/png',
      ticket: { senderId: 'student-1' },
    });
    await expect(service.streamAttachment(otherStudent, 'ticket-1', 'att-1')).rejects.toThrow(
      ForbiddenException,
    );

    prisma.supportAttachment.findUnique.mockResolvedValueOnce({
      id: 'att-1',
      ticketId: 'ticket-1',
      storageKey: 'uploads/media/mock-uuid.png',
      mime: 'image/png',
      ticket: { senderId: 'student-1' },
    });
    openStoredFileStreamMock.mockResolvedValueOnce({ stream: Readable.from(PNG_BUF), size: PNG_BUF.length });
    const stream = await service.streamAttachment(student, 'ticket-1', 'att-1');
    expect(stream).toBeDefined();
  });

  it('supports image-only replies, auto-reopens resolved tickets on follow-up, and resolves cleanly', async () => {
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
    expect(inboxList.openCount).toBe(2);

    const replyTicketRow = {
      id: 'ticket-1',
      senderId: 'student-1',
      senderRole: Role.STUDENT,
      subject: 'Xin đổi email',
      status: SupportTicketStatus.OPEN,
      sender: { fullName: 'Nguyễn Minh Anh' },
    };
    prisma.supportTicket.findUnique.mockResolvedValueOnce(replyTicketRow);
    tx.supportTicket.findUnique.mockResolvedValueOnce(replyTicketRow);
    tx.supportMessage.create.mockResolvedValueOnce({
      id: 'msg-2',
      ticketId: 'ticket-1',
      authorId: 'admin-1',
      authorRole: Role.ADMIN,
      body: '(Đính kèm 1 ảnh)',
      createdAt: now,
      author: { id: 'admin-1', fullName: 'Quản trị viên' },
      attachments: [{ id: 'att-2', mime: 'image/png', sizeBytes: PNG_BUF.byteLength }],
    });
    tx.supportTicket.update.mockResolvedValueOnce({});

    const reply = await service.addMessage(admin, 'ticket-1', { body: '' }, [
      { originalname: 'guide.png', buffer: PNG_BUF },
    ]);
    expect(reply.body).toBe('(Đính kèm 1 ảnh)');
    expect(reply.attachments).toHaveLength(1);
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

    const resolvedTicketRow = {
      id: 'ticket-1',
      senderId: 'student-1',
      senderRole: Role.STUDENT,
      subject: 'Xin đổi email',
      status: SupportTicketStatus.RESOLVED,
      sender: { fullName: 'Nguyễn Minh Anh' },
    };
    prisma.supportTicket.findUnique.mockResolvedValueOnce(resolvedTicketRow);
    tx.supportTicket.findUnique.mockResolvedValueOnce(resolvedTicketRow);
    tx.supportMessage.create.mockResolvedValueOnce({
      id: 'msg-3',
      ticketId: 'ticket-1',
      authorId: 'student-1',
      authorRole: Role.STUDENT,
      body: 'Em vẫn chưa nhận được mail mới ạ.',
      createdAt: now,
      author: { id: 'student-1', fullName: 'Nguyễn Minh Anh' },
      attachments: [],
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
      resolvedBy: { id: 'sa-1', fullName: 'Superadmin' },
    });

    const resolved = await service.updateStatus(superadmin, 'ticket-1', {
      status: SupportTicketStatus.RESOLVED,
    });
    expect(resolved.status).toBe(SupportTicketStatus.RESOLVED);
    expect(resolved.resolvedBy).toEqual({ id: 'sa-1', fullName: 'Superadmin' });
  });
});
