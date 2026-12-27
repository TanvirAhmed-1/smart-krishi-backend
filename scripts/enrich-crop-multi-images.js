require('dotenv').config({ path: require('path').join(__dirname, '../.env') });
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const { v2: cloudinary } = require('cloudinary');

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const CATALOG_PATH = path.join(__dirname, '../src/data/crops-catalog.json');
const searchCache = new Map();

function cleanEnglishCropName(nameEn = '') {
  return nameEn
    .replace(/\([^)]*\)/g, '')
    .split('/')[0]
    .trim();
}

function extractDiseaseEnglish(nameBn = '') {
  const m = nameBn.match(/\(([^)]+)\)/);
  return m ? m[1].trim() : nameBn.trim();
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function searchWikimediaImages(query, limit = 3) {
  const cacheKey = `${query}::${limit}`;
  if (searchCache.has(cacheKey)) return searchCache.get(cacheKey);

  const url =
    'https://commons.wikimedia.org/w/api.php?' +
    new URLSearchParams({
      action: 'query',
      generator: 'search',
      gsrnamespace: '6',
      gsrsearch: query,
      gsrlimit: String(Math.max(10, limit * 4)),
      prop: 'imageinfo',
      iiprop: 'url|mime|size',
      format: 'json',
      origin: '*',
    }).toString();

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await sleep(220);
      const res = await fetch(url, {
        headers: { 'User-Agent': 'SmartKrishiAI/2.0 (https://smartkrishi.bd; tanvirahmed1078@gmail.com)' },
        signal: AbortSignal.timeout(10000),
      });
      if (res.status === 429) {
        await sleep(1500);
        continue;
      }
      if (!res.ok) return [];
      const data = await res.json();
      const pages = Object.values(data?.query?.pages || {});
      const urls = [];
      for (const p of pages) {
        const info = p?.imageinfo?.[0];
        if (!info?.url) continue;
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(info.mime)) continue;
        if ((info.width || 0) < 400 || (info.height || 0) < 250) continue;
        const cleanUrl = info.url.split('?')[0];
        const lower = cleanUrl.toLowerCase();
        if (
          lower.includes('logo') ||
          lower.includes('icon') ||
          lower.includes('map') ||
          lower.includes('diagram') ||
          lower.includes('museum') ||
          lower.includes('painting')
        ) {
          continue;
        }
        urls.push(cleanUrl);
        if (urls.length >= limit) break;
      }
      if (urls.length > 0) searchCache.set(cacheKey, urls);
      return urls;
    } catch {
      return [];
    }
  }
  return [];
}

async function uploadToCloudinary(sourceUrl, publicId, folder) {
  try {
    const res = await cloudinary.uploader.upload(sourceUrl, {
      folder,
      public_id: publicId,
      overwrite: false,
      resource_type: 'image',
    });
    return cloudinary.url(res.public_id, {
      crop: 'fill',
      gravity: 'auto',
      width: 800,
      height: 500,
      fetch_format: 'auto',
      quality: 'auto',
    });
  } catch {
    return sourceUrl;
  }
}

async function findDistinctUrls(queries, targetCount) {
  const picked = [];
  for (const q of queries) {
    if (picked.length >= targetCount) break;
    const found = await searchWikimediaImages(q, targetCount + 2);
    for (const u of found) {
      if (!picked.includes(u)) picked.push(u);
      if (picked.length >= targetCount) break;
    }
  }
  return picked.slice(0, targetCount);
}

async function run() {
  const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
  const hasCloud = Boolean(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET);
  console.log(`Enriching ${catalog.length} crops (Cloudinary: ${hasCloud ? 'ON' : 'OFF'})...`);

  for (let i = 0; i < catalog.length; i++) {
    const crop = catalog[i];
    const en = cleanEnglishCropName(crop.nameEn);
    const sci = crop.scientificName || '';
    if ((crop.landPreparationImages || []).length < 3) {
      const lpQueries = [
        `${en} field`,
        `${en} cultivation`,
        `${en} seedlings`,
        `${sci} field`,
        `vegetable farm raised bed soil`,
      ];
      const rawLp = await findDistinctUrls(lpQueries, 3);
      const uploadedLp = [];
      for (let k = 0; k < rawLp.length; k++) {
        const finalUrl = hasCloud
          ? await uploadToCloudinary(rawLp[k], `${crop.slug}-lp-${k + 1}`, 'smart-krishi-ai/land-prep')
          : rawLp[k];
        uploadedLp.push(finalUrl);
      }
      if (uploadedLp.length > 0) {
        crop.landPreparationImages = uploadedLp;
        crop.landPreparationImageUrl = uploadedLp[0];
      } else if (crop.landPreparationImageUrl) {
        crop.landPreparationImages = [crop.landPreparationImageUrl];
      }
    }

    if (Array.isArray(crop.diseases)) {
      for (let dIdx = 0; dIdx < crop.diseases.length; dIdx++) {
        const dis = crop.diseases[dIdx];
        if ((dis.images || []).length >= 2) continue;
        const disEn = extractDiseaseEnglish(dis.nameBn);
        const disQueries = [
          `${en} ${disEn}`,
          `${disEn}`,
          `${en} leaf disease`,
          `plant leaf blight disease`,
        ];
        const rawDis = await findDistinctUrls(disQueries, 2);
        const uploadedDis = [];
        for (let k = 0; k < rawDis.length; k++) {
          const finalUrl = hasCloud
            ? await uploadToCloudinary(rawDis[k], `${crop.slug}-d${dIdx + 1}-${k + 1}`, 'smart-krishi-ai/diseases')
            : rawDis[k];
          uploadedDis.push(finalUrl);
        }
        if (uploadedDis.length > 0) {
          dis.images = uploadedDis;
          dis.imageUrl = uploadedDis[0];
        } else if (dis.imageUrl) {
          dis.images = [dis.imageUrl];
        }
      }
    }
    if ((i + 1) % 10 === 0 || i + 1 === catalog.length) {
      console.log(`Processed ${i + 1}/${catalog.length} crops`);
    }
  }

  fs.writeFileSync(CATALOG_PATH, JSON.stringify(catalog, null, 2));
  console.log('Updated crops-catalog.json');

  if (process.env.MONGODB_URI) {
    const conn = await mongoose.createConnection(process.env.MONGODB_URI, { dbName: 'smart_krishi_ai' }).asPromise();
    const CropModel = conn.model('Crop', new mongoose.Schema({}, { strict: false, collection: 'crops' }));
    const ops = catalog.map((c) => ({
      updateOne: {
        filter: { slug: c.slug },
        update: {
          $set: {
            landPreparationImages: c.landPreparationImages || [],
            landPreparationImageUrl: c.landPreparationImageUrl,
            diseases: c.diseases || [],
          },
        },
      },
    }));
    const res = await CropModel.bulkWrite(ops);
    console.log(`MongoDB updated: matched=${res.matchedCount}, modified=${res.modifiedCount}`);
    await conn.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
