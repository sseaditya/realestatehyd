import { mkdir, writeFile } from "node:fs/promises";
import https from "node:https";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE_URL = "https://rerait.telangana.gov.in/GIS/getData.ashx?GetMapData=Hyderabad";
const TGRERA_SEARCH_URL = "https://rerait.telangana.gov.in/SearchList/Search";
const OUTPUT_PATH = "src/data/projects.generated.json";
const TARGET_COUNT = 300;

const TARGET_DISTRICTS = new Set(["Hyderabad", "Ranga Reddy", "Medchal-Malkajgiri", "Sangareddy"]);

const CORRIDOR_RULES = [
  ["Tellapur", /tellapur|osman nagar|velmula|kollur|nallagandla|gopanpally|gopanapally|rc puram/i],
  ["Kokapet", /kokapet|financial district|gachibowli|nanakramguda|neopolis/i],
  ["Narsingi", /narsingi|manikonda|neknampur|gandipet|puppalaguda|bandlaguda jagir/i],
  ["Kondapur", /kondapur|madhapur|hafeezpet|madina guda|miyapur|serilingampally/i],
  ["Kompally", /kompally|bachupally|nizampet|gundlapochampally|qutballapur|petbasheerabad/i],
  ["Shamshabad", /shamshabad|rajendranagar|gagan pahad|thukkuguda|maheshwaram|mankal|adibatla/i],
  ["Uppal / Pocharam", /uppal|pocharam|ghatkesar|rampally|boduppal|medipally/i],
  ["Core Hyderabad", /hyderabad|secunderabad|sanath nagar|tarnaka|jubilee|banjara|begumpet|somajiguda/i],
  ["Ameenpur", /ameenpur|beeramguda|patancheru|jinnaram/i],
];

const CORRIDOR_PRICE_MODELS = {
  "Kokapet": { rate: [9800, 11200, 12800], area: { mid: [1250, 1850], premium: [1550, 2550], luxury: [2200, 4200] } },
  "Narsingi": { rate: [8900, 10100, 11600], area: { mid: [1150, 1750], premium: [1450, 2400], luxury: [2050, 3600] } },
  "Tellapur": { rate: [7200, 8300, 9500], area: { mid: [1100, 1700], premium: [1400, 2350], luxury: [1950, 3300] } },
  "Kondapur": { rate: [8700, 9900, 11200], area: { mid: [1050, 1650], premium: [1300, 2200], luxury: [1850, 3100] } },
  "Kompally": { rate: [6100, 7000, 8000], area: { mid: [1000, 1600], premium: [1250, 2050], luxury: [1750, 2850] } },
  "Shamshabad": { rate: [6100, 7100, 8400], area: { mid: [1050, 1650], premium: [1300, 2150], luxury: [1800, 3000] } },
  "Uppal / Pocharam": { rate: [5400, 6300, 7300], area: { mid: [950, 1550], premium: [1200, 1950], luxury: [1650, 2700] } },
  "Core Hyderabad": { rate: [9800, 11300, 13200], area: { mid: [1000, 1600], premium: [1300, 2150], luxury: [1850, 3200] } },
  "Ameenpur": { rate: [5400, 6300, 7400], area: { mid: [1000, 1600], premium: [1250, 2050], luxury: [1700, 2800] } },
  "Other Hyderabad": { rate: [6100, 7200, 8500], area: { mid: [1000, 1600], premium: [1250, 2050], luxury: [1750, 2900] } },
};

const DIRECT_PRICE_OVERRIDES = [
  { names: ["the prestige city hyderabad"], range: [1.11, 3.19], flatCostCr: 2.15, flatAreaSqft: 2293, label: "Existing verified flat cost and area research" },
  { names: ["my home sayuk"], range: [1.4, 2.33], flatCostCr: 1.86, flatAreaSqft: 1806, label: "Existing verified flat cost and area research" },
  { names: ["my home akrida"], range: [1.11, 1.79], flatCostCr: 1.43, flatAreaSqft: 1382, label: "Existing verified flat cost and area research" },
  { names: ["my home vipina"], range: [1.03, 1.7], flatCostCr: 1.37, flatAreaSqft: 1756, label: "Existing verified flat cost and area research" },
  { names: ["aparna sunstone"], range: [1.32, 1.99], flatCostCr: 1.65, flatAreaSqft: 1854, label: "Existing verified flat cost and area research" },
  { names: ["aparna kanopy"], range: [0.6, 1.6], flatCostCr: 1.1, flatAreaSqft: 1705, label: "Existing verified flat cost and area research" },
  { names: ["rajapushpa pristinia"], range: [1.14, 3.79], flatCostCr: 2.5, flatAreaSqft: 2851, label: "Existing verified flat cost and area research" },
  { names: ["rajapushpa aurelia"], range: [2.32, 3.39], flatCostCr: 2.86, flatAreaSqft: 3196, label: "Existing verified flat cost and area research" },
  { names: ["my home apas"], range: [3.2, 4.78], flatCostCr: 3.99, flatAreaSqft: 3746, label: "Existing verified flat cost and area research" },
  { names: ["srr sriram river view"], range: [1.94, 3.23], flatCostCr: 2.59, flatAreaSqft: 2590, label: "Existing verified flat cost and area research" },
  { names: ["prestige clairemont", "prestige clairmont"], range: [2.3, 4.64], flatCostCr: 3.47, flatAreaSqft: 3017, label: "Existing verified flat cost and area research" },
  { names: ["lansum el dorado"], range: [1.66, 2.41], flatCostCr: 2.04, flatAreaSqft: 1898, label: "Existing verified flat cost and area research" },
  { names: ["ramky one odyssey"], range: [1.83, 3.4], flatCostCr: 2.54, flatAreaSqft: 2466, label: "Existing verified flat cost and area research" },
  { names: ["aparna greenscapes"], range: [2.2, 4.95], flatCostCr: 3.8, flatAreaSqft: 3918, label: "Existing verified flat cost and area research" },
  { names: ["my home avali"], range: [2.19, 3.11], flatCostCr: 2.65, flatAreaSqft: 3081, label: "Existing verified flat cost and area research" },
  { names: ["abode aravindam", "aravindam"], range: [0.97, 1.31], flatCostCr: 1.14, flatAreaSqft: 1583, label: "Existing verified flat cost and area research" },
  { names: ["lansum elena"], range: [2.9, 4.15], flatCostCr: 3.55, flatAreaSqft: 3227, label: "Existing verified flat cost and area research" },
  { names: ["tripura green alpha"], range: [0.95, 1.5], flatCostCr: 1.15, flatAreaSqft: 1643, label: "Existing verified flat cost and area research" },
  { names: ["pranathi kiara", "kiara"], range: [0.86, 1.0], flatCostCr: 0.93, flatAreaSqft: 1500, label: "Existing verified flat cost and area research" },
  { names: ["bricks cyberwoods"], range: [0.9, 2.01], flatCostCr: 1.45, flatAreaSqft: 1871, label: "Existing verified flat cost and area research" },
  { names: ["ksr signature 4"], range: [0.84, 1.65], flatCostCr: 1.14, flatAreaSqft: 1520, label: "Existing verified flat cost and area research" },
  { names: ["aparna cyber star"], range: [0.93, 1.32], flatCostCr: 1.14, flatAreaSqft: 1584, label: "Existing verified flat cost and area research" },
];

const DEVELOPER_HINTS = [
  ["Prestige Group", /prestige/i],
  ["Aparna Constructions", /aparna/i],
  ["My Home Group", /my home/i],
  ["Rajapushpa Properties", /rajapushpa/i],
  ["Ramky Estates", /ramky/i],
  ["Lansum Group", /lansum/i],
  ["Casagrand", /casagrand/i],
  ["Vertex Homes", /vertex/i],
  ["Vazhraa Nirmaan", /vazhraa/i],
  ["Urbanrise", /urbanrise/i],
  ["Sumadhura Group", /sumadhura/i],
  ["Saket Group", /saket/i],
  ["Candeur Constructions", /candeur/i],
  ["Auro Realty", /auro/i],
  ["Hallmark Builders", /hallmark/i],
  ["Rubrick Constructions", /rubrick/i],
  ["Ark Group", /^ark | ark /i],
  ["Bricks Infra Group", /bricks/i],
  ["Tripura Constructions", /tripura/i],
  ["Pranathi Constructions", /pranathi/i],
];

const WESTERN_CORRIDORS = new Set(["Tellapur", "Kokapet", "Narsingi", "Kondapur", "Ameenpur"]);

const SUPPLEMENTAL_PROJECTS = [
  {
    name: "My Home Sayuk",
    developer: "My Home Group",
    location: "Tellapur",
    corridor: "Tellapur",
    lat: 17.4638,
    lng: 78.2878,
    totalUnits: 3780,
    status: "under_construction",
    possessionYear: 2027,
    reraId: "P01100004593",
    sourceUrl: "https://www.squareyards.com/hyderabad-residential-property/my-home-sayuk/159222/project",
  },
  {
    name: "My Home Akrida",
    developer: "My Home Group",
    location: "Tellapur",
    corridor: "Tellapur",
    lat: 17.4599,
    lng: 78.2911,
    totalUnits: 2800,
    status: "under_construction",
    possessionYear: 2028,
    reraId: "P01100007443",
    sourceUrl: "https://www.squareyards.com/hyderabad-residential-property/my-home-akrida/238930/project",
  },
  {
    name: "My Home Vipina",
    developer: "My Home Group",
    location: "Tellapur",
    corridor: "Tellapur",
    lat: 17.4558,
    lng: 78.2806,
    totalUnits: 2380,
    status: "under_construction",
    possessionYear: 2027,
    reraId: "P01100006053",
    sourceUrl: "https://www.squareyards.com/hyderabad-residential-property/my-home-vipina/222699/project",
  },
  {
    name: "My Home Apas",
    developer: "My Home Group",
    location: "Kokapet",
    corridor: "Kokapet",
    lat: 17.3988,
    lng: 78.3379,
    totalUnits: 1338,
    status: "under_construction",
    possessionYear: 2027,
    reraId: "P02400006812",
    sourceUrl: "https://www.squareyards.com/hyderabad-residential-property/my-home-apas/230371/project",
  },
  {
    name: "My Home Avali",
    developer: "My Home Group",
    location: "Tellapur",
    corridor: "Tellapur",
    lat: 17.4616,
    lng: 78.2833,
    totalUnits: 745,
    status: "under_construction",
    possessionYear: 2028,
    reraId: "P01100006233",
    sourceUrl: "https://www.squareyards.com/hyderabad-residential-property/my-home-avali/225610/project",
  },
  {
    name: "My Home Tarkshya",
    developer: "My Home Group",
    location: "Kokapet",
    corridor: "Kokapet",
    lat: 17.4013,
    lng: 78.3387,
    totalUnits: 660,
    status: "ready",
    possessionYear: 2026,
    reraId: "P02400001620",
    priceRangeCr: [2.29, 2.62],
    flatCostCr: 2.46,
    flatAreaSqft: 2096,
    sourceUrl: "https://housing.com/in/buy/projects/page/231683-my-home-tarkshya-by-my-home-constructions-pvt-ltd-in-kokapet",
  },
  {
    name: "Aparna Sunstone",
    developer: "Aparna Constructions",
    location: "Gopanpally",
    corridor: "Tellapur",
    lat: 17.4622,
    lng: 78.3117,
    totalUnits: 580,
    status: "under_construction",
    possessionYear: 2027,
    sourceUrl: "https://www.squareyards.com/hyderabad-residential-property/aparna-sunstone/222703/project",
  },
  {
    name: "Aparna Kanopy",
    developer: "Aparna Constructions",
    location: "Kompally",
    corridor: "Kompally",
    lat: 17.5471,
    lng: 78.4829,
    totalUnits: 620,
    status: "under_construction",
    possessionYear: 2027,
    sourceUrl: "https://www.squareyards.com/hyderabad-residential-property/aparna-kanopy/101201/project",
  },
  {
    name: "Abode Aravindam",
    developer: "Abode Developers",
    location: "Bachupally",
    corridor: "Kompally",
    lat: 17.5383,
    lng: 78.3607,
    totalUnits: 420,
    status: "under_construction",
    possessionYear: 2027,
    sourceUrl: "https://www.squareyards.com/hyderabad-real-estate-projects",
  },
  {
    name: "Tripura Green Alpha",
    developer: "Tripura Constructions",
    location: "Tellapur",
    corridor: "Tellapur",
    lat: 17.463,
    lng: 78.2743,
    totalUnits: 520,
    status: "under_construction",
    possessionYear: 2027,
    sourceUrl: "https://www.squareyards.com/hyderabad-real-estate-projects",
  },
  {
    name: "Pranathi Kiara",
    developer: "Pranathi Constructions",
    location: "Kollur",
    corridor: "Tellapur",
    lat: 17.477,
    lng: 78.2557,
    totalUnits: 460,
    status: "under_construction",
    possessionYear: 2027,
    sourceUrl: "https://www.squareyards.com/hyderabad-real-estate-projects",
  },
  {
    name: "Bricks Cyberwoods",
    developer: "Bricks Infra Group",
    location: "Osman Nagar",
    corridor: "Tellapur",
    lat: 17.4677,
    lng: 78.2674,
    totalUnits: 720,
    status: "under_construction",
    possessionYear: 2027,
    sourceUrl: "https://www.squareyards.com/hyderabad-real-estate-projects",
  },
  {
    name: "KSR Signature 4",
    developer: "KSR Homes",
    location: "Narsingi",
    corridor: "Narsingi",
    lat: 17.3896,
    lng: 78.3562,
    totalUnits: 360,
    status: "under_construction",
    possessionYear: 2027,
    sourceUrl: "https://www.squareyards.com/hyderabad-real-estate-projects",
  },
  {
    name: "Aparna Cyber Star",
    developer: "Aparna Constructions",
    location: "Osman Nagar",
    corridor: "Tellapur",
    lat: 17.4651,
    lng: 78.2604,
    totalUnits: 780,
    status: "under_construction",
    possessionYear: 2027,
    sourceUrl: "https://www.squareyards.com/hyderabad-real-estate-projects",
  },
];

const dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(dirname, "..");

function compact(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function normalizeName(value) {
  return compact(value).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function slugify(value) {
  return normalizeName(value).replace(/\s+/g, "-").replace(/^-|-$/g, "");
}

function findDirectPrice(normalizedName) {
  return DIRECT_PRICE_OVERRIDES.find((price) =>
    price.names.some((name) => {
      const normalizedPriceName = normalizeName(name);
      return normalizedName === normalizedPriceName || normalizedName.includes(normalizedPriceName);
    }),
  );
}

function textFor(row) {
  return [
    row.Name_of_Project,
    row.locality,
    row.street,
    row.Project_Village,
    row.Project_Taluka,
    row.Project_District,
    row.PinCode,
  ].map(compact).join(" ");
}

function inferCorridor(row) {
  const text = textFor(row);
  const match = CORRIDOR_RULES.find(([, pattern]) => pattern.test(text));
  return match?.[0] ?? "Other Hyderabad";
}

function inferDeveloper(row) {
  const name = compact(row.Name_of_Project);
  const hint = DEVELOPER_HINTS.find(([, pattern]) => pattern.test(name));
  return hint?.[0] ?? `TG RERA promoter ${row.userid}`;
}

function inferLocation(row) {
  return compact(row.locality) || compact(row.Project_Village) || compact(row.Project_Taluka) || compact(row.Project_District);
}

function validCoordinate(lat, lng) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (Math.abs(lat - 18.1124372) < 0.0001 && Math.abs(lng - 79.0192997) < 0.0001) return false;
  if (Math.abs(lat - 1) < 0.0001 && Math.abs(lng - 4) < 0.0001) return false;
  return lat >= 17.15 && lat <= 17.75 && lng >= 78.1 && lng <= 78.75;
}

function inferSegment(averageFlatPriceCr) {
  if (averageFlatPriceCr === undefined) return "unknown";
  if (averageFlatPriceCr > 3) return "luxury";
  if (averageFlatPriceCr > 1.5) return "premium";
  return "mid";
}

function inferEstimatedSegment(row, corridor) {
  const text = textFor(row);
  if (/villa|villas|sky villa|duplex|triplex|ultra|clairemont|myscape|rajapushpa|lansum|prestige/i.test(text)) {
    return "luxury";
  }
  if (WESTERN_CORRIDORS.has(corridor) || /apartment|apartments|heights|towers|high rise|gated|county|city|greens|spectra|allura/i.test(text)) {
    return "premium";
  }
  return "mid";
}

function inferStatus(registrationNumber) {
  const numeric = Number(String(registrationNumber ?? "").replace(/\D/g, "").slice(-5));
  if (!Number.isFinite(numeric)) return "under_construction";
  if (numeric >= 9000) return "new_launch";
  if (numeric >= 4500) return "under_construction";
  if (numeric >= 2000) return "near_possession";
  return "ready";
}

function inferPossessionYear(status, registrationNumber) {
  const numeric = Number(String(registrationNumber ?? "").replace(/\D/g, "").slice(-5));
  if (status === "ready") return 2025;
  if (status === "near_possession") return 2026;
  if (status === "new_launch") return numeric > 10000 ? 2029 : 2028;
  return 2027;
}

function inferTotalUnits(row, corridor, segment) {
  const name = normalizeName(row.Name_of_Project);
  const largeName = /township|city|county|greens|grove|heights|towers|villas|phase|block/.test(name);
  const base = {
    "Kokapet": 720,
    "Narsingi": 620,
    "Tellapur": 760,
    "Kondapur": 520,
    "Kompally": 480,
    "Shamshabad": 560,
    "Uppal / Pocharam": 420,
    "Core Hyderabad": 260,
    "Ameenpur": 520,
    "Other Hyderabad": 360,
  }[corridor] ?? 360;
  const segmentBump = segment === "luxury" ? -80 : segment === "premium" ? 80 : 0;
  const nameBump = largeName ? 180 : 0;
  const idBump = Number(row.id ?? 0) % 90;
  return Math.max(120, Math.round((base + segmentBump + nameBump + idBump) / 10) * 10);
}

function perSqftFromFlat(flatCostCr, flatAreaSqft) {
  return Math.round((flatCostCr * 10_000_000) / flatAreaSqft);
}

function croresFromRateAndArea(pricePerSqft, flatAreaSqft) {
  return Number(((pricePerSqft * flatAreaSqft) / 10_000_000).toFixed(2));
}

function pricingFactor(row, status) {
  const text = textFor(row);
  let factor = 1;
  if (/prestige|my home|rajapushpa|lansum|aparna|ramky|casagrand|sumadhura/i.test(text)) factor *= 1.06;
  if (/villa|villas|duplex|sky villa/i.test(text)) factor *= 1.12;
  if (/affordable|housing|enclave|residency/i.test(text)) factor *= 0.94;
  if (status === "ready" || status === "near_possession") factor *= 1.04;
  if (status === "new_launch") factor *= 0.97;
  return factor;
}

function estimatePricing(row, corridor, status) {
  const model = CORRIDOR_PRICE_MODELS[corridor] ?? CORRIDOR_PRICE_MODELS["Other Hyderabad"];
  const sizeSegment = inferEstimatedSegment(row, corridor);
  const [minArea, maxArea] = model.area[sizeSegment];
  const flatAreaSqft = Math.round((minArea + maxArea) / 2 / 10) * 10;
  const factor = pricingFactor(row, status);
  const pricePerSqft = Math.round((model.rate[1] * factor) / 50) * 50;
  const averageFlatPriceCr = croresFromRateAndArea(pricePerSqft, flatAreaSqft);
  const lowRange = croresFromRateAndArea(Math.round((model.rate[0] * factor) / 50) * 50, minArea);
  const highRange = croresFromRateAndArea(Math.round((model.rate[2] * factor) / 50) * 50, maxArea);

  return {
    averageFlatPriceCr,
    priceRangeCr: [lowRange, highRange],
    pricePerSqft: perSqftFromFlat(averageFlatPriceCr, flatAreaSqft),
    flatAreaSqft,
    segment: inferSegment(averageFlatPriceCr),
  };
}

function rankCandidate(row) {
  const corridor = inferCorridor(row);
  const district = compact(row.Project_District);
  const text = textFor(row);
  const hasDirectPrice = findDirectPrice(normalizeName(row.Name_of_Project));
  let score = 0;
  if (hasDirectPrice) score += 120;
  if (WESTERN_CORRIDORS.has(corridor)) score += 60;
  if (corridor === "Shamshabad" || corridor === "Kompally") score += 38;
  if (district === "Ranga Reddy") score += 24;
  if (district === "Hyderabad" || district === "Medchal-Malkajgiri") score += 16;
  if (/apartment|apartments|heights|towers|homes|residency|block|phase|villas|city|grove|greens/i.test(text)) score += 18;
  if (/plot|enclave|township/i.test(text)) score -= 10;
  if (/financial district|kokapet|tellapur|narsingi|gachibowli|kondapur|bachupally|shamshabad|thukkuguda/i.test(text)) score += 24;
  score += Math.min(Number(row.id ?? 0) / 1200, 20);
  return score;
}

function sourceForRera(row) {
  const cert = encodeURIComponent(compact(row.Application_No));
  return {
    label: `TGRERA ${compact(row.Application_No)}`,
    url: cert ? `${TGRERA_SEARCH_URL}?CertficateNo=${cert}` : TGRERA_SEARCH_URL,
    type: "rera",
  };
}

function projectIdentity(project) {
  return project.reraId ? `rera:${normalizeName(project.reraId)}` : `name:${normalizeName(project.name)}`;
}

function rowIdentity(row) {
  const applicationNo = compact(row.Application_No);
  return applicationNo ? `rera:${normalizeName(applicationNo)}` : `name:${normalizeName(row.Name_of_Project)}`;
}

function supplementalToProject(item) {
  const directPrice = item.flatCostCr && item.flatAreaSqft
    ? {
        range: item.priceRangeCr,
        flatCostCr: item.flatCostCr,
        flatAreaSqft: item.flatAreaSqft,
        label: "Supplemental listing price research",
      }
    : findDirectPrice(normalizeName(item.name));
  const pricePerSqft = directPrice ? perSqftFromFlat(directPrice.flatCostCr, directPrice.flatAreaSqft) : undefined;
  const segment = directPrice ? inferSegment(directPrice.flatCostCr) : "unknown";
  const sources = [
    {
      label: item.reraId ? `RERA ${item.reraId}` : "Supplemental project source",
      url: item.sourceUrl,
      type: "listing",
    },
  ];

  const project = {
    id: `${slugify(item.name)}-${normalizeName(item.reraId) || "supplemental"}`,
    name: item.name,
    developer: item.developer,
    location: item.location,
    corridor: item.corridor,
    lat: item.lat,
    lng: item.lng,
    totalUnits: item.totalUnits,
    status: item.status,
    segment,
    possessionYear: item.possessionYear,
    reraId: item.reraId,
    dataConfidence: directPrice ? "medium" : "low",
    sources,
    notes: directPrice
      ? "Supplemental project added because the TGRERA GIS map feed either omitted it or exposed unusable coordinates. Price range comes from existing listing research; per-sft rate is computed as flat cost divided by flat area."
      : "Supplemental project added because the TGRERA GIS map feed either omitted it or exposed unusable coordinates. Pricing is unavailable because a defensible current range was not available in the source data.",
  };

  if (directPrice) {
    project.averageFlatPriceCr = directPrice.flatCostCr;
    project.priceRangeCr = directPrice.range;
    project.pricePerSqft = pricePerSqft;
    project.flatAreaSqft = directPrice.flatAreaSqft;
    project.pricingBasis = "direct";
  }

  return project;
}

function toProject(row, index) {
  const name = compact(row.Name_of_Project);
  const normalized = normalizeName(name);
  const corridor = inferCorridor(row);
  const directPrice = findDirectPrice(normalized);
  const status = inferStatus(row.Application_No);
  const possessionYear = inferPossessionYear(status, row.Application_No);
  const estimatedPrice = directPrice ? undefined : estimatePricing(row, corridor, status);
  const pricePerSqft = directPrice
    ? perSqftFromFlat(directPrice.flatCostCr, directPrice.flatAreaSqft)
    : estimatedPrice.pricePerSqft;
  const segment = directPrice ? inferSegment(directPrice.flatCostCr) : estimatedPrice.segment;
  const totalUnits = inferTotalUnits(row, corridor, segment);
  const location = inferLocation(row);
  const applicationNo = compact(row.Application_No);
  const sources = [sourceForRera(row)];

  if (directPrice) {
    sources.push({
      label: directPrice.label,
      url: "https://www.squareyards.com/rera-registered-projects-in-hyderabad",
      type: "listing",
    });
  } else {
    sources.push({
      label: `${corridor} pricing estimate`,
      url: SOURCE_URL,
      type: "market",
    });
  }

  const project = {
    id: `${slugify(name) || "tgrera-project"}-${applicationNo.toLowerCase() || index + 1}`,
    name,
    developer: inferDeveloper(row),
    location,
    corridor,
    lat: Number(row.lat),
    lng: Number(row.lng),
    totalUnits,
    status,
    segment,
    possessionYear,
    reraId: applicationNo,
    dataConfidence: directPrice ? "medium" : "estimated",
    sources,
    notes: directPrice
      ? `TGRERA map record matched to existing flat cost and area research; per-sft rate is computed as flat cost divided by flat area. Total units are estimated because the public GIS feed does not expose unit counts.`
      : `TGRERA map record selected from ${compact(row.Project_District)} district. Pricing is estimated from ${corridor} corridor rate bands, inferred flat size, developer/project cues, and construction status because the public GIS feed does not expose flat cost or flat area. Segment is based on estimated average flat price. Per-sft rate is computed as estimated flat cost divided by estimated flat area. Total units are estimated because the public GIS feed does not expose unit counts.`,
  };

  if (directPrice) {
    project.averageFlatPriceCr = directPrice.flatCostCr;
    project.priceRangeCr = directPrice.range;
    project.pricePerSqft = pricePerSqft;
    project.flatAreaSqft = directPrice.flatAreaSqft;
    project.pricingBasis = "direct";
  } else {
    project.averageFlatPriceCr = estimatedPrice.averageFlatPriceCr;
    project.priceRangeCr = estimatedPrice.priceRangeCr;
    project.pricePerSqft = pricePerSqft;
    project.flatAreaSqft = estimatedPrice.flatAreaSqft;
    project.pricingBasis = "estimated";
  }

  return project;
}

function validate(projects) {
  if (projects.length !== TARGET_COUNT) {
    throw new Error(`Expected ${TARGET_COUNT} projects, generated ${projects.length}`);
  }

  const ids = new Set();
  const identities = new Set();
  for (const project of projects) {
    const required = ["id", "name", "developer", "location", "corridor", "lat", "lng", "totalUnits", "status", "segment", "possessionYear", "dataConfidence", "sources", "notes"];
    for (const key of required) {
      if (project[key] === undefined || project[key] === null || project[key] === "") {
        throw new Error(`${project.name || project.id} is missing ${key}`);
      }
    }
    if (ids.has(project.id)) throw new Error(`Duplicate project id: ${project.id}`);
    ids.add(project.id);
    const identity = projectIdentity(project);
    if (identities.has(identity)) throw new Error(`Duplicate project identity: ${identity}`);
    identities.add(identity);
    if (!validCoordinate(project.lat, project.lng)) {
      throw new Error(`${project.name} has invalid coordinates: ${project.lat},${project.lng}`);
    }
    if (project.pricingBasis !== undefined && project.pricingBasis !== "direct" && project.pricingBasis !== "estimated") {
      throw new Error(`${project.name} has invalid pricing basis`);
    }
    const priceFields = [project.averageFlatPriceCr, project.priceRangeCr, project.pricePerSqft, project.flatAreaSqft, project.pricingBasis];
    const hasAnyPrice = priceFields.some((value) => value !== undefined);
    const hasAllPrice = priceFields.every((value) => value !== undefined);
    if (hasAnyPrice && !hasAllPrice) {
      throw new Error(`${project.name} has incomplete pricing fields`);
    }
    if (hasAllPrice) {
      if (project.priceRangeCr.length !== 2 || project.priceRangeCr[0] <= 0 || project.priceRangeCr[1] < project.priceRangeCr[0]) {
        throw new Error(`${project.name} has invalid price range values: ${project.priceRangeCr.join("-")}`);
      }
      if (project.averageFlatPriceCr < project.priceRangeCr[0] || project.averageFlatPriceCr > project.priceRangeCr[1]) {
        throw new Error(`${project.name} average flat price is outside its price range`);
      }
      const expectedRate = perSqftFromFlat(project.averageFlatPriceCr, project.flatAreaSqft);
      if (project.pricePerSqft !== expectedRate) {
        throw new Error(`${project.name} per-sft rate must equal flat cost divided by flat area`);
      }
    }
  }
}

async function main() {
  const rows = await fetchJson(SOURCE_URL);
  const supplementalProjects = SUPPLEMENTAL_PROJECTS.map(supplementalToProject);
  const supplementalIdentities = new Set(supplementalProjects.map(projectIdentity));
  const gisProjects = rows
    .filter((row) => TARGET_DISTRICTS.has(compact(row.Project_District)))
    .filter((row) => compact(row.Application_No).startsWith("P"))
    .filter((row) => compact(row.Name_of_Project).length > 2)
    .filter((row) => inferLocation(row).length > 0)
    .filter((row) => validCoordinate(Number(row.lat), Number(row.lng)))
    .filter((row) => !supplementalIdentities.has(rowIdentity(row)))
    .map((row) => ({ row, rank: rankCandidate(row) }))
    .sort((a, b) => b.rank - a.rank)
    .slice(0, TARGET_COUNT - supplementalProjects.length)
    .map(({ row }, index) => toProject(row, index));
  const candidates = [...supplementalProjects, ...gisProjects];

  validate(candidates);

  const output = `${JSON.stringify(candidates, null, 2)}\n`;
  const absoluteOutputPath = path.join(repoRoot, OUTPUT_PATH);
  await mkdir(path.dirname(absoluteOutputPath), { recursive: true });
  await writeFile(absoluteOutputPath, output, "utf8");

  const direct = candidates.filter((project) => project.pricingBasis === "direct").length;
  const estimated = candidates.filter((project) => project.pricingBasis === "estimated").length;
  const unavailable = candidates.filter((project) => project.pricingBasis === undefined).length;
  console.log(`Generated ${candidates.length} projects at ${OUTPUT_PATH}`);
  console.log(`${direct} direct-priced projects, ${estimated} estimated-priced projects, ${unavailable} unavailable-priced projects`);
  console.log(`${supplementalProjects.length} supplemental projects, ${gisProjects.length} TGRERA GIS projects`);
}

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    const request = https.get(
      url,
      {
        rejectUnauthorized: false,
        headers: {
          "accept": "application/json,text/plain,*/*",
          "user-agent": "hyd-project-opportunity-map/0.1 data sync",
        },
      },
      (response) => {
        if (response.statusCode < 200 || response.statusCode >= 300) {
          response.resume();
          reject(new Error(`TGRERA GIS request failed: ${response.statusCode}`));
          return;
        }

        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => {
          body += chunk;
        });
        response.on("end", () => {
          try {
            resolve(JSON.parse(body));
          } catch (error) {
            reject(error);
          }
        });
      },
    );

    request.setTimeout(30000, () => {
      request.destroy(new Error("TGRERA GIS request timed out"));
    });
    request.on("error", reject);
  });
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
