import * as jwt from 'jsonwebtoken';

export interface JwtActor {
  sub: string;
  role: string;
  fullName?: string;
}

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (process.env.NODE_ENV === 'production' && (!secret || secret.trim().length < 16)) {
    throw new Error('JWT_SECRET environment variable (min 16 chars) is required in production.');
  }
  return secret || 'smart-krishi-dev-secret-2026';
}

export function verifyOptionalBearer(authHeader?: string): JwtActor | null {
  if (!authHeader?.startsWith('Bearer ')) return null;
  try {
    const token = authHeader.slice(7).trim();
    if (!token) return null;
    return jwt.verify(token, getJwtSecret()) as JwtActor;
  } catch {
    return null;
  }
}

export function isAdminBearer(authHeader?: string): boolean {
  const actor = verifyOptionalBearer(authHeader);
  return Boolean(actor && ['Admin', 'Super Admin'].includes(actor.role));
}

export function escapeRegex(raw: string): string {
  return raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function hasValidImageMagicBytes(buf?: Buffer): boolean {
  if (!buf || buf.length < 12) return false;

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return true;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return true;
  }

  // GIF87a / GIF89a: 47 49 46 38 (37|39) 61
  if (
    buf[0] === 0x47 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x38 &&
    (buf[4] === 0x37 || buf[4] === 0x39) &&
    buf[5] === 0x61
  ) {
    return true;
  }

  // WebP: "RIFF" [4 bytes] "WEBP"
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return true;
  }

  return false;
}
