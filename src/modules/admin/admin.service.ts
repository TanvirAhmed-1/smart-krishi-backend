import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { SeoPayload, SeoService } from '../seo/seo.service';

@Injectable()
export class AdminService {
  constructor(
    private readonly db: DatabaseService,
    private readonly seoService: SeoService,
  ) {}

  private ensureDb() {
    if (!this.db.isConnected()) {
      throw new ServiceUnavailableException('MongoDB সংযুক্ত নয় — অ্যাডমিন CRUD-এর জন্য MongoDB সংযোগ প্রয়োজন।');
    }
  }

  async getOverview() {
    const status = await this.db.getStatus();
    const recentLogs = this.db.isConnected() && this.db.DataImportLogModel
      ? await this.db.DataImportLogModel.find().sort({ createdAt: -1 }).limit(8).lean()
      : [];

    let dailyRegistrations: Array<{ date: string; count: number }> = [];
    let registrationSummary = { today: 0, last7Days: 0, last30Days: 0, total: 0 };
    let recentUsers: any[] = [];

    if (this.db.isConnected() && this.db.UserModel) {
      const now = new Date();
      const tz = 'Asia/Dhaka';
      const toDateKey = (d: Date) =>
        new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

      const start14 = new Date(now);
      start14.setDate(start14.getDate() - 13);
      start14.setHours(0, 0, 0, 0);

      const start30 = new Date(now);
      start30.setDate(start30.getDate() - 29);
      start30.setHours(0, 0, 0, 0);

      const [dailyAgg, totalUsers, last30Count, latestUsers] = await Promise.all([
        this.db.UserModel.aggregate([
          { $match: { createdAt: { $gte: start14 } } },
          {
            $group: {
              _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: tz } },
              count: { $sum: 1 },
            },
          },
          { $sort: { _id: 1 } },
        ]),
        this.db.UserModel.countDocuments(),
        this.db.UserModel.countDocuments({ createdAt: { $gte: start30 } }),
        this.db.UserModel.find({}, { passwordHash: 0 })
          .sort({ createdAt: -1 })
          .limit(10)
          .lean(),
      ]);

      const countMap = new Map<string, number>();
      dailyAgg.forEach((row: any) => countMap.set(String(row._id), Number(row.count) || 0));

      dailyRegistrations = Array.from({ length: 14 }, (_, idx) => {
        const d = new Date(now);
        d.setDate(d.getDate() - (13 - idx));
        const key = toDateKey(d);
        return { date: key, count: countMap.get(key) || 0 };
      });

      const todayKey = toDateKey(now);
      const last7 = dailyRegistrations.slice(-7).reduce((sum, r) => sum + r.count, 0);

      registrationSummary = {
        today: countMap.get(todayKey) || 0,
        last7Days: last7,
        last30Days: last30Count,
        total: totalUsers,
      };
      recentUsers = latestUsers;
    }

    return { status, recentLogs, dailyRegistrations, registrationSummary, recentUsers };
  }

  // --- Categories CRUD ---
  async createCategory(dto: {
    slug: string;
    nameEn: string;
    nameBn: string;
    descriptionBn?: string;
    icon?: string;
    seasonFocus?: string;
    displayOrder?: number;
    imageUrl?: string;
    isActive?: boolean;
    seo?: SeoPayload;
  }) {
    this.ensureDb();
    if (!dto.slug?.trim() || !dto.nameEn?.trim() || !dto.nameBn?.trim()) {
      throw new BadRequestException('slug, nameEn এবং nameBn আবশ্যক।');
    }
    const cleanSlug = dto.slug.trim().toLowerCase();
    const resolvedSeo = await this.seoService.ensureEntitySeo(
      'category',
      cleanSlug,
      dto.nameBn.trim(),
      dto.nameEn.trim(),
      dto.descriptionBn,
      dto.seo,
    );
    const created = await this.db.CropCategoryModel!.create({
      slug: cleanSlug,
      nameEn: dto.nameEn.trim(),
      nameBn: dto.nameBn.trim(),
      descriptionBn: dto.descriptionBn || '',
      icon: dto.icon || 'Sprout',
      seasonFocus: dto.seasonFocus || 'সারা বছর',
      displayOrder: Number(dto.displayOrder) || 0,
      imageUrl: dto.imageUrl || '',
      isActive: dto.isActive !== undefined ? Boolean(dto.isActive) : false,
      seo: resolvedSeo,
    });
    return { data: created };
  }

  async updateCategory(slug: string, dto: Record<string, any>) {
    this.ensureDb();
    const updated = await this.db.CropCategoryModel!.findOneAndUpdate(
      { slug },
      { $set: dto },
      { new: true },
    ).lean();
    if (!updated) throw new NotFoundException(`Category '${slug}' not found`);
    return { data: updated };
  }

  async deleteCategory(slug: string) {
    this.ensureDb();
    const deleted = await this.db.CropCategoryModel!.findOneAndDelete({ slug });
    if (!deleted) throw new NotFoundException(`Category '${slug}' not found`);
    return { deleted: true, slug };
  }

  // --- Crops CRUD ---
  async createCrop(dto: Record<string, any>) {
    this.ensureDb();
    if (!dto.slug?.trim() || !dto.nameBn?.trim() || !dto.nameEn?.trim()) {
      throw new BadRequestException('slug, nameBn এবং nameEn আবশ্যক।');
    }
    const cleanSlug = dto.slug.trim().toLowerCase();
    const resolvedSeo = await this.seoService.ensureEntitySeo(
      'crop',
      cleanSlug,
      dto.nameBn.trim(),
      dto.nameEn.trim(),
      dto.descriptionBn,
      dto.seo,
    );
    const payload = {
      ...dto,
      slug: cleanSlug,
      seo: resolvedSeo,
      isActive: dto.isActive !== undefined ? Boolean(dto.isActive) : false,
      scientificName: dto.scientificName || 'N/A',
      seasons: Array.isArray(dto.seasons) ? dto.seasons : ['Robi'],
      suitableAez: Array.isArray(dto.suitableAez) ? dto.suitableAez : ['AEZ-9', 'AEZ-11', 'AEZ-19'],
      suitableLandTypes: Array.isArray(dto.suitableLandTypes) ? dto.suitableLandTypes : ['High', 'Medium High'],
      soilPh: dto.soilPh || { min: 5.5, max: 7.5 },
      tempRangeC: dto.tempRangeC || { min: 15, max: 32 },
      durationDays: dto.durationDays || { min: 90, max: 120 },
      expectedYieldTonPerHa: dto.expectedYieldTonPerHa || { min: 5, max: 10 },
      referenceMarketPriceBdtPerKg: dto.referenceMarketPriceBdtPerKg || { min: 25, max: 40, source: 'Admin Entry' },
      fertilizerKgPerHa: dto.fertilizerKgPerHa || { urea: 150, tsp: 100, mop: 80, gypsum: 50, zincSulphate: 5 },
      varieties: dto.varieties || [],
      growthStages: dto.growthStages || [],
      diseases: dto.diseases || [],
    };
    const created = await this.db.CropModel!.create(payload);
    return { data: created };
  }

  async updateCrop(slug: string, dto: Record<string, any>) {
    this.ensureDb();
    const updated = await this.db.CropModel!.findOneAndUpdate(
      { slug },
      { $set: dto },
      { new: true },
    ).lean();
    if (!updated) throw new NotFoundException(`Crop '${slug}' not found`);
    return { data: updated };
  }

  async deleteCrop(slug: string) {
    this.ensureDb();
    const deleted = await this.db.CropModel!.findOneAndDelete({ slug });
    if (!deleted) throw new NotFoundException(`Crop '${slug}' not found`);
    await this.db.CropVarietyModel?.deleteMany({ cropSlug: slug });
    return { deleted: true, slug };
  }

  // --- Varieties CRUD ---
  async createVariety(dto: Record<string, any>) {
    this.ensureDb();
    if (!dto.cropSlug || !dto.name || !dto.nameBn) {
      throw new BadRequestException('cropSlug, name এবং nameBn আবশ্যক।');
    }
    const crop = await this.db.CropModel!.findOne({ slug: dto.cropSlug }).lean();
    const payload = {
      ...dto,
      cropNameBn: dto.cropNameBn || (crop as any)?.nameBn || dto.cropSlug,
      categorySlug: dto.categorySlug || (crop as any)?.categorySlug || 'cereal',
      durationDays: Number(dto.durationDays) || 100,
      yieldPotentialTonHa: Number(dto.yieldPotentialTonHa) || 5,
      diseaseResistanceScore: Math.min(5, Math.max(1, Number(dto.diseaseResistanceScore) || 3)),
      resistantDiseasesBn: Array.isArray(dto.resistantDiseasesBn)
        ? dto.resistantDiseasesBn
        : typeof dto.resistantDiseasesBn === 'string'
          ? dto.resistantDiseasesBn.split(',').map((s: string) => s.trim()).filter(Boolean)
          : [],
      code: dto.code?.trim() || `${dto.cropSlug.toUpperCase()}-${Date.now().toString().slice(-5)}`,
      status: dto.status || 'Published',
    };
    const created = await this.db.CropVarietyModel!.create(payload);
    return { data: created };
  }

  async updateVariety(id: string, dto: Record<string, any>) {
    this.ensureDb();
    const updateData = { ...dto };
    if (typeof updateData.resistantDiseasesBn === 'string') {
      updateData.resistantDiseasesBn = updateData.resistantDiseasesBn
        .split(',')
        .map((s: string) => s.trim())
        .filter(Boolean);
    }
    const updated = await this.db.CropVarietyModel!.findByIdAndUpdate(
      id,
      { $set: updateData },
      { new: true },
    ).lean();
    if (!updated) throw new NotFoundException(`Variety '${id}' not found`);
    return { data: updated };
  }

  async deleteVariety(id: string) {
    this.ensureDb();
    const deleted = await this.db.CropVarietyModel!.findByIdAndDelete(id);
    if (!deleted) throw new NotFoundException(`Variety '${id}' not found`);
    return { deleted: true, id };
  }

  // --- Users & Roles ---
  async listUsers() {
    this.ensureDb();
    const users = await this.db.UserModel!.find({}, { passwordHash: 0 }).sort({ createdAt: -1 }).lean();
    return { data: users };
  }

  async updateUserRole(id: string, role: string) {
    this.ensureDb();
    const allowed = ['Farmer', 'Agricultural Expert', 'Data Manager', 'Admin'];
    if (!allowed.includes(role)) throw new BadRequestException('Invalid role');
    const updated = await this.db.UserModel!.findByIdAndUpdate(
      id,
      { $set: { role } },
      { new: true, projection: { passwordHash: 0 } },
    ).lean();
    if (!updated) throw new NotFoundException('User not found');
    return { data: updated };
  }

  // --- Content Review Workflow (Draft -> Submitted -> Expert Review -> Approved -> Published) ---
  async listContentReviews() {
    this.ensureDb();
    const rows = await this.db.ContentReviewModel!.find().sort({ createdAt: -1 }).lean();
    return { data: rows };
  }

  async createContentReview(dto: {
    entityType?: 'crop' | 'variety' | 'guideline' | 'dataset';
    entitySlug?: string;
    titleBn: string;
    submittedBy?: string;
    reviewerNoteBn?: string;
  }) {
    this.ensureDb();
    if (!dto.titleBn?.trim()) throw new BadRequestException('titleBn আবশ্যক।');
    const created = await this.db.ContentReviewModel!.create({
      entityType: dto.entityType || 'guideline',
      entitySlug: dto.entitySlug || '',
      titleBn: dto.titleBn.trim(),
      submittedBy: dto.submittedBy || 'Admin',
      status: 'Submitted',
      reviewerNoteBn: dto.reviewerNoteBn || '',
    });
    return { data: created };
  }

  async updateContentReviewStatus(id: string, status: string, reviewerNoteBn?: string, reviewedBy?: string) {
    this.ensureDb();
    const allowed = ['Draft', 'Submitted', 'Expert Review', 'Approved', 'Published', 'Rejected'];
    if (!allowed.includes(status)) throw new BadRequestException('Invalid review status');
    const updated = await this.db.ContentReviewModel!.findByIdAndUpdate(
      id,
      {
        $set: {
          status,
          ...(reviewerNoteBn !== undefined ? { reviewerNoteBn } : {}),
          ...(reviewedBy ? { reviewedBy } : {}),
        },
      },
      { new: true },
    ).lean();
    if (!updated) throw new NotFoundException('Content review record not found');
    return { data: updated };
  }

  // --- Admin Dataset Import (JSON rows -> Varieties / YieldRecords + DataImportLog) ---
  async importDataset(dto: { sourceName: string; target: 'varieties' | 'yields'; records: any[] }) {
    this.ensureDb();
    if (!dto.sourceName?.trim() || !Array.isArray(dto.records) || dto.records.length === 0) {
      throw new BadRequestException('sourceName এবং records অ্যারে আবশ্যক।');
    }
    let importedCount = 0;
    if (dto.target === 'varieties') {
      for (const r of dto.records) {
        if (!r.cropSlug || !r.name || !r.nameBn) continue;
        await this.db.CropVarietyModel!.updateOne(
          { code: r.code || `${r.cropSlug.toUpperCase()}-${r.name}` },
          {
            $set: {
              ...r,
              durationDays: Number(r.durationDays) || 100,
              yieldPotentialTonHa: Number(r.yieldPotentialTonHa) || 5,
              diseaseResistanceScore: Math.min(5, Math.max(1, Number(r.diseaseResistanceScore) || 3)),
              status: r.status || 'Published',
            },
          },
          { upsert: true },
        );
        importedCount++;
      }
    } else if (dto.target === 'yields') {
      for (const r of dto.records) {
        if (!r.item || !r.year) continue;
        await this.db.YieldRecordModel!.updateOne(
          { item: r.item, year: Number(r.year) },
          {
            $set: {
              item: r.item,
              year: Number(r.year),
              source: dto.sourceName.trim(),
              geographicLevel: r.geographicLevel || 'NATIONAL',
              yieldTonnesPerHa: Number(r.yieldTonnesPerHa) || 0,
              productionTonnes: Number(r.productionTonnes) || 0,
              areaHarvestedHa: Number(r.areaHarvestedHa) || 0,
            },
          },
          { upsert: true },
        );
        importedCount++;
      }
    }

    const log = await this.db.DataImportLogModel!.create({
      sourceName: dto.sourceName.trim(),
      recordsImported: importedCount,
      status: importedCount > 0 ? 'SUCCESS' : 'FAILED',
      details: `Imported ${importedCount} ${dto.target} records via Admin JSON Import`,
    });

    return { importedCount, log };
  }
}
