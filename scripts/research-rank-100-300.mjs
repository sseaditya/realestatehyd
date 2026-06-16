import { mkdir, readFile, writeFile } from "node:fs/promises";
import https from "node:https";
import path from "node:path";
import { fileURLToPath } from "node:url";

const TGRERA_SEARCH_URL = "https://rerait.telangana.gov.in/SearchList/Search";
const TGRERA_ORIGIN = "https://rerait.telangana.gov.in";
const INPUT_PATH = "src/data/projects.generated.json";
const OUTPUT_DIR = "outputs/rank-100-300-sourcing";
const START_RANK = Number(process.env.START_RANK ?? 100);
const END_RANK = Number(process.env.END_RANK ?? 300);
const LAST_CHECKED = new Date().toISOString().slice(0, 10);

const dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(dirname, "..");

function compact(value) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function decodeHtml(value) {
  return compact(value)
    .replace(/&amp;/g, "&")
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function stripTags(value) {
  return decodeHtml(String(value ?? "").replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]*>/g, " "));
}

function csvEscape(value) {
  if (value === undefined || value === null) return "";
  const text = Array.isArray(value) ? value.join(" - ") : String(value);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function sourceDomain(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function searchUrl(reraId) {
  return `${TGRERA_SEARCH_URL}?CertficateNo=${encodeURIComponent(reraId)}`;
}

function updateCookieJar(cookieJar, response) {
  for (const cookie of response.headers["set-cookie"] ?? []) {
    const [pair] = cookie.split(";");
    const [name] = pair.split("=");
    if (name) cookieJar.set(name, pair);
  }
}

function cookieHeader(cookieJar) {
  return [...cookieJar.values()].join("; ");
}

function fetchText(url, { cookieJar, referer } = {}) {
  return new Promise((resolve, reject) => {
    const request = https.get(
      url,
      {
        rejectUnauthorized: false,
        headers: {
          accept: "text/html,application/xhtml+xml,*/*",
          "user-agent": "hyd-project-opportunity-map/0.1 rank-100-300-sourcing",
          ...(referer ? { referer } : {}),
          ...(cookieJar?.size ? { cookie: cookieHeader(cookieJar) } : {}),
        },
      },
      (response) => {
        if (response.statusCode < 200 || response.statusCode >= 300) {
          response.resume();
          reject(new Error(`HTTP ${response.statusCode}`));
          return;
        }

        if (cookieJar) updateCookieJar(cookieJar, response);
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => {
          body += chunk;
        });
        response.on("end", () => resolve(body));
      },
    );

    request.setTimeout(30000, () => request.destroy(new Error("request timed out")));
    request.on("error", reject);
  });
}

function parseSearchResult(html, reraId) {
  const row = [...html.matchAll(/<tr>\s*<td>1<\/td>[\s\S]*?<\/tr>/gi)][0]?.[0];
  const detailPath = html.match(/href='([^']*PrintPreview\/PrintPreview\?q=[^']+)'/i)?.[1];
  const lastModified = row?.match(/<td>\s*(\d{2}\/\d{2}\/\d{4})(?:\s+00:00:00)?\s*<\/td>/i)?.[1];
  const cells = row ? [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((match) => stripTags(match[1])) : [];

  return {
    reraId,
    projectName: cells[1],
    promoterName: cells[2],
    lastModified,
    searchUrl: searchUrl(reraId),
    detailUrl: detailPath ? new URL(detailPath, TGRERA_ORIGIN).href : undefined,
  };
}

function tableRows(html) {
  return [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)]
    .map((rowMatch) => [...rowMatch[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((cellMatch) => stripTags(cellMatch[1])))
    .filter((cells) => cells.length > 0);
}

function parseOfficialUnits(detailHtml) {
  let units = 0;
  let bookedUnits = 0;
  let apartmentRows = 0;
  const configurations = new Set();
  const saleableAreasSqm = [];
  const apartmentValues = [];
  let rawApartmentValueSum = 0;

  const apartmentTables = [];
  for (const headerMatch of detailHtml.matchAll(/Number of Apartment/gi)) {
    const tableStart = detailHtml.lastIndexOf("<table", headerMatch.index);
    const tableEnd = detailHtml.indexOf("</table>", headerMatch.index);
    if (tableStart === -1 || tableEnd === -1) continue;
    const table = detailHtml.slice(tableStart, tableEnd + "</table>".length);
    if (!apartmentTables.includes(table)) apartmentTables.push(table);
  }

  for (const table of apartmentTables) {
    const rows = tableRows(table);
    const headerIndex = rows.findIndex((row) => row.some((cell) => cell.toLowerCase() === "number of apartment"));
    if (headerIndex === -1) continue;
    const header = rows[headerIndex].map((cell) => cell.toLowerCase());
    const apartmentIndex = header.findIndex((cell) => cell === "number of apartment");
    const bookedIndex = header.findIndex((cell) => cell === "number of booked apartment");
    const typeIndex = header.findIndex((cell) => cell === "apartment type");
    const areaIndex = header.findIndex((cell) => cell.includes("saleable area"));

    for (const cells of rows.slice(headerIndex + 1)) {
      if (cells.length < header.length) continue;
      const serial = Number(compact(cells[0]).replace(/[^\d.]/g, ""));
      const mortgageFlag = compact(cells[2]).toLowerCase();
      const apartmentCount = Number(compact(cells[apartmentIndex]).replace(/[^\d.]/g, ""));
      if (!Number.isFinite(serial) || (mortgageFlag !== "true" && mortgageFlag !== "false")) continue;
      if (!Number.isFinite(apartmentCount) || apartmentCount < 0) continue;

      const rawApartmentValue = compact(cells[apartmentIndex]);
      const configuration = stripTags(cells[typeIndex]);
      const saleableArea = Number(compact(cells[areaIndex]).replace(/[^\d.]/g, ""));
      const bookedCount = Number(compact(cells[bookedIndex]).replace(/[^\d.]/g, ""));

      units += apartmentCount;
      rawApartmentValueSum += apartmentCount;
      apartmentValues.push({ raw: rawApartmentValue, value: apartmentCount });
      apartmentRows += 1;
      if (Number.isFinite(bookedCount)) bookedUnits += bookedCount;
      if (configuration) configurations.add(configuration);
      if (Number.isFinite(saleableArea) && saleableArea > 0) saleableAreasSqm.push(saleableArea);
    }
  }

  if (units <= 0) return undefined;
  const maxApartmentValue = Math.max(...apartmentValues.map((item) => item.value));
  const looksLikeUnitNumberColumn =
    maxApartmentValue > 500 ||
    rawApartmentValueSum > apartmentRows * 50 ||
    apartmentValues.some((item) => /^0\d{2,}$/.test(item.raw));
  if (looksLikeUnitNumberColumn) {
    units = apartmentRows;
  }
  const minAreaSqm = Math.min(...saleableAreasSqm);
  const maxAreaSqm = Math.max(...saleableAreasSqm);
  return {
    totalUnits: units,
    bookedUnits,
    apartmentRows,
    countingMethod: looksLikeUnitNumberColumn ? "row_count_from_unit_number_table" : "sum_number_of_apartment_column",
    configurations: [...configurations].sort(),
    ...(saleableAreasSqm.length
      ? {
          sizeRangeSqm: [Number(minAreaSqm.toFixed(4)), Number(maxAreaSqm.toFixed(4))],
          sizeRangeSqft: [Math.round(minAreaSqm * 10.7639), Math.round(maxAreaSqm * 10.7639)],
        }
      : {}),
  };
}

function existingPricing(project) {
  if (project.pricingBasis !== "direct") {
    return {
      status: "not_verified",
      note: "Current app value is corridor-model pricing, not a sourced real price.",
    };
  }

  const source = project.fields?.priceRangeCr?.sources?.[0] ?? project.sources?.find((item) => item.type === "listing");
  return {
    status: "verified_listing",
    averageFlatPriceCr: project.averageFlatPriceCr,
    priceRangeCr: project.priceRangeCr,
    pricePerSqft: project.pricePerSqft,
    flatAreaSqft: project.flatAreaSqft,
    sourceUrl: source?.url,
    sourceDomain: sourceDomain(source?.url),
    note: "Existing project data marks this as direct/listing-backed pricing.",
  };
}

async function researchProject(project, rank) {
  const result = {
    rank,
    id: project.id,
    name: project.name,
    reraId: project.reraId,
    generatedUnits: project.totalUnits,
    generatedPricingBasis: project.pricingBasis,
    checkedAt: LAST_CHECKED,
    unitSourceStatus: "not_checked",
    pricing: existingPricing(project),
  };

  if (!project.reraId) {
    return {
      ...result,
      unitSourceStatus: "missing_rera_id",
      unitSourceNote: "No RERA ID is present in the project record, so official unit extraction was skipped.",
    };
  }

  const officialSearchUrl = searchUrl(project.reraId);
  const cookieJar = new Map();
  const searchHtml = await fetchText(officialSearchUrl, { cookieJar });
  const searchResult = parseSearchResult(searchHtml, project.reraId);
  result.officialSearch = searchResult;

  if (!searchResult.detailUrl) {
    return {
      ...result,
      unitSourceStatus: "detail_url_not_found",
      unitSourceNote: "TGRERA search returned no accessible PrintPreview detail URL.",
    };
  }

  const detailHtml = await fetchText(searchResult.detailUrl, { cookieJar, referer: officialSearchUrl });
  if (/UnauthorizedPage/i.test(detailHtml)) {
    return {
      ...result,
      unitSourceStatus: "detail_unauthorized",
      unitSourceNote: "TGRERA detail page redirected to UnauthorizedPage even after carrying search cookies.",
      unitSourceUrl: searchResult.detailUrl,
    };
  }
  const officialUnits = parseOfficialUnits(detailHtml);
  if (!officialUnits) {
    return {
      ...result,
      unitSourceStatus: "unit_table_not_found",
      unitSourceNote: "TGRERA detail page was fetched, but no apartment unit table was parsed.",
    };
  }

  return {
    ...result,
    officialUnits,
    unitSourceStatus: "verified_rera_detail",
    unitSourceUrl: searchResult.detailUrl,
    unitSourceDomain: "rerait.telangana.gov.in",
    unitMismatch: project.totalUnits !== officialUnits.totalUnits,
  };
}

async function main() {
  const projects = JSON.parse(await readFile(path.join(repoRoot, INPUT_PATH), "utf8"));
  const targetProjects = projects.slice(START_RANK - 1, END_RANK);
  const rows = [];

  for (const [index, project] of targetProjects.entries()) {
    const rank = START_RANK + index;
    process.stderr.write(`Researching #${rank} ${project.name}\n`);
    try {
      rows.push(await researchProject(project, rank));
    } catch (error) {
      rows.push({
        rank,
        id: project.id,
        name: project.name,
        reraId: project.reraId,
        generatedUnits: project.totalUnits,
        generatedPricingBasis: project.pricingBasis,
        checkedAt: LAST_CHECKED,
        unitSourceStatus: "fetch_failed",
        unitSourceNote: error.message,
        pricing: existingPricing(project),
      });
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  const outputDir = path.join(repoRoot, OUTPUT_DIR);
  await mkdir(outputDir, { recursive: true });
  await writeFile(path.join(outputDir, "rank-100-300-sourced.json"), `${JSON.stringify(rows, null, 2)}\n`, "utf8");

  const headers = [
    "rank",
    "name",
    "reraId",
    "generatedUnits",
    "officialTotalUnits",
    "unitSourceStatus",
    "unitMismatch",
    "unitSourceUrl",
    "pricingStatus",
    "averageFlatPriceCr",
    "priceRangeCr",
    "pricePerSqft",
    "flatAreaSqft",
    "pricingSourceUrl",
    "pricingNote",
  ];
  const csv = [
    headers.join(","),
    ...rows.map((row) =>
      [
        row.rank,
        row.name,
        row.reraId,
        row.generatedUnits,
        row.officialUnits?.totalUnits,
        row.unitSourceStatus,
        row.unitMismatch,
        row.unitSourceUrl,
        row.pricing?.status,
        row.pricing?.averageFlatPriceCr,
        row.pricing?.priceRangeCr,
        row.pricing?.pricePerSqft,
        row.pricing?.flatAreaSqft,
        row.pricing?.sourceUrl,
        row.pricing?.note,
      ].map(csvEscape).join(","),
    ),
  ].join("\n");
  await writeFile(path.join(outputDir, "rank-100-300-sourced.csv"), `${csv}\n`, "utf8");

  const unitVerified = rows.filter((row) => row.unitSourceStatus === "verified_rera_detail").length;
  const pricingVerified = rows.filter((row) => row.pricing?.status === "verified_listing").length;
  console.log(`Wrote ${rows.length} rows to ${OUTPUT_DIR}`);
  console.log(`${unitVerified} official RERA unit counts parsed`);
  console.log(`${pricingVerified} direct/listing prices already available; ${rows.length - pricingVerified} remain unverified for real pricing`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
