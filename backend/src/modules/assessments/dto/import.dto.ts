import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { AcademicLevel, AssessmentType } from '@prisma/client';

export class ImportAssessmentDto {
  @IsEnum(AcademicLevel, { message: 'Cấp độ đề không hợp lệ' })
  level!: AcademicLevel;

  @IsEnum(AssessmentType)
  type!: AssessmentType;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;
}
