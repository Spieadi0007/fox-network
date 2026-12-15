import { Navigation, Check, X, Truck, MapPinned } from "lucide-react";
import { technicianJobStep } from "@fox/supabase/actions/technician-job";
import type { JobStage } from "@fox/shared";
import { SubmitButton } from "@/components/ui/submit-button";
import { formatDateTime } from "@/lib/format";

type Place = {
  latitude?: number | null;
  longitude?: number | null;
  address?: string | null;
  city?: string | null;
  zip_code?: string | null;
} | null;

/** A Google Maps directions link: coordinates when the site has them, else the address. */
export function directionsUrl(place: Place): string | null {
  if (!place) return null;
  if (place.latitude != null && place.longitude != null) {
    return `https://www.google.com/maps/dir/?api=1&destination=${place.latitude},${place.longitude}`;
  }
  const text = [place.address, place.zip_code, place.city].filter(Boolean).join(", ");
  return text ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(text)}` : null;
}

function StepButton({
  actionId,
  step,
  tone = "primary",
  children,
}: {
  actionId: string;
  step: string;
  tone?: "primary" | "ghost";
  children: React.ReactNode;
}) {
  return (
    <form action={technicianJobStep} className="flex-1">
      <input type="hidden" name="action_id" value={actionId} />
      <input type="hidden" name="step" value={step} />
      <SubmitButton
        className={`flex w-full items-center justify-center gap-1.5 rounded-xl px-4 py-3 text-sm font-semibold transition-colors ${
          tone === "primary"
            ? "bg-stone-900 text-white hover:bg-black"
            : "border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
        }`}
      >
        {children}
      </SubmitButton>
    </form>
  );
}

const COPY: Record<"offered" | "accepted" | "en_route" | "on_site", { title: string; body: string }> = {
  offered: {
    title: "New job for you",
    body: "Accept it to add it to your day, or decline so it goes to someone else.",
  },
  accepted: {
    title: "Accepted",
    body: "Tap “On my way” when you set off, so the client can see you're coming.",
  },
  en_route: {
    title: "On your way",
    body: "Tap “I've arrived” when you're on site to start the report.",
  },
  on_site: { title: "On site", body: "" },
};

/**
 * The job's next move, at the top of the job page: the prototype's
 * Accept / Decline, then On my way, then I've arrived. Once on site the
 * report (procedure or visit form) below takes over.
 */
export function JobFlow({
  actionId,
  stage,
  place,
  arrivedAt,
}: {
  actionId: string;
  stage: JobStage;
  place: Place;
  arrivedAt?: string | null;
}) {
  if (stage === "closed" || stage === "unassigned") return null;
  const copy = COPY[stage];
  const nav = directionsUrl(place);

  return (
    <div className="mt-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
      <p className="text-sm font-semibold text-stone-900">{copy.title}</p>
      {stage === "on_site" ? (
        <p className="mt-0.5 text-xs text-stone-500">
          {arrivedAt ? `Arrived ${formatDateTime(arrivedAt)}` : "Fill in the report below."}
        </p>
      ) : (
        <p className="mt-0.5 text-xs text-stone-500">{copy.body}</p>
      )}

      <div className="mt-3 flex gap-2">
        {stage === "offered" && (
          <>
            <StepButton actionId={actionId} step="decline" tone="ghost">
              <X className="h-4 w-4" />
              Decline
            </StepButton>
            <StepButton actionId={actionId} step="accept">
              <Check className="h-4 w-4" />
              Accept job
            </StepButton>
          </>
        )}
        {stage === "accepted" && (
          <StepButton actionId={actionId} step="en_route">
            <Truck className="h-4 w-4" />
            On my way
          </StepButton>
        )}
        {stage === "en_route" && (
          <StepButton actionId={actionId} step="arrive">
            <MapPinned className="h-4 w-4" />
            I&apos;ve arrived
          </StepButton>
        )}
      </div>

      {nav && stage !== "on_site" && (
        <a
          href={nav}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-2 flex items-center justify-center gap-1.5 rounded-xl border border-stone-200 px-4 py-2.5 text-sm font-medium text-stone-700 transition-colors hover:bg-stone-50"
        >
          <Navigation className="h-4 w-4" />
          Navigate
        </a>
      )}
    </div>
  );
}
