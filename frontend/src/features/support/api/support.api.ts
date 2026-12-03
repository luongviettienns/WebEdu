import {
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
  resolvedBy: SupportActorBriefDto | null;
  createdAt: string;
}

export interface SupportMessageDto {
  id: string;
  ticketId: string;
  authorId: string;
  authorName: string;
  authorRole: Role;
  body: string;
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
  return fetchApi<SupportTicketDetailDto>(`/support/tickets/${ticketId}`, options);
}

export async function createSupportTicket(
  payload: CreateSupportTicketPayload,
): Promise<SupportTicketDetailDto> {
  return fetchApi<SupportTicketDetailDto>('/support/tickets', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function sendSupportMessage(
  ticketId: string,
  body: string,
): Promise<SupportMessageDto> {
  return fetchApi<SupportMessageDto>(`/support/tickets/${ticketId}/messages`, {
    method: 'POST',
    body: JSON.stringify({ body }),
  });
}

export async function updateSupportTicketStatus(
  ticketId: string,
  status: SupportTicketStatus,
): Promise<SupportTicketSummaryDto> {
  return fetchApi<SupportTicketSummaryDto>(`/support/tickets/${ticketId}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}
