export type Tone = "good" | "warn" | "bad" | "neutral";

/** A site on the map. Its colour comes from the most pressing open job there. */
export type LiveSite = {
  id: string;
  name: string;
  /** Address line under the name. */
  sub: string;
  lat: number | null;
  lng: number | null;
  /** One letter inside the pin: the client's initial, or the site's. */
  initial: string;
  href?: string;
  newRequestHref?: string;
  navigate?: string | null;
};

export type LiveJob = {
  id: string;
  title: string;
  stage: "unassigned" | "offered" | "accepted" | "en_route" | "on_site" | "closed";
  stageLabel: string;
  siteId: string | null;
  siteName: string | null;
  city: string | null;
  techName: string | null;
  tier: string | null;
  sla: { label: string; tone: Tone } | null;
  href: string;
  navigate?: string | null;
};

export type LiveTech = {
  id: string;
  name: string;
  /** What they're on now, if anything. */
  job: { title: string; stageLabel: string; siteId: string | null; siteName: string | null; moving?: boolean } | null;
  /** Where they are: live position if recent, else their base. */
  lat?: number | null;
  lng?: number | null;
  live?: boolean;
};

export type Kpi = { label: string; value: string; sub?: string };

export type LiveMapProps = {
  sites: LiveSite[];
  jobs: LiveJob[];
  techs?: LiveTech[];
  kpis: Kpi[];
  /** Which side-panel tabs to show. */
  tabs: ("jobs" | "techs" | "queue")[];
  jobsLabel?: string;
  addLocationHref?: string;
  emptyJobs?: string;
  /** Legend rows, when this role names the stages differently. */
  legend?: { color: string; label: string }[];
  /** Technician app: map on top, list below, no side column. */
  compact?: boolean;
};
