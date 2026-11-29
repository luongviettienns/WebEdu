import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

export class CreateSectionDto {
  @IsString()
  @MinLength(1, { message: 'Tên bài / phần không được để trống' })
  @MaxLength(200, { message: 'Tên bài / phần tối đa 200 ký tự' })
  title!: string;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @IsString()
  @MaxLength(2000, { message: 'Hướng dẫn làm bài tối đa 2000 ký tự' })
  instructions?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @IsUUID('4', { message: 'mediaAssetId không hợp lệ' })
  mediaAssetId?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @IsInt({ message: 'Số lượt nghe tối đa phải là số nguyên' })
  @Min(1, { message: 'Số lượt nghe tối đa phải từ 1 đến 20' })
  @Max(20, { message: 'Số lượt nghe tối đa phải từ 1 đến 20' })
  maxListens?: number | null;
}

export class UpdateSectionDto {
  @IsOptional()
  @IsString()
  @MinLength(1, { message: 'Tên bài / phần không được để trống' })
  @MaxLength(200, { message: 'Tên bài / phần tối đa 200 ký tự' })
  title?: string;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @IsString()
  @MaxLength(2000, { message: 'Hướng dẫn làm bài tối đa 2000 ký tự' })
  instructions?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @IsUUID('4', { message: 'mediaAssetId không hợp lệ' })
  mediaAssetId?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== undefined)
  @IsInt({ message: 'Số lượt nghe tối đa phải là số nguyên' })
  @Min(1, { message: 'Số lượt nghe tối đa phải từ 1 đến 20' })
  @Max(20, { message: 'Số lượt nghe tối đa phải từ 1 đến 20' })
  maxListens?: number | null;
}

export class ReorderSectionsDto {
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  sectionIds!: string[];
}
