import { QuestionType } from '@prisma/client';

export interface ParsedImportedSection {
  title: string;
  instructions: string | null;
  typeHint: QuestionType | null;
}

const EXPLICIT_SECTION_RE =
  /^(?:(?:Bài|Phần|Part|Section)\s+(?:\d+|[IVXLCDM]+)(?:\s*[:.\-–—]\s*|\s+|$).*|(?:第[一二三四五六七八九十\d]+[部分篇节章节]|(?:一|二|三|四|五|六|七|八|九|十)+[、.])\s*.*)$/i;

const QUESTION_LIKE_RE = /^(?:Câu|Question|Q)?\s*\d+\s*[:.)\]]/i;
const OPTION_LIKE_RE = /^[A-H][.)\]]\s+\S/;
const METADATA_LIKE_RE =
  /^(?:Loại|Type|Dạng|Đáp án|Answer|ĐA|Điểm|Points?|Audio|Nghe|Hình|Image|Ảnh|Rubric|Tiêu chí|Số lượt nghe|Max listens|Pinyin|Phân biệt thanh điệu)\s*:/i;

export function isExplicitSectionHeading(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 200) return false;
  if (QUESTION_LIKE_RE.test(trimmed)) return false;
  return EXPLICIT_SECTION_RE.test(trimmed);
}

export function isSectionInstructionCandidate(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (isExplicitSectionHeading(trimmed)) return false;
  if (QUESTION_LIKE_RE.test(trimmed)) return false;
  if (OPTION_LIKE_RE.test(trimmed)) return false;
  if (METADATA_LIKE_RE.test(trimmed)) return false;
  return true;
}

export function appendSectionInstruction(
  section: ParsedImportedSection,
  line: string,
): void {
  const trimmed = line.trim();
  if (!trimmed) return;
  const combined = section.instructions
    ? `${section.instructions}\n${trimmed}`
    : trimmed;
  section.instructions = combined.slice(0, 2000);
}

export function inferSectionTypeHint(foldedLine: string): QuestionType | 'SKIP' | null {
  if (/(?:\b(?:nghe|listen(?:ing)?)\b|听力)/.test(foldedLine)) return QuestionType.LISTENING;
  if (/(?:\b(?:viet|tu luan|essay|writing)\b|书写)/.test(foldedLine)) return QuestionType.ESSAY;
  if (/(?:\b(?:noi|speaking|khau ngu)\b|口语)/.test(foldedLine)) return 'SKIP';
  return null;
}

const DASH_HEADING_RE = /^[-=]{2,}\s*(.+?)\s*[-=]{2,}$/;

export function parseDashTypeHeading(
  line: string,
  foldFn: (v: string) => string,
): QuestionType | 'SKIP' | null | undefined {
  const m = line.trim().match(DASH_HEADING_RE);
  if (!m) return undefined;
  const inner = (m[1] ?? '').trim();
  if (!inner) return undefined;
  const n = foldFn(inner);
  if (/^(?:doc|doc hieu|reading)$/.test(n)) return null;
  return parseImportedQuestionType(inner, foldFn) ?? undefined;
}

export function parseImportedQuestionType(raw: string, foldFn: (v: string) => string): QuestionType | 'SKIP' | null {
  const exact = raw.trim().toUpperCase().replace(/\s+/g, '_');
  if (exact === 'SPEAKING') return 'SKIP';
  if ((Object.values(QuestionType) as string[]).includes(exact)) return exact as QuestionType;
  const n = foldFn(raw);
  if (/(^noi$|speaking|khau ngu)/.test(n)) return 'SKIP';
  if (/(multiple choice|nhieu dap an|nhieu lua chon)/.test(n)) return QuestionType.MULTIPLE_CHOICE;
  if (/(fill blank|dien tu|dien cho trong)/.test(n)) return QuestionType.FILL_BLANK;
  if (/(order|sap xep)/.test(n)) return QuestionType.ORDERING;
  if (/(essay|tu luan|dich)/.test(n)) return QuestionType.ESSAY;
  if (/(listen|^nghe$|nghe hieu)/.test(n)) return QuestionType.LISTENING;
  if (/(image based|^hinh$|^anh$|hinh anh)/.test(n)) return QuestionType.IMAGE_BASED;
  if (/(single choice|trac nghiem|1 dap an)/.test(n)) return QuestionType.SINGLE_CHOICE;
  return null;
}
