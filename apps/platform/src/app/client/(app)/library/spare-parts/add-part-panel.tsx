"use client";

import { useActionState, useRef, useState } from "react";
import { Plus, ImagePlus, X } from "lucide-react";
import {
  addClientSparePart,
  type SparePartFormState,
} from "@fox/supabase/actions/client-spare-parts";
import { SubmitButton } from "@/components/ui/submit-button";

const FIELD =
  "mt-1 block w-full rounded-xl border border-portal-border bg-portal-surface px-3 py-2 text-sm text-portal-text placeholder:text-portal-muted focus:border-portal-accent focus:outline-none focus:ring-2 focus:ring-portal-accent-bg";
const LABEL = "block text-xs font-medium text-portal-dim";

export function AddPartPanel() {
  const [open, setOpen] = useState(false);
  const [state, formAction] = useActionState<SparePartFormState, FormData>(
    addClientSparePart,
    null,
  );
  // The preview remembers which result it was chosen under. React empties
  // the file input once a submit finishes, so after a failed attempt the
  // picture is gone from the form; tying the preview to the state it was
  // picked in hides it at the same moment instead of showing a picture that
  // would not be sent.
  const [picked, setPicked] = useState<{ url: string; under: SparePartFormState } | null>(null);
  const preview = picked && picked.under === state ? picked.url : null;
  const inputRef = useRef<HTMLInputElement>(null);
  const values = state?.values;

  function choose(file: File | null) {
    // Revoking the previous object URL keeps a long session from leaking one
    // per picture the person tries.
    setPicked((old) => {
      if (old) URL.revokeObjectURL(old.url);
      return file ? { url: URL.createObjectURL(file), under: state } : null;
    });
  }

  function clearImage() {
    if (inputRef.current) inputRef.current.value = "";
    choose(null);
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex w-fit cursor-pointer items-center gap-2 rounded-full bg-portal-text px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-black"
      >
        <Plus className="h-4 w-4" />
        Add a part
      </button>
    );
  }

  return (
    <form
      action={formAction}
      className="rounded-2xl border border-portal-border bg-portal-surface p-5"
    >
      {state?.error && (
        <p
          role="alert"
          className="mb-4 rounded-xl border border-portal-bad-border bg-portal-bad-bg px-4 py-3 text-sm font-medium text-portal-bad"
        >
          {state.error}
          {state.hadImage && " Please choose the picture again."}
        </p>
      )}

      <div className="flex flex-col gap-5 sm:flex-row">
        <div className="shrink-0">
          <span className={LABEL}>
            Picture <span className="text-portal-muted">(optional)</span>
          </span>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            aria-label={preview ? "Change picture" : "Add a picture"}
            className="relative mt-1 flex h-28 w-28 cursor-pointer items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-portal-border bg-portal-sunken transition-colors hover:border-portal-muted"
          >
            {preview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={preview}
                alt="Selected part"
                className="h-full w-full object-cover"
              />
            ) : (
              <ImagePlus className="h-5 w-5 text-portal-muted" />
            )}
          </button>
          {preview && (
            <button
              type="button"
              onClick={clearImage}
              className="mt-1 inline-flex cursor-pointer items-center gap-1 text-[11px] text-portal-dim hover:text-portal-text"
            >
              <X className="h-3 w-3" />
              Remove
            </button>
          )}
          <input
            ref={inputRef}
            id="image"
            name="image"
            type="file"
            accept="image/png,image/jpeg"
            onChange={(e) => choose(e.target.files?.[0] ?? null)}
            className="sr-only"
          />
        </div>

        <div className="grid min-w-0 flex-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="name" className={LABEL}>
              Name
            </label>
            <input
              id="name"
              name="name"
              type="text"
              required
              maxLength={120}
              placeholder="Grey filter housing"
              defaultValue={values?.name}
              className={FIELD}
            />
          </div>

          <div>
            <label htmlFor="part_number" className={LABEL}>
              Part number <span className="text-portal-muted">(optional)</span>
            </label>
            <input
              id="part_number"
              name="part_number"
              type="text"
              maxLength={60}
              placeholder="FH-2201"
              defaultValue={values?.part_number}
              className={FIELD}
            />
          </div>

          <div>
            <label htmlFor="quantity" className={LABEL}>
              In stock <span className="text-portal-muted">(optional)</span>
            </label>
            <input
              id="quantity"
              name="quantity"
              type="number"
              min={0}
              step={1}
              placeholder="4"
              defaultValue={values?.quantity}
              className={FIELD}
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="notes" className={LABEL}>
              Notes <span className="text-portal-muted">(optional)</span>
            </label>
            <input
              id="notes"
              name="notes"
              type="text"
              maxLength={200}
              placeholder="Stored in the plant room cabinet"
              defaultValue={values?.notes}
              className={FIELD}
            />
          </div>
        </div>
      </div>

      <div className="mt-5 flex items-center gap-3">
        <SubmitButton
          pendingLabel="Adding…"
          className="rounded-full bg-portal-text px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-black"
        >
          Add part
        </SubmitButton>
        <button
          type="button"
          onClick={() => {
            clearImage();
            setOpen(false);
          }}
          className="cursor-pointer text-sm font-medium text-portal-dim transition-colors hover:text-portal-text"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
