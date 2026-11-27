import { BadRequestException } from '@nestjs/common';
import { assertSafeDocxZip, assertSafeUpload, detectSafeImageMime } from './media-upload.policy.js';

function buf(bytes: number[], size: number): Buffer {
  const b = Buffer.alloc(size);
  bytes.forEach((v, i) => {
    b[i] = v;
  });
  return b;
}

describe('media-upload.policy (Task 5.1 TDD)', () => {
  it('rejects PDF bytes disguised as mp3 and rejects .pdf uploads (Word-only)', () => {
    const fakePdf = buf([0x25, 0x50, 0x44, 0x46], 1024);
    expect(() => assertSafeUpload(fakePdf, 'audio.mp3')).toThrow(BadRequestException);
    expect(() => assertSafeUpload(fakePdf, 'de.pdf')).toThrow(BadRequestException);
  });

  it('rejects oversized PNG image', () => {
    const bigPng = buf([0x89, 0x50, 0x4e, 0x47], 5 * 1024 * 1024 + 1);
    expect(() => assertSafeUpload(bigPng, 'pic.png')).toThrow(BadRequestException);
  });

  it('accepts real MP3 within limit', () => {
    const mp3 = buf([0x49, 0x44, 0x33, 0x04], 1024);
    expect(assertSafeUpload(mp3, 'listen.mp3')).toEqual({ mime: 'audio/mpeg' });
  });

  it('rejects a docx zip whose uncompressed size is a bomb', async () => {
    const name = Buffer.from('a');
    const cd = Buffer.alloc(46 + name.length);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt32LE(100 * 1024 * 1024, 24);
    cd.writeUInt16LE(name.length, 28);
    name.copy(cd, 46);
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(1, 8);
    eocd.writeUInt16LE(1, 10);
    eocd.writeUInt32LE(cd.length, 12);
    eocd.writeUInt32LE(4, 16);
    const zip = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), cd, eocd]);
    await expect(assertSafeDocxZip(zip)).rejects.toThrow(BadRequestException);
  });

  it('detectSafeImageMime accepts PNG and JPEG magic bytes and rejects spoofed/unsupported payloads', () => {
    expect(detectSafeImageMime(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]))).toBe('image/png');
    expect(detectSafeImageMime(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(detectSafeImageMime(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script /></svg>'))).toBeNull();
    expect(detectSafeImageMime(Buffer.from('<html><body>xss</body></html>'))).toBeNull();
    expect(detectSafeImageMime(Buffer.from('plain text masquerading as png'))).toBeNull();
    expect(detectSafeImageMime(Buffer.from([0x89, 0x50]))).toBeNull();
  });
});
