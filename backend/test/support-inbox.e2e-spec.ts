import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { Role, SupportTicketStatus, UserStatus } from '@prisma/client';
import { unlinkStoredFile } from '../src/modules/assessments/services/document-extract.js';
import {
  createRealE2eAppHarness,
  extractAuthCookie,
  type RealE2eAppHarness,
} from './helpers/e2e-app-harness.js';

const ORIGIN = 'http://localhost:3000';
const PASSWORD = 'Password123!';
const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);

type Server = Parameters<typeof request>[0];

function makeClient(server: Server, cookie: string) {
  const auth = (req: request.Test) => req.set('Cookie', [cookie]).set('Origin', ORIGIN);
  return {
    get: (url: string) => auth(request(server).get(url)),
    post: (url: string) => auth(request(server).post(url)),
    patch: (url: string) => auth(request(server).patch(url)),
  };
}
type Client = ReturnType<typeof makeClient>;

describe('Support Inbox & Secure Multi-Image Attachments E2E (Real PostgreSQL)', () => {
  let harness: RealE2eAppHarness;
  let server: Server;
  let passwordHash: string;
  let adminClient: Client;
  let studentAClient: Client;
  let studentBClient: Client;
  const createdStorageKeys: string[] = [];

  beforeAll(async () => {
    harness = await createRealE2eAppHarness();
    server = harness.app.getHttpServer();
    passwordHash = await bcrypt.hash(PASSWORD, 10);
  });

  afterAll(async () => {
    await Promise.all(createdStorageKeys.map((key) => unlinkStoredFile(key)));
    await harness?.stop();
  });

  beforeEach(async () => {
    await harness.resetState();

    await harness.prisma.user.createMany({
      data: [
        {
          email: 'admin.sup@webedu.vn',
          phone: '0909100001',
          fullName: 'Admin Support',
          passwordHash,
          roles: [Role.ADMIN],
          status: UserStatus.ACTIVE,
        },
        {
          email: 'stua.sup@webedu.vn',
          phone: '0909100002',
          fullName: 'Học Viên Support A',
          passwordHash,
          roles: [Role.STUDENT],
          status: UserStatus.ACTIVE,
        },
        {
          email: 'stub.sup@webedu.vn',
          phone: '0909100003',
          fullName: 'Học Viên Support B',
          passwordHash,
          roles: [Role.STUDENT],
          status: UserStatus.ACTIVE,
        },
      ],
    });

    const login = async (email: string) => {
      const res = await request(server)
        .post('/api/v1/auth/login')
        .send({ email, password: PASSWORD })
        .expect(200);
      return makeClient(server, extractAuthCookie(res).cookiePair);
    };
    adminClient = await login('admin.sup@webedu.vn');
    studentAClient = await login('stua.sup@webedu.vn');
    studentBClient = await login('stub.sup@webedu.vn');
  });

  it('creates ticket with valid PNG, rejects spoofed PNG, blocks IDOR, streams safely, and handles 2-way lifecycle', async () => {
    // 1. Reject spoofed SVG pretending to be PNG
    await studentAClient
      .post('/api/v1/support/tickets')
      .field('subject', 'Kiểm tra ảnh giả mạo')
      .field('body', 'Đính kèm SVG giả dạng PNG phải bị chặn 400.')
      .attach('images', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'), {
        filename: 'evil.png',
        contentType: 'image/png',
      })
      .expect(400);

    // 2. Create ticket with valid PNG
    const createRes = await studentAClient
      .post('/api/v1/support/tickets')
      .field('subject', 'Xin hỗ trợ lịch học')
      .field('body', 'Em gửi kèm ảnh chụp màn hình lỗi hiển thị.')
      .attach('images', VALID_PNG, { filename: 'shot.png', contentType: 'image/png' })
      .expect(201);

    const ticketId = createRes.body.id as string;
    const attachment = createRes.body.messages?.[0]?.attachments?.[0] as {
      id: string;
      mime: string;
      sizeBytes: number;
      storageKey?: string;
    };
    expect(ticketId).toBeTruthy();
    expect(attachment?.mime).toBe('image/png');
    expect(attachment?.storageKey).toBeUndefined();

    const stored = await harness.prisma.supportAttachment.findMany({
      where: { ticketId },
      select: { storageKey: true },
    });
    for (const row of stored) createdStorageKeys.push(row.storageKey);

    // 3. Anti-IDOR checks for Student B
    await studentBClient.get(`/api/v1/support/tickets/${ticketId}`).expect(403);
    await studentBClient
      .post(`/api/v1/support/tickets/${ticketId}/messages`)
      .send({ body: 'Nhắn trộm' })
      .expect(403);
    await studentBClient
      .get(`/api/v1/support/tickets/${ticketId}/attachments/${attachment.id}`)
      .expect(403);

    // 4. Admin streams attachment with hardened headers
    const streamRes = await adminClient
      .get(`/api/v1/support/tickets/${ticketId}/attachments/${attachment.id}`)
      .expect(200);
    expect(streamRes.headers['x-content-type-options']).toBe('nosniff');
    expect(streamRes.headers['cache-control']).toBe('private, no-store');
    expect(streamRes.headers['content-security-policy']).toBe("default-src 'none'; sandbox");

    // 5. Admin replies with image-only, resolves without leaking staff email, and Student follow-up reopens
    await adminClient
      .post(`/api/v1/support/tickets/${ticketId}/messages`)
      .attach('images', VALID_PNG, { filename: 'reply.png', contentType: 'image/png' })
      .expect(201);

    const storedAfterReply = await harness.prisma.supportAttachment.findMany({
      where: { ticketId },
      select: { storageKey: true },
    });
    for (const row of storedAfterReply) createdStorageKeys.push(row.storageKey);

    const resolveRes = await adminClient
      .patch(`/api/v1/support/tickets/${ticketId}/status`)
      .send({ status: SupportTicketStatus.RESOLVED })
      .expect(200);
    expect(resolveRes.body.status).toBe(SupportTicketStatus.RESOLVED);
    expect(resolveRes.body.resolvedBy).toEqual({
      id: expect.any(String),
      fullName: 'Admin Support',
    });
    expect(resolveRes.body.resolvedBy?.email).toBeUndefined();

    await studentAClient
      .post(`/api/v1/support/tickets/${ticketId}/messages`)
      .send({ body: 'Em cảm ơn, nhờ hỗ trợ thêm câu này ạ.' })
      .expect(201);

    const reopened = await adminClient.get(`/api/v1/support/tickets/${ticketId}`).expect(200);
    expect(reopened.body.status).toBe(SupportTicketStatus.OPEN);
    expect(reopened.body.messages).toHaveLength(3);
  });
});
