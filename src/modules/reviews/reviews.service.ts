import { BadRequestException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import * as jwt from 'jsonwebtoken';
import { getJwtSecret } from '../../common/security.utils';
import cropsCatalog from '../../data/crops-catalog.json';
import { DatabaseService } from '../database/database.service';

@Injectable()
export class ReviewsService {
  private readonly jwtSecret = getJwtSecret();

  constructor(private readonly db: DatabaseService) {}

  private decodeUserOptional(authHeader?: string): { sub: string; fullName?: string } | null {
    if (!authHeader?.startsWith('Bearer ')) return null;
    try {
      return jwt.verify(authHeader.slice(7).trim(), this.jwtSecret) as { sub: string; fullName?: string };
    } catch {
      return null;
    }
  }

  async listReviews(mineOnly?: boolean, authHeader?: string) {
    const decoded = this.decodeUserOptional(authHeader);

    if (this.db.isConnected() && this.db.ReviewModel) {
      const filter = mineOnly && decoded ? { userId: decoded.sub } : {};
      // Show real farmer reviews first, then sample reviews
      const items = await this.db.ReviewModel.find(filter)
        .sort({ isSample: 1, createdAt: -1 })
        .limit(30)
        .lean();
      return { persistence: 'MONGODB', data: items };
    }
    return { persistence: 'IN_MEMORY_FALLBACK', data: [] };
  }

  async createReview(
    authHeader: string | undefined,
    dto: { cropSlug?: string; rating: number; commentBn: string },
  ) {
    const decoded = this.decodeUserOptional(authHeader);
    if (!decoded) {
      throw new UnauthorizedException('রিভিউ দিতে অনুগ্রহ করে আগে লগইন করুন।');
    }
    if (!dto.commentBn?.trim() || !dto.rating || dto.rating < 1 || dto.rating > 5) {
      throw new BadRequestException('সঠিক রেটিং (১–৫) ও বাংলা মন্তব্য লিখুন।');
    }

    let reviewerName = decoded.fullName || 'কৃষক বন্ধু';
    let locationBn = 'বাংলাদেশ';

    if (this.db.isConnected() && this.db.UserModel) {
      const user: any = await this.db.UserModel.findById(decoded.sub).lean();
      if (user) {
        reviewerName = user.fullName;
        locationBn = [user.upazilaBn, user.districtBn].filter(Boolean).join(', ') || 'বাংলাদেশ';
      }
    }

    const crop = (cropsCatalog as any[]).find((c) => c.slug === dto.cropSlug);

    const payload = {
      userId: decoded.sub,
      reviewerName,
      locationBn,
      cropSlug: dto.cropSlug || 'general',
      cropNameBn: crop ? crop.nameBn : 'স্মার্ট কৃষি প্ল্যাটফর্ম',
      rating: Math.round(dto.rating),
      commentBn: dto.commentBn.trim(),
      isSample: false,
    };

    if (this.db.isConnected() && this.db.ReviewModel) {
      const created = await this.db.ReviewModel.create(payload);
      return { persistence: 'MONGODB', data: created };
    }
    return { persistence: 'IN_MEMORY_FALLBACK', data: { _id: `rev-${Date.now()}`, ...payload } };
  }

  async deleteReview(authHeader: string | undefined, id: string) {
    const decoded = this.decodeUserOptional(authHeader);
    if (!decoded) throw new UnauthorizedException('লগইন প্রয়োজন।');

    if (this.db.isConnected() && this.db.ReviewModel) {
      const deleted = await this.db.ReviewModel.findOneAndDelete({
        _id: id,
        userId: decoded.sub,
      });
      if (!deleted) throw new NotFoundException('রিভিউ পাওয়া যায়নি বা ডিলিট করার অনুমতি নেই।');
      return { deleted: true, id };
    }
    return { deleted: true, id };
  }
}
