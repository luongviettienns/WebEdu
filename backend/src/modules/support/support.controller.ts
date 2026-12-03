import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@prisma/client';
import type { AuthenticatedUser } from '../../common/auth/auth.types.js';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import {
  CreateSupportMessageDto,
  CreateSupportTicketDto,
  ListSupportTicketsQueryDto,
  UpdateSupportTicketStatusDto,
} from './dto/support.dto.js';
import {
  MAX_IMAGES_PER_MESSAGE,
  MAX_SUPPORT_IMAGE_BYTES,
  type UploadedSupportFile,
} from './policies/support-security.policy.js';
import { SupportService } from './services/support.service.js';

@ApiTags('Support')
@Controller('support/tickets')
export class SupportController {
  constructor(private readonly supportService: SupportService) {}

  @Post()
  @Roles(Role.STUDENT, Role.TEACHER)
  @Throttle({ default: { ttl: 60_000, limit: 5 } })
  @UseInterceptors(
    FilesInterceptor('images', MAX_IMAGES_PER_MESSAGE, {
      limits: { fileSize: MAX_SUPPORT_IMAGE_BYTES, files: MAX_IMAGES_PER_MESSAGE },
    }),
  )
  @ApiOperation({ summary: 'Học viên / Giáo viên gửi thư hỗ trợ mới (kèm tối đa 4 ảnh)' })
  createTicket(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateSupportTicketDto,
    @UploadedFiles() files?: UploadedSupportFile[],
  ) {
    return this.supportService.createTicket(actor, dto, files);
  }

  @Get()
  @Roles(Role.SUPERADMIN, Role.ADMIN, Role.TEACHER, Role.STUDENT)
  @ApiOperation({ summary: 'Danh sách thư hỗ trợ của tôi hoặc hộp thư quản trị' })
  listTickets(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: ListSupportTicketsQueryDto,
  ) {
    return this.supportService.listTickets(actor, query);
  }

  @Get(':id')
  @Roles(Role.SUPERADMIN, Role.ADMIN, Role.TEACHER, Role.STUDENT)
  @ApiOperation({ summary: 'Xem chi tiết và lịch sử hội thoại của một thư hỗ trợ' })
  getTicketDetail(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.supportService.getTicketDetail(actor, id);
  }

  @Get(':id/attachments/:attachmentId')
  @Roles(Role.SUPERADMIN, Role.ADMIN, Role.TEACHER, Role.STUDENT)
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'private, no-store')
  @Header('Content-Security-Policy', "default-src 'none'; sandbox")
  @ApiOperation({ summary: 'Tải/xem ảnh đính kèm trong thư hỗ trợ (kiểm tra quyền sở hữu)' })
  streamAttachment(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
  ) {
    return this.supportService.streamAttachment(actor, id, attachmentId);
  }

  @Post(':id/messages')
  @Roles(Role.SUPERADMIN, Role.ADMIN, Role.TEACHER, Role.STUDENT)
  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  @UseInterceptors(
    FilesInterceptor('images', MAX_IMAGES_PER_MESSAGE, {
      limits: { fileSize: MAX_SUPPORT_IMAGE_BYTES, files: MAX_IMAGES_PER_MESSAGE },
    }),
  )
  @ApiOperation({ summary: 'Gửi phản hồi hai chiều trong thư hỗ trợ (kèm tối đa 4 ảnh)' })
  addMessage(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateSupportMessageDto,
    @UploadedFiles() files?: UploadedSupportFile[],
  ) {
    return this.supportService.addMessage(actor, id, dto, files);
  }

  @Patch(':id/status')
  @HttpCode(HttpStatus.OK)
  @Roles(Role.SUPERADMIN, Role.ADMIN)
  @ApiOperation({ summary: 'Admin / Superadmin cập nhật trạng thái xử lý thư hỗ trợ' })
  updateStatus(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSupportTicketStatusDto,
  ) {
    return this.supportService.updateStatus(actor, id, dto);
  }
}
