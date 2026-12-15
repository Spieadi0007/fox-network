"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useCallback, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Crosshair, Layers, Plus } from "lucide-react";
import { STAGE_COLOR, SITE_COLOR } from "@/lib/maps";
import type { MapStyle } from "./map-canvas";
import type { LiveJob, LiveMapProps, LiveTech, Tone } from "./types";

export type { LiveJob, LiveMapProps, LiveSite, LiveTech, Kpi } from "./types";

// Leaflet touches `window` on import, so the map itself renders in the browser only.
const MapCanvas = dynamic(() => import("./map-canvas"), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse bg-stone-800/90" />,
});

const STYLE_KEY = "fox-map-style";
// The chosen map style is remembered on this device.
const styleListeners = new Set<() => void>();
function subscribeStyle(cb: () => void) {
  styleListeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    styleListeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}
function readStyle(): MapStyle {
  const v = localStorage.getItem(STYLE_KEY);
  return v === "light" || v === "streets" ? v : "dark";
}
function setStyle(s: MapStyle) {
  localStorage.setItem(STYLE_KEY, s);
  styleListeners.forEach((cb) => cb());
}

const STYLES: { id: MapStyle; label: string }[] = [
  { id: "dark", label: "Dark" },
  { id: "light", label: "Light" },
  { id: "streets", label: "Streets" },
];

const TONE: Record<Tone, string> = {
  good: "bg-emerald-50 text-emerald-700",
  warn: "bg-amber-50 text-amber-700",
  bad: "bg-red-50 text-red-700",
  neutral: "bg-stone-100 text-stone-600",
};

const LEGEND: { color: string; label: string }[] = [
  { color: STAGE_COLOR.unassigned, label: "Needs a technician" },
  { color: STAGE_COLOR.offered, label: "Offered, awaiting accept" },
  { color: STAGE_COLOR.accepted, label: "Accepted" },
  { color: STAGE_COLOR.en_route, label: "Technician en route" },
  { color: STAGE_COLOR.on_site, label: "Technician on site" },
  { color: SITE_COLOR, label: "Site, nothing open" },
];

function StagePill({ job }: { job: LiveJob }) {
  const c = STAGE_COLOR[job.stage];
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium"
      style={{ background: `${c}1f`, color: c }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: c }} />
      {job.stageLabel}
    </span>
  );
}

function JobCard({ job, placed, onFocus }: { job: LiveJob; placed: boolean; onFocus: () => void }) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onFocus}
      onKeyDown={(e) => (e.key === "Enter" ? onFocus() : null)}
      className="cursor-pointer rounded-xl border border-stone-200 bg-white px-3.5 py-3 transition hover:border-stone-300 hover:shadow-sm"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="min-w-0 truncate text-[13px] font-semibold text-stone-900">{job.title}</span>
        <StagePill job={job} />
      </div>
      <div className="mt-1 flex flex-wrap gap-x-2.5 gap-y-0.5 text-[12px] text-stone-500">
        <span>{job.siteName ? `${job.siteName}${job.city ? `, ${job.city}` : ""}` : "No site set"}</span>
        {job.tier && <span>{job.tier}</span>}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px]">
        {job.techName ? (
          <span className="text-stone-700">👷 {job.techName}</span>
        ) : (
          <span className="text-stone-400">No technician yet</span>
        )}
        {job.sla && (
          <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ${TONE[job.sla.tone]}`}>
            {job.sla.label}
          </span>
        )}
        {job.siteId && !placed && <span className="text-[11px] text-amber-600">Not on map</span>}
        <span className="ml-auto flex gap-2.5">
          {job.navigate && (
            <a
              href={job.navigate}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="font-medium text-indigo-600 hover:underline"
            >
              Navigate
            </a>
          )}
          <Link href={job.href} onClick={(e) => e.stopPropagation()} className="font-medium text-indigo-600 hover:underline">
            Open
          </Link>
        </span>
      </div>
    </div>
  );
}

function TechCard({ tech, onFocus }: { tech: LiveTech; onFocus: () => void }) {
  const initials = tech.name
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onFocus}
      onKeyDown={(e) => (e.key === "Enter" ? onFocus() : null)}
      className="flex cursor-pointer items-center gap-3 rounded-xl border border-stone-200 bg-white px-3.5 py-3 transition hover:border-stone-300"
    >
      <span
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[12px] font-bold text-white ${
          tech.job ? "bg-indigo-500" : "bg-emerald-600"
        }`}
      >
        {initials}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-semibold text-stone-900">{tech.name}</span>
        <span className="block truncate text-[12px] text-stone-500">
          {tech.job ? `${tech.job.stageLabel}: ${tech.job.title}${tech.job.siteName ? ` · ${tech.job.siteName}` : ""}` : "No open job"}
        </span>
      </span>
      <span
        className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${
          tech.job ? "bg-indigo-50 text-indigo-700" : "bg-emerald-50 text-emerald-700"
        }`}
      >
        {tech.job ? "On a job" : "Available"}
      </span>
    </div>
  );
}

export function LiveMap({
  sites,
  jobs,
  techs = [],
  kpis,
  tabs,
  jobsLabel = "Live jobs",
  addLocationHref,
  emptyJobs = "No open jobs.",
  compact = false,
  legend = LEGEND,
}: LiveMapProps) {
  const style = useSyncExternalStore(subscribeStyle, readStyle, () => "dark" as MapStyle);
  const [tab, setTab] = useState(tabs[0]);
  const [fitTick, setFitTick] = useState(0);
  const [focus, setFocus] = useState<{ id: string; tick: number } | null>(null);
  const [placed, setPlaced] = useState<{ ids: Set<string>; locating: boolean }>({
    ids: new Set(),
    locating: false,
  });

  const router = useRouter();
  const onPlaced = useCallback((ids: Set<string>, locating: boolean) => setPlaced({ ids, locating }), []);
  const focusSite = (siteId: string | null, fallbackHref?: string) => {
    if (siteId && placed.ids.has(siteId)) setFocus((f) => ({ id: siteId, tick: (f?.tick ?? 0) + 1 }));
    else if (fallbackHref) router.push(fallbackHref);
  };

  const unplaced = sites.length - placed.ids.size;
  const queue = jobs.filter((j) => j.stage === "unassigned" || j.stage === "offered");
  const list = tab === "queue" ? queue : jobs;
  const tabLabel = { jobs: jobsLabel, techs: "Technicians", queue: "Unassigned" } as const;

  const mapBox = (
    <div className={`relative overflow-hidden ${compact ? "h-[52dvh] min-h-[320px] rounded-2xl" : "h-full"}`}>
      <MapCanvas sites={sites} jobs={jobs} techs={techs} style={style} fitTick={fitTick} focus={focus} onPlaced={onPlaced} />

      {/* Toolbar */}
      <div className="absolute left-14 top-3 z-[500] flex flex-wrap gap-2">
        {addLocationHref && (
          <Link
            href={addLocationHref}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white px-3 text-[12px] font-semibold text-stone-800 shadow-lg ring-1 ring-black/5 hover:bg-stone-50"
          >
            <Plus className="h-3.5 w-3.5" /> Add location
          </Link>
        )}
        <button
          type="button"
          onClick={() => setFitTick((t) => t + 1)}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white px-3 text-[12px] font-semibold text-stone-800 shadow-lg ring-1 ring-black/5 hover:bg-stone-50"
        >
          <Crosshair className="h-3.5 w-3.5" /> Fit all
        </button>
        <div className="inline-flex h-8 items-center rounded-lg bg-white p-0.5 shadow-lg ring-1 ring-black/5">
          <Layers className="mx-1.5 h-3.5 w-3.5 text-stone-400" />
          {STYLES.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStyle(s.id)}
              className={`h-7 rounded-md px-2 text-[12px] font-medium ${
                style === s.id ? "bg-stone-900 text-white" : "text-stone-600 hover:bg-stone-100"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* Legend */}
      {!compact && (
        <div className="absolute bottom-4 left-3 z-[500] flex flex-col gap-1 rounded-xl bg-stone-950/85 px-3 py-2.5 text-[11.5px] text-stone-300 shadow-lg backdrop-blur">
          {legend.map((l) => (
            <span key={l.label} className="inline-flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: l.color }} />
              {l.label}
            </span>
          ))}
          <span className="mt-0.5 text-[10.5px] text-stone-500">Pulsing pin: needs a technician or SLA overdue</span>
        </div>
      )}

      {(placed.locating || unplaced > 0) && (
        <div className="pointer-events-none absolute bottom-4 right-3 z-[500] rounded-full bg-white/95 px-3 py-1.5 text-[12px] text-stone-600 shadow-lg">
          {placed.locating ? "Locating sites…" : `${unplaced} site${unplaced === 1 ? "" : "s"} not on the map: no usable address`}
        </div>
      )}
    </div>
  );

  const side = (
    <aside className={`flex min-h-0 flex-col ${compact ? "" : "border-l border-stone-200 bg-stone-50"}`}>
      {kpis.length > 0 && (
        <div className={`grid grid-cols-2 gap-2 ${compact ? "py-3" : "p-3"}`}>
          {kpis.map((k) => (
            <div key={k.label} className="rounded-xl border border-stone-200 bg-white px-3 py-2.5">
              <div className="text-[19px] font-semibold tabular-nums text-stone-900">
                {k.value}
                {k.sub && <span className="ml-1 text-[13px] font-normal text-stone-400">{k.sub}</span>}
              </div>
              <div className="text-[10.5px] font-medium uppercase tracking-wider text-stone-400">{k.label}</div>
            </div>
          ))}
        </div>
      )}
      {tabs.length > 1 && (
        <div className={`flex gap-1 border-b border-stone-200 ${compact ? "" : "px-3"}`}>
          {tabs.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`-mb-px border-b-2 px-2.5 py-2 text-[13px] font-semibold ${
                tab === t ? "border-indigo-500 text-stone-900" : "border-transparent text-stone-400 hover:text-stone-600"
              }`}
            >
              {tabLabel[t]}
              {t === "queue" && queue.length > 0 && (
                <span className="ml-1.5 rounded-full bg-red-50 px-1.5 text-[11px] text-red-600">{queue.length}</span>
              )}
            </button>
          ))}
        </div>
      )}
      <div className={`flex flex-1 flex-col gap-2 overflow-y-auto ${compact ? "py-3" : "p-3"}`}>
        {tab === "techs" ? (
          techs.length === 0 ? (
            <p className="py-10 text-center text-sm text-stone-400">No technicians yet.</p>
          ) : (
            techs.map((t) => <TechCard key={t.id} tech={t} onFocus={() => focusSite(t.job?.siteId ?? null)} />)
          )
        ) : list.length === 0 ? (
          <p className="py-10 text-center text-sm text-stone-400">
            {tab === "queue" ? "Nothing waiting for a technician." : emptyJobs}
          </p>
        ) : (
          list.map((j) => (
            <JobCard
              key={j.id}
              job={j}
              placed={placed.locating || (!!j.siteId && placed.ids.has(j.siteId))}
              onFocus={() => focusSite(j.siteId, j.href)}
            />
          ))
        )}
      </div>
    </aside>
  );

  if (compact) {
    return (
      <div className="flex flex-col">
        {mapBox}
        {side}
      </div>
    );
  }
  return (
    <div className="grid h-[calc(100dvh-170px)] min-h-[560px] grid-cols-1 overflow-hidden rounded-2xl border border-stone-200 bg-white lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="h-[55vh] lg:h-full">{mapBox}</div>
      {side}
    </div>
  );
}
