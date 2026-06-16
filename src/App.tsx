import L from "leaflet";
import { CircleMarker, MapContainer, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { Building2, ExternalLink, Filter, MapPin, SlidersHorizontal } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { marketContext, projects } from "./data/projects";
import {
  areaRankings,
  markerRadius,
  scoreProjects,
  segmentLabel,
  statusLabel,
} from "./lib/scoring";
import type { ProjectSource, ProjectStatus, ProvenanceField, ScoredProject, Segment } from "./types";

const allStatuses: ProjectStatus[] = ["new_launch", "under_construction", "near_possession", "ready"];
const allSegments: Segment[] = ["mid", "premium", "luxury", "unknown"];
const uniqueSourceDomains = new Set(
  projects.flatMap((project) => project.sources.map((source) => new URL(source.url).hostname.replace(/^www\./, ""))),
).size;

function App() {
  const scoredProjects = useMemo(() => scoreProjects(projects), []);
  const corridors = useMemo(
    () => ["All corridors", ...Array.from(new Set(projects.map((project) => project.corridor))).sort()],
    [],
  );

  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [corridor, setCorridor] = useState("All corridors");
  const [status, setStatus] = useState<ProjectStatus | "all">("all");
  const [selectedSegments, setSelectedSegments] = useState<Segment[]>(allSegments);
  const [minUnits, setMinUnits] = useState(250);
  const [possessionUntil, setPossessionUntil] = useState(2029);
  const [mapZoom, setMapZoom] = useState(11);

  const filteredProjects = useMemo(
    () =>
      scoredProjects.filter((project) => {
        return (
          (corridor === "All corridors" || project.corridor === corridor) &&
          (status === "all" || project.status === status) &&
          selectedSegments.includes(project.segment) &&
          project.totalUnits >= minUnits &&
          project.possessionYear <= possessionUntil
        );
      }),
    [corridor, minUnits, possessionUntil, scoredProjects, selectedSegments, status],
  );

  const selectedProject = filteredProjects.find((project) => project.id === selectedProjectId);
  const rankedAreas = useMemo(() => areaRankings(filteredProjects), [filteredProjects]);
  const totalFilteredUnits = filteredProjects.reduce((sum, project) => sum + project.totalUnits, 0);
  const opportunityTone = useMemo(() => createQuartileToneScale(filteredProjects), [filteredProjects]);
  const markerProjects = useMemo(() => [...filteredProjects].reverse(), [filteredProjects]);
  const allPriceBandsSelected = selectedSegments.length === allSegments.length;

  function toggleSegment(segment: Segment) {
    setSelectedSegments((current) => {
      const next = current.includes(segment)
        ? current.filter((item) => item !== segment)
        : allSegments.filter((item) => current.includes(item) || item === segment);

      return next;
    });
  }

  return (
    <main className="app-shell">
      <section className="control-panel" aria-label="Opportunity controls">
        <header className="panel-header">
          <div>
            <p className="eyebrow">Interior sales targeting</p>
            <h1>Hyderabad Project Opportunity Map</h1>
          </div>
          <div className="source-badge">
            <Building2 size={16} aria-hidden="true" />
            {projects.length} projects · {uniqueSourceDomains} source domains
          </div>
        </header>

        <div className="metrics-grid">
          <Metric label="Visible units" value={totalFilteredUnits.toLocaleString("en-IN")} />
          <Metric label="Projects" value={filteredProjects.length.toString()} />
          <Metric label="Top area" value={rankedAreas[0]?.corridor ?? "None"} />
        </div>

        <section className="filters" aria-label="Map filters">
          <div className="section-title">
            <Filter size={16} aria-hidden="true" />
            Filters
          </div>

          <label>
            Corridor
            <select value={corridor} onChange={(event) => setCorridor(event.target.value)}>
              {corridors.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>

          <div className="segmented" aria-label="Project status">
            <button className={status === "all" ? "active" : ""} onClick={() => setStatus("all")}>
              All
            </button>
            {allStatuses.map((item) => (
              <button
                key={item}
                className={status === item ? "active" : ""}
                onClick={() => setStatus(item)}
              >
                {statusLabel(item)}
              </button>
            ))}
          </div>

          <div className="segmented" aria-label="Average flat price bands">
            <button
              className={allPriceBandsSelected ? "active" : ""}
              aria-pressed={allPriceBandsSelected}
              onClick={() => setSelectedSegments(allSegments)}
            >
              All
            </button>
            {allSegments.map((item) => (
              <button
                key={item}
                className={selectedSegments.includes(item) ? "active" : ""}
                aria-pressed={selectedSegments.includes(item)}
                onClick={() => toggleSegment(item)}
              >
                {segmentLabel(item)}
              </button>
            ))}
          </div>

          <label>
            <span className="range-label">
              Minimum units <strong>{minUnits.toLocaleString("en-IN")}</strong>
            </span>
            <input
              type="range"
              min="0"
              max="4000"
              step="50"
              value={minUnits}
              onChange={(event) => setMinUnits(Number(event.target.value))}
            />
          </label>

          <label>
            Possession by
            <select
              value={possessionUntil}
              onChange={(event) => setPossessionUntil(Number(event.target.value))}
            >
              <option value={2025}>2025</option>
              <option value={2026}>2026</option>
              <option value={2027}>2027</option>
              <option value={2028}>2028</option>
              <option value={2029}>2029</option>
            </select>
          </label>
        </section>

        <section className="rankings" aria-label="Top target projects">
          <div className="section-title">
            <SlidersHorizontal size={16} aria-hidden="true" />
            Top target projects
          </div>
          <div className="ranking-list">
            {filteredProjects.slice(0, 300).map((project, index) => (
              <button
                key={project.id}
                className={`ranking-item ${selectedProject?.id === project.id ? "selected" : ""}`}
                onClick={() => setSelectedProjectId(project.id)}
              >
                <span className="rank">{index + 1}</span>
                <span>
                  <strong>{project.name}</strong>
                  <small>
                    {formatRankingSummary(project)}
                  </small>
                </span>
                <span className="score" style={{ color: opportunityTone(project).text }}>
                  {project.score}
                </span>
              </button>
            ))}
          </div>
        </section>

        <section className="rankings compact" aria-label="Top target areas">
          <div className="section-title">
            <MapPin size={16} aria-hidden="true" />
            Top target areas
          </div>
          {rankedAreas.slice(0, 5).map((area) => (
            <div className="area-row" key={area.corridor}>
              <span>{area.corridor}</span>
              <strong>{area.units.toLocaleString("en-IN")} units</strong>
            </div>
          ))}
        </section>
      </section>

      <section className="map-workspace" aria-label="Hyderabad map">
        <MapContainer
          center={[17.405, 78.355]}
          zoom={11}
          minZoom={9}
          scrollWheelZoom
          wheelPxPerZoomLevel={120}
          zoomSnap={0.5}
          zoomDelta={0.5}
          className="map"
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <MapSelectionClearer onClear={() => setSelectedProjectId(null)} />
          <MapZoomTracker onZoomChange={setMapZoom} />
          <SelectedProjectFocus project={selectedProject} />
          {markerProjects.filter((project) => project.id !== selectedProject?.id).map((project) => (
            <CircleMarker
              key={project.id}
              center={[project.lat, project.lng]}
              radius={markerRadius(project.totalUnits, mapZoom)}
              bubblingMouseEvents={false}
              pathOptions={{
                color: opportunityTone(project).stroke,
                fillColor: opportunityTone(project).fill,
                fillOpacity: mapZoom <= 10 ? 0.54 : 0.64,
                opacity: mapZoom <= 10 ? 0.82 : 0.94,
                weight: mapZoom <= 10 ? 1.6 : 2.1,
              }}
              eventHandlers={{
                click: (event) => {
                  L.DomEvent.stopPropagation(event.originalEvent);
                  setSelectedProjectId(project.id);
                },
              }}
            />
          ))}
          {selectedProject ? (
            <>
              <CircleMarker
                center={[selectedProject.lat, selectedProject.lng]}
                radius={markerRadius(selectedProject.totalUnits, mapZoom, true) + 5}
                bubblingMouseEvents={false}
                pathOptions={{
                  color: opportunityTone(selectedProject).halo,
                  fillOpacity: 0,
                  opacity: 0.72,
                  weight: 4,
                }}
              />
              <CircleMarker
                center={[selectedProject.lat, selectedProject.lng]}
                radius={markerRadius(selectedProject.totalUnits, mapZoom, true)}
                bubblingMouseEvents={false}
                pathOptions={{
                  color: "#fffaf2",
                  fillColor: opportunityTone(selectedProject).fill,
                  fillOpacity: 0.92,
                  opacity: 1,
                  weight: 4,
                }}
                eventHandlers={{
                  click: (event) => {
                    L.DomEvent.stopPropagation(event.originalEvent);
                    setSelectedProjectId(selectedProject.id);
                  },
                }}
              />
            </>
          ) : null}
          <SelectedProjectPopup project={selectedProject} />
        </MapContainer>

        {selectedProject ? (
          <aside className="detail-panel" aria-label="Selected project">
              <div className="detail-heading">
                <div>
                  <p className="eyebrow">{selectedProject.corridor}</p>
                  <h2>{selectedProject.name}</h2>
                </div>
                <span
                  className="detail-score"
                  style={{
                    background: opportunityTone(selectedProject).fill,
                    borderColor: opportunityTone(selectedProject).stroke,
                    color: opportunityTone(selectedProject).text,
                  }}
                >
                  {selectedProject.score}
                </span>
              </div>
              <div className="detail-grid">
                <Metric label="Units" value={formatUnits(selectedProject.totalUnits)} field={selectedProject.fields.totalUnits} />
                <Metric label="Avg flat" value={formatPrice(selectedProject.averageFlatPriceCr)} field={selectedProject.fields.averageFlatPriceCr} />
                <Metric label="Per sft" value={formatRate(selectedProject.pricePerSqft)} field={selectedProject.fields.pricePerSqft} />
                <Metric label="Possession" value={selectedProject.possessionYear.toString()} field={selectedProject.fields.possessionYear} />
              </div>
              <div className="detail-grid secondary">
                <Metric label="Status" value={statusLabel(selectedProject.status)} field={selectedProject.fields.status} />
                <Metric label="Segment" value={segmentLabel(selectedProject.segment)} field={selectedProject.fields.segment} />
                <Metric label="Price range" value={formatPriceRange(selectedProject.priceRangeCr)} field={selectedProject.fields.priceRangeCr} />
                <Metric label="Flat area" value={formatArea(selectedProject.flatAreaSqft)} field={selectedProject.fields.flatAreaSqft} />
              </div>
              {selectedProject.reraId ? <p className="rera-note">RERA: {selectedProject.reraId}</p> : null}
              <ConfidenceSummary project={selectedProject} />
              <DataQuality project={selectedProject} />
              <div className="source-list" aria-label="Project sources">
                <div className="section-title">Sources</div>
                {selectedProject.sources.map((source) => (
                  <a key={`${selectedProject.id}-${source.label}-${source.url}`} href={source.url} target="_blank" rel="noreferrer">
                    <span>{source.label}</span>
                    <small>{source.type}</small>
                    <ExternalLink size={14} aria-hidden="true" />
                  </a>
                ))}
              </div>
          </aside>
        ) : null}
      </section>
    </main>
  );
}

function MapSelectionClearer({ onClear }: { onClear: () => void }) {
  useMapEvents({
    click: onClear,
  });

  return null;
}

function MapZoomTracker({ onZoomChange }: { onZoomChange: (zoom: number) => void }) {
  const map = useMapEvents({
    zoomend: () => onZoomChange(map.getZoom()),
  });

  useEffect(() => {
    onZoomChange(map.getZoom());
  }, [map, onZoomChange]);

  return null;
}

function SelectedProjectFocus({ project }: { project?: ScoredProject }) {
  const map = useMap();

  useEffect(() => {
    if (!project) return;
    map.flyTo([project.lat, project.lng], Math.max(map.getZoom(), 12), {
      animate: true,
      duration: 0.55,
    });
  }, [map, project]);

  return null;
}

function Metric({ label, value, field }: { label: string; value: string; field?: ProvenanceField<unknown> }) {
  const confidence = confidenceLevel(field);

  return (
    <div className="metric" title={confidence ? `${label}: ${confidence} confidence` : undefined}>
      <span>{label}</span>
      <strong>
        {field ? <ConfidenceDot confidence={field.confidence} /> : null}
        {value}
      </strong>
    </div>
  );
}

function ConfidenceDot({ confidence }: { confidence: ProvenanceField<unknown>["confidence"] }) {
  return <i className={`confidence-dot ${confidence}`} aria-hidden="true" />;
}

function confidenceLevel(field?: ProvenanceField<unknown>) {
  if (!field) return undefined;
  return field.confidence === "medium" ? "mid" : field.confidence;
}

function formatUnits(value?: number) {
  if (value === undefined) return "Unavailable";
  return `${value.toLocaleString("en-IN")} units`;
}

function formatPrice(value?: number) {
  if (value === undefined) return "Unavailable";
  return `₹${value.toFixed(value >= 10 ? 0 : 2)} Cr`;
}

function formatPriceRange(value?: [number, number]) {
  if (!value) return "Unavailable";
  return `₹${value[0].toFixed(2)}-${value[1].toFixed(2)} Cr`;
}

function formatRate(value?: number) {
  if (value === undefined) return "Unavailable";
  return `₹${value.toLocaleString("en-IN")}/sft`;
}

function formatArea(value?: number) {
  if (value === undefined) return "Unavailable";
  return `${value.toLocaleString("en-IN")} sft`;
}

function fieldMeta(field?: ProvenanceField<unknown>) {
  if (!field) return undefined;
  return `${confidenceLevel(field)} confidence`;
}

function basisLabel(value: string) {
  return value.replace(/_/g, " ");
}

function collectFieldSources(fields: ProvenanceField<unknown>[]) {
  const byUrl = new Map<string, ProjectSource>();
  fields.flatMap((field) => field.sources).forEach((source) => {
    if (!byUrl.has(source.url)) byUrl.set(source.url, source);
  });
  return [...byUrl.values()];
}

function formatFieldValue(value: unknown) {
  return Array.isArray(value) ? value.join(" - ") : String(value);
}

function fieldLabel(value: string) {
  return basisLabel(value).replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function ConfidenceSummary({ project }: { project: ScoredProject }) {
  const rows = [
    ["Identity", project.confidence?.identity ?? "low"],
    ["Location", project.confidence?.location ?? "low"],
    ["Pricing", project.confidence?.pricing ?? "low"],
    ["Scale", project.confidence?.scale ?? "low"],
    ["Ranking", project.confidence?.ranking ?? "low"],
  ];

  return (
    <section className="confidence-summary" aria-label="Confidence summary">
      {rows.map(([label, band]) => (
        <div className={`confidence-pill ${band}`} key={label}>
          <span>{label}</span>
          <strong>{band}</strong>
        </div>
      ))}
      {project.dataMismatches?.length ? (
        <div className="mismatch-list">
          {project.dataMismatches.map((item) => {
            const field = project.fields[item.field as keyof typeof project.fields];
            const confidence = field?.confidence ?? (item.severity === "material" ? "low" : "medium");
            return (
              <div className="mismatch-row" key={`${item.field}-${item.sourceUrl}`}>
                <span>{fieldLabel(String(item.field))}</span>
                <strong>{formatFieldValue(item.verifiedValue)}</strong>
                <em>{confidence} confidence</em>
              </div>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}

function DataQuality({ project }: { project: ScoredProject }) {
  const rows = [
    ["Name", project.fields.name],
    ["Developer", project.fields.developer],
    ["Location", project.fields.location],
    ["Corridor", project.fields.corridor],
    ["Coordinates", project.fields.lat],
    ["Units", project.fields.totalUnits],
    ["Status", project.fields.status],
    ["Possession", project.fields.possessionYear],
    ["Avg flat", project.fields.averageFlatPriceCr],
    ["Price range", project.fields.priceRangeCr],
    ["Per sft", project.fields.pricePerSqft],
    ["Flat area", project.fields.flatAreaSqft],
    ["Segment", project.fields.segment],
  ].filter(([, field]) => field) as [string, ProvenanceField<unknown>][];

  return (
    <section className="data-quality" aria-label="Data quality">
      <div className="section-title">Data quality</div>
      <div className="quality-list">
        {rows.map(([label, field]) => {
          const sources = collectFieldSources([field]);
          return (
            <div className={`quality-row ${field.confidence}`} key={label}>
              <div>
                <strong>{label}</strong>
                <span>{basisLabel(field.basis)} · {field.confidence} confidence</span>
                {field.note ? <p>{field.note}</p> : null}
                {field.warnings?.map((warning) => <p className="warning" key={warning}>{warning}</p>)}
              </div>
              {sources.length > 0 ? (
                <div className="quality-sources">
                  {sources.map((source) => (
                    <a key={`${label}-${source.url}`} href={source.url} target="_blank" rel="noreferrer">
                      {source.type}
                    </a>
                  ))}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </section>
  );
}

const quartileTones = [
  { fill: "#f3a6a0", stroke: "#b8645f", text: "#8f342f", halo: "#7f2e2a" },
  { fill: "#f2c38f", stroke: "#b87938", text: "#8b5521", halo: "#7a471a" },
  { fill: "#eadf8f", stroke: "#a89a3d", text: "#766a1f", halo: "#665c1b" },
  { fill: "#a9d9bc", stroke: "#57916a", text: "#2f7044", halo: "#28623b" },
];

function createQuartileToneScale(projects: ScoredProject[]) {
  const rankById = new Map(projects.map((project, index) => [project.id, index]));
  const count = Math.max(projects.length, 1);

  return (project: ScoredProject) => {
    const rank = rankById.get(project.id) ?? count - 1;
    const percentile = (rank + 1) / count;

    if (percentile <= 0.25) return quartileTones[0];
    if (percentile <= 0.5) return quartileTones[1];
    if (percentile <= 0.75) return quartileTones[2];
    return quartileTones[3];
  };
}

function formatRankingSummary(project: ScoredProject) {
  const priceSummary =
    project.averageFlatPriceCr !== undefined && project.pricePerSqft !== undefined
      ? `${formatPrice(project.averageFlatPriceCr)} avg flat · ${formatRate(project.pricePerSqft)}`
      : "Pricing not sourced";

  return `${priceSummary} · ${project.rankReason}`;
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function SelectedProjectPopup({ project }: { project?: ScoredProject }) {
  const map = useMap();

  useEffect(() => {
    if (!project) {
      map.closePopup();
      return;
    }

    const popup = L.popup({
      autoPan: true,
      className: "opportunity-popup",
      closeButton: false,
      maxWidth: 260,
      offset: L.point(0, -6),
    })
      .setLatLng([project.lat, project.lng])
      .setContent(
        `<div class="popup-card">
          <strong>${escapeHtml(project.name)}</strong>
          <span>${escapeHtml(project.developer)}</span>
          <dl>
            ${popupMetric("Units", formatUnits(project.totalUnits), project.fields.totalUnits)}
            ${popupMetric("Avg flat", formatPrice(project.averageFlatPriceCr), project.fields.averageFlatPriceCr)}
            ${popupMetric("Per sft", formatRate(project.pricePerSqft), project.fields.pricePerSqft)}
            ${popupMetric("Price range", formatPriceRange(project.priceRangeCr), project.fields.priceRangeCr)}
            ${popupMetric("Flat area", formatArea(project.flatAreaSqft), project.fields.flatAreaSqft)}
            <div title="${escapeHtml(fieldMeta(project.fields.status) ?? "")}"><dt>Status</dt><dd>${statusLabel(project.status)}</dd></div>
            <div title="${escapeHtml(fieldMeta(project.fields.segment) ?? "")}"><dt>Segment</dt><dd>${segmentLabel(project.segment)}</dd></div>
            <div title="${escapeHtml(fieldMeta(project.fields.possessionYear) ?? "")}"><dt>Possession</dt><dd>${project.possessionYear}</dd></div>
            <div><dt>Score</dt><dd>${project.score}</dd></div>
          </dl>
          ${project.reraId ? `<span class="popup-rera">RERA: ${escapeHtml(project.reraId)}</span>` : ""}
          <a href="${escapeHtml(project.sources[0]?.url ?? marketContext.sourceUrl)}" target="_blank" rel="noreferrer">Primary source</a>
        </div>`,
      );

    popup.openOn(map);

    return () => {
      map.closePopup(popup);
    };
  }, [map, project]);

  return null;
}

function popupMetric(label: string, value: string, field?: ProvenanceField<unknown>) {
  const confidence = field ? field.confidence : undefined;
  const title = fieldMeta(field) ?? "";
  const dot = confidence ? `<i class="confidence-dot ${confidence}" aria-hidden="true"></i>` : "";

  return `<div title="${escapeHtml(title)}"><dt>${escapeHtml(label)}</dt><dd>${dot}${escapeHtml(value)}</dd></div>`;
}

export default App;
