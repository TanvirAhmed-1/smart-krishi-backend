import { BadRequestException } from '@nestjs/common';
import { UploadsService } from './uploads.service';

jest.mock('fs', () => {
  const actual = jest.requireActual('fs');
  return {
    ...actual,
    mkdirSync: jest.fn(),
    writeFileSync: jest.fn(),
  };
});

describe('UploadsService — MIME, Size & Magic-Byte Validation', () => {
  const service = new UploadsService();

  it('rejects missing file with BadRequestException', async () => {
    await expect(service.uploadImage(undefined as any)).rejects.toThrow(BadRequestException);
  });

  it('rejects disallowed MIME types (e.g. text/html)', async () => {
    const fakeHtml: any = {
      mimetype: 'text/html',
      size: 64,
      buffer: Buffer.from('<html><script>alert(1)</script></html>'),
    };
    await expect(service.uploadImage(fakeHtml)).rejects.toThrow(BadRequestException);
  });

  it('rejects files exceeding 5 MB size limit', async () => {
    const tooLarge: any = {
      mimetype: 'image/jpeg',
      size: 6 * 1024 * 1024,
      buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]),
    };
    await expect(service.uploadImage(tooLarge)).rejects.toThrow(BadRequestException);
  });

  it('rejects spoofed image/png MIME when binary magic bytes are actually HTML/script', async () => {
    const spoofedPng: any = {
      mimetype: 'image/png',
      size: 48,
      originalname: 'evil.png',
      buffer: Buffer.from('<script>fetch("https://evil.example")</script>'),
    };
    await expect(service.uploadImage(spoofedPng)).rejects.toThrow(BadRequestException);
  });

  it('accepts valid PNG magic-byte signature in local fallback mode without writing bad paths', async () => {
    const prevSecret = process.env.CLOUDINARY_API_SECRET;
    process.env.CLOUDINARY_API_SECRET = '';

    const validPngHeader = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    ]);
    const validPng: any = {
      mimetype: 'image/png',
      size: validPngHeader.length,
      originalname: 'crop.png',
      buffer: validPngHeader,
    };

    const res = await service.uploadImage(validPng, '../traversal-attempt!!');
    expect(res.url).toContain('traversal-attempt');
    expect(res.url).not.toContain('..');

    process.env.CLOUDINARY_API_SECRET = prevSecret;
  });
});
