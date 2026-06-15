export type ProjectStatus = "new_launch" | "under_construction" | "near_possession" | "ready";
export type Segment = "mid" | "premium" | "luxury" | "unknown";
export type DataConfidence = "high" | "medium" | "estimated" | "low";
export type SourceType = "official" | "rera" | "listing" | "market";
export type PricingBasis = "direct" | "estimated";

export interface ProjectSource {
  label: string;
  url: string;
  type: SourceType;
}

export interface Project {
  id: string;
  name: string;
  developer: string;
  location: string;
  corridor: string;
  lat: number;
  lng: number;
  totalUnits: number;
  status: ProjectStatus;
  segment: Segment;
  possessionYear: number;
  averageFlatPriceCr?: number;
  priceRangeCr?: [number, number];
  pricePerSqft?: number;
  flatAreaSqft?: number;
  pricingBasis?: PricingBasis;
  reraId?: string;
  dataConfidence: DataConfidence;
  sources: ProjectSource[];
  notes: string;
}

export interface ScoredProject extends Project {
  score: number;
  clusterUnits: number;
  rankReason: string;
}
