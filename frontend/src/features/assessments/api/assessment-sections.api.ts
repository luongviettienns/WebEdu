import { requestJson } from '@/lib/api-client';
import type { TeacherAssessmentSectionDto, TeacherQuestionDto } from './assessments.types';

export async function createSection(
  assessmentId: string,
  payload: {
    title: string;
    instructions?: string | null;
    mediaAssetId?: string | null;
    maxListens?: number | null;
  },
): Promise<TeacherAssessmentSectionDto> {
  return requestJson<TeacherAssessmentSectionDto>(
    `/assessments/${encodeURIComponent(assessmentId)}/sections`,
    { method: 'POST', body: JSON.stringify(payload) },
  );
}

export async function updateSection(
  assessmentId: string,
  sectionId: string,
  payload: {
    title?: string;
    instructions?: string | null;
    mediaAssetId?: string | null;
    maxListens?: number | null;
  },
): Promise<TeacherAssessmentSectionDto> {
  return requestJson<TeacherAssessmentSectionDto>(
    `/assessments/${encodeURIComponent(assessmentId)}/sections/${encodeURIComponent(sectionId)}`,
    { method: 'PATCH', body: JSON.stringify(payload) },
  );
}

export async function deleteSection(assessmentId: string, sectionId: string): Promise<void> {
  await requestJson(
    `/assessments/${encodeURIComponent(assessmentId)}/sections/${encodeURIComponent(sectionId)}`,
    { method: 'DELETE' },
  );
}

export async function reorderSections(
  assessmentId: string,
  sectionIds: string[],
): Promise<TeacherAssessmentSectionDto[]> {
  return requestJson<TeacherAssessmentSectionDto[]>(
    `/assessments/${encodeURIComponent(assessmentId)}/sections/reorder`,
    { method: 'PUT', body: JSON.stringify({ sectionIds }) },
  );
}

export async function distributeQuestionPoints(
  assessmentId: string,
  payload: { totalPoints: number; sectionId?: string | null },
): Promise<TeacherQuestionDto[]> {
  return requestJson<TeacherQuestionDto[]>(
    `/assessments/${encodeURIComponent(assessmentId)}/questions/distribute-points`,
    { method: 'POST', body: JSON.stringify(payload) },
  );
}
