/**
 * What a client pays for a job, excl. VAT.
 *
 *   base   the client's own price for the service type at the SLA tier, or
 *          the standard price list's, or the website's price for the tier
 *   extras on-site time and travel beyond what each list includes, plus
 *          anything staff added to the job by hand
 *
 * Not a server action: callers pass their own (RLS) client. Money is in cents.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = any;

export const TIERS = ["low", "medium", "high", "critical"] as const;
export type Tier = (typeof TIERS)[number];

/** The website's prices, used when no price list sets one. */
export const DEFAULT_TIER_CENTS: Record<Tier, number> = {
  low: 15_000,
  medium: 20_000,
  high: 30_000,
  critical: 42_000,
};

/** The client form's tier codes ↔ job priorities. */
export const TIER_BY_CLIENT_CODE: Record<string, Tier> = {
  lazy: "low",
  standard: "medium",
  urgent: "high",
  emergency: "critical",
};

export type Extra = { id: string; name: string; unit: string; counting: "on_site_time" | "travel_distance" | "manual"; description: string };
export type ListExtra = { price_cents: number | null; included: number | null };
export type PriceList = {
  id: string;
  kind: "standard" | "client";
  client_org_id: string | null;
  /** "code|tier" → cents */
  prices: Map<string, number>;
  extras: Map<string, ListExtra>;
};
export type PriceBook = { standard: PriceList | null; own: PriceList | null; extras: Extra[] };

export const priceKey = (code: string, tier: string) => `${code}|${tier}`;

/** The standard list and, when given, one client's list, with their prices. */
export async function loadPriceBook(db: Db, opts: { ownerOrgId?: string | null; clientOrgId?: string | null }): Promise<PriceBook> {
  let q = db.from("price_lists").select("id, kind, client_org_id, organization_id");
  if (opts.ownerOrgId) q = q.eq("organization_id", opts.ownerOrgId);
  const { data: lists, error } = await q;
  if (error || !lists) return { standard: null, own: null, extras: [] };
  const standardRow = lists.find((l: { kind: string }) => l.kind === "standard") ?? null;
  const ownRow = opts.clientOrgId
    ? lists.find((l: { kind: string; client_org_id: string }) => l.kind === "client" && l.client_org_id === opts.clientOrgId) ?? null
    : null;
  const ids = [standardRow?.id, ownRow?.id].filter(Boolean);
  const owner = (standardRow ?? ownRow)?.organization_id ?? opts.ownerOrgId ?? null;
  const [{ data: prices }, { data: listExtras }, { data: extras }] = await Promise.all([
    ids.length ? db.from("price_list_prices").select("price_list_id, action_type_code, tier, price_cents").in("price_list_id", ids) : { data: [] },
    ids.length ? db.from("price_list_extras").select("price_list_id, extra_id, price_cents, included").in("price_list_id", ids) : { data: [] },
    owner ? db.from("extras").select("id, name, unit, counting, description").eq("organization_id", owner).order("name") : { data: [] },
  ]);
  const build = (row: { id: string; kind: "standard" | "client"; client_org_id: string | null } | null): PriceList | null => {
    if (!row) return null;
    const list: PriceList = { id: row.id, kind: row.kind, client_org_id: row.client_org_id, prices: new Map(), extras: new Map() };
    for (const p of (prices ?? []) as { price_list_id: string; action_type_code: string; tier: string; price_cents: number }[]) {
      if (p.price_list_id === row.id) list.prices.set(priceKey(p.action_type_code, p.tier), Number(p.price_cents));
    }
    for (const e of (listExtras ?? []) as { price_list_id: string; extra_id: string; price_cents: number | null; included: number | null }[]) {
      if (e.price_list_id === row.id)
        list.extras.set(e.extra_id, {
          price_cents: e.price_cents == null ? null : Number(e.price_cents),
          included: e.included == null ? null : Number(e.included),
        });
    }
    return list;
  };
  return { standard: build(standardRow), own: build(ownRow), extras: (extras ?? []) as Extra[] };
}

export function basePrice(book: PriceBook, code: string, tier: string): { cents: number; source: "client" | "standard" | "default" } {
  const k = priceKey(code, tier);
  const own = book.own?.prices.get(k);
  if (own != null) return { cents: own, source: "client" };
  const std = book.standard?.prices.get(k);
  if (std != null) return { cents: std, source: "standard" };
  return { cents: DEFAULT_TIER_CENTS[tier as Tier] ?? DEFAULT_TIER_CENTS.medium, source: "default" };
}

/** An extra's price and included quantity: the client's own if set, else the standard list's. */
export function extraTerms(book: PriceBook, extraId: string): { price_cents: number | null; included: number } {
  const own = book.own?.extras.get(extraId);
  const std = book.standard?.extras.get(extraId);
  return {
    price_cents: own?.price_cents ?? std?.price_cents ?? null,
    included: own?.included ?? std?.included ?? 0,
  };
}

export type QuoteLine = { label: string; qty: number; unit: string; unitCents: number; cents: number; note?: string };
export type Quote = { lines: QuoteLine[]; totalCents: number; listLabel: string };

export type PricedJob = {
  action_type: string;
  priority: string;
  actual_start?: string | null;
  actual_end?: string | null;
  distance_km?: number | string | null;
  /** What the client accepted when they asked; wins over today's lists. */
  agreed_cents?: number | null;
};

/**
 * The price a client locked in with their request. It holds as long as the job
 * is still the service and tier they asked for; if staff changed either, the
 * price lists apply again.
 */
export function agreedCents(
  job: { action_type: string; priority: string; estimated_cost?: number | string | null },
  request: { action_type: string; priority: string } | null | undefined,
): number | null {
  if (!request || job.estimated_cost == null) return null;
  if (request.action_type !== job.action_type || request.priority !== job.priority) return null;
  return Math.round(Number(job.estimated_cost) * 100);
}

/** Hours on site, once the job is done; before then extras are not counted. */
export function onSiteHours(job: PricedJob): number {
  if (!job.actual_start || !job.actual_end) return 0;
  return Math.max(0, (new Date(job.actual_end).getTime() - new Date(job.actual_start).getTime()) / 3_600_000);
}

export function quoteJob(
  book: PriceBook,
  job: PricedJob,
  manual: { extra_id: string; quantity: number }[],
  typeLabel: (code: string) => string,
  tierLabel: (tier: string) => string,
): Quote {
  const listed = basePrice(book, job.action_type, job.priority);
  const base = job.agreed_cents != null ? { cents: job.agreed_cents, source: "agreed" as const } : listed;
  const lines: QuoteLine[] = [
    {
      label: `${typeLabel(job.action_type)} · ${tierLabel(job.priority)}`,
      qty: 1,
      unit: "job",
      unitCents: base.cents,
      cents: base.cents,
      note:
        base.source === "agreed"
          ? base.cents !== listed.cents
            ? "price agreed when requested"
            : undefined
          : base.source === "default"
            ? "website price, no price list sets one"
            : undefined,
    },
  ];
  for (const ex of book.extras) {
    const t = extraTerms(book, ex.id);
    if (t.price_cents == null || t.price_cents === 0) continue;
    let qty = 0;
    if (ex.counting === "on_site_time") qty = Math.max(0, Math.ceil(onSiteHours(job) - t.included - 1e-6));
    else if (ex.counting === "travel_distance") qty = Math.max(0, Math.round(Number(job.distance_km ?? 0) - t.included));
    else qty = manual.filter((m) => m.extra_id === ex.id).reduce((s, m) => s + Number(m.quantity), 0);
    if (qty <= 0) continue;
    lines.push({
      label: ex.name + (ex.counting !== "manual" && t.included ? ` (beyond ${t.included} ${ex.unit} included)` : ""),
      qty,
      unit: ex.unit,
      unitCents: t.price_cents,
      cents: Math.round(qty * t.price_cents),
    });
  }
  return {
    lines,
    totalCents: lines.reduce((s, l) => s + l.cents, 0),
    listLabel: book.own ? "Client price list" : book.standard ? "Fox standard price list" : "Website prices",
  };
}
