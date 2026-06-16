export type ProjectStatus = "new_launch" | "under_construction" | "near_possession" | "ready";
export type Segment = "mid" | "premium" | "luxury" | "unknown";
export type DataConfidence = "high" | "medium" | "estimated" | "low";
export type SourceType = "official" | "rera" | "listing" | "market";
export type PricingBasis = "direct" | "estimated";
export type FieldConfidence = "high" | "medium" | "low";
export type ConfidenceBand = "high" | "medium" | "low";
export type FieldBasis =
  | "official"
  | "rera"
  | "rera_gis"
  | "developer_site"
  | "listing"
  | "computed"
  | "corridor_model"
  | "heuristic"
  | "manual_override";

export interface ProjectSource {
  label: string;
  url: string;
  type: SourceType;
  sourceDate?: string;
  sourceDomain?: string;
}

export interface ProvenanceField<T> {
  value: T;
  basis: FieldBasis;
  confidence: FieldConfidence;
  sources: ProjectSource[];
  lastChecked: string;
  note?: string;
  warnings?: string[];
}

export interface ProjectFields {
  name: ProvenanceField<string>;
  developer: ProvenanceField<string>;
  location: ProvenanceField<string>;
  corridor: ProvenanceField<string>;
  lat: ProvenanceField<number>;
  lng: ProvenanceField<number>;
  totalUnits: ProvenanceField<number>;
  status: ProvenanceField<ProjectStatus>;
  segment: ProvenanceField<Segment>;
  possessionYear: ProvenanceField<number>;
  averageFlatPriceCr?: ProvenanceField<number>;
  priceRangeCr?: ProvenanceField<[number, number]>;
  pricePerSqft?: ProvenanceField<number>;
  flatAreaSqft?: ProvenanceField<number>;
  reraId?: ProvenanceField<string>;
}

export interface ProjectConfidenceBreakdown {
  identity: ConfidenceBand;
  location: ConfidenceBand;
  pricing: ConfidenceBand;
  scale: ConfidenceBand;
  ranking: ConfidenceBand;
}

export interface VerifiedProjectFacts {
  sourceClass: "official" | "rera" | "listing";
  sourceDate: string;
  sourceUrl: string;
  sourceDomain: string;
  developer?: string;
  tgreraProjectName?: string;
  totalUnits?: number;
  landAreaAcres?: number;
  buildings?: number;
  towers?: number;
  configurations?: string[];
  sizeRangeSqft?: [number, number];
  priceRangeCr?: [number, number];
  pricePerSqft?: number;
  possessionMonth?: string;
  possessionYear?: number;
  status?: ProjectStatus;
  flatAreaSqft?: number;
}

export interface DataMismatch {
  field: keyof ProjectFields | "pricePerSqft";
  generatedValue: string | number | [number, number];
  verifiedValue: string | number | [number, number];
  sourceUrl: string;
  severity: "info" | "material";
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
  confidence: ProjectConfidenceBreakdown;
  verifiedFacts?: VerifiedProjectFacts;
  dataMismatches?: DataMismatch[];
  fields: ProjectFields;
  sources: ProjectSource[];
  notes: string;
}

export interface ScoredProject extends Project {
  score: number;
  clusterUnits: number;
  rankReason: string;
}
