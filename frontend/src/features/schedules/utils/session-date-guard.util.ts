import { formatDateDdMmYyyy } from '@/lib/utils/date';

const MS_PER_DAY = 86_400_000;
const MAX_DAYS_BEFORE_START = 30;
const MAX_DAYS_AFTER_END = 60;

function parseYmdUtcMs(ymd?: string | null): number | null {
  const trimmed = (ymd ?? '').trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return ms;
}

export function getFarSessionDateWarning(
  sessionDateIso: string,
  refs: {
    startDate?: string | null;
    expectedEndDate?: string | null;
    originalSessionDate?: string | null;
  },
): string | null {
  const targetMs = parseYmdUtcMs(sessionDateIso);
  if (targetMs === null) return null;

  const startMs = parseYmdUtcMs(refs.startDate);
  if (startMs !== null) {
    const daysBeforeStart = Math.round((startMs - targetMs) / MS_PER_DAY);
    if (daysBeforeStart > MAX_DAYS_BEFORE_START) {
      return `Ngày chọn (${formatDateDdMmYyyy(sessionDateIso)}) sớm hơn ngày khai giảng (${formatDateDdMmYyyy(refs.startDate)}) hơn ${MAX_DAYS_BEFORE_START} ngày. Vui lòng kiểm tra lại ngày/tháng/năm.`;
    }
  }

  const anchorIso = refs.expectedEndDate || refs.originalSessionDate || refs.startDate;
  const anchorMs = parseYmdUtcMs(anchorIso);
  if (anchorMs !== null) {
    const daysAfterAnchor = Math.round((targetMs - anchorMs) / MS_PER_DAY);
    if (daysAfterAnchor > MAX_DAYS_AFTER_END) {
      return `Ngày chọn (${formatDateDdMmYyyy(sessionDateIso)}) cách xa lịch dự kiến của lớp (${formatDateDdMmYyyy(anchorIso)}) hơn ${MAX_DAYS_AFTER_END} ngày và sẽ kéo dài ngày kết thúc lớp. Vui lòng kiểm tra lại ngày/tháng/năm.`;
    }
  }

  return null;
}
