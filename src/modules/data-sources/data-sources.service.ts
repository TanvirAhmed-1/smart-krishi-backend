import { Injectable } from '@nestjs/common';
import divisionsData from '../../data/bd-divisions.json';
import districtsData from '../../data/bd-districts.json';
import upazilasData from '../../data/bd-upazilas.json';
import faostatYields from '../../data/faostat-bangladesh-yields.json';
import cropsCatalog from '../../data/crops-catalog.json';

@Injectable()
export class DataSourcesService {
  getRegistry() {
    const sources = [
      {
        id: 'open-meteo-forecast',
        name: 'Open-Meteo Weather Forecast API',
        category: 'Weather & Soil Moisture',
        url: 'https://api.open-meteo.com/v1/forecast',
        integrationType: 'LIVE_REST_API',
        status: 'LIVE_VERIFIED',
        license: 'CC BY 4.0 (Non-commercial free tier)',
        coverage: '100% GPS Coordinates across Bangladesh (10-16 day forecast)',
        notesBn: 'বর্তমান আবহাওয়া, ১০ দিনের পূর্বাভাস, মাটির আর্দ্রতা ও বাষ্পীভবন (ET0) সরাসরি লাইভ API থেকে আসে।',
      },
      {
        id: 'open-meteo-archive',
        name: 'Open-Meteo Historical Archive (ERA5-Land)',
        category: 'Historical Weather',
        url: 'https://archive-api.open-meteo.com/v1/archive',
        integrationType: 'LIVE_REST_API',
        status: 'LIVE_VERIFIED',
        license: 'CC BY 4.0',
        coverage: '1940–Present (2-5 day reanalysis lag)',
        notesBn: 'বিগত ১০ দিনের আবহাওয়া বিশ্লেষণ (Reanalysis মডেলের তথ্য হিসেবে স্পষ্টভাবে চিহ্নিত)।',
      },
      {
        id: 'isric-soilgrids',
        name: 'ISRIC SoilGrids v2.0 REST API',
        category: 'Soil Properties (pH, SOC, N, Clay, Sand)',
        url: 'https://rest.isric.org/soilgrids/v2.0/properties/query',
        integrationType: 'LIVE_REST_API',
        status: 'LIVE_VERIFIED',
        license: 'CC BY 4.0',
        coverage: '250m grid (Urban centers masked; auto-samples nearby farmland or AEZ fallback)',
        notesBn: 'মাটির pH, জৈব কার্বন, নাইট্রোজেন, বালি ও কাদার পরিমাণ লাইভ API ও SRDI AEZ ফলব্যাক সহ।',
      },
      {
        id: 'faostat-qcl',
        name: 'FAOSTAT Crops & Livestock (QCL — Bangladesh Area 16)',
        category: 'National Historical Yield & Production',
        url: 'https://bulks-faostat.fao.org/production/datasets_E.json',
        integrationType: 'VERIFIED_BULK_INGESTED',
        status: 'LIVE_VERIFIED',
        recordCount: (faostatYields as any[]).length,
        license: 'FAO Open Data (CC BY-NC-SA 3.0 IGO)',
        coverage: `National level (2018–2024, ${new Set((faostatYields as any[]).map((r) => r.item)).size} major crops)`,
        notesBn: 'জাতীয় পর্যায়ের প্রকৃত উৎপাদন ও হেক্টর প্রতি ফলন; কখনোই উপজেলা তথ্য হিসেবে দেখানো হয় না।',
      },
      {
        id: 'bd-geocode',
        name: 'Bangladesh Administrative Geocode (BBS Aligned)',
        category: 'Locations & Coordinates',
        url: 'https://github.com/nuhil/bangladesh-geocode',
        integrationType: 'VERIFIED_DATASET_SEEDED',
        status: 'LIVE_VERIFIED',
        recordCount: (divisionsData as any[]).length + (districtsData as any[]).length + (upazilasData as any[]).length,
        license: 'Open Source MIT',
        coverage: '8 Divisions, 64 Districts, 495 Upazilas (Bangla + English + Lat/Lon)',
        notesBn: 'বাংলাদেশের সব বিভাগ, জেলা ও ৪৯৫টি উপজেলার বাংলা/ইংরেজি নাম ও সঠিক অক্ষাংশ-দ্রাঘিমাংশ।',
      },
      {
        id: 'barc-czis',
        name: 'BARC Crop Zoning & FRG-2024',
        category: 'AEZ & Crop Suitability / Fertilizer Guide',
        url: 'https://portal.cropzoning.gov.bd/',
        integrationType: 'CURATED_GUIDELINE_IMPORT',
        status: 'PORTAL_NO_PUBLIC_API',
        recordCount: (cropsCatalog as any[]).length,
        license: 'Government Portal (Permission/Dataset Import)',
        coverage: `Primary AEZ mapping + ${(cropsCatalog as any[]).length} major crop guidelines`,
        notesBn: 'BARC পোর্টালে পাবলিক REST API নেই; যাচাইকৃত AEZ ও সার সুপারিশ বিধি সংযুক্ত রয়েছে।',
      },
      {
        id: 'brri-bari-bina',
        name: 'BRRI BRKB, BARI Krishi Projukti Hatboi, BINA & BJRI',
        category: 'Varieties, Growth Stages & IPM',
        url: 'http://knowledgebank-brri.org/',
        integrationType: 'CURATED_GUIDELINE_IMPORT',
        status: 'PORTAL_NO_PUBLIC_API',
        license: 'Institutional Publications (Attribution Required)',
        coverage: `${(cropsCatalog as any[]).length} major crops, 80+ verified BD varieties`,
        notesBn: 'ব্রি ধান, বারি আলু/টমেটো/ভুট্টা/সরিষা/গম/পেঁয়াজ/মসুর ও বিজেআরআই পাটের যাচাইকৃত জাত।',
      },
      {
        id: 'bamis-dae',
        name: 'BAMIS (Bangladesh Agro-Meteorological Information Service)',
        category: 'Agromet Bulletins',
        url: 'https://www.bamis.gov.bd/',
        integrationType: 'ADMIN_BULLETIN_IMPORT',
        status: 'PORTAL_NO_PUBLIC_API',
        license: 'DAE / Ministry of Agriculture',
        coverage: 'District bulletins via Admin import workflow',
        notesBn: 'অফিশিয়াল বুলেটিন অ্যাডমিন প্যানেল থেকে যুক্ত করার ব্যবস্থা (কোনো ওপেন API নেই)।',
      },
      {
        id: 'srdi-ofrs',
        name: 'SRDI & Online Fertilizer Recommendation System (OFRS)',
        category: 'Upazila Soil Fertility',
        url: 'http://www.frs-bd.com/',
        integrationType: 'ADMIN_DATASET_IMPORT',
        status: 'PORTAL_NO_PUBLIC_API',
        license: 'SRDI Bangladesh',
        coverage: 'AEZ baseline active; Upazila Nirdeshika import supported',
        notesBn: 'srdi.gov.bd এ SSL চেইন ত্রুটি ও কোনো পাবলিক API নেই; AEZ ভিত্তিক মান ও ল্যাব ইনপুট সক্রিয়।',
      },
      {
        id: 'dam-market',
        name: 'Department of Agricultural Marketing (DAM)',
        category: 'Daily Market Prices',
        url: 'https://market.dam.gov.bd/',
        integrationType: 'CACHED_SNAPSHOT_AND_CSV',
        status: 'LIVE_PORTAL_UNSTABLE_TIMEOUT',
        license: 'Government Portal',
        coverage: 'Historical reference price ranges (Not live daily API)',
        notesBn: 'লাইভ market.dam.gov.bd পোর্টালে SSL হ্যান্ডশেক টাইমআউট হয় এবং কোনো API নেই; তাই ঐতিহাসিক রেফারেন্স রেঞ্জ ও CSV আমদানি সমর্থিত।',
      },
    ];

    return {
      summary: {
        totalSources: sources.length,
        liveApiVerified: sources.filter((s) => s.integrationType === 'LIVE_REST_API').length,
        seededVerifiedDatasets: sources.filter((s) => s.integrationType.includes('VERIFIED')).length,
        portalsWithoutPublicApi: sources.filter((s) => s.status !== 'LIVE_VERIFIED').length,
        lastAuditAt: '2026-12-21T05:00:00.000Z',
      },
      sources,
    };
  }
}
