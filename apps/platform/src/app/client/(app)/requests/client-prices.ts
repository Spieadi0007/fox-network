import { createServerClient } from "@fox/supabase/client/server";
import { TIER_BY_CLIENT_CODE, basePrice, loadPriceBook } from "@fox/supabase/pricing";
import { SERVICE_OPTIONS } from "../portal-ui";

/** The signed-in client's prices per service and SLA tier, in euros, for the request form. */
export async function clientPrices(): Promise<Record<string, Record<string, number>> | undefined> {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return undefined;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = supabase as any;
  const { data: me } = await db.from("profiles").select("organization_id").eq("id", user.id).single();
  const book = await loadPriceBook(db, { clientOrgId: me?.organization_id ?? null });
  if (!book.standard && !book.own) return undefined;
  return Object.fromEntries(
    SERVICE_OPTIONS.map((s) => [
      s.value,
      Object.fromEntries(
        Object.entries(TIER_BY_CLIENT_CODE).map(([code, tier]) => [code, basePrice(book, s.value, tier).cents / 100]),
      ),
    ]),
  );
}
