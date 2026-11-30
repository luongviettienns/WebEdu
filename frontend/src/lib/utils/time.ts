const HHMM_24H_REGEX = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

/**
 * Chuẩn hóa giờ nhập kiểu Việt hoặc 24h (`20h`, `16h`, `20h30`, `8h5`, `20:30`, `2000`) về `HH:mm`.
 */
export function parseVietnameseTimeTo24h(raw: string): string | null {
  const cleaned = raw.trim().toLowerCase().replace(/\s+/g, '');
  if (!cleaned) return null;

  let hour: number | null = null;
  let minute = 0;

  const sepMatch = cleaned.match(/^(\d{1,2})[h:.](\d{0,2})$/);
  if (sepMatch) {
    hour = Number(sepMatch[1]);
    minute = sepMatch[2] ? Number(sepMatch[2]) : 0;
  } else if (/^\d{1,2}$/.test(cleaned)) {
    hour = Number(cleaned);
  } else if (/^\d{3,4}$/.test(cleaned)) {
    const padded = cleaned.padStart(4, '0');
    hour = Number(padded.slice(0, 2));
    minute = Number(padded.slice(2, 4));
  }

  if (
    hour === null ||
    !Number.isInteger(hour) ||
    !Number.isInteger(minute) ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }

  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/**
 * Hiển thị giờ chuẩn `HH:mm` sang dạng tiếng Việt dễ đọc (`20:00` → `20h`, `20:30` → `20h30`).
 */
export function formatTime24hToVietnamese(hhmm: string): string {
  const trimmed = hhmm.trim();
  if (!HHMM_24H_REGEX.test(trimmed)) return hhmm;
  const [hStr, mStr] = trimmed.split(':');
  const h = Number(hStr);
  return mStr === '00' ? `${h}h` : `${h}h${mStr}`;
}

/** Hiển thị khoảng giờ học kiểu Việt (`20:00`, `21:30` → `20h – 21h30`). */
export function formatTimeRangeVietnamese(start: string, end: string): string {
  return `${formatTime24hToVietnamese(start)} – ${formatTime24hToVietnamese(end)}`;
}
