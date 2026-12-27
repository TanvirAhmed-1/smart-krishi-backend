require('dotenv').config({ path: require('path').join(__dirname, '../.env') });
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

const CATALOG_PATH = path.join(__dirname, '../src/data/crops-catalog.json');

const CLOUD_BASE = 'https://res.cloudinary.com/tkxnkgcq/image/upload';
const lpUrl = (name) => `${CLOUD_BASE}/c_fill,f_auto,g_auto,h_500,q_auto,w_800/v1/smart-krishi-ai/land-prep/${name}`;
const disUrl = (name) => `${CLOUD_BASE}/c_fill,f_auto,g_auto,h_500,q_auto,w_800/v1/smart-krishi-ai/diseases/${name}`;
const stageUrl = (name) => `${CLOUD_BASE}/c_fill,f_auto,g_auto,h_500,q_auto,w_800/v1/smart-krishi-ai/stages/${name}`;

const LP_MAP = {
  'boro-rice': [lpUrl('land_prep_paddy'), stageUrl('boro-rice-stage-1-seedbed'), lpUrl('land_prep_flat_tilth')],
  'aman-rice': [lpUrl('land_prep_paddy'), stageUrl('boro-rice-stage-1-seedbed'), lpUrl('land_prep_flat_tilth')],
  potato: [lpUrl('land_prep_potato_ridges'), lpUrl('land_prep_raised_bed')],
  mustard: [lpUrl('land_prep_flat_tilth'), lpUrl('land_prep_raised_bed')],
  maize: [lpUrl('land_prep_flat_tilth'), lpUrl('land_prep_raised_bed')],
  wheat: [lpUrl('land_prep_wheat_field'), lpUrl('land_prep_flat_tilth')],
  onion: [lpUrl('land_prep_onion_field'), lpUrl('land_prep_raised_bed')],
  tomato: [lpUrl('land_prep_raised_bed'), lpUrl('land_prep_brinjal_field')],
  lentil: [lpUrl('land_prep_flat_tilth'), lpUrl('land_prep_raised_bed')],
  jute: [lpUrl('land_prep_jute_field'), lpUrl('land_prep_flat_tilth')],
  brinjal: [lpUrl('land_prep_brinjal_field'), lpUrl('land_prep_raised_bed')],
  chilli: [lpUrl('land_prep_raised_bed'), lpUrl('land_prep_brinjal_field')],
  banana: [lpUrl('land_prep_banana_pit'), lpUrl('land_prep_pit_trellis')],
  mango: [lpUrl('land_prep_mango_orchard'), lpUrl('land_prep_banana_pit')],
  peas: [lpUrl('land_prep_flat_tilth'), lpUrl('land_prep_raised_bed')],
  sesame: [lpUrl('land_prep_flat_tilth'), lpUrl('land_prep_raised_bed')],
  garlic: [lpUrl('land_prep_onion_field'), lpUrl('land_prep_raised_bed')],
  ginger: [lpUrl('land_prep_ginger_field'), lpUrl('land_prep_raised_bed')],
  turmeric: [lpUrl('land_prep_turmeric_field'), lpUrl('land_prep_raised_bed')],
  'sweet-potato': [lpUrl('land_prep_sweet_potato'), lpUrl('land_prep_potato_ridges')],
  cauliflower: [lpUrl('land_prep_cabbage_crop'), lpUrl('land_prep_raised_bed')],
  cabbage: [lpUrl('land_prep_cabbage_crop'), lpUrl('land_prep_raised_bed')],
  kohlrabi: [lpUrl('land_prep_cabbage_crop'), lpUrl('land_prep_raised_bed')],
  radish: [lpUrl('land_prep_carrot_seedlings'), lpUrl('land_prep_raised_bed')],
  carrot: [lpUrl('carrot-lp-1'), lpUrl('land_prep_carrot_seedlings'), lpUrl('land_prep_raised_bed')],
  turnip: [lpUrl('land_prep_carrot_seedlings'), lpUrl('land_prep_raised_bed')],
  pumpkin: [lpUrl('land_prep_pit_trellis'), lpUrl('land_prep_raised_bed')],
  'ash-gourd': [lpUrl('land_prep_pit_trellis'), lpUrl('land_prep_raised_bed')],
  'snake-gourd': [lpUrl('land_prep_pit_trellis'), lpUrl('land_prep_raised_bed')],
  'sponge-gourd': [lpUrl('land_prep_pit_trellis'), lpUrl('land_prep_raised_bed')],
  'bitter-gourd': [lpUrl('land_prep_pit_trellis'), lpUrl('land_prep_raised_bed')],
  uchhe: [lpUrl('land_prep_pit_trellis'), lpUrl('land_prep_raised_bed')],
  'teasle-gourd': [lpUrl('land_prep_pit_trellis'), lpUrl('land_prep_raised_bed')],
  cucumber: [lpUrl('land_prep_pit_trellis'), lpUrl('land_prep_raised_bed')],
  khira: [lpUrl('land_prep_pit_trellis'), lpUrl('land_prep_raised_bed')],
  okra: [lpUrl('land_prep_okra_field'), lpUrl('land_prep_raised_bed')],
  papaya: [lpUrl('papaya-lp-1'), lpUrl('papaya-lp-2'), lpUrl('land_prep_papaya_seedling')],
  plantain: [lpUrl('land_prep_banana_pit'), lpUrl('land_prep_pit_trellis')],
  drumstick: [lpUrl('land_prep_banana_pit'), lpUrl('land_prep_mango_orchard')],
  taro: [lpUrl('land_prep_taro_field'), lpUrl('land_prep_raised_bed')],
  'taro-stolon': [lpUrl('land_prep_taro_field'), lpUrl('land_prep_raised_bed')],
  'elephant-foot-yam': [lpUrl('land_prep_taro_field'), lpUrl('land_prep_banana_pit')],
  spinach: [lpUrl('land_prep_raised_bed'), lpUrl('land_prep_flat_tilth')],
  'red-amaranth': [lpUrl('land_prep_raised_bed'), lpUrl('land_prep_flat_tilth')],
  'malabar-spinach': [lpUrl('land_prep_pit_trellis'), lpUrl('land_prep_raised_bed')],
  'water-spinach': [lpUrl('land_prep_raised_bed'), lpUrl('land_prep_paddy')],
  'jute-leaf': [lpUrl('land_prep_jute_field'), lpUrl('land_prep_raised_bed')],
  'bottle-gourd-leaf': [lpUrl('land_prep_pit_trellis'), lpUrl('land_prep_raised_bed')],
  'stem-amaranth': [lpUrl('land_prep_raised_bed'), lpUrl('land_prep_flat_tilth')],
  'mustard-greens': [lpUrl('land_prep_flat_tilth'), lpUrl('land_prep_raised_bed')],
  'radish-greens': [lpUrl('land_prep_carrot_seedlings'), lpUrl('land_prep_raised_bed')],
};

function resolveDiseaseImages(slug, nameBn = '') {
  const n = nameBn.toLowerCase();
  if (slug === 'wheat' || n.includes('গম ব্লাস্ট')) {
    return [disUrl('wheat-d1-2'), disUrl('disease_rice_blast')];
  }
  if (n.includes('ব্লাস্ট') || n.includes('blast')) {
    return [disUrl('disease_rice_blast'), disUrl('disease_leaf_spot_mildew')];
  }
  if (n.includes('খোলপোড়া') || n.includes('sheath')) {
    return [disUrl('disease_rice_sheath_blight'), disUrl('disease_leaf_spot_mildew')];
  }
  if (n.includes('মড়ক') || n.includes('late blight') || n.includes('ব্লাইট') || n.includes('ঝলসানো')) {
    return [disUrl('potato-d1-1'), disUrl('disease_late_blight')];
  }
  if (n.includes('পার্পল ব্লচ') || n.includes('purple blotch')) {
    return [disUrl('onion-purple-blotch-v2'), disUrl('disease_onion_purple_blotch')];
  }
  if (n.includes('কোঁকড়ানো') || n.includes('leaf curl')) {
    return [disUrl('disease_tomato_leaf_curl'), disUrl('disease_mosaic_yellow_vein')];
  }
  if (n.includes('মোজাইক') || n.includes('mosaic') || n.includes('yvmv') || n.includes('ফাইলোডি')) {
    return [disUrl('disease_mosaic_yellow_vein'), disUrl('disease_tomato_leaf_curl')];
  }
  if (n.includes('রিং স্পট') || n.includes('ringspot')) {
    return [disUrl('disease_papaya_ringspot'), disUrl('disease_mosaic_yellow_vein')];
  }
  if (n.includes('পানামা') || n.includes('panama')) {
    return [disUrl('disease_banana_panama_wilt'), disUrl('disease_root_collar_wilt')];
  }
  if (n.includes('ছিদ্রকারী') || n.includes('bsfb')) {
    return [disUrl('disease_brinjal_borer'), disUrl('disease_caterpillar_borer')];
  }
  if (n.includes('মাছি পোকা') || n.includes('fruit fly') || n.includes('উইভিল') || n.includes('বিটল')) {
    return [disUrl('disease_cucurbit_fruit_fly'), disUrl('disease_brinjal_borer')];
  }
  if (n.includes('মাজরা') || n.includes('বিছা') || n.includes('আর্মিওয়ার্ম') || n.includes('লেদা') || n.includes('মথ')) {
    return [disUrl('disease_caterpillar_borer'), disUrl('disease_brinjal_borer')];
  }
  if (n.includes('জাব পোকা') || n.includes('aphid') || n.includes('সাদা মাছি') || n.includes('হপার')) {
    return [disUrl('disease_aphid_whitefly'), disUrl('disease_mosaic_yellow_vein')];
  }
  if (n.includes('গোড়া পচা') || n.includes('কন্দ পচা') || n.includes('কাণ্ড পচা') || n.includes('ড্যাম্পিং') || n.includes('wilt') || n.includes('rot')) {
    return [disUrl('disease_root_collar_wilt'), disUrl('disease_anthracnose_rot')];
  }
  if (n.includes('অ্যানথ্রাকনোজ') || n.includes('পচা')) {
    return [disUrl('disease_anthracnose_rot'), disUrl('disease_leaf_spot_mildew')];
  }
  return [disUrl('disease_leaf_spot_mildew'), disUrl('disease_late_blight')];
}

async function verifyUrls(urls) {
  const unique = Array.from(new Set(urls));
  const broken = [];
  for (const u of unique) {
    const res = await fetch(u, { method: 'HEAD', signal: AbortSignal.timeout(10000) }).catch(() => null);
    if (!res || !res.ok) broken.push({ url: u, status: res ? res.status : 'ERR' });
  }
  return { totalChecked: unique.length, broken };
}

async function main() {
  const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
  const allUrlsToVerify = [];

  for (const crop of catalog) {
    const lpList = LP_MAP[crop.slug] || [lpUrl('land_prep_raised_bed'), lpUrl('land_prep_flat_tilth')];
    const lpWithCrop = [...lpList, crop.imageUrl].filter(Boolean);
    crop.landPreparationImageUrl = lpWithCrop[0];
    crop.landPreparationImages = Array.from(new Set(lpWithCrop)).slice(0, 3);
    allUrlsToVerify.push(...crop.landPreparationImages);
    if (crop.imageUrl) allUrlsToVerify.push(crop.imageUrl);

    if (Array.isArray(crop.diseases)) {
      for (const dis of crop.diseases) {
        const dImgs = resolveDiseaseImages(crop.slug, dis.nameBn);
        dis.imageUrl = dImgs[0];
        dis.images = dImgs;
        allUrlsToVerify.push(...dImgs);
      }
    }

    if (Array.isArray(crop.growthStages)) {
      const len = crop.growthStages.length;
      crop.growthStages.forEach((st, idx) => {
        if (crop.slug === 'boro-rice') {
          if (idx === 0) st.imageUrl = stageUrl('boro-rice-stage-1-seedbed');
          else if (idx === len - 1) st.imageUrl = stageUrl('boro-rice-stage-3-harvest');
          else st.imageUrl = stageUrl('boro-rice-stage-2-tillering');
        } else if (idx === 0) {
          st.imageUrl = crop.landPreparationImageUrl;
        } else if (idx === len - 1) {
          st.imageUrl = crop.imageUrl;
        } else {
          st.imageUrl = crop.landPreparationImages[1] || crop.imageUrl;
        }
        if (st.imageUrl) allUrlsToVerify.push(st.imageUrl);
      });
    }
  }

  const check = await verifyUrls(allUrlsToVerify);
  console.log(`Verified ${check.totalChecked} unique Cloudinary URLs. Broken: ${check.broken.length}`);
  if (check.broken.length > 0) {
    console.error(check.broken);
    process.exit(1);
  }

  fs.writeFileSync(CATALOG_PATH, JSON.stringify(catalog, null, 2));
  console.log(`Updated ${CATALOG_PATH} (${catalog.length} crops, 100% Cloudinary HTTP 200).`);

  if (process.env.MONGODB_URI) {
    const conn = await mongoose
      .createConnection(process.env.MONGODB_URI, { dbName: 'smart_krishi_ai', serverSelectionTimeoutMS: 8000 })
      .asPromise();
    const CropModel = conn.model('Crop', new mongoose.Schema({}, { strict: false, collection: 'crops' }));
    const res = await CropModel.bulkWrite(
      catalog.map((c) => ({
        updateOne: {
          filter: { slug: c.slug },
          update: {
            $set: {
              imageUrl: c.imageUrl,
              landPreparationImageUrl: c.landPreparationImageUrl,
              landPreparationImages: c.landPreparationImages,
              diseases: c.diseases,
              growthStages: c.growthStages,
            },
          },
        },
      })),
    );
    console.log(`MongoDB synced: matched=${res.matchedCount}, modified=${res.modifiedCount}`);
    await conn.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
