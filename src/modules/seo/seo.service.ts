import { Injectable, Logger } from '@nestjs/common';
import { GoogleGenAI } from '@google/genai';
import { DatabaseService } from '../database/database.service';

export interface SeoPayload {
  metaTitle?: string;
  metaDescription?: string;
  keywords?: string[];
  ogTitle?: string;
  ogDescription?: string;
  ogImageUrl?: string;
  canonicalUrl?: string;
  schemaType?: string;
  noIndex?: boolean;
  aiGenerated?: boolean;
}

export interface GenerateSeoDto {
  entityType: 'page' | 'category' | 'crop';
  slugOrPath: string;
  nameBn: string;
  nameEn?: string;
  descriptionBn?: string;
  extraContext?: string;
}

export const DEFAULT_PAGE_SEO_LIST = [
  {
    pageKey: 'home',
    routePath: '/',
    labelBn: 'হোমপেজ (Home)',
    schemaType: 'WebSite',
    metaTitle: 'স্মার্ট কৃষি AI | Smart Krishi AI — Bangladesh Precision Farming',
    metaDescription:
      '১০০% যাচাইকৃত কৃষি ডাটা: Open-Meteo লাইভ আবহাওয়া, ISRIC SoilGrids মাটি বিশ্লেষণ, FAOSTAT ফলন, ৩ বছরের বাজারদর ও লাভ ক্যালকুলেটর এবং বাংলা AI সহায়ক।',
    keywords: ['স্মার্ট কৃষি AI', 'বাংলাদেশ কৃষি', 'ফসল চাষাবাদ', 'বাজারদর', 'Smart Krishi AI'],
  },
  {
    pageKey: 'crops',
    routePath: '/crops',
    labelBn: 'সকল ফসল ডিরেক্টরি (/crops)',
    schemaType: 'CollectionPage',
    metaTitle: 'সকল ফসলের চাষাবাদ গাইড ও বাজারদর (৫১+ ফসল)',
    metaDescription:
      'বাংলাদেশের ৫১+ ফসলের মৌসুমভিত্তিক চাষাবাদ পদ্ধতি, BARC সার হিসাব, সেচ ও রোগবালাই দমন (IPM) এবং সম্ভাব্য ফলন ও বাজারদর গাইড।',
    keywords: ['ফসল গাইড', 'রবি ফসল', 'খরিফ ফসল', 'সারের হিসাব', 'Bangladesh crop guide'],
  },
  {
    pageKey: 'varieties',
    routePath: '/varieties',
    labelBn: 'উন্নত জাত তুলনা (/varieties)',
    schemaType: 'CollectionPage',
    metaTitle: 'ফসলের উন্নত জাত তুলনা ও রোগ প্রতিরোধ বিশ্লেষণ (BARI / BRRI / BINA)',
    metaDescription:
      'কোন জাতের ফলন বেশি, জীবনকাল কম এবং রোগ প্রতিরোধ ক্ষমতা সর্বোচ্চ — BARI, BRRI, BINA ও BJRI উদ্ভাবিত ৮০+ জাতের পাশাপাশি তুলনা।',
    keywords: ['উন্নত জাত', 'BARI জাত', 'BRRI ধান', 'উচ্চ ফলনশীল জাত', 'Crop varieties Bangladesh'],
  },
  {
    pageKey: 'diseases',
    routePath: '/diseases',
    labelBn: 'রোগবালাই ও AI স্ক্যান (/diseases)',
    schemaType: 'CollectionPage',
    metaTitle: 'ফসলের রোগবালাই, লক্ষণ ও নিরাপদ IPM দমন পদ্ধতি',
    metaDescription:
      'ফসলের পাতার ছবি দিয়ে AI রোগ শনাক্তকরণ এবং প্রতিটি ফসলের প্রধান রোগ, লক্ষণ ও নিরাপদ IPM প্রতিকার নির্দেশিকা।',
    keywords: ['ফসলের রোগ', 'IPM দমন', 'AI রোগ নির্ণয়', 'Crop disease Bangladesh'],
  },
  {
    pageKey: 'weather',
    routePath: '/weather',
    labelBn: 'লাইভ কৃষি আবহাওয়া (/weather)',
    schemaType: 'WebPage',
    metaTitle: 'উপজেলা ভিত্তিক লাইভ কৃষি আবহাওয়া, সেচ ও স্প্রে সতর্কতা',
    metaDescription:
      'বাংলাদেশের ৪৯৫টি উপজেলার ১০ দিনের লাইভ আবহাওয়া পূর্বাভাস, মাটির আর্দ্রতা এবং আজ জমিতে সেচ, সার বা কীটনাশক স্প্রে করার উপযুক্ত সময়।',
    keywords: ['কৃষি আবহাওয়া', 'উপজেলা আবহাওয়া', 'সেচ সতর্কতা', 'Bangladesh agri weather'],
  },
  {
    pageKey: 'recommendations',
    routePath: '/recommendations',
    labelBn: 'স্মার্ট ফসল সুপারিশ (/recommendations)',
    schemaType: 'WebPage',
    metaTitle: 'এলাকা ও মাটি অনুযায়ী স্মার্ট ফসল সুপারিশ (BARC AEZ)',
    metaDescription:
      'আপনার উপজেলার কৃষি পরিবেশ অঞ্চল (AEZ), জমির ধরন, মাটির pH ও মৌসুম অনুযায়ী সবচেয়ে লাভজনক ও উপযোগী ফসলের সুপারিশ।',
    keywords: ['ফসল সুপারিশ', 'BARC AEZ', 'মাটির pH', 'Crop recommendation Bangladesh'],
  },
  {
    pageKey: 'market-profit',
    routePath: '/market-profit',
    labelBn: '৩ বছরের বাজারদর ও লাভ (/market-profit)',
    schemaType: 'WebPage',
    metaTitle: '৩ বছরের বাজারদর, সম্ভাব্য দাম ও ফসলের লাভ-ক্ষতি ক্যালকুলেটর',
    metaDescription:
      'বিগত ৩ বছরের যাচাইকৃত বাজারদর বিশ্লেষণ, আসন্ন মৌসুমের সম্ভাব্য দাম পূর্বাভাস এবং বিঘা/শতক অনুযায়ী চাষ খরচ ও নিট লাভের হিসাব।',
    keywords: ['বাজারদর', 'লাভ ক্যালকুলেটর', 'চাষ খরচ', 'DAM market price Bangladesh'],
  },
  {
    pageKey: 'ai-assistant',
    routePath: '/ai-assistant',
    labelBn: 'বাংলা ভয়েস AI সহায়ক (/ai-assistant)',
    schemaType: 'WebPage',
    metaTitle: 'বাংলা ভয়েস ও এআই কৃষি সহায়ক (Google Gemini)',
    metaDescription:
      'বাংলায় কথা বলে বা লিখে আপনার এলাকার ফসল, সার, রোগবালাই, আবহাওয়া ও বাজারদর সম্পর্কে তাৎক্ষণিক তথ্যভিত্তিক কৃষি পরামর্শ নিন।',
    keywords: ['বাংলা AI কৃষি', 'ভয়েস কৃষি সহায়ক', 'Smart Krishi AI chat'],
  },
  {
    pageKey: 'about',
    routePath: '/about',
    labelBn: 'আমাদের সম্পর্কে (/about)',
    schemaType: 'AboutPage',
    metaTitle: 'আমাদের সম্পর্কে — স্মার্ট কৃষি AI (Smart Krishi AI)',
    metaDescription:
      'বাংলাদেশের কৃষকদের জন্য উন্মুক্ত, ডাটা-স্বচ্ছ ও বৈজ্ঞানিক কৃষি সিদ্ধান্ত প্ল্যাটফর্ম স্মার্ট কৃষি AI-এর লক্ষ্য ও তথ্যের উৎস।',
    keywords: ['স্মার্ট কৃষি AI সম্পর্কে', 'Tanvir Ahmed', 'Bangladesh AgriTech'],
  },
  {
    pageKey: 'faq',
    routePath: '/faq',
    labelBn: 'সাধারণ জিজ্ঞাসা (/faq)',
    schemaType: 'FAQPage',
    metaTitle: 'সাধারণ জিজ্ঞাসা (FAQ) — স্মার্ট কৃষি AI',
    metaDescription:
      'স্মার্ট কৃষি AI কীভাবে কাজ করে, আবহাওয়া ও বাজারদরের উৎস কী এবং কৃষকরা কীভাবে বিনামূল্যে ব্যবহার করবেন।',
    keywords: ['স্মার্ট কৃষি FAQ', 'কৃষি সাহায্য', 'Smart Krishi FAQ'],
  },
  {
    pageKey: 'contact',
    routePath: '/contact',
    labelBn: 'যোগাযোগ (/contact)',
    schemaType: 'ContactPage',
    metaTitle: 'যোগাযোগ ও সহায়তা — স্মার্ট কৃষি AI',
    metaDescription:
      'স্মার্ট কৃষি AI টিম ও কৃষি হেল্পলাইনের সাথে যোগাযোগের ঠিকানা, ইমেইল ও মতামত পাঠানোর মাধ্যম।',
    keywords: ['যোগাযোগ স্মার্ট কৃষি', 'কৃষি কল সেন্টার ১৬১২৩'],
  },
  {
    pageKey: 'privacy-policy',
    routePath: '/privacy-policy',
    labelBn: 'গোপনীয়তা নীতি (/privacy-policy)',
    schemaType: 'WebPage',
    metaTitle: 'গোপনীয়তা নীতি (Privacy Policy) — স্মার্ট কৃষি AI',
    metaDescription:
      'স্মার্ট কৃষি AI কীভাবে ব্যবহারকারীর অবস্থান, অ্যাকাউন্ট, খামারের তথ্য এবং আপলোডকৃত ফসলের ছবি নিরাপদে সংরক্ষণ ও ব্যবহার করে।',
    keywords: ['গোপনীয়তা নীতি', 'Smart Krishi Privacy Policy', 'ডেটা নিরাপত্তা'],
  },
];

@Injectable()
export class SeoService {
  private readonly logger = new Logger(SeoService.name);

  constructor(private readonly db: DatabaseService) {}

  buildDeterministicFallback(dto: GenerateSeoDto): Required<Pick<SeoPayload, 'metaTitle' | 'metaDescription' | 'keywords' | 'ogTitle' | 'ogDescription' | 'aiGenerated'>> {
    const bn = dto.nameBn?.trim() || dto.slugOrPath;
    const en = dto.nameEn?.trim() ? ` (${dto.nameEn.trim()})` : '';

    if (dto.entityType === 'category') {
      const metaTitle = `${bn}${en} — ফসলের তালিকা, চাষাবাদ গাইড ও বাজারদর`;
      const metaDescription =
        dto.descriptionBn?.trim() ||
        `বাংলাদেশের ${bn}${en} শ্রেণির সকল ফসলের চাষাবাদ নিয়ম, উন্নত জাত, সার ক্যালকুলেটর, রোগবালাই দমন ও ৩ বছরের বাজারদর জানুন।`;
      return {
        metaTitle: metaTitle.slice(0, 70),
        metaDescription: metaDescription.slice(0, 160),
        keywords: [bn, dto.nameEn || '', `${bn} চাষাবাদ`, `${bn} বাজারদর`, 'স্মার্ট কৃষি AI'].filter(Boolean),
        ogTitle: `${bn}${en} — স্মার্ট কৃষি AI`,
        ogDescription: metaDescription.slice(0, 160),
        aiGenerated: true,
      };
    }

    if (dto.entityType === 'crop') {
      const metaTitle = `${bn}${en} চাষাবাদ গাইড, সার হিসাব ও বাজারদর`;
      const metaDescription =
        dto.descriptionBn?.trim() ||
        `${bn}${en} চাষের সঠিক সময়, জমি তৈরি, BARC সার মাত্রা, রোগবালাই দমন (IPM), ৩ বছরের বাজারদর ও লাভ-ক্ষতির হিসাব।`;
      return {
        metaTitle: metaTitle.slice(0, 70),
        metaDescription: metaDescription.slice(0, 160),
        keywords: [bn, dto.nameEn || '', `${bn} চাষ পদ্ধতি`, `${bn} সার`, `${bn} বাজারদর`].filter(Boolean),
        ogTitle: `${bn}${en} — চাষাবাদ গাইড ও লাভের হিসাব`,
        ogDescription: metaDescription.slice(0, 160),
        aiGenerated: true,
      };
    }

    const metaTitle = `${bn} | স্মার্ট কৃষি AI`;
    const metaDescription =
      dto.descriptionBn?.trim() ||
      `স্মার্ট কৃষি AI-এর ${bn} পেজে যাচাইকৃত কৃষি তথ্য, আবহাওয়া ও বাজারদর বিশ্লেষণ দেখুন।`;
    return {
      metaTitle: metaTitle.slice(0, 70),
      metaDescription: metaDescription.slice(0, 160),
      keywords: [bn, 'স্মার্ট কৃষি AI', 'বাংলাদেশ কৃষি'],
      ogTitle: metaTitle.slice(0, 70),
      ogDescription: metaDescription.slice(0, 160),
      aiGenerated: true,
    };
  }

  async generateSeoWithAi(dto: GenerateSeoDto) {
    const fallback = this.buildDeterministicFallback(dto);
    const apiKey = (process.env.GEMINI_API_KEY || process.env.GOOGLE_GENERATIVE_AI_API_KEY || '').trim();
    if (!apiKey) {
      return { data: fallback, provider: 'SMART_TEMPLATE_FALLBACK' };
    }

    try {
      const ai = new GoogleGenAI({ apiKey });
      const model = (process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();
      const prompt = [
        'You are a senior Bengali Technical SEO specialist for Bangladesh agriculture platform "স্মার্ট কৃষি AI (Smart Krishi AI)".',
        `Generate high-CTR, accurate SEO metadata in natural Bangla (with English term in parentheses where helpful) for:`,
        `- Entity Type: ${dto.entityType}`,
        `- Slug/Path: ${dto.slugOrPath}`,
        `- Name (Bangla): ${dto.nameBn}`,
        `- Name (English): ${dto.nameEn || 'N/A'}`,
        `- Existing Description: ${dto.descriptionBn || 'N/A'}`,
        `- Extra Context: ${dto.extraContext || 'N/A'}`,
        'Return ONLY valid JSON with exact keys:',
        '{ "metaTitle": string (<= 65 chars), "metaDescription": string (120-158 chars), "keywords": string[] (5-7 items), "ogTitle": string (<= 65 chars), "ogDescription": string (<= 158 chars) }',
      ].join('\n');

      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
        },
      });

      const rawText = (response.text || '').trim();
      const parsed = JSON.parse(rawText);
      return {
        data: {
          metaTitle: String(parsed.metaTitle || fallback.metaTitle).slice(0, 75),
          metaDescription: String(parsed.metaDescription || fallback.metaDescription).slice(0, 165),
          keywords: Array.isArray(parsed.keywords) && parsed.keywords.length
            ? parsed.keywords.map((k: any) => String(k).trim()).filter(Boolean).slice(0, 10)
            : fallback.keywords,
          ogTitle: String(parsed.ogTitle || parsed.metaTitle || fallback.ogTitle).slice(0, 75),
          ogDescription: String(parsed.ogDescription || parsed.metaDescription || fallback.ogDescription).slice(0, 165),
          aiGenerated: true,
        },
        provider: 'GEMINI_AI',
      };
    } catch (err) {
      this.logger.warn(`AI SEO fallback used for ${dto.slugOrPath}: ${(err as Error).message}`);
      return { data: fallback, provider: 'SMART_TEMPLATE_FALLBACK' };
    }
  }

  async ensureEntitySeo(
    entityType: 'category' | 'crop',
    slug: string,
    nameBn: string,
    nameEn?: string,
    descriptionBn?: string,
    existingSeo?: SeoPayload,
  ): Promise<SeoPayload> {
    if (existingSeo?.metaTitle?.trim() && existingSeo?.metaDescription?.trim()) {
      return existingSeo;
    }
    const generated = await this.generateSeoWithAi({
      entityType,
      slugOrPath: slug,
      nameBn,
      nameEn,
      descriptionBn,
    });
    return {
      ...generated.data,
      ...existingSeo,
      metaTitle: existingSeo?.metaTitle?.trim() || generated.data.metaTitle,
      metaDescription: existingSeo?.metaDescription?.trim() || generated.data.metaDescription,
      keywords: existingSeo?.keywords?.length ? existingSeo.keywords : generated.data.keywords,
      ogTitle: existingSeo?.ogTitle?.trim() || generated.data.ogTitle,
      ogDescription: existingSeo?.ogDescription?.trim() || generated.data.ogDescription,
      aiGenerated: !existingSeo?.metaTitle?.trim(),
    };
  }

  async listAllPageSeo() {
    let saved: any[] = [];
    if (this.db.isConnected() && this.db.PageSeoModel) {
      saved = await this.db.PageSeoModel.find().lean();
    }
    const byKey = new Map<string, any>();
    saved.forEach((row) => byKey.set(row.routePath, row));

    const merged = DEFAULT_PAGE_SEO_LIST.map((def) => {
      const override = byKey.get(def.routePath);
      return override ? { ...def, ...override } : def;
    });

    // Include any custom pageKey routes created by admin beyond defaults
    saved.forEach((row) => {
      if (!DEFAULT_PAGE_SEO_LIST.some((d) => d.routePath === row.routePath)) {
        merged.push(row);
      }
    });

    return { data: merged };
  }

  async getPageSeoByPath(routePath: string) {
    const cleanPath = routePath.startsWith('/') ? routePath : `/${routePath}`;
    if (this.db.isConnected() && this.db.PageSeoModel) {
      const doc = await this.db.PageSeoModel.findOne({ routePath: cleanPath }).lean();
      if (doc) return { data: doc };
    }
    const def = DEFAULT_PAGE_SEO_LIST.find((d) => d.routePath === cleanPath);
    return { data: def || null };
  }

  async upsertPageSeo(dto: {
    pageKey?: string;
    routePath: string;
    labelBn?: string;
    metaTitle?: string;
    metaDescription?: string;
    keywords?: string[] | string;
    ogTitle?: string;
    ogDescription?: string;
    ogImageUrl?: string;
    canonicalUrl?: string;
    schemaType?: string;
    noIndex?: boolean;
    aiGenerated?: boolean;
  }) {
    const cleanPath = dto.routePath.startsWith('/') ? dto.routePath.trim() : `/${dto.routePath.trim()}`;
    const def = DEFAULT_PAGE_SEO_LIST.find((d) => d.routePath === cleanPath);
    const pageKey =
      dto.pageKey?.trim() ||
      def?.pageKey ||
      (cleanPath === '/' ? 'home' : cleanPath.replace(/^\//, '').replace(/\//g, '-'));

    const keywordsArr = Array.isArray(dto.keywords)
      ? dto.keywords
      : typeof dto.keywords === 'string'
        ? dto.keywords.split(',').map((k) => k.trim()).filter(Boolean)
        : def?.keywords || [];

    const payload = {
      pageKey,
      routePath: cleanPath,
      labelBn: dto.labelBn?.trim() || def?.labelBn || cleanPath,
      metaTitle: dto.metaTitle?.trim() || def?.metaTitle || '',
      metaDescription: dto.metaDescription?.trim() || def?.metaDescription || '',
      keywords: keywordsArr,
      ogTitle: dto.ogTitle?.trim() || '',
      ogDescription: dto.ogDescription?.trim() || '',
      ogImageUrl: dto.ogImageUrl?.trim() || '',
      canonicalUrl: dto.canonicalUrl?.trim() || '',
      schemaType: dto.schemaType?.trim() || def?.schemaType || 'WebPage',
      noIndex: Boolean(dto.noIndex),
      aiGenerated: Boolean(dto.aiGenerated),
    };

    if (this.db.isConnected() && this.db.PageSeoModel) {
      const updated = await this.db.PageSeoModel.findOneAndUpdate(
        { routePath: cleanPath },
        { $set: payload },
        { upsert: true, new: true },
      ).lean();
      return { data: updated };
    }
    return { data: payload };
  }
}
