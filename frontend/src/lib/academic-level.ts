export type AcademicLevel =
  | 'HSK1'
  | 'HSK2'
  | 'HSK3'
  | 'HSK4'
  | 'BASIC_COMMUNICATION';

export const ACADEMIC_LEVEL_LABELS: Record<AcademicLevel, string> = {
  HSK1: 'HSK 1',
  HSK2: 'HSK 2',
  HSK3: 'HSK 3',
  HSK4: 'HSK 4',
  BASIC_COMMUNICATION: 'Giao tiếp cơ bản',
};

export const ACADEMIC_LEVEL_OPTIONS: ReadonlyArray<{
  value: AcademicLevel;
  label: string;
}> = [
  { value: 'HSK1', label: 'HSK 1' },
  { value: 'HSK2', label: 'HSK 2' },
  { value: 'HSK3', label: 'HSK 3' },
  { value: 'HSK4', label: 'HSK 4' },
  { value: 'BASIC_COMMUNICATION', label: 'Giao tiếp cơ bản' },
];

export function getAcademicLevelLabel(level: AcademicLevel | string | null | undefined): string {
  if (!level) return '';
  return ACADEMIC_LEVEL_LABELS[level as AcademicLevel] ?? level;
}
