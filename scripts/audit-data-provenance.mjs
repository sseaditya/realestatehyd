import { readFile } from "node:fs/promises";

const projects = JSON.parse(await readFile("src/data/projects.generated.json", "utf8"));
const displayedFields = [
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
  "averageFlatPriceCr",
  "priceRangeCr",
  "pricePerSqft",
  "flatAreaSqft",
  "reraId",
];

const summary = {};
const missing = [];
const warnings = [];

for (const project of projects) {
  for (const key of displayedFields) {
    if (project[key] === undefined) continue;
    const field = project.fields?.[key];
    if (!field) {
      missing.push(`${project.name}: ${key}`);
      continue;
    }
    summary[key] ??= { high: 0, medium: 0, low: 0, bases: {} };
    summary[key][field.confidence] += 1;
    summary[key].bases[field.basis] = (summary[key].bases[field.basis] ?? 0) + 1;
    if (field.warnings?.length) {
      warnings.push({ project: project.name, field: key, warnings: field.warnings });
    }
  }
}

console.log(JSON.stringify({
  projects: projects.length,
  missingProvenance: missing,
  confidenceByField: summary,
  coordinateWarnings: warnings.filter((item) => item.field === "lat" || item.field === "lng").slice(0, 40),
}, null, 2));

if (missing.length > 0) {
  process.exitCode = 1;
}
