import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import {
  MAX_IMAGES_PER_MESSAGE,
  MAX_SUPPORT_IMAGE_BYTES,
  validateSupportImageFiles,
} from './support-security.policy.js';

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]);
const JPEG_SIG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

describe('support-security.policy', () => {
  it('accepts valid PNG and JPEG buffers up to MAX_IMAGES_PER_MESSAGE', () => {
    const validated = validateSupportImageFiles([
      { originalname: 'a.png', buffer: PNG_SIG },
      { originalname: 'b.jpg', buffer: JPEG_SIG },
    ]);
    expect(validated).toHaveLength(2);
    expect(validated[0]?.mime).toBe('image/png');
    expect(validated[1]?.mime).toBe('image/jpeg');
  });

  it('rejects spoofed SVG/HTML payloads, oversized images, empty buffers, and > 4 files', () => {
    expect(() =>
      validateSupportImageFiles([{ originalname: 'xss.png', buffer: Buffer.from('<svg><script>alert(1)</script></svg>') }]),
    ).toThrow(BadRequestException);

    expect(() =>
      validateSupportImageFiles([{ originalname: 'empty.png', buffer: Buffer.alloc(0) }]),
    ).toThrow(BadRequestException);

    expect(() =>
      validateSupportImageFiles([
        { originalname: 'big.png', buffer: Buffer.concat([PNG_SIG, Buffer.alloc(MAX_SUPPORT_IMAGE_BYTES)]) },
      ]),
    ).toThrow(BadRequestException);

    const five = Array.from({ length: MAX_IMAGES_PER_MESSAGE + 1 }, () => ({
      originalname: 'ok.png',
      buffer: PNG_SIG,
    }));
    expect(() => validateSupportImageFiles(five)).toThrow(BadRequestException);
  });
});
