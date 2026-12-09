"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Loader2, MapPin } from "lucide-react";
import { cn } from "@/lib/cn";
import type { Place } from "@/app/api/places/route";

/**
 * A text box that suggests European cities or street addresses as you type
 * (OpenStreetMap, through /api/places). Picking a suggestion hands the whole
 * place back; typing without picking still keeps the text, so the form works
 * even when the lookup is down or doesn't know a small village.
 */
export function PlaceInput({
  id,
  name,
  kind,
  label,
  placeholder,
  optional,
  hint,
  noResults,
  defaultValue = "",
  near,
  lang,
  error,
  disabled,
  onPick,
  onType,
  inputClassName,
  labelClassName,
}: {
  id: string;
  name: string;
  kind: "city" | "address";
  label: string;
  placeholder?: string;
  optional?: string;
  hint?: string;
  noResults: string;
  defaultValue?: string;
  near?: { lat: number; lon: number } | null;
  lang: string;
  error?: string;
  disabled?: boolean;
  onPick: (place: Place) => void;
  onType?: (text: string) => void;
  inputClassName: string;
  labelClassName: string;
}) {
  const [text, setText] = useState(defaultValue);
  const [places, setPlaces] = useState<Place[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(-1);
  const [searched, setSearched] = useState(false);
  // Set when a suggestion was just chosen, so filling the box with it
  // doesn't immediately search again.
  const picked = useRef(false);
  const listId = useId();
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (picked.current) {
      picked.current = false;
      return;
    }
    const q = text.trim();
    if (q.length < 2) {
      setPlaces([]);
      setSearched(false);
      return;
    }
    const ctrl = new AbortController();
    // Wait for a pause in typing: one request per word, not per letter.
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ kind, q, lang });
        if (near) {
          params.set("lat", String(near.lat));
          params.set("lon", String(near.lon));
        }
        const res = await fetch(`/api/places?${params}`, { signal: ctrl.signal });
        const data = (await res.json()) as { places: Place[] };
        setPlaces(data.places ?? []);
        setActive(-1);
        setSearched(true);
      } catch {
        // Aborted by the next keystroke, or offline: keep what's typed.
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [text, kind, lang, near]);

  // Close when focus or a click goes elsewhere.
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, []);

  function choose(place: Place) {
    picked.current = true;
    setText(place.label);
    setOpen(false);
    setPlaces([]);
    onPick(place);
  }

  const showList = open && text.trim().length >= 2 && (places.length > 0 || (searched && !loading));

  return (
    <div ref={boxRef} className="relative">
      <label htmlFor={id} className={labelClassName}>
        {label}
        {optional && <span className="ml-1.5 font-normal text-stone-400">({optional})</span>}
      </label>
      <div className="relative">
        <MapPin className="pointer-events-none absolute left-3 top-1/2 mt-[3px] h-4 w-4 -translate-y-1/2 text-stone-400" />
        <input
          id={id}
          name={name}
          type="text"
          autoComplete="off"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
          placeholder={placeholder}
          value={text}
          disabled={disabled}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
            onType?.(e.target.value);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (!showList || places.length === 0) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((i) => (i + 1) % places.length);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((i) => (i <= 0 ? places.length - 1 : i - 1));
            } else if (e.key === "Enter" && active >= 0) {
              e.preventDefault();
              choose(places[active]);
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
          className={cn(inputClassName, "pl-9 pr-9", disabled && "cursor-not-allowed bg-stone-50 text-stone-400")}
        />
        {loading && (
          <Loader2 className="absolute right-3 top-1/2 mt-[3px] h-4 w-4 -translate-y-1/2 animate-spin text-stone-400" />
        )}
      </div>

      {showList && (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-20 mt-1.5 max-h-72 w-full overflow-auto rounded-xl border border-stone-200 bg-white py-1 shadow-xl shadow-stone-200/60"
        >
          {places.length === 0 ? (
            <li className="px-3.5 py-2.5 text-sm text-stone-500">{noResults}</li>
          ) : (
            places.map((p, i) => (
              <li
                key={`${p.label}-${p.detail}-${i}`}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                // mousedown, not click: it fires before the input loses focus.
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(p);
                }}
                onMouseEnter={() => setActive(i)}
                className={cn(
                  "cursor-pointer px-3.5 py-2.5",
                  i === active ? "bg-stone-100" : "hover:bg-stone-50",
                )}
              >
                <p className="text-sm font-medium text-stone-900">{p.label}</p>
                {p.detail && <p className="text-xs text-stone-500">{p.detail}</p>}
              </li>
            ))
          )}
        </ul>
      )}

      {error ? (
        <p id={`${id}-error`} className="mt-1.5 text-xs text-red-600">
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className="mt-1.5 text-xs text-stone-400">
            {hint}
          </p>
        )
      )}
    </div>
  );
}
