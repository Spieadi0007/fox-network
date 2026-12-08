"use client";

import { useActionState, useEffect, useMemo, useRef, useState } from "react";
import { createBrowserClient } from "@fox/supabase/client/browser";
import {
  submitFieldEntry,
  type FieldEntryState,
} from "@fox/supabase/actions/technician-entries";
import { AlertTriangle, Camera, Loader2, Trash2 } from "lucide-react";
import { SubmitButton } from "@/components/ui/submit-button";

// The flat visit form, for service types with no published procedure.
//
// It is a client component so a failed submit keeps what the technician
// typed: the fields are controlled, so neither the server round trip nor
// React's post-action form reset can clear them.

export type VisitModule = {
  key: string;
  label: string;
  kind: string;
  placeholder?: string;
};

const labelCls = "block text-xs font-medium text-stone-600";
const inputCls =
  "mt-1 block w-full rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm text-stone-900 placeholder-stone-400 focus:border-fox-orange focus:outline-none focus:ring-1 focus:ring-fox-orange";

const INITIAL: FieldEntryState = { error: null, values: {} };

type Photo = { path: string; preview: string };

export function VisitForm({
  actionId,
  organizationId,
  modules,
}: {
  actionId: string;
  organizationId: string;
  modules: VisitModule[];
}) {
  const [state, formAction] = useActionState(submitFieldEntry, INITIAL);
  const supabase = useMemo(() => createBrowserClient(), []);

  const [values, setValues] = useState<Record<string, string>>({
    outcome: "successful",
  });
  const set = (key: string, v: string) =>
    setValues((prev) => ({ ...prev, [key]: v }));

  // ── Photos ─────────────────────────────────────────────────────────
  // Same approach as the procedure runner: straight from the camera into
  // the private field-photos bucket, keyed on the action because the entry
  // does not exist until submit. The form posts the storage paths.

  const [photos, setPhotos] = useState<Photo[]>([]);
  const [uploading, setUploading] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  // Object URLs hold the image in memory until revoked.
  const previews = useRef<string[]>([]);
  useEffect(() => {
    const urls = previews.current;
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  async function uploadPhoto(file: File) {
    setUploading(true);
    setPhotoError(null);
    try {
      const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
      const path = `${organizationId}/${actionId}/${crypto.randomUUID()}.${ext}`;

      const { error: upErr } = await supabase.storage
        .from("field-photos")
        .upload(path, file, { contentType: file.type });

      if (upErr) {
        console.error("Photo upload failed", upErr.message);
        setPhotoError(
          "That photo didn't upload. Check your connection and try again.",
        );
        return;
      }

      const preview = URL.createObjectURL(file);
      previews.current.push(preview);
      setPhotos((prev) => [...prev, { path, preview }]);
    } finally {
      setUploading(false);
    }
  }

  function removePhoto(path: string) {
    setPhotos((prev) => prev.filter((p) => p.path !== path));
    // Fire and forget: an orphaned object is harmless, a blocked UI is not.
    void supabase.storage.from("field-photos").remove([path]);
  }

  return (
    <form action={formAction} className="mt-6 space-y-4">
      <input type="hidden" name="action_id" value={actionId} />

      <p className="text-xs font-semibold uppercase tracking-wider text-stone-400">
        Log your visit
      </p>

      {modules.map((m) => {
        if (m.key === "work_duration") {
          return (
            <div key={m.key}>
              <label htmlFor={m.key} className={labelCls}>
                {m.label}
              </label>
              <input
                id={m.key}
                name={m.key}
                type="text"
                value={values[m.key] ?? ""}
                onChange={(e) => set(m.key, e.target.value)}
                className={inputCls}
                placeholder="Auto-calculated from start/end if left blank"
              />
            </div>
          );
        }
        if (m.kind === "time") {
          return (
            <div key={m.key}>
              <label htmlFor={m.key} className={labelCls}>
                {m.label}
              </label>
              <input
                id={m.key}
                name={m.key}
                type="datetime-local"
                value={values[m.key] ?? ""}
                onChange={(e) => set(m.key, e.target.value)}
                className={inputCls}
              />
            </div>
          );
        }
        if (m.kind === "signature") {
          return (
            <div key={m.key}>
              <label htmlFor={m.key} className={labelCls}>
                {m.label}
              </label>
              <input
                id={m.key}
                name={m.key}
                type="text"
                value={values[m.key] ?? ""}
                onChange={(e) => set(m.key, e.target.value)}
                className={inputCls}
                placeholder="Type full name to sign"
              />
            </div>
          );
        }
        if (m.kind === "photo") {
          return (
            <div key={m.key}>
              <p className={labelCls}>{m.label}</p>
              <input
                type="hidden"
                name={m.key}
                value={photos.map((p) => p.path).join("\n")}
              />
              <div className="mt-1 space-y-2">
                {photos.length > 0 && (
                  <ul className="grid grid-cols-3 gap-2">
                    {photos.map((p) => (
                      <li key={p.path} className="relative">
                        {/* eslint-disable-next-line @next/next/no-img-element -- a local object URL, nothing for next/image to optimise */}
                        <img
                          src={p.preview}
                          alt="Visit photo"
                          className="aspect-square w-full rounded-lg border border-stone-200 object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => removePhoto(p.path)}
                          aria-label="Remove photo"
                          className="absolute right-1 top-1 rounded-full bg-white/90 p-1 text-stone-500 shadow-sm hover:text-red-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <label
                  className={`flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed px-3 py-2.5 text-sm ${
                    uploading
                      ? "border-stone-200 text-stone-400"
                      : "border-stone-300 bg-white text-stone-600"
                  }`}
                >
                  {uploading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Uploading…
                    </>
                  ) : (
                    <>
                      <Camera className="h-4 w-4" />
                      {photos.length > 0 ? "Add another" : "Take photo"}
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    // Opens the rear camera directly on a phone.
                    capture="environment"
                    className="hidden"
                    disabled={uploading}
                    aria-label={m.label}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void uploadPhoto(f);
                      e.target.value = "";
                    }}
                  />
                </label>
                {photoError && (
                  <p className="text-xs text-red-600">{photoError}</p>
                )}
              </div>
            </div>
          );
        }
        // text / input
        return (
          <div key={m.key}>
            <label htmlFor={m.key} className={labelCls}>
              {m.label}
            </label>
            {m.key === "notes" ? (
              <textarea
                id={m.key}
                name={m.key}
                rows={3}
                value={values[m.key] ?? ""}
                onChange={(e) => set(m.key, e.target.value)}
                className={inputCls}
                placeholder={m.placeholder}
              />
            ) : (
              <input
                id={m.key}
                name={m.key}
                type="text"
                value={values[m.key] ?? ""}
                onChange={(e) => set(m.key, e.target.value)}
                className={inputCls}
                placeholder={m.placeholder}
              />
            )}
          </div>
        );
      })}

      {/* Outcome — always present */}
      <div>
        <label htmlFor="outcome" className={labelCls}>
          Outcome
        </label>
        <select
          id="outcome"
          name="outcome"
          value={values.outcome}
          onChange={(e) => set("outcome", e.target.value)}
          className={inputCls}
        >
          <option value="successful">Resolved — close work order</option>
          <option value="partial">Partial — needs another visit</option>
          <option value="unsuccessful">Unsuccessful</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </div>
      <div>
        <label htmlFor="failure_reason" className={labelCls}>
          Reason (if not resolved)
        </label>
        <input
          id="failure_reason"
          name="failure_reason"
          type="text"
          value={values.failure_reason ?? ""}
          onChange={(e) => set("failure_reason", e.target.value)}
          className={inputCls}
          placeholder="Optional"
        />
      </div>

      {state.error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
        >
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
          <span>{state.error}</span>
        </div>
      )}

      <SubmitButton
        pendingLabel="Submitting…"
        disabled={uploading}
        className="w-full cursor-pointer rounded-full bg-stone-900 px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-stone-800"
      >
        Submit visit
      </SubmitButton>
    </form>
  );
}
