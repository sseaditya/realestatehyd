import { mkdir, writeFile } from "node:fs/promises";
import https from "node:https";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SOURCE_URL = "https://rerait.telangana.gov.in/GIS/getData.ashx?GetMapData=Hyderabad";
const TGRERA_SEARCH_URL = "https://rerait.telangana.gov.in/SearchList/Search";
const OUTPUT_PATH = "src/data/projects.generated.json";
const TARGET_COUNT = 300;
const LAST_CHECKED = new Date().toISOString().slice(0, 10);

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

const VERIFIED_PROJECT_FACTS = [
  {
    reraIds: ["P01100004593"],
    names: ["my home sayuk"],
    sourceClass: "listing",
    sourceDate: "2026-06-15",
    sourceUrl: "https://www.squareyards.com/hyderabad-residential-property/my-home-sayuk/159222/project",
    facts: {
      developer: "My Home Group",
      totalUnits: 3780,
      landAreaAcres: 25.37,
      configurations: ["2 BHK", "3 BHK"],
      sizeRangeSqft: [1355, 2262],
      priceRangeCr: [1.39, 2.32],
      pricePerSqft: 10250,
      flatAreaSqft: 1806,
      possessionMonth: "Oct",
      possessionYear: 2026,
      status: "under_construction",
    },
  },
  {
    reraIds: ["P01100007443"],
    names: ["my home akrida"],
    sourceClass: "listing",
    sourceDate: "2026-06-15",
    sourceUrl: "https://www.squareyards.com/hyderabad-residential-property/my-home-akrida/238930/project",
    facts: {
      developer: "My Home Group",
      totalUnits: 3780,
      landAreaAcres: 24.99,
      towers: 12,
      configurations: ["2 BHK", "3 BHK"],
      sizeRangeSqft: [1399, 2262],
      priceRangeCr: [1.11, 1.79],
      pricePerSqft: 7900,
      flatAreaSqft: 1815,
      possessionMonth: "Dec",
      possessionYear: 2028,
      status: "under_construction",
    },
  },
  {
    reraIds: ["P01100006053"],
    names: ["my home vipina"],
    sourceClass: "listing",
    sourceDate: "2026-06-15",
    sourceUrl: "https://www.squareyards.com/hyderabad-residential-property/my-home-vipina/222699/project",
    facts: {
      developer: "My Home Group",
      totalUnits: 2380,
      configurations: ["2 BHK", "3 BHK"],
      sizeRangeSqft: [1290, 2180],
      priceRangeCr: [1.03, 1.7],
      flatAreaSqft: 1756,
      possessionYear: 2027,
      status: "under_construction",
    },
  },
  {
    reraIds: ["P02400006812"],
    names: ["my home apas"],
    sourceClass: "listing",
    sourceDate: "2026-06-15",
    sourceUrl: "https://www.squareyards.com/hyderabad-residential-property/my-home-apas/230371/project",
    facts: {
      developer: "My Home Group",
      totalUnits: 1338,
      landAreaAcres: 13.52,
      configurations: ["2 BHK", "3 BHK"],
      sizeRangeSqft: [2565, 3860],
      priceRangeCr: [2.8, 4.21],
      pricePerSqft: 10900,
      flatAreaSqft: 3213,
      possessionMonth: "Aug",
      possessionYear: 2028,
      status: "under_construction",
    },
  },
  {
    reraIds: ["P01100006233"],
    names: ["my home avali"],
    sourceClass: "listing",
    sourceDate: "2026-06-15",
    sourceUrl: "https://www.squareyards.com/hyderabad-residential-property/my-home-avali/225610/project",
    facts: {
      developer: "My Home Group",
      totalUnits: 745,
      configurations: ["2 BHK", "3 BHK", "4 BHK"],
      priceRangeCr: [2.19, 3.11],
      flatAreaSqft: 3081,
      possessionYear: 2028,
      status: "under_construction",
    },
  },
  {
    reraIds: ["P02400001620"],
    names: ["my home tarkshya"],
    sourceClass: "listing",
    sourceDate: "2026-06-15",
    sourceUrl: "https://housing.com/in/buy/projects/page/231683-my-home-tarkshya-by-my-home-constructions-pvt-ltd-in-kokapet",
    facts: {
      developer: "My Home Group",
      totalUnits: 660,
      landAreaAcres: 6,
      buildings: 4,
      configurations: ["3 BHK"],
      sizeRangeSqft: [1957, 2235],
      pricePerSqft: 11720,
      flatAreaSqft: 2096,
      possessionYear: 2025,
      status: "ready",
    },
  },
];

const TGRERA_VERIFIED_PROMOTERS = [
  ["P02400002654", "LANSUM EL DORADO", "LANSUM PROPERTIES LLP", "01/04/2026"],
  ["P02400006086", "RAJAPUSHPA PRISTINIA", "RAJAPUSHPA INFRA PRIVATE LIMITED", "02/03/2026"],
  ["P02400006711", "THE PRESTIGE CITY HYDERABAD - VILLAS", "PRESTIGE VAISHNAOI PROJECTS Formerly Known as Prestige Projects Pvt Ltd and Others", "31/05/2026"],
  ["P02400007209", "THE PRESTIGE CITY HYDERABAD - APARTMENTS", "PRESTIGE VAISHNAOI PROJECTS Formerly Known as Prestige Projects Pvt Ltd and Others", "27/05/2026"],
  ["P01100010708", "Prestige Golden Grove", "Aspire Spaces Tellapur Pvt Ltd formerly Known as Aspire Spaces Tellapur LLP", "28/03/2026"],
  ["P01100007217", "RAJAPUSHPA PRESIDENTIA", "RAJAPUSHPA PROPERTIES PVT. LTD.", "25/04/2025"],
  ["P01100003723", "RAJAPUSHPA IMPERIA", "RAJAPUSHPA PROPERTIES PVT. LTD.", "20/05/2026"],
  ["P01100007180", "RAJAPUSHPA AURELIA", "RAJAPUSHPA PROPERTIES PVT. LTD.", "05/06/2026"],
  ["P02400002750", "SSD ADITYA NEST", "SREE SURYAA DEVELOPERS", "09/03/2021"],
  ["P02400003909", "SRM PRIDE", "SRM CONSTRUCTIONS", "22/10/2021"],
  ["P02400005064", "Ramky One Orbit", "RAMKY ESTATES AND FARMS LTD", "15/07/2024"],
  ["P02400002550", "MSR S SERENE CITY", "SR Builders and Developers", "16/04/2026"],
  ["P01100010033", "RAJAPUSHPA SIERRA", "RAJAPUSHPA PROPERTIES PVT. LTD.", "26/12/2025"],
  ["P02400002418", "TECHPARK", "INSPIRE INFRA", "14/05/2024"],
  ["P02400003990", "THE VUE RESIDENCES", "RAGHURAM PRADEEP CONSTRUCTIONS (INDIA) LLP", "31/12/2021"],
  ["P02400006590", "Aparna Aqua", "APARNA INFRAHOUSING PRIVATE LIMITED", "14/04/2026"],
  ["P02400000359", "BHUVI BLOCK B", "PVR DEVELOPERS INDIA PVT LTD", "01/09/2023"],
  ["P02400010249", "League City Mall", "LEAGUE ASSOCIATES LLP", "11/11/2025"],
  ["P02400005469", "MY HOME 99", "HYMA DEVELOPERS PRIVATE LIMITED", "13/04/2026"],
  ["P02400002976", "KSR Greens", "K Seshagiri Rao & Co", "14/05/2021"],
  ["P02400006761", "ASBL Loft", "Ashoka Builders India Private Limited", "13/04/2026"],
  ["P02400005330", "DEEPA SHIKHA", "URBN INFRA", "04/10/2022"],
  ["P02400007851", "TARANGINI", "PUTTYSONI INFRA LLP", "11/02/2024"],
  ["P02400004874", "SIGNATURE HORIZON", "PRATIMA REDDY M", "14/03/2025"],
  ["P02400002325", "MERAKI BOULEVARD", "HARDHIK CONSTRUCTIONS PVT LTD", "17/03/2026"],
  ["P02400005842", "ELYSIA", "LOTUS HIRIZE PROPERTIES", "26/09/2024"],
  ["P02400004786", "INSPIRE ARENA", "INSPIRE INFRA", "14/05/2024"],
  ["P02400006723", "URBAN SQUARE", "RR & EIPL PRIVATE LIMITED", "04/07/2024"],
  ["P02400008156", "Marvel", "M/s GREENSPACE HOUSING AND ENGINEERS PRIVATE LIMITED", "20/04/2024"],
  ["P02400005315", "ELEMENTAL337", "ELEMENTAL REALTY PRIVATE LIMITED", "17/10/2022"],
  ["P02400005504", "PRIME PLATINA", "Prime Villas Pvt Ltd", "03/11/2022"],
  ["P01100010650", "ZUARI GANGOTHRI TRIBHUJA PHASE - 3, A, B, C TOWERS AND CLUB HOUSE", "GANGOTHRI INFRAEDGE PRIVATE LIMITED", "29/05/2026"],
  ["P01100010652", "ZUARI GANGOTHRI TRIBHUJA PHASE - 2 - D, E, H TOWERS", "GANGOTHRI INFRAEDGE PRIVATE LIMITED", "29/05/2026"],
  ["P01100010651", "ZUARI GANGOTHRI TRIBHUJA PHASE-1 - F, G, I TOWERS", "GANGOTHRI INFRAEDGE PRIVATE LIMITED", "29/05/2026"],
  ["P02400010871", "TRUMP TOWERS HYDERABAD", "IRA THE EDGE DEVELOPERS LLP", "16/05/2026"],
  ["P02400003566", "JAYABHERI THE NIRVANA", "JAYABHERI PROPERTIES PRIVATE IMITED", "27/03/2026"],
  ["P02400008328", "SVS AMPLE HOMES-BLOCK-D", "SVS INFRACON PVT LTD", "15/04/2026"],
  ["P02400003653", "Hyderabad One", "Sensation Infracon Private Limited", "10/06/2025"],
  ["P02400007005", "RAGHAVENDRAs PANCHAJANYA HEIGHTS", "Raghavendra Neelima Constructions", "14/04/2026"],
  ["P02400003071", "ASBL SPECTRA", "ASHOKA BUILDERS INDIA PRIVATE LIMITED", "17/04/2026"],
  ["P02400003690", "ETERNA", "PHOENIX TECHNO BUILD PVT.LTD.", "05/11/2025"],
  ["P02400010797", "SAANVI THE NIRAVANA", "M/s SAANVI INFRA DEVELOPERS", "17/04/2026"],
  ["P02400000345", "Vazhraa Vihhari", "Vazhraa Nirmaan Private Limited", "17/04/2026"],
  ["P02400009684", "ASBL BROADWAY", "Ashoka Builders India Private Limited", "14/04/2026"],
  ["P02400010351", "SUNSHINE TERRA", "SUNSHINE HOUSING", "05/12/2025"],
  ["P02400003719", "Souhiti SVR Mansion", "Souhiti Infra Projects Private Limited", "24/07/2025"],
  ["P02400002701", "SRINIJA", "SRINIJA CONSTRUCTIONS", "08/03/2021"],
  ["P02400004412", "AMBIENCE PARK VIEW", "Archon Buildtech Private Limited", "04/05/2026"],
  ["P02400004106", "Luxurio 75 Residences", "SHREE KAMALA ESTATES LLP", "24/10/2024"],
  ["P01100007008", "MARVELLA", "BRICKS RAMABHUPAL PROJECTS LLP", "07/04/2026"],
  ["P02400005098", "VAJRAM IXORA", "VAJRAM CONSTRUCTIONS PVT LTD", "21/05/2026"],
  ["P02400005624", "SREE INFRAS ALTAIR", "SREE INFRA PROJECTS", "12/10/2023"],
  ["P01100006408", "AASTHA GARDENIA", "AASTHA GREEN HOMES", "15/10/2024"],
  ["P02400007507", "SUKHII TATVA", "M/s. SUKHII PROJECTS LLP", "22/02/2025"],
  ["P02400009227", "Godrej Madison Avenue", "GODREJ PROPERTIES LIMITED", "17/04/2026"],
  ["P02400010268", "Ambience Beaumonde", "KONCEPT LAKE VIEW LLP", "11/11/2025"],
  ["P01100008979", "SR ELEGANCE", "SR GROUP", "18/10/2024"],
  ["P02400010208", "NAVANAAMI ONE", "NAVANAAMI PROJECTS PVT LTD", "15/06/2026"],
  ["P02400010614", "APR OLYMPIA", "APR GROUP", "02/03/2026"],
  ["P02400009940", "AMARIS BY KURRA INFRA", "M/s. KURRA INFRA LLP", "09/05/2026"],
  ["P02400005693", "GAHANA", "SUPADHA CONSTRUCTIONS PRIVATE LIMITED", "16/02/2024"],
  ["P02400006504", "TRENDSET ALLURE", "TRENDSET ALLURE LLP", "16/04/2025"],
  ["P02400001457", "RV ANKURA", "R.V. Constructions", "19/11/2019"],
  ["P02400004864", "INFOCITY MARVEL", "INFO CITY INFRATECH", "10/11/2023"],
  ["P02400004729", "RADHA KRISHNA TOWERS", "SREE RAMA DEVELOPERS", "10/04/2025"],
  ["P02400000405", "MUPPA AKSHAJA INSIGNIA", "MUPPA AKSHAJA PROJECTS PRIVATE LIMITED", "15/06/2022"],
  ["P02400001255", "AAYKON", "S A DEVELOPERS", "21/09/2019"],
  ["P02400007676", "MEGALEIO", "NAVANAAMI PROJECTS PVT LTD", "21/11/2025"],
  ["P02400010393", "SRINILAYAM I", "INDIVARA CONSTRUCTIONS LLP", "15/04/2026"],
  ["P02400000456", "EMPIRE INSIGNIA", "EMPIRE DELTA PROJECTS LLP", "26/05/2025"],
  ["P02400000042", "Accurate Wind Chimes", "Accurate Green Meadows", "21/07/2022"],
  ["P02400000992", "NAKSHATRA PRISTINE", "GANGOTHRI DEVELOPERS", "04/10/2024"],
  ["P02400010359", "SPECTRUM MARK", "SPECTRUM CONSTRUCTIONS", "03/12/2025"],
  ["P02400001939", "GKRS BLISS I", "GKRS Properties LLP", "26/05/2023"],
  ["P02400005041", "SURYA VITA NEST", "UPPALAPATI CONSTRUCTIONS OPC PRIVATE LIMITED", "24/11/2023"],
  ["P02400010833", "WATER LEAF", "ANUHAR HOMES PRIVATE LIMITED", "08/05/2026"],
  ["P02400008532", "VIDHA", "AURA HOMES AND CONSTRUCTIONS PVT LTD", "02/02/2026"],
  ["P02400007166", "LOTUS ASPIRA", "LOTUS INFRA PROJECTS", "20/10/2023"],
  ["P01100004280", "ABODE M J LAKEVIEW", "ABODE DEVELOPERS", "14/10/2024"],
  ["P01100003785", "AVANTIKAS ESPINO", "M/S.AVANTIKA PRIDEWALLS", "26/02/2026"],
  ["P02400005475", "VERTEX VIRAAT", "VERTEX HOMES PRIVATE LIMITED", "15/04/2026"],
  ["P02500000189", "Hillcrest Phase 1", "Pacifica India Projects Pvt Ltd", "29/07/2022"],
  ["P01100001148", "Aakriti Esta D block", "AAKRITI CONSTRUCTIONS AND DEVELOPERS PRIVATE LIMITED", "06/09/2024"],
  ["P02400000131", "Aakriti Miro A Block", "AAKRITI CONSTRUCTIONS AND DEVELOPERS PRIVATE LIMITED", "18/01/2024"],
  ["P02400001913", "PNP TOWERS", "M/S ARPITHA CONSTRUCTIONS", "12/06/2020"],
  ["P02400000630", "Hillcrest Phase 2", "Pacifica India Projects Pvt Ltd", "25/07/2020"],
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

function sourceDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function normalizeVerifiedFact(item) {
  return {
    ...item.facts,
    sourceClass: item.sourceClass,
    sourceDate: item.sourceDate,
    sourceUrl: item.sourceUrl,
    sourceDomain: sourceDomain(item.sourceUrl),
  };
}

function isoDateFromTgrera(value) {
  const match = String(value ?? "").match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return LAST_CHECKED;
  return `${match[3]}-${match[2]}-${match[1]}`;
}

function findTgreraPromoterFact(reraId) {
  const normalizedRera = normalizeName(reraId);
  const match = TGRERA_VERIFIED_PROMOTERS.find(([id]) => normalizeName(id) === normalizedRera);
  if (!match) return undefined;
  const [id, projectName, promoterName, lastModified] = match;
  const sourceUrl = `${TGRERA_SEARCH_URL}?CertficateNo=${encodeURIComponent(id)}`;

  return {
    developer: promoterName,
    tgreraProjectName: projectName,
    sourceClass: "rera",
    sourceDate: isoDateFromTgrera(lastModified),
    sourceUrl,
    sourceDomain: sourceDomain(sourceUrl),
  };
}

function findVerifiedFact({ reraId, name }) {
  const normalizedRera = normalizeName(reraId);
  const normalizedProjectName = normalizeName(name);
  const match = VERIFIED_PROJECT_FACTS.find((item) => {
    const matchesRera = normalizedRera && item.reraIds?.some((id) => normalizeName(id) === normalizedRera);
    const matchesName = item.names.some((candidate) => {
      const normalizedCandidate = normalizeName(candidate);
      return normalizedProjectName === normalizedCandidate || normalizedProjectName.includes(normalizedCandidate);
    });
    return matchesRera || matchesName;
  });

  return match ? normalizeVerifiedFact(match) : findTgreraPromoterFact(reraId);
}

function sourceForVerifiedFact(fact, label = "Verified project facts") {
  return {
    label,
    url: fact.sourceUrl,
    type: fact.sourceClass,
    sourceDate: fact.sourceDate,
    sourceDomain: fact.sourceDomain,
  };
}

function parseTgreraPromoterFact(html, reraId) {
  const row = [...html.matchAll(/<tr>\s*<td>1<\/td>[\s\S]*?<td>([\s\S]*?)<\/td>\s*<td>([\s\S]*?)<\/td>[\s\S]*?<td>(\d{2}\/\d{2}\/\d{4})/g)][0];
  if (!row) return undefined;
  const sourceUrl = `${TGRERA_SEARCH_URL}?CertficateNo=${encodeURIComponent(reraId)}`;

  return {
    developer: compact(row[2].replace(/<[^>]+>/g, "")),
    tgreraProjectName: compact(row[1].replace(/<[^>]+>/g, "")),
    sourceClass: "rera",
    sourceDate: isoDateFromTgrera(row[3]),
    sourceUrl,
    sourceDomain: sourceDomain(sourceUrl),
  };
}

async function fetchTgreraPromoterFact(reraId) {
  if (!reraId) return undefined;
  const sourceUrl = `${TGRERA_SEARCH_URL}?CertficateNo=${encodeURIComponent(reraId)}`;
  const html = await fetchText(sourceUrl);
  return parseTgreraPromoterFact(html, reraId);
}

async function enrichWithTgreraPromoterFacts(projects) {
  const cache = new Map();
  for (const project of projects) {
    if (!project.reraId || project.verifiedFacts) continue;
    let fact = cache.get(project.reraId);
    if (fact === undefined) {
      try {
        fact = await fetchTgreraPromoterFact(project.reraId);
      } catch (error) {
        fact = null;
        project.notes += ` TGRERA promoter verification failed during sync: ${error.message}.`;
      }
      cache.set(project.reraId, fact);
      await new Promise((resolve) => setTimeout(resolve, 80));
    }
    if (!fact) continue;

    const source = sourceForVerifiedFact(fact, "TGRERA promoter verification");
    if (!project.sources.some((item) => item.url === source.url)) project.sources.push(source);

    const developerMismatch = mismatch("developer", project.developer, fact.developer, fact.sourceUrl);
    project.developer = fact.developer;
    project.verifiedFacts = fact;
    project.fields.developer = field(
      fact.developer,
      "rera",
      "medium",
      [source],
      "Developer/promoter is verified from the TGRERA project search result for this RERA ID.",
      developerMismatch.severity === "material" ? [warningFromMismatch(developerMismatch)] : [],
    );
    if (developerMismatch.severity === "material") {
      project.dataMismatches = [...(project.dataMismatches ?? []), developerMismatch];
    }
    project.confidence = deriveConfidenceBreakdown(project.fields);
    project.dataConfidence = project.confidence.ranking;
  }
}

function sourcedAveragePriceCr(fact) {
  if (!fact) return undefined;
  if (!fact.priceRangeCr) return undefined;
  return Number(((fact.priceRangeCr[0] + fact.priceRangeCr[1]) / 2).toFixed(2));
}

function sourcedFlatAreaSqft(fact) {
  if (!fact) return undefined;
  if (fact.flatAreaSqft) return fact.flatAreaSqft;
  if (!fact.sizeRangeSqft) return undefined;
  return Math.round((fact.sizeRangeSqft[0] + fact.sizeRangeSqft[1]) / 2);
}

function materialDifference(fieldName, generatedValue, verifiedValue) {
  if (generatedValue === undefined || verifiedValue === undefined) return false;
  if (Array.isArray(generatedValue) && Array.isArray(verifiedValue)) {
    return Math.abs(generatedValue[0] - verifiedValue[0]) >= 0.1 || Math.abs(generatedValue[1] - verifiedValue[1]) >= 0.1;
  }
  if (typeof generatedValue === "number" && typeof verifiedValue === "number") {
    const threshold = fieldName === "totalUnits" ? Math.max(50, verifiedValue * 0.08) : fieldName === "possessionYear" ? 0 : verifiedValue * 0.08;
    return Math.abs(generatedValue - verifiedValue) > threshold;
  }
  return String(generatedValue) !== String(verifiedValue);
}

function mismatch(fieldName, generatedValue, verifiedValue, sourceUrl) {
  return {
    field: fieldName,
    generatedValue,
    verifiedValue,
    sourceUrl,
    severity: materialDifference(fieldName, generatedValue, verifiedValue) ? "material" : "info",
  };
}

function warningFromMismatch(item) {
  return `Verified source ${item.severity === "material" ? "materially differs from" : "updates"} generated ${item.field}: ${JSON.stringify(item.generatedValue)} -> ${JSON.stringify(item.verifiedValue)}.`;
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

function sourceForMarket(label) {
  return {
    label,
    url: SOURCE_URL,
    type: "market",
  };
}

function field(value, basis, confidence, sources, note, warnings = []) {
  return {
    value,
    basis,
    confidence,
    sources,
    lastChecked: LAST_CHECKED,
    ...(note ? { note } : {}),
    ...(warnings.length > 0 ? { warnings } : {}),
  };
}

function deriveRowConfidence(fields) {
  const confidenceRank = { high: 3, medium: 2, low: 1 };
  const values = Object.values(fields)
    .filter(Boolean)
    .map((item) => item.confidence);
  const minimum = Math.min(...values.map((confidence) => confidenceRank[confidence] ?? 1));

  if (minimum >= 3) return "high";
  if (minimum >= 2) return "medium";
  return "low";
}

function confidenceScore(fieldValue) {
  return { high: 1, medium: 0.74, low: 0.38 }[fieldValue?.confidence] ?? 0.38;
}

function confidenceBand(score) {
  if (score >= 0.82) return "high";
  if (score >= 0.58) return "medium";
  return "low";
}

function weightedConfidence(pairs) {
  const totalWeight = pairs.reduce((sum, [, weight]) => sum + weight, 0);
  const score = pairs.reduce((sum, [fieldValue, weight]) => sum + confidenceScore(fieldValue) * weight, 0) / totalWeight;
  return confidenceBand(score);
}

function deriveConfidenceBreakdown(fields) {
  const identity = weightedConfidence([
    [fields.name, 0.34],
    [fields.reraId, 0.33],
    [fields.developer, 0.33],
  ]);
  const location = weightedConfidence([
    [fields.location, 0.28],
    [fields.corridor, 0.24],
    [fields.lat, 0.24],
    [fields.lng, 0.24],
  ]);
  const pricing = weightedConfidence([
    [fields.averageFlatPriceCr, 0.34],
    [fields.priceRangeCr, 0.28],
    [fields.pricePerSqft, 0.22],
    [fields.flatAreaSqft, 0.16],
  ]);
  const scale = weightedConfidence([
    [fields.totalUnits, 0.8],
    [fields.segment, 0.2],
  ]);
  const ranking = weightedConfidence([
    [fields.totalUnits, 0.34],
    [fields.averageFlatPriceCr, 0.26],
    [fields.status, 0.14],
    [fields.possessionYear, 0.12],
    [fields.developer, 0.08],
    [fields.corridor, 0.06],
  ]);

  return { identity, location, pricing, scale, ranking };
}

function coordinateWarnings(lat, lng, sourceKind, corridor, location) {
  const warnings = [];
  if (Math.abs(lat - 18.1124372) < 0.0001 && Math.abs(lng - 79.0192997) < 0.0001) {
    warnings.push("Coordinate matches a known TGRERA placeholder and should not be treated as a parcel pin.");
  }
  if (Math.abs(lat - 1) < 0.0001 && Math.abs(lng - 4) < 0.0001) {
    warnings.push("Coordinate matches a known invalid placeholder.");
  }
  if (!validCoordinate(lat, lng)) {
    warnings.push("Coordinate is outside the configured Hyderabad validation box.");
  }
  if (sourceKind !== "rera_gis") {
    warnings.push("Coordinate is not from the live TGRERA GIS feed; verify before parcel-level use.");
  }
  if (!corridorLooksConsistent(corridor, location)) {
    warnings.push(`Coordinate/locality may not align cleanly with the inferred ${corridor} corridor.`);
  }
  return warnings;
}

function corridorLooksConsistent(corridor, text) {
  const normalizedText = compact(text);
  const rule = CORRIDOR_RULES.find(([name]) => name === corridor);
  return !rule || rule[1].test(normalizedText) || corridor === "Other Hyderabad";
}

function addDuplicateCoordinateWarnings(projects) {
  const byCoordinate = new Map();
  for (const project of projects) {
    const key = `${project.lat.toFixed(4)},${project.lng.toFixed(4)}`;
    const matches = byCoordinate.get(key) ?? [];
    matches.push(project);
    byCoordinate.set(key, matches);
  }

  for (const matches of byCoordinate.values()) {
    if (matches.length < 2) continue;
    const warning = `Coordinate is shared with ${matches.length - 1} other selected project(s) after 4-decimal rounding.`;
    for (const project of matches) {
      project.fields.lat.warnings = [...(project.fields.lat.warnings ?? []), warning];
      project.fields.lng.warnings = [...(project.fields.lng.warnings ?? []), warning];
    }
  }
}

function projectIdentity(project) {
  return project.reraId ? `rera:${normalizeName(project.reraId)}` : `name:${normalizeName(project.name)}`;
}

function rowIdentity(row) {
  const applicationNo = compact(row.Application_No);
  return applicationNo ? `rera:${normalizeName(applicationNo)}` : `name:${normalizeName(row.Name_of_Project)}`;
}

function supplementalToProject(item) {
  const verifiedFact = findVerifiedFact({ reraId: item.reraId, name: item.name });
  const verifiedSource = verifiedFact ? sourceForVerifiedFact(verifiedFact) : undefined;
  const verifiedAverageFlatPriceCr = sourcedAveragePriceCr(verifiedFact);
  const verifiedFlatAreaSqft = sourcedFlatAreaSqft(verifiedFact);
  const directPrice = verifiedAverageFlatPriceCr && verifiedFlatAreaSqft
    ? {
        range: verifiedFact.priceRangeCr,
        flatCostCr: verifiedAverageFlatPriceCr,
        flatAreaSqft: verifiedFlatAreaSqft,
        label: "Verified project facts",
      }
    : item.flatCostCr && item.flatAreaSqft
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
  if (verifiedSource && !sources.some((source) => source.url === verifiedSource.url)) sources.push(verifiedSource);
  const coordinateNote = "Supplemental coordinate is carried from listing/manual project research because the live TGRERA GIS feed omitted the project or exposed unusable coordinates.";
  const priceSources = verifiedSource ? [verifiedSource] : directPrice ? sources : [];
  const effectiveDeveloper = verifiedFact?.developer ?? item.developer;
  const effectiveUnits = verifiedFact?.totalUnits ?? item.totalUnits;
  const effectiveStatus = verifiedFact?.status ?? item.status;
  const effectivePossessionYear = verifiedFact?.possessionYear ?? item.possessionYear;
  const dataMismatches = [
    verifiedFact?.developer ? mismatch("developer", item.developer, verifiedFact.developer, verifiedFact.sourceUrl) : undefined,
    verifiedFact?.totalUnits ? mismatch("totalUnits", item.totalUnits, verifiedFact.totalUnits, verifiedFact.sourceUrl) : undefined,
    verifiedFact?.status ? mismatch("status", item.status, verifiedFact.status, verifiedFact.sourceUrl) : undefined,
    verifiedFact?.possessionYear ? mismatch("possessionYear", item.possessionYear, verifiedFact.possessionYear, verifiedFact.sourceUrl) : undefined,
    verifiedFact?.priceRangeCr && item.priceRangeCr ? mismatch("priceRangeCr", item.priceRangeCr, verifiedFact.priceRangeCr, verifiedFact.sourceUrl) : undefined,
  ].filter(Boolean).filter((item) => item.severity === "material");
  const fields = {
    name: field(item.name, "listing", "medium", sources, "Project name is from the supplemental listing/source record."),
    developer: field(effectiveDeveloper, verifiedFact?.developer ? verifiedFact.sourceClass : "listing", verifiedFact?.developer ? "medium" : "medium", verifiedFact?.developer ? [verifiedSource] : sources, verifiedFact?.developer ? "Developer is from verified project facts." : "Developer is from supplemental listing/source research."),
    location: field(item.location, "listing", "medium", sources, "Location is from supplemental listing/source research."),
    corridor: field(item.corridor, "heuristic", "low", sources, "Corridor is manually assigned from the project locality for map grouping."),
    lat: field(item.lat, "manual_override", "medium", sources, coordinateNote, coordinateWarnings(item.lat, item.lng, "manual_override", item.corridor, item.location)),
    lng: field(item.lng, "manual_override", "medium", sources, coordinateNote, coordinateWarnings(item.lat, item.lng, "manual_override", item.corridor, item.location)),
    totalUnits: field(effectiveUnits, verifiedFact?.totalUnits ? verifiedFact.sourceClass : "listing", "medium", verifiedFact?.totalUnits ? [verifiedSource] : sources, verifiedFact?.totalUnits ? "Unit count is from verified project facts." : "Unit count comes from supplemental listing/source research and should be rechecked against official approvals where possible."),
    status: field(effectiveStatus, verifiedFact?.status ? verifiedFact.sourceClass : "listing", "medium", verifiedFact?.status ? [verifiedSource] : sources, verifiedFact?.status ? "Status is from verified project facts." : "Status comes from supplemental listing/source research."),
    segment: field(segment, directPrice ? "computed" : "heuristic", directPrice ? "medium" : "low", priceSources, directPrice ? "Segment is computed from sourced average flat price." : "Segment is unknown because no defensible price source is available."),
    possessionYear: field(effectivePossessionYear, verifiedFact?.possessionYear ? verifiedFact.sourceClass : "listing", "medium", verifiedFact?.possessionYear ? [verifiedSource] : sources, verifiedFact?.possessionMonth ? `Possession is from verified project facts: ${verifiedFact.possessionMonth} ${verifiedFact.possessionYear}.` : verifiedFact?.possessionYear ? "Possession year is from verified project facts." : "Possession year comes from supplemental listing/source research."),
    ...(item.reraId ? { reraId: field(item.reraId, "listing", "medium", sources, "RERA ID is from supplemental listing/source research.") } : {}),
  };

  const project = {
    id: `${slugify(item.name)}-${normalizeName(item.reraId) || "supplemental"}`,
    name: item.name,
    developer: effectiveDeveloper,
    location: item.location,
    corridor: item.corridor,
    lat: item.lat,
    lng: item.lng,
    totalUnits: effectiveUnits,
    status: effectiveStatus,
    segment,
    possessionYear: effectivePossessionYear,
    reraId: item.reraId,
    dataConfidence: "low",
    confidence: deriveConfidenceBreakdown(fields),
    ...(verifiedFact ? { verifiedFacts: verifiedFact } : {}),
    ...(dataMismatches.length ? { dataMismatches } : {}),
    fields,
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
    project.fields.averageFlatPriceCr = field(directPrice.flatCostCr, "listing", "medium", priceSources, "Average flat price comes from listing research.");
    project.fields.priceRangeCr = field(directPrice.range, "listing", "medium", priceSources, "Price range comes from listing research.");
    project.fields.flatAreaSqft = field(directPrice.flatAreaSqft, "listing", "medium", priceSources, "Representative flat area comes from listing research.");
    project.fields.pricePerSqft = field(pricePerSqft, "computed", "medium", priceSources, "Computed as average flat price divided by representative flat area.");
  }
  project.confidence = deriveConfidenceBreakdown(project.fields);
  project.dataConfidence = project.confidence.ranking;

  return project;
}

function toProject(row, index) {
  const name = compact(row.Name_of_Project);
  const normalized = normalizeName(name);
  const corridor = inferCorridor(row);
  const applicationNo = compact(row.Application_No);
  const verifiedFact = findVerifiedFact({ reraId: applicationNo, name });
  const verifiedSource = verifiedFact ? sourceForVerifiedFact(verifiedFact) : undefined;
  const verifiedAverageFlatPriceCr = sourcedAveragePriceCr(verifiedFact);
  const verifiedFlatAreaSqft = sourcedFlatAreaSqft(verifiedFact);
  const directPrice = verifiedAverageFlatPriceCr && verifiedFlatAreaSqft
    ? {
        range: verifiedFact.priceRangeCr,
        flatCostCr: verifiedAverageFlatPriceCr,
        flatAreaSqft: verifiedFlatAreaSqft,
        label: "Verified project facts",
      }
    : findDirectPrice(normalized);
  const generatedStatus = inferStatus(row.Application_No);
  const status = verifiedFact?.status ?? generatedStatus;
  const generatedPossessionYear = inferPossessionYear(generatedStatus, row.Application_No);
  const possessionYear = verifiedFact?.possessionYear ?? generatedPossessionYear;
  const estimatedPrice = directPrice ? undefined : estimatePricing(row, corridor, status);
  const pricePerSqft = directPrice
    ? perSqftFromFlat(directPrice.flatCostCr, directPrice.flatAreaSqft)
    : estimatedPrice.pricePerSqft;
  const segment = directPrice ? inferSegment(directPrice.flatCostCr) : estimatedPrice.segment;
  const generatedUnits = inferTotalUnits(row, corridor, segment);
  const totalUnits = verifiedFact?.totalUnits ?? generatedUnits;
  const location = inferLocation(row);
  const sources = [sourceForRera(row)];
  const reraSource = sources[0];
  const marketSource = sourceForMarket(`${corridor} pricing estimate`);

  if (verifiedSource) {
    sources.push(verifiedSource);
  } else if (directPrice) {
    sources.push({
      label: directPrice.label,
      url: "https://www.squareyards.com/rera-registered-projects-in-hyderabad",
      type: "listing",
      sourceDate: LAST_CHECKED,
      sourceDomain: "squareyards.com",
    });
  } else {
    sources.push(marketSource);
  }
  const priceSources = directPrice ? [sources[1]] : [marketSource];
  const effectiveDeveloper = verifiedFact?.developer ?? inferDeveloper(row);
  const dataMismatches = [
    verifiedFact?.developer ? mismatch("developer", inferDeveloper(row), verifiedFact.developer, verifiedFact.sourceUrl) : undefined,
    verifiedFact?.totalUnits ? mismatch("totalUnits", generatedUnits, verifiedFact.totalUnits, verifiedFact.sourceUrl) : undefined,
    verifiedFact?.status ? mismatch("status", generatedStatus, verifiedFact.status, verifiedFact.sourceUrl) : undefined,
    verifiedFact?.possessionYear ? mismatch("possessionYear", generatedPossessionYear, verifiedFact.possessionYear, verifiedFact.sourceUrl) : undefined,
    verifiedFact?.priceRangeCr && estimatedPrice?.priceRangeCr ? mismatch("priceRangeCr", estimatedPrice.priceRangeCr, verifiedFact.priceRangeCr, verifiedFact.sourceUrl) : undefined,
  ].filter(Boolean).filter((item) => item.severity === "material");
  const coordinateNote = "Coordinate is from the live TGRERA GIS feed and passed placeholder/bounding-box validation.";
  const fields = {
    name: field(name, "rera_gis", "high", [reraSource], "Project name is from the live TGRERA GIS feed."),
    developer: verifiedFact?.developer
      ? field(effectiveDeveloper, verifiedFact.sourceClass, "medium", [verifiedSource], "Developer is from verified project facts.")
      : inferDeveloper(row).startsWith("TG RERA promoter")
      ? field(effectiveDeveloper, "heuristic", "low", [reraSource], "Developer name is not exposed by the public GIS feed; this is a promoter user ID fallback.")
      : field(effectiveDeveloper, "heuristic", "low", [reraSource], "Developer is inferred from the project name because the public GIS feed does not expose promoter name."),
    location: field(location, "rera_gis", "high", [reraSource], "Location is from TGRERA GIS locality/village/taluka/district fields."),
    corridor: field(corridor, "heuristic", "low", [reraSource], "Corridor is inferred from TGRERA locality text using configured corridor keyword rules."),
    lat: field(Number(row.lat), "rera_gis", "high", [reraSource], coordinateNote, coordinateWarnings(Number(row.lat), Number(row.lng), "rera_gis", corridor, textFor(row))),
    lng: field(Number(row.lng), "rera_gis", "high", [reraSource], coordinateNote, coordinateWarnings(Number(row.lat), Number(row.lng), "rera_gis", corridor, textFor(row))),
    totalUnits: verifiedFact?.totalUnits
      ? field(totalUnits, verifiedFact.sourceClass, "medium", [verifiedSource], "Unit count is from verified project facts.", dataMismatches.filter((item) => item.field === "totalUnits").map(warningFromMismatch))
      : field(totalUnits, "heuristic", "low", [reraSource], "Estimated because the public TGRERA GIS feed does not expose unit counts. Heuristic uses corridor base, inferred segment, large-project name cues, and GIS row id."),
    status: verifiedFact?.status
      ? field(status, verifiedFact.sourceClass, "medium", [verifiedSource], "Status is from verified project facts.", dataMismatches.filter((item) => item.field === "status").map(warningFromMismatch))
      : field(status, "heuristic", "low", [reraSource], "Estimated from the numeric range of the RERA application number; verify against the project certificate before operational use."),
    segment: field(segment, directPrice ? "computed" : "corridor_model", directPrice ? "medium" : "low", priceSources, directPrice ? "Segment is computed from listing-backed average flat price." : "Segment is computed from corridor-model estimated average flat price."),
    possessionYear: verifiedFact?.possessionYear
      ? field(possessionYear, verifiedFact.sourceClass, "medium", [verifiedSource], verifiedFact.possessionMonth ? `Possession is from verified project facts: ${verifiedFact.possessionMonth} ${verifiedFact.possessionYear}.` : "Possession year is from verified project facts.", dataMismatches.filter((item) => item.field === "possessionYear").map(warningFromMismatch))
      : field(possessionYear, "heuristic", "low", [reraSource], "Estimated from inferred status and RERA application-number range; verify against certificate or developer source."),
    reraId: field(applicationNo, "rera_gis", "high", [reraSource], "RERA ID is from the live TGRERA GIS feed."),
  };

  const project = {
    id: `${slugify(name) || "tgrera-project"}-${applicationNo.toLowerCase() || index + 1}`,
    name,
    developer: effectiveDeveloper,
    location,
    corridor,
    lat: Number(row.lat),
    lng: Number(row.lng),
    totalUnits,
    status,
    segment,
    possessionYear,
    reraId: applicationNo,
    dataConfidence: "low",
    confidence: deriveConfidenceBreakdown(fields),
    ...(verifiedFact ? { verifiedFacts: verifiedFact } : {}),
    ...(dataMismatches.length ? { dataMismatches } : {}),
    fields,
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
    project.fields.averageFlatPriceCr = field(directPrice.flatCostCr, "listing", "medium", priceSources, "Average flat price comes from listing research matched to this RERA project.");
    project.fields.priceRangeCr = field(directPrice.range, "listing", "medium", priceSources, "Price range comes from listing research matched to this RERA project.");
    project.fields.flatAreaSqft = field(directPrice.flatAreaSqft, "listing", "medium", priceSources, "Representative flat area comes from listing research matched to this RERA project.");
    project.fields.pricePerSqft = field(pricePerSqft, "computed", "medium", priceSources, "Computed as average flat price divided by representative flat area.");
  } else {
    project.averageFlatPriceCr = estimatedPrice.averageFlatPriceCr;
    project.priceRangeCr = estimatedPrice.priceRangeCr;
    project.pricePerSqft = pricePerSqft;
    project.flatAreaSqft = estimatedPrice.flatAreaSqft;
    project.pricingBasis = "estimated";
    project.fields.averageFlatPriceCr = field(estimatedPrice.averageFlatPriceCr, "corridor_model", "low", priceSources, `Estimated from ${corridor} corridor rate bands, inferred flat size, developer/project cues, and construction status.`);
    project.fields.priceRangeCr = field(estimatedPrice.priceRangeCr, "corridor_model", "low", priceSources, `Estimated from ${corridor} corridor low/high rate bands and inferred area range.`);
    project.fields.flatAreaSqft = field(estimatedPrice.flatAreaSqft, "corridor_model", "low", priceSources, `Estimated from the ${corridor} area model and inferred size segment.`);
    project.fields.pricePerSqft = field(pricePerSqft, "computed", "low", priceSources, "Computed from estimated average flat price and estimated flat area.");
  }
  project.confidence = deriveConfidenceBreakdown(project.fields);
  project.dataConfidence = project.confidence.ranking;

  return project;
}

function validate(projects) {
  if (projects.length !== TARGET_COUNT) {
    throw new Error(`Expected ${TARGET_COUNT} projects, generated ${projects.length}`);
  }

  const ids = new Set();
  const identities = new Set();
  const fieldKeys = [
    "name",
    "developer",
    "location",
    "corridor",
    "lat",
    "lng",
    "totalUnits",
    "status",
    "segment",
    "possessionYear",
  ];
  for (const project of projects) {
    const required = ["id", "name", "developer", "location", "corridor", "lat", "lng", "totalUnits", "status", "segment", "possessionYear", "dataConfidence", "fields", "sources", "notes"];
    for (const key of required) {
      if (project[key] === undefined || project[key] === null || project[key] === "") {
        throw new Error(`${project.name || project.id} is missing ${key}`);
      }
    }
    for (const key of fieldKeys) {
      validateField(project, key, project[key]);
    }
    if (project.reraId) validateField(project, "reraId", project.reraId);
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
      for (const key of ["averageFlatPriceCr", "priceRangeCr", "pricePerSqft", "flatAreaSqft"]) {
        validateField(project, key, project[key]);
      }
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
      const rateField = project.fields.pricePerSqft;
      if (rateField.basis !== "computed") {
        throw new Error(`${project.name} pricePerSqft must have computed provenance`);
      }
      const expectedConfidence = project.pricingBasis === "direct" ? "medium" : "low";
      if (rateField.confidence !== expectedConfidence) {
        throw new Error(`${project.name} pricePerSqft confidence must be ${expectedConfidence}`);
      }
    }
  }
}

function validateField(project, key, expectedValue) {
  const provenance = project.fields[key];
  if (!provenance) {
    throw new Error(`${project.name || project.id} is missing provenance for ${key}`);
  }
  if (provenance.value === undefined || provenance.value === null || provenance.value === "") {
    throw new Error(`${project.name || project.id} has empty provenance value for ${key}`);
  }
  if (JSON.stringify(provenance.value) !== JSON.stringify(expectedValue)) {
    throw new Error(`${project.name || project.id} ${key} top-level value does not match provenance value`);
  }
  if (!provenance.basis || !provenance.confidence || !provenance.lastChecked || !Array.isArray(provenance.sources)) {
    throw new Error(`${project.name || project.id} has incomplete provenance metadata for ${key}`);
  }
  if (provenance.basis !== "heuristic" && provenance.basis !== "corridor_model") {
    const hasUrl = provenance.sources.some((source) => compact(source.url).length > 0);
    if (!hasUrl) {
      throw new Error(`${project.name || project.id} ${key} has sourced basis ${provenance.basis} without source URL`);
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
  addDuplicateCoordinateWarnings(candidates);
  await enrichWithTgreraPromoterFacts(candidates);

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

function fetchText(url) {
  return new Promise((resolve, reject) => {
    const request = https.get(
      url,
      {
        rejectUnauthorized: false,
        headers: {
          "accept": "text/html,application/xhtml+xml,*/*",
          "user-agent": "hyd-project-opportunity-map/0.1 data verification",
        },
      },
      (response) => {
        if (response.statusCode < 200 || response.statusCode >= 300) {
          response.resume();
          reject(new Error(`TGRERA verification request failed: ${response.statusCode}`));
          return;
        }

        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => {
          body += chunk;
        });
        response.on("end", () => resolve(body));
      },
    );

    request.setTimeout(15000, () => {
      request.destroy(new Error("TGRERA verification request timed out"));
    });
    request.on("error", reject);
  });
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
