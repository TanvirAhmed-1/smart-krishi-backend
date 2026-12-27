import { Schema } from 'mongoose';

export const UserSchema = new Schema(
  {
    fullName: { type: String, required: true },
    phone: { type: String, sparse: true, unique: true, index: true },
    email: { type: String, sparse: true, unique: true, index: true },
    passwordHash: { type: String, required: true },
    role: {
      type: String,
      enum: ['Farmer', 'Agricultural Expert', 'Data Manager', 'Admin'],
      default: 'Farmer',
    },
    preferredLanguage: { type: String, enum: ['bn', 'en'], default: 'bn' },
    upazilaId: { type: String, default: '1' },
    districtBn: { type: String },
    upazilaBn: { type: String },
    farmingType: { type: String, default: 'মাঝারি/ক্ষুদ্র কৃষক' },
    avatarUrl: { type: String },
    favoriteCrops: [{ type: String }],
    phoneVerified: { type: Boolean, default: false },
  },
  { timestamps: true, collection: 'users' },
);

export const ReviewSchema = new Schema(
  {
    userId: { type: String, index: true },
    reviewerName: { type: String, required: true },
    locationBn: { type: String, default: 'বাংলাদেশ' },
    cropSlug: { type: String, index: true },
    cropNameBn: { type: String, default: 'সাধারণ কৃষি অভিজ্ঞতা' },
    rating: { type: Number, min: 1, max: 5, required: true },
    commentBn: { type: String, required: true },
    isSample: { type: Boolean, default: false },
  },
  { timestamps: true, collection: 'reviews' },
);

export const LocationSchema = new Schema(
  {
    level: { type: String, enum: ['division', 'district', 'upazila'], required: true, index: true },
    externalId: { type: String, required: true },
    parentId: { type: String, index: true },
    name: { type: String, required: true },
    bnName: { type: String, required: true },
    bbsCode: { type: String, index: true },
    lat: { type: Number, required: true },
    lon: { type: Number, required: true },
  },
  { timestamps: true, collection: 'locations' },
);
LocationSchema.index({ level: 1, externalId: 1 }, { unique: true });

export const CropCategorySchema = new Schema(
  {
    slug: { type: String, required: true, unique: true, index: true },
    nameEn: { type: String, required: true },
    nameBn: { type: String, required: true },
    descriptionBn: { type: String },
    icon: { type: String, default: 'Sprout' },
    seasonFocus: { type: String, default: 'সারা বছর' },
    displayOrder: { type: Number, default: 0 },
    imageUrl: { type: String },
    isActive: { type: Boolean, default: true, index: true },
    seo: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true, collection: 'cropCategories' },
);

export const CropVarietySchema = new Schema(
  {
    cropSlug: { type: String, required: true, index: true },
    cropNameBn: { type: String, required: true },
    categorySlug: { type: String, index: true },
    name: { type: String, required: true },
    nameBn: { type: String, required: true },
    code: { type: String, unique: true, sparse: true, index: true },
    developedBy: { type: String, default: 'BARI / BRRI' },
    releaseYear: { type: Number },
    durationDays: { type: Number, required: true },
    yieldPotentialTonHa: { type: Number, required: true, index: true },
    diseaseResistanceScore: { type: Number, min: 1, max: 5, default: 3, index: true },
    resistantDiseasesBn: [{ type: String }],
    climateToleranceBn: { type: String },
    suitableRegionsBn: { type: String },
    seedRateKgPerHa: { type: Number },
    specialNotesBn: { type: String },
    imageUrl: { type: String },
    status: { type: String, enum: ['Published', 'Draft'], default: 'Published' },
  },
  { timestamps: true, collection: 'cropVarieties' },
);

export const CropSchema = new Schema(
  {
    slug: { type: String, required: true, unique: true, index: true },
    nameBn: { type: String, required: true },
    nameEn: { type: String, required: true },
    scientificName: { type: String, required: true },
    faostatItem: { type: String },
    categorySlug: { type: String, index: true },
    category: { type: String, index: true },
    categoryBn: { type: String },
    descriptionBn: { type: String },
    imageUrl: { type: String },
    isActive: { type: Boolean, default: true, index: true },
    seo: { type: Schema.Types.Mixed, default: {} },
    seasons: [{ type: String, index: true }],
    plantingMonths: [{ type: Number }],
    suitableAez: [{ type: String }],
    suitableLandTypes: [{ type: String }],
    soilPh: { min: Number, max: Number },
    soilRequirementsBn: { type: String },
    landPreparationBn: { type: String },
    landPreparationImageUrl: { type: String },
    landPreparationImages: [{ type: String }],
    seedManagement: Schema.Types.Mixed,
    irrigationGuideBn: { type: String },
    harvestingGuideBn: { type: String },
    tempRangeC: { min: Number, max: Number },
    durationDays: { min: Number, max: Number },
    waterRequirement: { type: String },
    seedRateKgPerHa: { type: Number },
    expectedYieldTonPerHa: { min: Number, max: Number },
    estimatedCostBdtPerHa: { type: Number },
    referenceMarketPriceBdtPerKg: Schema.Types.Mixed,
    salinityTolerance: { type: String },
    varieties: [Schema.Types.Mixed],
    fertilizerKgPerHa: Schema.Types.Mixed,
    growthStages: [Schema.Types.Mixed],
    diseases: [Schema.Types.Mixed],
    sourceAttribution: { type: String },
  },
  { timestamps: true, collection: 'crops' },
);

export const YieldRecordSchema = new Schema(
  {
    item: { type: String, required: true, index: true },
    year: { type: Number, required: true, index: true },
    source: { type: String, required: true },
    geographicLevel: { type: String, default: 'NATIONAL' },
    areaHarvestedHa: { type: Number },
    productionTonnes: { type: Number },
    yieldTonnesPerHa: { type: Number },
    flag: { type: String },
  },
  { timestamps: true, collection: 'yieldRecords' },
);
YieldRecordSchema.index({ item: 1, year: 1 }, { unique: true });

export const WeatherRecordSchema = new Schema(
  {
    locationKey: { type: String, required: true, index: true },
    latitude: { type: Number, required: true },
    longitude: { type: Number, required: true },
    temperatureC: { type: Number },
    humidityPercent: { type: Number },
    rainMm: { type: Number },
    soilMoisture0to7cm: { type: Number },
    et0HourlyMm: { type: Number },
    sourceName: { type: String, default: 'Open-Meteo' },
    recordedAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true, collection: 'weatherRecords' },
);

export const SoilProfileRecordSchema = new Schema(
  {
    locationKey: { type: String, required: true, index: true },
    upazilaId: { type: String, index: true },
    ph: { type: Number },
    organicCarbonGPerKg: { type: Number },
    nitrogenGPerKg: { type: Number },
    clayPercent: { type: Number },
    sandPercent: { type: Number },
    siltPercent: { type: Number },
    textureClassBn: { type: String },
    sourceMode: { type: String },
    recordedAt: { type: Date, default: Date.now },
  },
  { timestamps: true, collection: 'soilProfiles' },
);

export const FarmSchema = new Schema(
  {
    userId: { type: String, index: true },
    farmerName: { type: String, default: 'কৃষক বন্ধু' },
    farmName: { type: String, required: true },
    upazilaId: { type: String, required: true, index: true },
    upazilaBn: { type: String },
    districtBn: { type: String },
    aezCode: { type: String },
    lat: { type: Number, required: true },
    lon: { type: Number, required: true },
    area: { type: Number, required: true },
    unit: { type: String, enum: ['decimal', 'bigha', 'acre', 'hectare'], default: 'bigha' },
    landType: { type: String, enum: ['High', 'Medium High', 'Medium Low', 'Low'], default: 'Medium High' },
    soilTypeBn: { type: String, default: 'দোআঁশ' },
    soilPh: { type: Number },
    irrigationAvailable: { type: Boolean, default: true },
    waterSource: { type: String, default: 'গভীর/অগভীর নলকূপ' },
  },
  { timestamps: true, collection: 'farms' },
);

export const FarmCropSchema = new Schema(
  {
    farmId: { type: Schema.Types.ObjectId, ref: 'Farm', required: true, index: true },
    cropSlug: { type: String, required: true },
    cropNameBn: { type: String, required: true },
    varietyName: { type: String },
    plantingDate: { type: String, required: true },
    area: { type: Number, required: true },
    unit: { type: String, default: 'bigha' },
    status: {
      type: String,
      enum: ['Planned', 'Preparing', 'Cultivating', 'Growing', 'Harvest Ready', 'Harvested'],
      default: 'Growing',
      index: true,
    },
    notes: { type: String },
  },
  { timestamps: true, collection: 'farmCrops' },
);

export const FarmExpenseSchema = new Schema(
  {
    farmId: { type: Schema.Types.ObjectId, ref: 'Farm', required: true, index: true },
    cropSlug: { type: String },
    category: {
      type: String,
      enum: ['Seed', 'Fertilizer', 'Pesticide', 'Irrigation', 'Labor', 'LandPrep', 'Other'],
      required: true,
    },
    amountBdt: { type: Number, required: true },
    note: { type: String },
    spentAt: { type: Date, default: Date.now },
  },
  { timestamps: true, collection: 'farmExpenses' },
);

export const FarmTaskSchema = new Schema(
  {
    userId: { type: String, index: true },
    farmId: { type: String, required: true, index: true },
    cropSlug: { type: String, required: true },
    cropNameBn: { type: String },
    titleBn: { type: String, required: true },
    instructionsBn: { type: String },
    scheduledDate: { type: String, required: true, index: true },
    stageBn: { type: String },
    taskType: { type: String },
    status: {
      type: String,
      enum: ['Upcoming', 'Due Today', 'Completed', 'Rescheduled', 'Cancelled'],
      default: 'Upcoming',
      index: true,
    },
    note: { type: String },
  },
  { timestamps: true, collection: 'farmTasks' },
);

export const AiConversationSchema = new Schema(
  {
    upazilaId: { type: String },
    cropSlug: { type: String },
    question: { type: String, required: true },
    answerBn: { type: String, required: true },
    mode: { type: String, required: true },
    citations: [{ type: String }],
  },
  { timestamps: true, collection: 'aiConversations' },
);

export const DataImportLogSchema = new Schema(
  {
    sourceName: { type: String, required: true },
    recordsImported: { type: Number, required: true },
    status: { type: String, enum: ['SUCCESS', 'FAILED'], required: true },
    details: { type: String },
  },
  { timestamps: true, collection: 'dataImportLogs' },
);

export const FarmHarvestSchema = new Schema(
  {
    farmId: { type: Schema.Types.ObjectId, ref: 'Farm', required: true, index: true },
    cropSlug: { type: String, required: true },
    cropNameBn: { type: String, required: true },
    harvestedKg: { type: Number, required: true },
    estimatedKg: { type: Number, default: 0 },
    actualPriceBdtPerKg: { type: Number, required: true },
    actualRevenueBdt: { type: Number, required: true },
    estimatedRevenueBdt: { type: Number, default: 0 },
    totalExpenseBdt: { type: Number, default: 0 },
    actualProfitBdt: { type: Number, required: true },
    harvestDate: { type: String, required: true },
    marketName: { type: String, default: 'স্থানীয় বাজার' },
    notes: { type: String },
  },
  { timestamps: true, collection: 'farmHarvests' },
);

export const NotificationSchema = new Schema(
  {
    userId: { type: String, index: true },
    upazilaId: { type: String, index: true },
    category: {
      type: String,
      enum: ['weather', 'task', 'disease', 'harvest', 'market', 'system'],
      default: 'system',
    },
    severity: { type: String, enum: ['info', 'warning', 'critical'], default: 'info' },
    titleBn: { type: String, required: true },
    messageBn: { type: String, required: true },
    cropSlug: { type: String },
    read: { type: Boolean, default: false, index: true },
  },
  { timestamps: true, collection: 'notifications' },
);

export const ContentReviewSchema = new Schema(
  {
    entityType: {
      type: String,
      enum: ['crop', 'variety', 'guideline', 'dataset'],
      default: 'guideline',
    },
    entitySlug: { type: String },
    titleBn: { type: String, required: true },
    submittedBy: { type: String, default: 'Admin' },
    status: {
      type: String,
      enum: ['Draft', 'Submitted', 'Expert Review', 'Approved', 'Published', 'Rejected'],
      default: 'Submitted',
      index: true,
    },
    reviewerNoteBn: { type: String },
    reviewedBy: { type: String },
  },
  { timestamps: true, collection: 'contentReviews' },
);

export const CropPriceHistorySchema = new Schema(
  {
    cropSlug: { type: String, required: true, index: true },
    year: { type: Number, required: true, index: true },
    season: {
      type: String,
      enum: ['Rabi', 'Kharif-1', 'Kharif-2', 'Year-round'],
      default: 'Year-round',
      index: true,
    },
    region: { type: String, default: 'National (Bangladesh)', index: true },
    minPriceBdtPerKg: { type: Number, required: true, min: 0 },
    avgPriceBdtPerKg: { type: Number, required: true, min: 0 },
    maxPriceBdtPerKg: { type: Number, required: true, min: 0 },
    priceType: {
      type: String,
      enum: ['FARMGATE', 'WHOLESALE', 'RETAIL'],
      default: 'FARMGATE',
    },
    sourceName: { type: String, required: true },
    sourceUrl: { type: String },
    verifiedStatus: {
      type: String,
      enum: ['VERIFIED_OFFICIAL', 'FARMER_VERIFIED', 'REFERENCE_BASELINE'],
      default: 'REFERENCE_BASELINE',
      index: true,
    },
    notesBn: { type: String },
    updatedBy: { type: String, default: 'system' },
  },
  { timestamps: true, collection: 'cropPriceHistories' },
);
CropPriceHistorySchema.index({ cropSlug: 1, year: -1, season: 1, region: 1 }, { unique: true });

export const CropCostTemplateSchema = new Schema(
  {
    cropSlug: { type: String, required: true, unique: true, index: true },
    basisUnit: { type: String, enum: ['hectare'], default: 'hectare' },
    seedBdt: { type: Number, default: 0, min: 0 },
    landPrepBdt: { type: Number, default: 0, min: 0 },
    fertilizerBdt: { type: Number, default: 0, min: 0 },
    pesticideBdt: { type: Number, default: 0, min: 0 },
    irrigationBdt: { type: Number, default: 0, min: 0 },
    laborBdt: { type: Number, default: 0, min: 0 },
    otherBdt: { type: Number, default: 0, min: 0 },
    sourceName: { type: String, default: 'BARC Cost Baseline' },
    updatedBy: { type: String, default: 'system' },
  },
  { timestamps: true, collection: 'cropCostTemplates' },
);

export const FarmerPriceReportSchema = new Schema(
  {
    cropSlug: { type: String, required: true, index: true },
    userId: { type: String, index: true },
    farmerName: { type: String, default: 'কৃষক বন্ধু' },
    districtBn: { type: String, required: true },
    marketName: { type: String, default: 'স্থানীয় বাজার' },
    year: { type: Number, required: true, index: true },
    season: {
      type: String,
      enum: ['Rabi', 'Kharif-1', 'Kharif-2', 'Year-round'],
      default: 'Year-round',
    },
    priceBdtPerKg: { type: Number, required: true, min: 0.5 },
    quantityKg: { type: Number, default: 0, min: 0 },
    priceType: { type: String, enum: ['FARMGATE', 'WHOLESALE'], default: 'FARMGATE' },
    status: {
      type: String,
      enum: ['PENDING', 'APPROVED', 'REJECTED'],
      default: 'PENDING',
      index: true,
    },
    adminNoteBn: { type: String },
    reviewedBy: { type: String },
  },
  { timestamps: true, collection: 'farmerPriceReports' },
);
FarmerPriceReportSchema.index({ cropSlug: 1, status: 1, createdAt: -1 });

export const PageSeoSchema = new Schema(
  {
    pageKey: { type: String, required: true, unique: true, index: true },
    routePath: { type: String, required: true, unique: true, index: true },
    labelBn: { type: String, required: true },
    metaTitle: { type: String, default: '' },
    metaDescription: { type: String, default: '' },
    keywords: [{ type: String }],
    ogTitle: { type: String, default: '' },
    ogDescription: { type: String, default: '' },
    ogImageUrl: { type: String, default: '' },
    canonicalUrl: { type: String, default: '' },
    schemaType: { type: String, default: 'WebPage' },
    noIndex: { type: Boolean, default: false },
    aiGenerated: { type: Boolean, default: false },
  },
  { timestamps: true, collection: 'pageSeo' },
);
