import { Role, type Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../../../common/auth/auth.types.js';
import type {
  SupportMessageDto,
  SupportTicketDetailDto,
  SupportTicketSummaryDto,
} from '../support.types.js';

export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, '\\$&');
}

export function isSupportStaff(actor: AuthenticatedUser): boolean {
  return actor.roles.includes(Role.ADMIN) || actor.roles.includes(Role.SUPERADMIN);
}

export function resolveSenderRole(actor: AuthenticatedUser): Role {
  if (actor.effectiveRole === Role.TEACHER || actor.effectiveRole === Role.STUDENT) {
    return actor.effectiveRole;
  }
  return actor.roles.includes(Role.TEACHER) ? Role.TEACHER : Role.STUDENT;
}

export function resolveStaffRole(actor: AuthenticatedUser): Role {
  if (actor.roles.includes(Role.SUPERADMIN) && actor.effectiveRole === Role.SUPERADMIN) {
    return Role.SUPERADMIN;
  }
  return actor.roles.includes(Role.ADMIN) ? Role.ADMIN : Role.SUPERADMIN;
}

export const SUPPORT_TICKET_SUMMARY_SELECT = {
  id: true,
  senderId: true,
  senderRole: true,
  subject: true,
  status: true,
  lastMessageAt: true,
  lastMessagePreview: true,
  lastRepliedByRole: true,
  resolvedAt: true,
  resolvedById: true,
  createdAt: true,
  sender: { select: { id: true, fullName: true, email: true } },
  resolvedBy: { select: { id: true, fullName: true, email: true } },
} satisfies Prisma.SupportTicketSelect;

export const SUPPORT_TICKET_DETAIL_SELECT = {
  ...SUPPORT_TICKET_SUMMARY_SELECT,
  messages: {
    orderBy: { createdAt: 'asc' as const },
    select: {
      id: true,
      ticketId: true,
      authorId: true,
      authorRole: true,
      body: true,
      createdAt: true,
      author: { select: { id: true, fullName: true } },
    },
  },
} satisfies Prisma.SupportTicketSelect;

export type SupportTicketSummaryRow = Prisma.SupportTicketGetPayload<{
  select: typeof SUPPORT_TICKET_SUMMARY_SELECT;
}>;

export type SupportTicketDetailRow = Prisma.SupportTicketGetPayload<{
  select: typeof SUPPORT_TICKET_DETAIL_SELECT;
}>;

export function toSupportTicketSummaryDto(row: SupportTicketSummaryRow): SupportTicketSummaryDto {
  return {
    id: row.id,
    subject: row.subject,
    status: row.status,
    senderRole: row.senderRole,
    sender: {
      id: row.sender.id,
      fullName: row.sender.fullName,
      email: row.sender.email,
    },
    lastMessageAt: row.lastMessageAt.toISOString(),
    lastMessagePreview: row.lastMessagePreview,
    lastRepliedByRole: row.lastRepliedByRole,
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
    resolvedBy: row.resolvedBy
      ? {
          id: row.resolvedBy.id,
          fullName: row.resolvedBy.fullName,
          email: row.resolvedBy.email,
        }
      : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toSupportMessageDto(
  row: SupportTicketDetailRow['messages'][number],
): SupportMessageDto {
  return {
    id: row.id,
    ticketId: row.ticketId,
    authorId: row.authorId,
    authorName: row.author.fullName,
    authorRole: row.authorRole,
    body: row.body,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toSupportTicketDetailDto(row: SupportTicketDetailRow): SupportTicketDetailDto {
  return {
    ...toSupportTicketSummaryDto(row),
    messages: row.messages.map(toSupportMessageDto),
  };
}
