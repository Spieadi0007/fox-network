"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { MAX_QUALIFICATIONS, MAX_QUALIFICATION_LENGTH } from "./documents";

/**
 * A list the technician builds by typing: one qualification, Enter (or Add),
 * the next. The common ones are suggested as they type, but anything goes.
 *
 * Each entry is posted as its own `qualifications` field. The box being typed
 * in is one too, so a last entry typed but never added still counts.
 */
export function QualificationsInput({
  label,
  placeholder,
  addLabel,
  removeLabel,
  suggestions,
  initial = [],
  inputClassName,
  labelClassName,
}: {
  label: string;
  placeholder: string;
  addLabel: string;
  removeLabel: (name: string) => string;
  suggestions: string[];
  initial?: string[];
  inputClassName: string;
  labelClassName: string;
}) {
  const [items, setItems] = useState<string[]>(initial);
  const [draft, setDraft] = useState("");
  const full = items.length >= MAX_QUALIFICATIONS;

  function add() {
    const value = draft.trim().slice(0, MAX_QUALIFICATION_LENGTH);
    if (!value || full) return;
    if (!items.some((i) => i.toLowerCase() === value.toLowerCase())) {
      setItems([...items, value]);
    }
    setDraft("");
  }

  return (
    <div>
      <label htmlFor="tech-qualification" className={labelClassName}>
        {label}
      </label>

      {items.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-2">
          {items.map((item, i) => (
            <li
              key={item}
              className="flex items-center gap-1.5 rounded-full bg-stone-900 py-1 pl-3 pr-1.5 text-sm text-white"
            >
              <span className="text-stone-400">{i + 1}.</span>
              {item}
              <input type="hidden" name="qualifications" value={item} />
              <button
                type="button"
                onClick={() => setItems(items.filter((x) => x !== item))}
                aria-label={removeLabel(item)}
                className="flex h-5 w-5 items-center justify-center rounded-full text-stone-300 hover:bg-white/15 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {!full && (
        <div className="mt-2 flex gap-2">
          <input
            id="tech-qualification"
            name="qualifications"
            type="text"
            list="tech-qualification-suggestions"
            value={draft}
            maxLength={MAX_QUALIFICATION_LENGTH}
            placeholder={placeholder}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              // Enter adds to the list here, rather than sending the form.
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
            className={cn(inputClassName, "mt-0 flex-1")}
          />
          <button
            type="button"
            onClick={add}
            disabled={!draft.trim()}
            className="flex shrink-0 items-center gap-1 rounded-lg border border-stone-200 bg-white px-3 text-sm font-medium text-stone-700 transition-colors hover:border-stone-300 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            {addLabel}
          </button>
          <datalist id="tech-qualification-suggestions">
            {suggestions
              .filter((s) => !items.includes(s))
              .map((s) => (
                <option key={s} value={s} />
              ))}
          </datalist>
        </div>
      )}
    </div>
  );
}
