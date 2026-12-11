/**
 * Writes leads into Airtable, where sales works the pipeline.
 *
 * Two forms feed one table, told apart by the Source column:
 *   - the quote form, which saves to Supabase first and copies here;
 *   - Karim's Web Summit page, where Airtable is the only destination.
 *
 * Technician sign-ups go to their own table ("Technicians"), copied after
 * the Supabase row is in. Slack alerts are Airtable automations on these
 * tables, not code here.
 *
 * Without the env vars nothing is sent, so local dev and preview deployments
 * don't need an Airtable base.
 *
 * Plain fetch against the REST API — one POST doesn't justify the SDK.
 */

export type QuoteRecord = {
  company: string;
  name: string;
  email: string;
  phone: string | null;
  networkType: string | null;
  sites: string;
  region: string | null;
  message: string | null;
  locale: string;
};

export type ContactRecord = {
  name: string;
  email: string;
  phone: string | null;
  website: string | null;
  message: string | null;
  locale: string;
};

type Fields = Record<string, string | string[] | undefined>;

function config() {
  const token = process.env.AIRTABLE_TOKEN;
  const baseId = process.env.AIRTABLE_BASE_ID;
  if (!token || !baseId) return null;
  return {
    token,
    baseId,
    leads: process.env.AIRTABLE_QUOTES_TABLE ?? "Website leads",
    companies: process.env.AIRTABLE_COMPANIES_TABLE ?? "Companies",
    technicians: process.env.AIRTABLE_TECHNICIANS_TABLE ?? "Technicians",
  };
}

type Config = NonNullable<ReturnType<typeof config>>;

async function airtable(
  cfg: Config,
  table: string,
  init?: { method: "POST"; body: unknown },
  query = "",
) {
  const res = await fetch(
    `https://api.airtable.com/v0/${cfg.baseId}/${encodeURIComponent(table)}${query}`,
    {
      method: init?.method ?? "GET",
      headers: {
        Authorization: `Bearer ${cfg.token}`,
        "Content-Type": "application/json",
      },
      body: init ? JSON.stringify(init.body) : undefined,
    },
  );
  if (!res.ok) throw new Error(`Airtable ${res.status}: ${await res.text()}`);
  return res.json() as Promise<{ records: { id: string }[] }>;
}

/**
 * The Companies record a lead should link to: the existing one with the same
 * name (ignoring case and spacing), or a new one. Matching first keeps a
 * company that sends three quotes as one row in Companies, not three.
 */
async function findOrCreateCompany(cfg: Config, name: string): Promise<string> {
  const escaped = name.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  const formula = `LOWER(TRIM({Company Name}))=LOWER(TRIM("${escaped}"))`;
  const found = await airtable(
    cfg,
    cfg.companies,
    undefined,
    `?maxRecords=1&filterByFormula=${encodeURIComponent(formula)}`,
  );
  if (found.records[0]) return found.records[0].id;

  const created = await airtable(cfg, cfg.companies, {
    method: "POST",
    body: { records: [{ fields: { "Company Name": name } }] },
  });
  return created.records[0].id;
}

/** True once the record is in Airtable; failures are logged, never thrown. */
async function createLead(fields: Fields, company?: string): Promise<boolean> {
  const cfg = config();
  if (!cfg) {
    console.error("Airtable is not configured; lead not sent.");
    return false;
  }

  // A failed company link shouldn't cost us the lead: send it unlinked and
  // let whoever triages the table link it by hand.
  let companies: string[] | undefined;
  if (company) {
    try {
      companies = [await findOrCreateCompany(cfg, company)];
    } catch (err) {
      console.error("Airtable company link failed:", err);
    }
  }

  try {
    await airtable(cfg, cfg.leads, {
      method: "POST",
      body: {
        records: [
          {
            fields: {
              ...fields,
              Companies: companies,
              "Submitted at": new Date().toISOString(),
            },
          },
        ],
        // typecast lets Airtable add new single-select options (a region or
        // network type it hasn't seen) instead of rejecting the record.
        typecast: true,
      },
    });
    return true;
  } catch (err) {
    console.error("Airtable lead failed:", err);
    return false;
  }
}

// Column names must match the Airtable table exactly; see .env.example.

export async function sendQuoteToAirtable(quote: QuoteRecord): Promise<void> {
  await createLead(
    {
      Source: "Quote form",
      Company: quote.company,
      Name: quote.name,
      Email: quote.email,
      Phone: quote.phone ?? undefined,
      "Network type": quote.networkType ?? undefined,
      Sites: quote.sites || undefined,
      Region: quote.region ?? undefined,
      Message: quote.message ?? undefined,
      Language: quote.locale,
    },
    quote.company,
  );
}

export async function sendContactToAirtable(
  contact: ContactRecord,
): Promise<boolean> {
  return createLead({
    Source: "Web Summit (Karim page)",
    Name: contact.name,
    Email: contact.email,
    Phone: contact.phone ?? undefined,
    Website: contact.website ?? undefined,
    Message: contact.message ?? undefined,
    Language: contact.locale,
  });
}

export type TechnicianRecord = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  city: string;
  address: string | null;
  postcode: string | null;
  countryCode: string | null;
  latitude: number | null;
  longitude: number | null;
  workTypes: string[];
  /** What "Other equipment" is, in their words. */
  workOther: string | null;
  linkedin: string | null;
  certifications: string[];
  experience: string | null;
  locale: string;
};

/** An optional file from the sign-up form: a résumé or another document. */
export type TechnicianFile = {
  kind: "resume" | "document";
  filename: string;
  contentType: string;
  bytes: Uint8Array;
};

const WORK_LABEL: Record<string, string> = {
  lockers: "Parcel lockers",
  atms: "ATMs",
  ev_chargers: "EV chargers",
  other: "Other equipment",
};

const CERTIFICATION_LABEL: Record<string, string> = {
  electrical: "Electrical clearance",
  irve: "IRVE",
  height: "Working at height",
  caces: "CACES",
  first_aid: "First aid (SST)",
  other: "Other",
};

const EXPERIENCE_LABEL: Record<string, string> = {
  under_2: "Under 2 years",
  "2_5": "2–5 years",
  "5_10": "5–10 years",
  "10_plus": "10+ years",
};

/** True once the technician is in Airtable; failures are logged, never thrown. */
export async function sendTechnicianToAirtable(
  t: TechnicianRecord,
  files: TechnicianFile[] = [],
): Promise<boolean> {
  const cfg = config();
  if (!cfg) {
    console.error("Airtable is not configured; technician not sent.");
    return false;
  }
  const map =
    t.latitude != null && t.longitude != null
      ? `https://www.openstreetmap.org/?mlat=${t.latitude}&mlon=${t.longitude}#map=15/${t.latitude}/${t.longitude}`
      : undefined;
  try {
    const { records } = await airtable(cfg, cfg.technicians, {
      method: "POST",
      body: {
        records: [
          {
            fields: {
              Name: `${t.firstName} ${t.lastName}`,
              "First name": t.firstName,
              "Last name": t.lastName,
              Email: t.email,
              Phone: t.phone,
              City: t.city,
              Address: t.address ?? undefined,
              Postcode: t.postcode ?? undefined,
              Country: t.countryCode ?? undefined,
              Map: map,
              "Works on": t.workTypes.map((w) => WORK_LABEL[w] ?? w),
              "Other equipment": t.workOther ?? undefined,
              LinkedIn: t.linkedin ?? undefined,
              Certifications: t.certifications.map((c) => CERTIFICATION_LABEL[c] ?? c),
              Experience: t.experience ? EXPERIENCE_LABEL[t.experience] : undefined,
              Status: "New",
              Language: t.locale,
              "Submitted at": new Date().toISOString(),
            },
          },
        ],
        typecast: true,
      },
    });
    const recordId = records[0]?.id;
    // Attachments go up one by one onto the new record.
    for (const file of recordId ? files : []) {
      await uploadAttachment(cfg, recordId!, file.kind === "resume" ? "Resume" : "Documents", file).catch(
        (err) => console.error("Airtable attachment failed:", file.filename, err),
      );
    }
    return true;
  } catch (err) {
    console.error("Airtable technician failed:", err);
    return false;
  }
}

/** Airtable's upload endpoint takes the file itself (base64, up to 5 MB). */
async function uploadAttachment(cfg: Config, recordId: string, field: string, file: TechnicianFile) {
  const res = await fetch(
    `https://content.airtable.com/v0/${cfg.baseId}/${recordId}/${encodeURIComponent(field)}/uploadAttachment`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        contentType: file.contentType,
        filename: file.filename,
        file: Buffer.from(file.bytes).toString("base64"),
      }),
    },
  );
  if (!res.ok) throw new Error(`Airtable ${res.status}: ${await res.text()}`);
}
