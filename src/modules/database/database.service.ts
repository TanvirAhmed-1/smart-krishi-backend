import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import * as crypto from 'crypto';
import mongoose, { Connection, Model } from 'mongoose';
import divisionsData from '../../data/bd-divisions.json';
import districtsData from '../../data/bd-districts.json';
import upazilasData from '../../data/bd-upazilas.json';
import cropCategoriesData from '../../data/crop-categories.json';
import cropVarietiesData from '../../data/crop-varieties.json';
import cropsCatalog from '../../data/crops-catalog.json';
import faostatYields from '../../data/faostat-bangladesh-yields.json';
import {
  AiConversationSchema,
  ContentReviewSchema,
  CropCategorySchema,
  CropCostTemplateSchema,
  CropPriceHistorySchema,
  CropSchema,
  CropVarietySchema,
  DataImportLogSchema,
  FarmCropSchema,
  FarmExpenseSchema,
  FarmHarvestSchema,
  FarmSchema,
  FarmTaskSchema,
  FarmerPriceReportSchema,
  LocationSchema,
  NotificationSchema,
  PageSeoSchema,
  ReviewSchema,
  SoilProfileRecordSchema,
  UserSchema,
  WeatherRecordSchema,
  YieldRecordSchema,
} from './schemas/all.schemas';

@Injectable()
export class DatabaseService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);
  private conn: Connection | null = null;
  private statusMessage = 'Not configured';
  private lastError: string | null = null;

  public UserModel: Model<any> | null = null;
  public LocationModel: Model<any> | null = null;
  public CropCategoryModel: Model<any> | null = null;
  public CropVarietyModel: Model<any> | null = null;
  public CropModel: Model<any> | null = null;
  public YieldRecordModel: Model<any> | null = null;
  public WeatherRecordModel: Model<any> | null = null;
  public SoilProfileModel: Model<any> | null = null;
  public FarmModel: Model<any> | null = null;
  public FarmCropModel: Model<any> | null = null;
  public FarmExpenseModel: Model<any> | null = null;
  public FarmTaskModel: Model<any> | null = null;
  public FarmHarvestModel: Model<any> | null = null;
  public AiConversationModel: Model<any> | null = null;
  public DataImportLogModel: Model<any> | null = null;
  public ReviewModel: Model<any> | null = null;
  public NotificationModel: Model<any> | null = null;
  public ContentReviewModel: Model<any> | null = null;
  public CropPriceHistoryModel: Model<any> | null = null;
  public CropCostTemplateModel: Model<any> | null = null;
  public FarmerPriceReportModel: Model<any> | null = null;
  public PageSeoModel: Model<any> | null = null;

  async onModuleInit() {
    await this.connectAndSeed();
  }

  async onModuleDestroy() {
    if (this.conn) {
      await this.conn.close();
    }
  }

  isConnected(): boolean {
    return this.conn?.readyState === 1;
  }

  private maskUri(uri: string): string {
    return uri.replace(/:\/\/([^:]+):([^@]+)@/, '://$1:****@');
  }

  async connectAndSeed() {
    const uri = (process.env.MONGODB_URI || '').trim();
    if (!uri) {
      this.statusMessage = 'MONGODB_URI is empty — running in in-memory JSON dataset mode';
      this.logger.warn(this.statusMessage);
      return;
    }

    if (uri.includes('<your-cluster-host>') || uri.includes('<cluster>')) {
      this.statusMessage =
        'MONGODB_URI still contains <your-cluster-host> placeholder. Paste your MongoDB Atlas cluster hostname in .env to connect.';
      this.logger.warn(this.statusMessage);
      return;
    }

    try {
      this.logger.log(`Connecting to MongoDB (${this.maskUri(uri)})...`);
      this.conn = await mongoose
        .createConnection(uri, {
          dbName: 'smart_krishi_ai',
          serverSelectionTimeoutMS: 7000,
        })
        .asPromise();

      this.UserModel = this.conn.model('User', UserSchema);
      this.LocationModel = this.conn.model('Location', LocationSchema);
      this.CropCategoryModel = this.conn.model('CropCategory', CropCategorySchema);
      this.CropVarietyModel = this.conn.model('CropVariety', CropVarietySchema);
      this.CropModel = this.conn.model('Crop', CropSchema);
      this.YieldRecordModel = this.conn.model('YieldRecord', YieldRecordSchema);
      this.WeatherRecordModel = this.conn.model('WeatherRecord', WeatherRecordSchema);
      this.SoilProfileModel = this.conn.model('SoilProfile', SoilProfileRecordSchema);
      this.FarmModel = this.conn.model('Farm', FarmSchema);
      this.FarmCropModel = this.conn.model('FarmCrop', FarmCropSchema);
      this.FarmExpenseModel = this.conn.model('FarmExpense', FarmExpenseSchema);
      this.FarmTaskModel = this.conn.model('FarmTask', FarmTaskSchema);
      this.FarmHarvestModel = this.conn.model('FarmHarvest', FarmHarvestSchema);
      this.AiConversationModel = this.conn.model('AiConversation', AiConversationSchema);
      this.DataImportLogModel = this.conn.model('DataImportLog', DataImportLogSchema);
      this.ReviewModel = this.conn.model('Review', ReviewSchema);
      this.NotificationModel = this.conn.model('Notification', NotificationSchema);
      this.ContentReviewModel = this.conn.model('ContentReview', ContentReviewSchema);
      this.CropPriceHistoryModel = this.conn.model('CropPriceHistory', CropPriceHistorySchema);
      this.CropCostTemplateModel = this.conn.model('CropCostTemplate', CropCostTemplateSchema);
      this.FarmerPriceReportModel = this.conn.model('FarmerPriceReport', FarmerPriceReportSchema);
      this.PageSeoModel = this.conn.model('PageSeo', PageSeoSchema);

      this.statusMessage = 'Connected to MongoDB (smart_krishi_ai)';
      this.lastError = null;
      this.logger.log(this.statusMessage);

      await this.seedReferenceData();
    } catch (err) {
      this.lastError = (err as Error).message;
      this.statusMessage = `MongoDB connection failed (running fallback mode): ${this.lastError}`;
      this.logger.error(this.statusMessage);
      this.conn = null;
    }
  }

  async seedReferenceData() {
    if (!this.isConnected()) return { seeded: false, reason: 'Not connected' };

    const results: Record<string, number> = {};

    const locCount = await this.LocationModel!.countDocuments();
    if (locCount === 0) {
      const docs = [
        ...(divisionsData as any[]).map((d) => ({
          level: 'division',
          externalId: d.id,
          parentId: null,
          name: d.name,
          bnName: d.bn_name,
          bbsCode: d.bbs_code,
          lat: Number(d.lat),
          lon: Number(d.lon),
        })),
        ...(districtsData as any[]).map((d) => ({
          level: 'district',
          externalId: d.id,
          parentId: d.division_id,
          name: d.name,
          bnName: d.bn_name,
          bbsCode: d.bbs_code,
          lat: Number(d.lat),
          lon: Number(d.lon),
        })),
        ...(upazilasData as any[]).map((u) => ({
          level: 'upazila',
          externalId: u.id,
          parentId: u.district_id,
          name: u.name,
          bnName: u.bn_name,
          bbsCode: u.bbs_code,
          lat: Number(u.lat),
          lon: Number(u.lon),
        })),
      ];
      await this.LocationModel!.insertMany(docs, { ordered: false });
      results.locations = docs.length;
    }

    // Idempotent insert-if-missing ($setOnInsert) so Admin edits in MongoDB are preserved
    await this.CropCategoryModel!.bulkWrite(
      (cropCategoriesData as any[]).map((cat) => ({
        updateOne: {
          filter: { slug: cat.slug },
          update: { $setOnInsert: cat },
          upsert: true,
        },
      })),
    );
    results.cropCategories = await this.CropCategoryModel!.countDocuments();

    await this.CropModel!.bulkWrite(
      (cropsCatalog as any[]).map((crop) => ({
        updateOne: {
          filter: { slug: crop.slug },
          update: { $setOnInsert: crop },
          upsert: true,
        },
      })),
    );
    results.crops = await this.CropModel!.countDocuments();

    await this.CropVarietyModel!.bulkWrite(
      (cropVarietiesData as any[]).map((v) => ({
        updateOne: {
          filter: { code: v.code },
          update: { $setOnInsert: v },
          upsert: true,
        },
      })),
    );
    results.cropVarieties = await this.CropVarietyModel!.countDocuments();

    // Ensure default Admin user exists for RBAC Admin CRUD panel
    const adminExists = await this.UserModel!.findOne({ email: 'admin@smartkrishi.bd' }).lean();
    if (!adminExists) {
      const salt = crypto.randomBytes(16).toString('hex');
      const derived = crypto.scryptSync('Admin@12345', salt, 64).toString('hex');
      await this.UserModel!.create({
        fullName: 'Smart Krishi Admin',
        email: 'admin@smartkrishi.bd',
        phone: '01700000000',
        passwordHash: `${salt}:${derived}`,
        role: 'Admin',
        preferredLanguage: 'bn',
        upazilaId: '1',
        upazilaBn: 'দেবিদ্বার',
        districtBn: 'কুমিল্লা',
        farmingType: 'Platform Administrator',
        phoneVerified: true,
      });
    }

    await this.YieldRecordModel!.bulkWrite(
      (faostatYields as any[]).map((yr) => ({
        updateOne: {
          filter: { item: yr.item, year: yr.year },
          update: { $setOnInsert: yr },
          upsert: true,
        },
      })),
    );
    results.yieldRecords = await this.YieldRecordModel!.countDocuments();

    const reviewCount = await this.ReviewModel!.countDocuments();
    if (reviewCount === 0) {
      await this.ReviewModel!.insertMany([
        {
          reviewerName: 'মো: আব্দুল করিম (নমুনা রিভিউ)',
          locationBn: 'দেবিদ্বার, কুমিল্লা',
          cropSlug: 'boro-rice',
          cropNameBn: 'বোরো ধান (ব্রি ধান৮৯)',
          rating: 5,
          commentBn: 'আমার ১ বিঘা জমির মাপ দিয়ে সার ক্যালকুলেটর এবং আবহাওয়ার পূর্বাভাস দেখে সেচ ও ইউরিয়া প্রয়োগ করতে খুব সুবিধা হয়েছে।',
          isSample: true,
        },
        {
          reviewerName: 'সালমা বেগম (নমুনা রিভিউ)',
          locationBn: 'বগুড়া সদর, বগুড়া',
          cropSlug: 'potato',
          cropNameBn: 'আলু (বারি আলু-৭৭)',
          rating: 5,
          commentBn: 'আলুর কোন জাতে মড়ক রোগ কম হয় এবং কোন জাতে ফলন বেশি — জাত তুলনা পেজ থেকে সহজেই বুঝতে পেরেছি।',
          isSample: true,
        },
        {
          reviewerName: 'মো: রফিকুল ইসলাম (নমুনা রিভিউ)',
          locationBn: 'তানোর, রাজশাহী',
          cropSlug: 'mango',
          cropNameBn: 'আম (বারি আম-৪)',
          rating: 4,
          commentBn: 'বাংলায় ভয়েস দিয়ে প্রশ্ন করার সুবিধা থাকায় মাঠে বসেই দ্রুত পরামর্শ পাওয়া যায়।',
          isSample: true,
        },
      ]);
      results.reviews = 3;
    }

    await this.DataImportLogModel!.create({
      sourceName: `Verified Catalog Sync (${results.cropCategories} Crop Categories, ${results.crops} Enriched Crops, ${results.cropVarieties} Varieties, BD Geocode, FAOSTAT QCL)`,
      recordsImported: Object.values(results).reduce((s, v) => s + v, 0),
      status: 'SUCCESS',
      details: JSON.stringify(results),
    });

    this.logger.log(`Synced MongoDB collections: ${JSON.stringify(results)}`);
    return { seeded: true, synced: results };
  }

  async getStatus() {
    const uri = (process.env.MONGODB_URI || '').trim();
    const connected = this.isConnected();
    let counts: Record<string, number> = {};

    if (connected) {
      const [
        users,
        locations,
        cropCategories,
        crops,
        cropVarieties,
        yieldRecords,
        weatherRecords,
        soilProfiles,
        farms,
        farmCrops,
        farmExpenses,
        farmTasks,
        farmHarvests,
        aiConversations,
        dataImportLogs,
        reviews,
        notifications,
        contentReviews,
      ] = await Promise.all([
        this.UserModel!.countDocuments(),
        this.LocationModel!.countDocuments(),
        this.CropCategoryModel!.countDocuments(),
        this.CropModel!.countDocuments(),
        this.CropVarietyModel!.countDocuments(),
        this.YieldRecordModel!.countDocuments(),
        this.WeatherRecordModel!.countDocuments(),
        this.SoilProfileModel!.countDocuments(),
        this.FarmModel!.countDocuments(),
        this.FarmCropModel!.countDocuments(),
        this.FarmExpenseModel!.countDocuments(),
        this.FarmTaskModel!.countDocuments(),
        this.FarmHarvestModel!.countDocuments(),
        this.AiConversationModel!.countDocuments(),
        this.DataImportLogModel!.countDocuments(),
        this.ReviewModel!.countDocuments(),
        this.NotificationModel!.countDocuments(),
        this.ContentReviewModel!.countDocuments(),
      ]);
      counts = {
        users,
        locations,
        cropCategories,
        crops,
        cropVarieties,
        yieldRecords,
        weatherRecords,
        soilProfiles,
        farms,
        farmCrops,
        farmExpenses,
        farmTasks,
        farmHarvests,
        aiConversations,
        dataImportLogs,
        reviews,
        notifications,
        contentReviews,
      };
    }

    return {
      connected,
      databaseName: 'smart_krishi_ai',
      statusMessage: this.statusMessage,
      lastError: this.lastError,
      configuredUriMasked: uri ? this.maskUri(uri) : null,
      collections: counts,
    };
  }
}
