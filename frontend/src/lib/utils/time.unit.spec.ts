import { expect, test } from '@playwright/test';
import {
  formatTime24hToVietnamese,
  formatTimeRangeVietnamese,
  parseVietnameseTimeTo24h,
} from './time';

test.describe('Vietnamese time parsing & formatting', () => {
  test('parses Vietnamese and 24h formats to HH:mm', () => {
    expect(parseVietnameseTimeTo24h('20h')).toBe('20:00');
    expect(parseVietnameseTimeTo24h('16H')).toBe('16:00');
    expect(parseVietnameseTimeTo24h('8h')).toBe('08:00');
    expect(parseVietnameseTimeTo24h('20h30')).toBe('20:30');
    expect(parseVietnameseTimeTo24h('8h05')).toBe('08:05');
    expect(parseVietnameseTimeTo24h('18:30')).toBe('18:30');
    expect(parseVietnameseTimeTo24h('20.30')).toBe('20:30');
    expect(parseVietnameseTimeTo24h('2000')).toBe('20:00');
    expect(parseVietnameseTimeTo24h('20')).toBe('20:00');
  });

  test('rejects invalid or out-of-range times', () => {
    expect(parseVietnameseTimeTo24h('')).toBeNull();
    expect(parseVietnameseTimeTo24h('25h')).toBeNull();
    expect(parseVietnameseTimeTo24h('20h60')).toBeNull();
    expect(parseVietnameseTimeTo24h('abc')).toBeNull();
  });

  test('formats HH:mm to readable Vietnamese style', () => {
    expect(formatTime24hToVietnamese('20:00')).toBe('20h');
    expect(formatTime24hToVietnamese('08:00')).toBe('8h');
    expect(formatTime24hToVietnamese('21:30')).toBe('21h30');
    expect(formatTimeRangeVietnamese('20:00', '21:30')).toBe('20h – 21h30');
  });
});
