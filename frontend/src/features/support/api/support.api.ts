import {
  API_BASE_URL,
  buildQueryString,
  fetchApi,
  fetchPortalCached,
  type CachedRequestOptions,
  type RequestOptions,
} from '@/lib/api-client';
import type { Role } from '@/types/user';

export type SupportTicketStatus = 'OPEN' | 'RESOLVED';
export type SupportTicketScope = 'mine' | 'inbox';
export type SupportStatusFilter = 'ALL' | SupportTicketStatus;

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

export interface ListSupportTicketsParams {
  scope?: SupportTicketScope;
  status?: SupportStatusFilter;
  search?: string;
  page?: number;
  limit?: number;
}

export interface CreateSupportTicketPayload {
  subject: string;
  body: string;
}

export function getSupportAttachmentUrl(ticketId: string, attachmentId: string): string {
  return `${API_BASE_URL}/support/tickets/${encodeURIComponent(ticketId)}/attachments/${encodeURIComponent(attachmentId)}`;
}

export async function listSupportTickets(
  params: ListSupportTicketsParams = {},
  options: CachedRequestOptions = {},
): Promise<SupportTicketListResponseDto> {
  const query = buildQueryString({
    scope: params.scope,
    status: params.status && params.status !== 'ALL' ? params.status : undefined,
    search: params.search?.trim() || undefined,
    page: params.page,
    limit: params.limit,
  });
  return fetchPortalCached<SupportTicketListResponseDto>(
    `/support/tickets${query}`,
    options,
  );
}

export async function getSupportTicketDetail(
  ticketId: string,
  options: RequestOptions = {},
): Promise<SupportTicketDetailDto> {
  return fetchApi<SupportTicketDetailDto>(`/support/tickets/${encodeURIComponent(ticketId)}`, options);
}

export async function createSupportTicket(
  payload: CreateSupportTicketPayload,
  files: ReadonlyArray<File> = [],
): Promise<SupportTicketDetailDto> {
  if (files.length === 0) {
    return fetchApi<SupportTicketDetailDto>('/support/tickets', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }
  const form = new FormData();
  form.append('subject', payload.subject);
  form.append('body', payload.body);
  for (const file of files) {
    form.append('images', file);
  }
  return fetchApi<SupportTicketDetailDto>('/support/tickets', {
    method: 'POST',
    body: form,
  });
}

export async function sendSupportMessage(
  ticketId: string,
  body: string,
  files: ReadonlyArray<File> = [],
): Promise<SupportMessageDto> {
  const encodedId = encodeURIComponent(ticketId);
  if (files.length === 0) {
    return fetchApi<SupportMessageDto>(`/support/tickets/${encodedId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ body }),
    });
  }
  const form = new FormData();
  if (body.trim()) {
    form.append('body', body);
  }
  for (const file of files) {
    form.append('images', file);
  }
  return fetchApi<SupportMessageDto>(`/support/tickets/${encodedId}/messages`, {
    method: 'POST',
    body: form,
  });
}

export async function updateSupportTicketStatus(
  ticketId: string,
  status: SupportTicketStatus,
): Promise<SupportTicketSummaryDto> {
  return fetchApi<SupportTicketSummaryDto>(`/support/tickets/${encodeURIComponent(ticketId)}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}
