import type { AssessmentType } from '@/features/assessments/api/assessments.api';

export interface AssessmentTypePreset {
  defaultDurationMinutes: number | null;
}

export const ASSESSMENT_TYPE_PRESETS: Record<AssessmentType, AssessmentTypePreset> = {
  HOMEWORK: { defaultDurationMinutes: null },
  MINI_TEST: { defaultDurationMinutes: 15 },
  MIDTERM: { defaultDurationMinutes: 45 },
  FINAL: { defaultDurationMinutes: 60 },
};

export function formatPresetDurationInput(type: AssessmentType): string {
  const minutes = ASSESSMENT_TYPE_PRESETS[type].defaultDurationMinutes;
  return minutes === null ? '' : String(minutes);
}
