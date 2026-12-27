import { BadRequestException, ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import * as crypto from 'crypto';
import * as jwt from 'jsonwebtoken';
import { getJwtSecret } from '../../common/security.utils';
import { DatabaseService } from '../database/database.service';
import { LocationsService } from '../locations/locations.service';

export interface RegisterDto {
  fullName: string;
  phone?: string;
  email?: string;
  password: string;
  upazilaId?: string;
  farmingType?: string;
  preferredLanguage?: 'bn' | 'en';
}

export interface LoginDto {
  identifier: string; // phone or email
  password: string;
}

export interface ChangePasswordDto {
  currentPassword: string;
  newPassword: string;
}

@Injectable()
export class AuthService {
  private readonly memoryUsers: any[] = [];
  private readonly jwtSecret = getJwtSecret();

  constructor(
    private readonly db: DatabaseService,
    private readonly locationsService: LocationsService,
  ) {}

  private hashPassword(password: string): string {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(password, salt, 64).toString('hex');
    return `${salt}:${derived}`;
  }

  private verifyPassword(password: string, storedHash: string): boolean {
    const [salt, key] = storedHash.split(':');
    if (!salt || !key) return false;
    const derived = crypto.scryptSync(password, salt, 64);
    const keyBuf = Buffer.from(key, 'hex');
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  }

  private signToken(user: any): string {
    return jwt.sign(
      {
        sub: String(user._id),
        role: user.role,
        fullName: user.fullName,
      },
      this.jwtSecret,
      { expiresIn: '7d' },
    );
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

  async register(dto: RegisterDto) {
    if (!dto.fullName?.trim() || !dto.password || dto.password.length < 6) {
      throw new BadRequestException('নাম এবং কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড দিন।');
    }
    const phone = dto.phone?.trim() || undefined;
    const email = dto.email?.trim().toLowerCase() || undefined;
    if (!phone && !email) {
      throw new BadRequestException('মোবাইল নম্বর অথবা ইমেইল যেকোনো একটি দিন।');
    }

    const resolved = this.locationsService.resolveLocation({ upazilaId: dto.upazilaId || '1' });
    const passwordHash = this.hashPassword(dto.password);

    const payload = {
      fullName: dto.fullName.trim(),
      phone,
      email,
      passwordHash,
      role: 'Farmer',
      preferredLanguage: dto.preferredLanguage || 'bn',
      upazilaId: resolved.upazila.id,
      upazilaBn: resolved.upazila.bn_name,
      districtBn: resolved.district.bn_name,
      farmingType: dto.farmingType || 'মাঝারি/ক্ষুদ্র কৃষক',
      phoneVerified: Boolean(phone),
    };

    if (this.db.isConnected() && this.db.UserModel) {
      const orChecks: any[] = [];
      if (phone) orChecks.push({ phone });
      if (email) orChecks.push({ email });
      const existing = await this.db.UserModel.findOne({ $or: orChecks }).lean();
      if (existing) {
        throw new ConflictException('এই মোবাইল নম্বর বা ইমেইল দিয়ে আগেই অ্যাকাউন্ট তৈরি করা আছে।');
      }
      const created = await this.db.UserModel.create(payload);
      const token = this.signToken(created);
      return { persistence: 'MONGODB', user: this.sanitize(created), token };
    }

    const memExists = this.memoryUsers.find(
      (u) => (phone && u.phone === phone) || (email && u.email === email),
    );
    if (memExists) {
      throw new ConflictException('এই মোবাইল নম্বর বা ইমেইল দিয়ে আগেই অ্যাকাউন্ট তৈরি করা আছে।');
    }
    const memUser = { _id: `user-${Date.now()}`, ...payload };
    this.memoryUsers.push(memUser);
    return { persistence: 'IN_MEMORY_FALLBACK', user: this.sanitize(memUser), token: this.signToken(memUser) };
  }

  async login(dto: LoginDto) {
    const idf = dto.identifier?.trim();
    if (!idf || !dto.password) {
      throw new BadRequestException('মোবাইল/ইমেইল এবং পাসওয়ার্ড দিন।');
    }

    let user: any = null;
    if (this.db.isConnected() && this.db.UserModel) {
      user = await this.db.UserModel.findOne({
        $or: [{ phone: idf }, { email: idf.toLowerCase() }],
      }).lean();
    } else {
      user = this.memoryUsers.find((u) => u.phone === idf || u.email === idf.toLowerCase());
    }

    if (!user || !this.verifyPassword(dto.password, user.passwordHash)) {
      throw new UnauthorizedException('ভুল মোবাইল/ইমেইল বা পাসওয়ার্ড।');
    }

    const token = this.signToken(user);
    return {
      persistence: this.db.isConnected() ? 'MONGODB' : 'IN_MEMORY_FALLBACK',
      user: this.sanitize(user),
      token,
    };
  }

  async getMe(authHeader?: string) {
    if (!authHeader?.startsWith('Bearer ')) {
      throw new UnauthorizedException('টোকেন পাওয়া যায়নি।');
    }
    const token = authHeader.slice(7).trim();
    try {
      const decoded = jwt.verify(token, this.jwtSecret) as { sub: string };
      let user: any = null;
      if (this.db.isConnected() && this.db.UserModel) {
        user = await this.db.UserModel.findById(decoded.sub).lean();
      } else {
        user = this.memoryUsers.find((u) => String(u._id) === decoded.sub);
      }
      if (!user) throw new UnauthorizedException('ব্যবহারকারী পাওয়া যায়নি।');
      return { user: this.sanitize(user) };
    } catch {
      throw new UnauthorizedException('সেশন মেয়াদোত্তীর্ণ বা অবৈধ টোকেন।');
    }
  }

  async changePassword(userId: string, dto: ChangePasswordDto) {
    if (!dto.currentPassword || !dto.newPassword || dto.newPassword.length < 6) {
      throw new BadRequestException('বর্তমান পাসওয়ার্ড এবং কমপক্ষে ৬ অক্ষরের নতুন পাসওয়ার্ড দিন।');
    }
    if (this.db.isConnected() && this.db.UserModel) {
      const user: any = await this.db.UserModel.findById(userId);
      if (!user) throw new UnauthorizedException('ব্যবহারকারী পাওয়া যায়নি।');
      if (!this.verifyPassword(dto.currentPassword, user.passwordHash)) {
        throw new UnauthorizedException('বর্তমান পাসওয়ার্ডটি সঠিক নয়।');
      }
      user.passwordHash = this.hashPassword(dto.newPassword);
      await user.save();
      return { updated: true, message: 'পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে।' };
    }
    const memUser = this.memoryUsers.find((u) => String(u._id) === String(userId));
    if (!memUser) throw new UnauthorizedException('ব্যবহারকারী পাওয়া যায়নি।');
    if (!this.verifyPassword(dto.currentPassword, memUser.passwordHash)) {
      throw new UnauthorizedException('বর্তমান পাসওয়ার্ডটি সঠিক নয়।');
    }
    memUser.passwordHash = this.hashPassword(dto.newPassword);
    return { updated: true, message: 'পাসওয়ার্ড সফলভাবে পরিবর্তন হয়েছে।' };
  }
}
