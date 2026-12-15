"use client";

import "leaflet/dist/leaflet.css";
import "./map.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { divIcon, type LatLngBoundsExpression, type Marker as LMarker } from "leaflet";
import { MapContainer, Marker, Polyline, Popup, TileLayer, useMap } from "react-leaflet";
import { locateMissingSites } from "@fox/supabase/actions/geocode";
import { STAGE_COLOR, SITE_COLOR, STAGE_RANK } from "@/lib/maps";
import type { LiveJob, LiveSite, LiveTech } from "./types";

export type MapStyle = "dark" | "light" | "streets";

const TILES: Record<MapStyle, { url: string; ref?: string; attribution: string }> = {
  dark: {
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}",
    ref: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
    attribution: "Tiles &copy; Esri, HERE, Garmin, &copy; OpenStreetMap contributors",
  },
  light: {
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}",
    ref: "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}",
    attribution: "Tiles &copy; Esri, HERE, Garmin, &copy; OpenStreetMap contributors",
  },
  streets: {
    url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  },
};

const PARIS: [number, number] = [48.8566, 2.3522];

type Placed = LiveSite & { lat: number; lng: number };

/** Moves the map when asked: fit everything, or fly to one site and open it. */
function Controller({
  placed,
  fitTick,
  focus,
  markers,
}: {
  placed: Placed[];
  fitTick: number;
  focus: { id: string; tick: number } | null;
  markers: React.RefObject<Record<string, LMarker | null>>;
}) {
  const map = useMap();
  const key = placed.map((p) => p.id).join(",");
  useEffect(() => {
    if (placed.length === 0) return;
    if (placed.length === 1) map.setView([placed[0].lat, placed[0].lng], 13);
    else
      map.fitBounds(placed.map((p) => [p.lat, p.lng]) as LatLngBoundsExpression, {
        padding: [48, 48],
        maxZoom: 14,
      });
    // Refit when the set of placed sites changes or "Fit all" is pressed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, key, fitTick]);
  useEffect(() => {
    if (!focus) return;
    const p = placed.find((s) => s.id === focus.id);
    if (!p) return;
    map.flyTo([p.lat, p.lng], Math.max(map.getZoom(), 14), { duration: 0.6 });
    const t = setTimeout(() => markers.current?.[p.id]?.openPopup(), 650);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.tick]);
  return null;
}

export default function MapCanvas({
  sites,
  jobs,
  techs = [],
  style,
  fitTick,
  focus,
  onPlaced,
}: {
  sites: LiveSite[];
  jobs: LiveJob[];
  techs?: LiveTech[];
  style: MapStyle;
  fitTick: number;
  focus: { id: string; tick: number } | null;
  onPlaced: (ids: Set<string>, locating: boolean) => void;
}) {
  const markers = useRef<Record<string, LMarker | null>>({});

  // Sites with no coordinates are looked up once the map opens, a few at a
  // time, and appear as they're found.
  const missing = useMemo(
    () => sites.filter((s) => s.lat == null || s.lng == null).map((s) => s.id),
    [sites],
  );
  const missingKey = missing.join(",");
  const [lookup, setLookup] = useState<{ key: string; found: Record<string, { lat: number; lng: number }> }>({
    key: "",
    found: {},
  });
  const locating = missing.length > 0 && lookup.key !== missingKey;

  useEffect(() => {
    if (missing.length === 0) return;
    let live = true;
    locateMissingSites(missing)
      .then((rows) => rows, () => [])
      .then((rows) => {
        if (!live) return;
        setLookup({
          key: missingKey,
          found: Object.fromEntries(rows.map((r) => [r.id, { lat: r.lat, lng: r.lng }])),
        });
      });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missingKey]);

  const placed = sites
    .map((s) => {
      const f = lookup.found[s.id];
      const lat = s.lat ?? f?.lat ?? null;
      const lng = s.lng ?? f?.lng ?? null;
      return lat != null && lng != null ? { ...s, lat, lng } : null;
    })
    .filter(Boolean) as Placed[];

  const placedKey = placed.map((p) => p.id).join(",");
  useEffect(() => {
    onPlaced(new Set(placed.map((p) => p.id)), locating);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [placedKey, locating]);

  const jobsAt = useMemo(() => {
    const m = new Map<string, LiveJob[]>();
    for (const j of jobs) {
      if (!j.siteId) continue;
      m.set(j.siteId, [...(m.get(j.siteId) ?? []), j]);
    }
    for (const list of m.values()) list.sort((a, b) => STAGE_RANK[a.stage] - STAGE_RANK[b.stage]);
    return m;
  }, [jobs]);

  const tiles = TILES[style];

  return (
    <div className={`fox-map h-full w-full ${style === "dark" ? "dark" : ""}`}>
      <MapContainer
        center={PARIS}
        zoom={6}
        maxZoom={17}
        scrollWheelZoom
        className="h-full w-full"
        style={{ zIndex: 0, background: style === "dark" ? "#0b0b10" : "#f5f5f4" }}
      >
        <TileLayer key={style} url={tiles.url} attribution={tiles.attribution} maxZoom={17} />
        {tiles.ref && <TileLayer key={`${style}-ref`} url={tiles.ref} maxZoom={17} />}
        <Controller placed={placed} fitTick={fitTick} focus={focus} markers={markers} />
        {techs.map((t) => {
          if (t.lat == null || t.lng == null) return null;
          const site = t.job?.siteId ? placed.find((p) => p.id === t.job!.siteId) : null;
          const color = t.job ? "#3b82f6" : "#10b981";
          const initials = t.name
            .split(/\s+/)
            .map((w) => w[0] ?? "")
            .join("")
            .slice(0, 2)
            .toUpperCase()
            .replace(/[<>&"]/g, "");
          const icon = divIcon({
            className: "",
            html: `<div class="fox-tech${t.live ? " live" : ""}" style="background:${color}">${initials}</div>`,
            iconSize: [26, 26],
            iconAnchor: [13, 13],
            popupAnchor: [0, -14],
          });
          return (
            <span key={`tech-${t.id}`}>
              {site && t.job?.moving && (
                <Polyline
                  positions={[
                    [t.lat, t.lng],
                    [site.lat, site.lng],
                  ]}
                  pathOptions={{ color, weight: 2.5, dashArray: "6 6", opacity: 0.85 }}
                />
              )}
              <Marker position={[t.lat, t.lng]} icon={icon} zIndexOffset={2000}>
                <Popup>
                  <div className="text-[14px] font-semibold">{t.name}</div>
                  <div className="mt-0.5 text-[12px] opacity-60">
                    {t.job ? `${t.job.stageLabel} · ${t.job.title}` : "Available"}
                    {t.live ? " · live position" : " · at base"}
                  </div>
                </Popup>
              </Marker>
            </span>
          );
        })}
        {placed.map((s) => {
          const here = jobsAt.get(s.id) ?? [];
          const top = here[0];
          const color = top ? STAGE_COLOR[top.stage] : SITE_COLOR;
          const alert = here.some((j) => j.stage === "unassigned" || j.sla?.tone === "bad");
          const selected = focus?.id === s.id;
          const icon = divIcon({
            className: "",
            html: `<div class="fox-pin${alert ? " alert" : ""}${selected ? " sel" : ""}" style="background:${color}"><span>${s.initial
              .replace(/[<>&"]/g, "")
              .slice(0, 1)}</span></div>`,
            iconSize: [28, 28],
            iconAnchor: [14, 28],
            popupAnchor: [0, -26],
          });
          return (
            <Marker
              key={s.id}
              position={[s.lat, s.lng]}
              icon={icon}
              zIndexOffset={top ? 1000 - STAGE_RANK[top.stage] * 100 : 0}
              ref={(m) => {
                markers.current[s.id] = m;
              }}
            >
              <Popup>
                <div className="text-[14px] font-semibold">{s.name}</div>
                {s.sub && <div className="mt-0.5 text-[12px] opacity-60">{s.sub}</div>}
                {here.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {here.map((j) => (
                      <li key={j.id} className="flex items-center gap-2 text-[12px]">
                        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: STAGE_COLOR[j.stage] }} />
                        <a href={j.href} className="truncate font-medium hover:underline" style={{ color: "inherit" }}>
                          {j.title}
                        </a>
                        <span className="shrink-0 opacity-60">
                          {j.stageLabel}
                          {j.sla ? ` · ${j.sla.label}` : ""}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {s.href && (
                    <a href={s.href} className="rounded-md border border-current/20 px-2 py-1 text-[12px] font-medium" style={{ color: "inherit" }}>
                      Open
                    </a>
                  )}
                  {s.navigate && (
                    <a href={s.navigate} target="_blank" rel="noreferrer" className="rounded-md bg-indigo-500 px-2 py-1 text-[12px] font-medium !text-white">
                      Navigate
                    </a>
                  )}
                  {s.newRequestHref && (
                    <a href={s.newRequestHref} className="rounded-md bg-indigo-500 px-2 py-1 text-[12px] font-medium !text-white">
                      + New request
                    </a>
                  )}
                </div>
              </Popup>
            </Marker>
          );
        })}
      </MapContainer>
    </div>
  );
}
