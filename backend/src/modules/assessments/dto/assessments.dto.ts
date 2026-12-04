import { Transform, Type } from 'class-transformer';
import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  Validate,
  ValidateIf,
  type ValidatorConstraintInterface,
  ValidatorConstraint,
} from 'class-validator';
import { AcademicLevel, AssessmentStatus, AssessmentType, QuestionType } from '@prisma/client';
import { isValidQuestionPoints, MAX_QUESTION_POINTS } from '../policies/question-points.policy.js';
import { MAX_ASSESSMENT_QUESTIONS } from '../assessments.types.js';

const trimValue = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

@ValidatorConstraint({ name: 'isQuarterStepQuestionPoints', async: false })
export class IsQuarterStepQuestionPointsConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return isValidQuestionPoints(value);
  }

  defaultMessage(): string {
    return 'Điểm câu hỏi phải từ 0.25 đến 1000 và là bội số của 0.25';
  }
}

export class CreateAssessmentDto {
  @Transform(trimValue)
  @IsString()
  @IsNotEmpty({ message: 'Tên đề không được để trống' })
  @MaxLength(200)
  title!: string;

  @IsEnum(AssessmentType)
  type!: AssessmentType;

  @IsEnum(AcademicLevel, { message: 'Cấp độ đề không hợp lệ' })
  level!: AcademicLevel;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1440)
  durationMinutes?: number;
}

export class UpdateAssessmentDto {
  @ValidateIf((_, value) => value !== undefined)
  @Transform(trimValue)
  @IsString()
  @IsNotEmpty({ message: 'Tên đề không được để trống' })
  @MaxLength(200)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1440)
  durationMinutes?: number | null;
}

export class CreateQuestionDto {
  @IsEnum(QuestionType)
  type!: QuestionType;

  @Transform(trimValue)
  @IsString()
  @IsNotEmpty({ message: 'Nội dung câu hỏi không được để trống' })
  @MaxLength(5000)
  prompt!: string;

  @IsObject()
  payload!: Record<string, unknown>;

  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsUUID('4', { message: 'sectionId không hợp lệ' })
  sectionId?: string | null;

  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0.25, { message: 'Điểm câu hỏi phải từ 0.25 trở lên' })
  @Max(MAX_QUESTION_POINTS)
  @Validate(IsQuarterStepQuestionPointsConstraint)
  points!: number;
}

export class UpdateQuestionDto {
  @IsOptional()
  @IsEnum(QuestionType)
  type?: QuestionType;

  @IsOptional()
  @ValidateIf((_, value) => value !== null && value !== undefined)
  @IsUUID('4', { message: 'sectionId không hợp lệ' })
  sectionId?: string | null;

  @ValidateIf((_, value) => value !== undefined)
  @Transform(trimValue)
  @IsString()
  @IsNotEmpty({ message: 'Nội dung câu hỏi không được để trống' })
  @MaxLength(5000)
  prompt?: string;

  @ValidateIf((_, value) => value !== undefined)
  @IsObject()
  payload?: Record<string, unknown>;

  @ValidateIf((_, value) => value !== undefined)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0.25, { message: 'Điểm câu hỏi phải từ 0.25 trở lên' })
  @Max(MAX_QUESTION_POINTS)
  @Validate(IsQuarterStepQuestionPointsConstraint)
  points?: number;

  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  needsReview?: boolean;
}

export class ReorderQuestionsDto {
  @IsArray()
  @ArrayUnique({ message: 'Danh sách câu hỏi không được chứa id trùng lặp' })
  @IsUUID(undefined, { each: true })
  @Type(() => String)
  questionIds!: string[];
}

export class DistributePointsDto {
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'Tổng điểm tối đa 2 chữ số thập phân' })
  @Min(0.25, { message: 'Tổng điểm tối thiểu 0.25' })
  @Max(MAX_ASSESSMENT_QUESTIONS * MAX_QUESTION_POINTS, {
    message: `Tổng điểm tối đa ${MAX_ASSESSMENT_QUESTIONS * MAX_QUESTION_POINTS}`,
  })
  totalPoints!: number;

  @IsOptional()
  @IsUUID('4')
  sectionId?: string | null;
}

export class ListAssessmentsQueryDto {
  @IsOptional()
  @IsEnum(AssessmentType)
  type?: AssessmentType;

  @IsOptional()
  @IsEnum(AcademicLevel, { message: 'Cấp độ đề không hợp lệ' })
  level?: AcademicLevel;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  @IsOptional()
  @IsEnum(AssessmentStatus)
  status?: AssessmentStatus;

  @IsOptional()
  page?: number | string;

  @IsOptional()
  limit?: number | string;
}
