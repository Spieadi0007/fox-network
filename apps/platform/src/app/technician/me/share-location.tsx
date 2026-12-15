"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MapPin } from "lucide-react";
import { setMyPosition } from "@fox/supabase/actions/dispatch";

/** Sends the phone's position so dispatch can offer the nearest jobs. */
export function ShareLocation({ lastShared }: { lastShared: string | null }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [locating, setLocating] = useState(false);

  function share() {
    if (!("geolocation" in navigator)) {
      setMsg("This browser can't share a position.");
      return;
    }
    setLocating(true);
    setMsg(null);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocating(false);
        start(async () => {
          const res = await setMyPosition(p.coords.latitude, p.coords.longitude);
          setMsg(res.ok ? "Position shared" : "Couldn't save your position. Try again.");
          router.refresh();
        });
      },
      (e) => {
        setLocating(false);
        setMsg(e.code === e.PERMISSION_DENIED ? "Location is blocked. Allow it for this site in your browser settings." : "Couldn't get your position. Try again outside.");
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    );
  }

  const busy = locating || pending;
  return (
    <div>
      <button
        type="button"
        onClick={share}
        disabled={busy}
        className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-stone-200 bg-white text-sm font-semibold text-stone-800 disabled:opacity-60"
      >
        <MapPin className="h-4 w-4" />
        {busy ? "Locating…" : "Share my location"}
      </button>
      <p className="mt-2 text-[12px] text-stone-500">
        {msg ??
          (lastShared
            ? `Last shared ${new Date(lastShared).toLocaleString("en-GB", { timeZone: "Europe/Paris", dateStyle: "medium", timeStyle: "short" })}. Jobs are offered to whoever is nearest.`
            : "Jobs are offered to the nearest technician. Share where you are when you start your day.")}
      </p>
    </div>
  );
}
