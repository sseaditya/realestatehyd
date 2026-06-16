import type { Project, ProjectStatus, ScoredProject, Segment } from "../types";

const statusWeight: Record<ProjectStatus, number> = {
  new_launch: 10,
  under_construction: 12,
  near_possession: 14,
  ready: 8,
};

const segmentWeight: Record<Segment, number> = {
  mid: 8,
  premium: 10,
  luxury: 6,
  unknown: 4,
};

const targetFlatPriceCr = 2;
const priceFitToleranceCr = 1.5;

const toRadians = (value: number) => (value * Math.PI) / 180;

export function distanceKm(a: Project, b: Project) {
  const earthRadiusKm = 6371;
  const dLat = toRadians(b.lat - a.lat);
  const dLng = toRadians(b.lng - a.lng);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;

  return 2 * earthRadiusKm * Math.asin(Math.sqrt(h));
}

export function scoreProjects(projects: Project[]): ScoredProject[] {
  const maxUnits = Math.max(...projects.map((project) => effectiveUnits(project)));

  return projects
    .map((project) => {
      const nearby = projects.filter(
        (candidate) => candidate.id !== project.id && distanceKm(project, candidate) <= 4,
      );
      const clusterUnits = nearby.reduce((sum, candidate) => sum + effectiveUnits(candidate), 0);
      const unitScore = (effectiveUnits(project) / maxUnits) * 42;
      const priceScore = priceFitScore(project.averageFlatPriceCr) * fieldConfidenceWeight(project.fields.averageFlatPriceCr);
      const clusterScore = Math.min(clusterUnits / 9000, 1) * 10;
      const statusScore = statusWeight[project.status] * fieldConfidenceWeight(project.fields.status);
      const segmentScore = segmentWeight[project.segment] * fieldConfidenceWeight(project.fields.segment);
      const developerScore = developerStrengthScore(project);
      const confidenceScore = rankingConfidenceScore(project);
      const score = Math.round(
        unitScore + priceScore + clusterScore + statusScore + segmentScore + developerScore + confidenceScore,
      );

      const reasonParts = [
        `${project.totalUnits.toLocaleString("en-IN")} units${project.fields.totalUnits.confidence === "low" ? " est." : ""}`,
        priceFitReason(project.averageFlatPriceCr),
        project.status === "near_possession" ? "handover window is close" : statusLabel(project.status),
        `${project.confidence?.ranking ?? "low"} confidence`,
      ];

      if (project.segment !== "unknown") {
        reasonParts.push(project.segment);
      }

      if (nearby.length > 0) {
        reasonParts.push(`${nearby.length} nearby projects`);
      }

      return {
        ...project,
        score,
        clusterUnits,
        rankReason: reasonParts.join(" · "),
      };
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (b.totalUnits !== a.totalUnits) return b.totalUnits - a.totalUnits;
      return priceFitScore(b.averageFlatPriceCr) - priceFitScore(a.averageFlatPriceCr);
    });
}

function priceFitScore(averageFlatPriceCr?: number) {
  if (averageFlatPriceCr === undefined) return 0;
  const distanceFromTarget = Math.abs(averageFlatPriceCr - targetFlatPriceCr);
  return Math.max(0, 1 - distanceFromTarget / priceFitToleranceCr) * 25;
}

function confidenceWeight(confidence?: string) {
  if (confidence === "high") return 1;
  if (confidence === "medium") return 0.82;
  return 0.55;
}

function fieldConfidenceWeight(field?: Project["fields"][keyof Project["fields"]]) {
  return confidenceWeight(field?.confidence);
}

function effectiveUnits(project: Project) {
  return project.totalUnits * fieldConfidenceWeight(project.fields.totalUnits);
}

function developerStrengthScore(project: Project) {
  const knownDeveloper = !/^TG RERA promoter/i.test(project.developer);
  const sourceScore = fieldConfidenceWeight(project.fields.developer);
  const brandScore = /prestige|my home|aparna|rajapushpa|ramky|lansum|casagrand|sumadhura|auro|godrej|pacifica/i.test(project.developer)
    ? 5
    : knownDeveloper
      ? 2.5
      : 0;

  return brandScore * sourceScore;
}

function rankingConfidenceScore(project: Project) {
  const rankingScore = confidenceWeight(project.confidence?.ranking) * 4;
  const verifiedFreshnessScore = project.verifiedFacts?.sourceDate ? 2 : 0;
  return rankingScore + verifiedFreshnessScore;
}

function priceFitReason(averageFlatPriceCr?: number) {
  if (averageFlatPriceCr === undefined) return "price unavailable";
  const distanceFromTarget = Math.abs(averageFlatPriceCr - targetFlatPriceCr);
  if (distanceFromTarget <= 0.25) return "near ₹2 Cr target";
  if (distanceFromTarget <= 0.75) return "within ₹2 Cr target band";
  return "outside ₹2 Cr target band";
}

export function statusLabel(status: ProjectStatus) {
  const labels: Record<ProjectStatus, string> = {
    new_launch: "new launch",
    under_construction: "under construction",
    near_possession: "near possession",
    ready: "ready",
  };

  return labels[status];
}

export function segmentLabel(segment: Segment) {
  const labels: Record<Segment, string> = {
    mid: "Mid ≤ ₹1.5 Cr",
    premium: "Premium ₹1.5-3 Cr",
    luxury: "Luxury ₹3 Cr+",
    unknown: "Price unavailable",
  };

  return labels[segment];
}

export function markerRadius(totalUnits: number, zoom: number, selected = false) {
  const baseRadius = 5 + Math.sqrt(totalUnits) * 0.2;
  const zoomScale = Math.max(0.78, Math.min(1.16, 0.92 + (zoom - 11) * 0.08));
  const maxRadius = 18;
  const radius = Math.max(5, Math.min(maxRadius, baseRadius * zoomScale));

  return selected ? radius + 3 : radius;
}

export function areaRankings(projects: ScoredProject[]) {
  const grouped = projects.reduce(
    (acc, project) => {
      const current = acc.get(project.corridor) ?? {
        corridor: project.corridor,
        units: 0,
        score: 0,
        count: 0,
      };
      current.units += project.totalUnits;
      current.score += project.score;
      current.count += 1;
      acc.set(project.corridor, current);
      return acc;
    },
    new Map<string, { corridor: string; units: number; score: number; count: number }>(),
  );

  return [...grouped.values()]
    .map((area) => ({
      ...area,
      averageScore: Math.round(area.score / area.count),
    }))
    .sort((a, b) => b.units + b.averageScore * 60 - (a.units + a.averageScore * 60));
}
