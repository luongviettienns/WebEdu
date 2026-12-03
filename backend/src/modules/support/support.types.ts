import type { Role, SupportTicketStatus } from '@prisma/client';

export interface SupportActorBriefDto {
  id: string;
  fullName: string;
  email: string;
}

export interface SupportStaffBriefDto {
  id: string;
  fullName: string;
}

export interface SupportAttachmentDto {
  id: string;
  mime: 'image/png' | 'image/jpeg';
  sizeBytes: number;
}

export interface SupportTicketSummaryDto {
  id: string;
  subject: string;
  status: SupportTicketStatus;
  senderRole: Role;
  sender: SupportActorBriefDto;
  lastMessageAt: string;
  lastMessagePreview: string;
  lastRepliedByRole: Role | null;
  resolvedAt: string | null;
  resolvedBy: SupportStaffBriefDto | null;
  createdAt: string;
}

export interface SupportMessageDto {
  id: string;
  ticketId: string;
  authorId: string;
  authorName: string;
  authorRole: Role;
  body: string;
  attachments: SupportAttachmentDto[];
  createdAt: string;
}

export interface SupportTicketDetailDto extends SupportTicketSummaryDto {
  messages: SupportMessageDto[];
}

export interface SupportTicketListResponseDto {
  items: SupportTicketSummaryDto[];
  total: number;
  openCount: number;
  page: number;
  limit: number;
  totalPages: number;
}
