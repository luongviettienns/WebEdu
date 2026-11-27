import { BadRequestException, NotFoundException } from '@nestjs/common';
import { QuestionType } from '@prisma/client';
import type { AuthenticatedUser } from '../../../common/auth/auth.types.js';
import type { PrismaService } from '../../../common/prisma/prisma.service.js';
import type { AssignmentAccessPolicy } from '../../assignments/policies/assignment-access.policy.js';
import type { AiSuggestBatchGradeDto, ReviewedAiBatchItemDto } from '../dto/grading.dto.js';

export const MAX_BATCH_AI_SUBMISSIONS = 20;

export interface AiBatchQueueJobData {
  assignmentId: string;
  dto?: AiSuggestBatchGradeDto;
  actor: AuthenticatedUser;
}

export interface PreparedAiBatchTarget {
  requestedIds: string[];
  reviews: Map<string, ReviewedAiBatchItemDto>;
  validAssignmentSet: Set<string>;
}

/** Validates assignment access, essay presence, and batch review bounds before AI dispatch. */
export async function prepareAiBatchSuggestTarget(
  prisma: PrismaService,
  accessPolicy: AssignmentAccessPolicy,
  assignmentId: string,
  dto: AiSuggestBatchGradeDto | undefined,
  actor: AuthenticatedUser,
): Promise<PreparedAiBatchTarget> {
  const assignment = await prisma.classAssignment.findUnique({
    where: { id: assignmentId },
    select: {
      id: true,
      classId: true,
      assessment: {
        select: { questions: { where: { type: QuestionType.ESSAY }, select: { id: true } } },
      },
    },
  });
  if (!assignment) throw new NotFoundException('Không tìm thấy bài giao');

  await accessPolicy.assertTeacherOrAdminCanAccessClass(prisma, actor, assignment.classId);

  const essayIds = assignment.assessment.questions.map((q) => q.id);
  if (essayIds.length === 0) {
    throw new BadRequestException('Bài giao không có câu tự luận để AI gợi ý');
  }
  if (dto?.questionId && !essayIds.includes(dto.questionId)) {
    throw new NotFoundException('Không tìm thấy câu tự luận cần gợi ý chấm');
  }

  const reviews = new Map(dto?.reviews?.map((item) => [item.submissionId, item]));
  if (reviews.size !== (dto?.reviews?.length ?? 0)) {
    throw new BadRequestException('Mỗi bài nộp chỉ được gửi một câu đã duyệt trong một lượt');
  }
  const requestedIds = [...new Set(dto?.submissionIds?.length ? dto.submissionIds : reviews.keys())];
  if (requestedIds.length === 0) {
    throw new BadRequestException('Cần duyệt từng câu trước khi gửi AI hàng loạt hoặc chấm tay');
  }
  if (requestedIds.length > MAX_BATCH_AI_SUBMISSIONS || reviews.size > MAX_BATCH_AI_SUBMISSIONS) {
    throw new BadRequestException(`Mỗi lượt chấm AI hàng loạt tối đa ${MAX_BATCH_AI_SUBMISSIONS} bài nộp`);
  }

  const ownedSubmissions = await prisma.submission.findMany({
    where: { classAssignmentId: assignmentId, id: { in: requestedIds } },
    select: { id: true },
  });

  return {
    requestedIds,
    reviews,
    validAssignmentSet: new Set(ownedSubmissions.map((s) => s.id)),
  };
}
