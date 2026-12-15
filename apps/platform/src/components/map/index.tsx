"use client";

import dynamic from "next/dynamic";
import type { MapPin } from "./types";

export type { MapPin };

// Leaflet touches `window` on import, so the map renders in the browser only.
const LeafletMap = dynamic(() => import("./leaflet-map"), {
  ssr: false,
  loading: () => <div className="h-full w-full animate-pulse rounded-2xl bg-stone-100" />,
});

export function SiteMap({ pins, className }: { pins: MapPin[]; className?: string }) {
  return (
    <div className={className ?? "h-[520px]"}>
      <LeafletMap pins={pins} className="h-full" />
    </div>
  );
}

export function MapLegend({ items }: { items: { color: string; label: string; count?: number }[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-stone-600">
      {items.map((i) => (
        <span key={i.label} className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: i.color }} />
          {i.label}
          {i.count != null && <span className="text-stone-400">{i.count}</span>}
        </span>
      ))}
    </div>
  );
}
