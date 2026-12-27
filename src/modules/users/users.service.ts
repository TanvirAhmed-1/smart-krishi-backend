import { Injectable, NotFoundException, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import * as jwt from 'jsonwebtoken';
import { getJwtSecret } from '../../common/security.utils';
import cropsCatalog from '../../data/crops-catalog.json';
import { DatabaseService } from '../database/database.service';
import { LocationsService } from '../locations/locations.service';

@Injectable()
export class UsersService {
  private readonly jwtSecret = getJwtSecret();

  constructor(
    private readonly db: DatabaseService,
    private readonly locationsService: LocationsService,
  ) {}

  private extractUserId(authHeader?: string): string {
    if (!authHeader?.startsWith('Bearer ')) {
      throw new UnauthorizedException('অনুগ্রহ করে আগে লগইন করুন।');
    }
    try {
      const decoded = jwt.verify(authHeader.slice(7).trim(), this.jwtSecret) as { sub: string };
      return decoded.sub;
    } catch {
      throw new UnauthorizedException('সেশন মেয়াদোত্তীর্ণ বা অবৈধ টোকেন।');
    }
  }

  private sanitize(user: any) {
    return {
      id: String(user._id),
      fullName: user.fullName,
      phone: user.phone || null,
      email: user.email || null,
      role: user.role,
      preferredLanguage: user.preferredLanguage,
      upazilaId: user.upazilaId,
      upazilaBn: user.upazilaBn,
      districtBn: user.districtBn,
      farmingType: user.farmingType,
      avatarUrl: user.avatarUrl || null,
      favoriteCrops: user.favoriteCrops || [],
    };
  }

  async getProfile(authHeader?: string) {
    const userId = this.extractUserId(authHeader);
    if (!this.db.isConnected() || !this.db.UserModel) {
      throw new ServiceUnavailableException('MongoDB সংযুক্ত নয়।');
    }
    const user = await this.db.UserModel.findById(userId).lean();
    if (!user) throw new NotFoundException('ব্যবহারকারী পাওয়া যায়নি।');
    return { user: this.sanitize(user) };
  }

  async updateProfile(
    authHeader: string | undefined,
    dto: {
      fullName?: string;
      phone?: string;
      upazilaId?: string;
      farmingType?: string;
      avatarUrl?: string;
      preferredLanguage?: 'bn' | 'en';
    },
  ) {
    const userId = this.extractUserId(authHeader);
    if (!this.db.isConnected() || !this.db.UserModel) {
      throw new ServiceUnavailableException('MongoDB সংযুক্ত নয়।');
    }

    const update: Record<string, any> = {};
    if (dto.fullName?.trim()) update.fullName = dto.fullName.trim();
    if (dto.phone?.trim()) update.phone = dto.phone.trim();
    if (dto.farmingType?.trim()) update.farmingType = dto.farmingType.trim();
    if (dto.avatarUrl?.trim()) update.avatarUrl = dto.avatarUrl.trim();
    if (dto.preferredLanguage) update.preferredLanguage = dto.preferredLanguage;
    if (dto.upazilaId) {
      const resolved = this.locationsService.resolveLocation({ upazilaId: dto.upazilaId });
      update.upazilaId = resolved.upazila.id;
      update.upazilaBn = resolved.upazila.bn_name;
      update.districtBn = resolved.district.bn_name;
    }

    const updated = await this.db.UserModel.findByIdAndUpdate(
      userId,
      { $set: update },
      { new: true },
    ).lean();
    if (!updated) throw new NotFoundException('ব্যবহারকারী পাওয়া যায়নি।');
    return { user: this.sanitize(updated) };
  }

  async toggleFavoriteCrop(authHeader: string | undefined, cropSlug: string) {
    const userId = this.extractUserId(authHeader);
    if (!this.db.isConnected() || !this.db.UserModel) {
      throw new ServiceUnavailableException('MongoDB সংযুক্ত নয়।');
    }

    const user: any = await this.db.UserModel.findById(userId).lean();
    if (!user) throw new NotFoundException('ব্যবহারকারী পাওয়া যায়নি।');

    const current: string[] = user.favoriteCrops || [];
    const exists = current.includes(cropSlug);
    const updated = await this.db.UserModel.findByIdAndUpdate(
      userId,
      exists ? { $pull: { favoriteCrops: cropSlug } } : { $addToSet: { favoriteCrops: cropSlug } },
      { new: true },
    ).lean();

    const favSlugs: string[] = (updated as any)?.favoriteCrops || [];
    const favoriteCropDetails = await this.resolveFavoriteDetails(favSlugs);

    return {
      action: exists ? 'REMOVED' : 'ADDED',
      favoriteCrops: favSlugs,
      favoriteCropDetails,
      user: this.sanitize(updated),
    };
  }

  async getFavorites(authHeader?: string) {
    const userId = this.extractUserId(authHeader);
    if (!this.db.isConnected() || !this.db.UserModel) {
      throw new ServiceUnavailableException('MongoDB সংযুক্ত নয়।');
    }
    const user: any = await this.db.UserModel.findById(userId).lean();
    if (!user) throw new NotFoundException('ব্যবহারকারী পাওয়া যায়নি।');
    const slugs: string[] = user.favoriteCrops || [];
    const favoriteCropDetails = await this.resolveFavoriteDetails(slugs);
    return { favoriteCrops: slugs, data: favoriteCropDetails };
  }

  private async resolveFavoriteDetails(slugs: string[]) {
    if (!slugs.length) return [];
    if (this.db.isConnected() && this.db.CropModel) {
      return this.db.CropModel.find({ slug: { $in: slugs } }).lean();
    }
    return (cropsCatalog as any[]).filter((c) => slugs.includes(c.slug));
  }
}
