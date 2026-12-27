import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { v2 as cloudinary } from 'cloudinary';
import * as fs from 'fs';
import * as path from 'path';
import { hasValidImageMagicBytes } from '../../common/security.utils';

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const MAX_BYTES = 5 * 1024 * 1024;

@Injectable()
export class UploadsService {
  private readonly logger = new Logger(UploadsService.name);
  private readonly localUploadsDir = path.join(process.cwd(), 'public', 'uploads');

  private isCloudinaryConfigured(): boolean {
    const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || '').trim();
    const apiKey = (process.env.CLOUDINARY_API_KEY || '').trim();
    const apiSecret = (process.env.CLOUDINARY_API_SECRET || '').trim();
    return Boolean(
      cloudName &&
        apiKey &&
        apiSecret &&
        !apiSecret.includes('<your_api_secret>') &&
        !apiSecret.includes('*'),
    );
  }

  getStatus() {
    const configured = this.isCloudinaryConfigured();
    return {
      provider: configured ? 'CLOUDINARY' : 'LOCAL_FALLBACK',
      cloudName: process.env.CLOUDINARY_CLOUD_NAME || null,
      apiKeyConfigured: Boolean(process.env.CLOUDINARY_API_KEY),
      apiSecretConfigured: configured,
      message: configured
        ? 'Cloudinary active (auto-format & auto-quality enabled)'
        : 'CLOUDINARY_API_SECRET pending in .env — using local /uploads fallback until secret is added.',
    };
  }

  async uploadImage(file: Express.Multer.File, folder = 'general') {
    if (!file) {
      throw new BadRequestException('অনুগ্রহ করে একটি ছবি ফাইল সিলেক্ট করুন।');
    }
    if (!ALLOWED_MIME.has(file.mimetype)) {
      throw new BadRequestException('শুধুমাত্র JPG, PNG, WebP বা GIF ছবি আপলোড করা যাবে।');
    }
    if (file.size > MAX_BYTES) {
      throw new BadRequestException('ছবির সাইজ সর্বোচ্চ ৫ মেগাবাইট হতে পারবে।');
    }
    if (!hasValidImageMagicBytes(file.buffer)) {
      throw new BadRequestException('ফাইলটির বাইনারি সিগনেচার বৈধ ছবি (JPG/PNG/WebP/GIF) নয়।');
    }

    const safeFolder = folder.replace(/[^a-zA-Z0-9_-]/g, '') || 'general';

    if (this.isCloudinaryConfigured()) {
      cloudinary.config({
        cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
        api_key: process.env.CLOUDINARY_API_KEY,
        api_secret: process.env.CLOUDINARY_API_SECRET,
      });

      const result: any = await new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream(
          {
            folder: `smart-krishi-ai/${safeFolder}`,
            resource_type: 'image',
          },
          (err, uploadRes) => {
            if (err) reject(err);
            else resolve(uploadRes);
          },
        );
        stream.end(file.buffer);
      });

      const optimizeUrl = cloudinary.url(result.public_id, {
        fetch_format: 'auto',
        quality: 'auto',
      });

      const thumbnailUrl = cloudinary.url(result.public_id, {
        crop: 'auto',
        gravity: 'auto',
        width: 500,
        height: 500,
        fetch_format: 'auto',
        quality: 'auto',
      });

      return {
        provider: 'CLOUDINARY',
        publicId: result.public_id,
        url: optimizeUrl,
        secureUrl: result.secure_url,
        thumbnailUrl,
        width: result.width,
        height: result.height,
      };
    }

    // Local fallback when CLOUDINARY_API_SECRET is not yet pasted in .env
    const targetDir = path.join(this.localUploadsDir, safeFolder);
    fs.mkdirSync(targetDir, { recursive: true });
    const ext = path.extname(file.originalname) || '.jpg';
    const filename = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
    fs.writeFileSync(path.join(targetDir, filename), file.buffer);
    const localPath = `/uploads/${safeFolder}/${filename}`;
    this.logger.warn(`Saved image locally at ${localPath} (set CLOUDINARY_API_SECRET in .env for Cloudinary CDN)`);

    return {
      provider: 'LOCAL_FALLBACK',
      url: localPath,
      secureUrl: localPath,
      thumbnailUrl: localPath,
    };
  }
}
