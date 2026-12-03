import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { SupportTicketStatus } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import type { PaginationInput } from '../../../common/utils/pagination.util.js';

function trimString({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

function emptyToUndefined({ value }: { value: unknown }): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

export class CreateSupportTicketDto {
  @ApiProperty({ description: 'Tiêu đề thư hỗ trợ (3–180 ký tự)' })
  @Transform(trimString)
  @IsString({ message: 'Tiêu đề phải là chuỗi ký tự' })
  @MinLength(3, { message: 'Tiêu đề cần ít nhất 3 ký tự' })
  @MaxLength(180, { message: 'Tiêu đề tối đa 180 ký tự' })
  subject!: string;

  @ApiProperty({ description: 'Nội dung thư hỗ trợ (5–4000 ký tự)' })
  @Transform(trimString)
  @IsString({ message: 'Nội dung phải là chuỗi ký tự' })
  @MinLength(5, { message: 'Nội dung cần ít nhất 5 ký tự' })
  @MaxLength(4000, { message: 'Nội dung tối đa 4000 ký tự' })
  body!: string;
}

export class ListSupportTicketsQueryDto implements PaginationInput {
  @ApiPropertyOptional({ enum: ['mine', 'inbox'], description: 'Phạm vi hộp thư' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsIn(['mine', 'inbox'], { message: 'Phạm vi danh sách không hợp lệ' })
  scope?: 'mine' | 'inbox';

  @ApiPropertyOptional({ enum: ['ALL', 'OPEN', 'RESOLVED'], description: 'Lọc theo trạng thái' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsIn(['ALL', 'OPEN', 'RESOLVED'], { message: 'Trạng thái lọc không hợp lệ' })
  status?: 'ALL' | 'OPEN' | 'RESOLVED';

  @ApiPropertyOptional({ description: 'Từ khóa tìm kiếm' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString({ message: 'Từ khóa tìm kiếm không hợp lệ' })
  @MaxLength(100, { message: 'Từ khóa tìm kiếm tối đa 100 ký tự' })
  search?: string;

  @ApiPropertyOptional({ description: 'Trang hiện tại (mặc định 1)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Số trang không hợp lệ' })
  @Min(1, { message: 'Số trang phải từ 1 trở lên' })
  @Max(1000, { message: 'Số trang vượt quá giới hạn cho phép' })
  page?: number;

  @ApiPropertyOptional({ description: 'Số lượng mỗi trang (tối đa 50)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Giới hạn trang không hợp lệ' })
  @Min(1, { message: 'Giới hạn trang phải từ 1 trở lên' })
  @Max(50, { message: 'Giới hạn trang tối đa là 50' })
  limit?: number;
}

export class CreateSupportMessageDto {
  @ApiProperty({ description: 'Nội dung phản hồi (1–4000 ký tự)' })
  @Transform(trimString)
  @IsString({ message: 'Nội dung phản hồi phải là chuỗi ký tự' })
  @MinLength(1, { message: 'Nội dung phản hồi không được để trống' })
  @MaxLength(4000, { message: 'Nội dung phản hồi tối đa 4000 ký tự' })
  body!: string;
}

export class UpdateSupportTicketStatusDto {
  @ApiProperty({ enum: SupportTicketStatus, description: 'Trạng thái mới của thư hỗ trợ' })
  @IsEnum(SupportTicketStatus, { message: 'Trạng thái thư hỗ trợ không hợp lệ' })
  status!: SupportTicketStatus;
}
