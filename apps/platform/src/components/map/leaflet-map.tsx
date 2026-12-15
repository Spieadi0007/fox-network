"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useMemo, useState } from "react";
import { CircleMarker, MapContainer, Popup, TileLayer, useMap } from "react-leaflet";
import type { LatLngBoundsExpression } from "leaflet";
import { locateMissingSites } from "@fox/supabase/actions/geocode";
import type { MapPin } from "./types";

const PARIS: [number, number] = [48.8566, 2.3522];

function FitBounds({ points }: { points: [number, number][] }) {
  const map = useMap();
  const key = points.map((p) => p.join(",")).join(";");
  useEffect(() => {
    if (points.length === 0) return;
    if (points.length === 1) {
      map.setView(points[0], 13);
      return;
    }
    map.fitBounds(points as LatLngBoundsExpression, { padding: [40, 40], maxZoom: 14 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, key]);
  return null;
}

export default function LeafletMap({ pins, className }: { pins: MapPin[]; className?: string }) {
  // Sites with no coordinates yet are looked up once the map is open, a few
  // at a time, and appear as they are found.
  const missing = useMemo(
    () => [
      ...new Set(
        pins
          .filter((p) => (p.lat == null || p.lng == null) && p.locationId)
          .map((p) => p.locationId as string),
      ),
    ],
    [pins],
  );
  const missingKey = missing.join(",");
  const [lookup, setLookup] = useState<{
    key: string;
    found: Record<string, { lat: number; lng: number }>;
  }>({ key: "", found: {} });
  const locating = missing.length > 0 && lookup.key !== missingKey;
  const found = lookup.found;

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

  const placed = pins
    .map((p) => {
      const f = p.locationId ? found[p.locationId] : undefined;
      const lat = p.lat ?? f?.lat ?? null;
      const lng = p.lng ?? f?.lng ?? null;
      return lat != null && lng != null ? { ...p, lat, lng } : null;
    })
    .filter(Boolean) as (MapPin & { lat: number; lng: number })[];
  const unplaced = pins.length - placed.length;

  // Pins at the same spot are fanned out slightly so each stays clickable.
  const seen = new Map<string, number>();
  const shown = placed.map((p) => {
    const k = `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
    const n = seen.get(k) ?? 0;
    seen.set(k, n + 1);
    if (n === 0) return p;
    const a = n * 2.4;
    return { ...p, lat: p.lat + Math.sin(a) * 0.0004 * n, lng: p.lng + Math.cos(a) * 0.0006 * n };
  });
  // Big pins (jobs) are drawn last so site dots never cover them.
  shown.sort((a, b) => (a.size ?? 9) - (b.size ?? 9));

  return (
    <div className={`relative overflow-hidden rounded-2xl border border-stone-200 ${className ?? "h-[520px]"}`}>
      <MapContainer center={PARIS} zoom={6} scrollWheelZoom className="h-full w-full" style={{ zIndex: 0 }}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <FitBounds points={placed.map((p) => [p.lat, p.lng])} />
        {shown.map((p) => (
          <CircleMarker
            key={p.id}
            center={[p.lat, p.lng]}
            radius={p.size ?? 9}
            pathOptions={{ color: "#fff", weight: 2, fillColor: p.color, fillOpacity: 0.95 }}
          >
            <Popup>
              <div className="min-w-[180px] text-[13px]">
                <div className="font-semibold text-stone-900">{p.title}</div>
                {p.lines?.map((l, i) => (
                  <div key={i} className="text-stone-500">{l}</div>
                ))}
                {(p.href || p.navigate) && (
                  <div className="mt-2 flex gap-3">
                    {p.href && (
                      <a href={p.href} className="font-medium text-blue-600">
                        {p.hrefLabel ?? "Open"}
                      </a>
                    )}
                    {p.navigate && (
                      <a href={p.navigate} target="_blank" rel="noreferrer" className="font-medium text-blue-600">
                        Navigate
                      </a>
                    )}
                  </div>
                )}
              </div>
            </Popup>
          </CircleMarker>
        ))}
      </MapContainer>
      {(locating || unplaced > 0) && (
        <div className="pointer-events-none absolute bottom-3 left-3 z-[400] rounded-full bg-white/95 px-3 py-1.5 text-[12px] text-stone-600 shadow-sm">
          {locating
            ? `Locating ${missing.length} site${missing.length === 1 ? "" : "s"}…`
            : `${unplaced} not on the map: no usable address`}
        </div>
      )}
    </div>
  );
}
