"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Building2, Wrench } from "lucide-react";
import {
  updateClientRequest,
  type RequestFormState,
} from "@fox/supabase/actions/client-requests";
import { SubmitButton } from "@/components/ui/submit-button";
import { formatMoney } from "@/lib/format";
import {
  Card,
  ElevatedCard,
  Notice,
  SERVICE_OPTIONS,
  SLA_OPTIONS,
  SectionLabel,
  buttonPrimary,
  inputCls,
  labelCls,
} from "../../portal-ui";

type Fields =
  | "asset_label"
  | "problem_description"
  | "site_name"
  | "address"
  | "city"
  | "zip_code"
  | "state"
  | "country"
  | "service_type"
  | "sla_tier";

/**
 * Editing a request that is still pending, laid out like the read-only page
 * so the two look like the same thing.
 *
 * A client component so a failed save keeps what was typed: the server
 * action returns the message and the submitted values rather than
 * redirecting, and every field starts from those when they exist.
 */
export function EditRequestForm({
  requestId,
  networkText,
  defaults,
  detailedAction,
  comment,
  prices,
}: {
  requestId: string;
  networkText: string;
  defaults: Record<Fields, string>;
  detailedAction: React.ReactNode;
  comment: React.ReactNode;
  /** service type → SLA tier code → price in euros, from the client's price list. */
  prices?: Record<string, Record<string, number>>;
}) {
  const [state, formAction] = useActionState<RequestFormState, FormData>(
    updateClientRequest,
    null,
  );
  const v: Record<Fields, string> = { ...defaults, ...state?.values };
  const [service, setService] = useState(v.service_type);

  return (
    <form action={formAction} className="flex flex-col gap-8">
      <input type="hidden" name="request_id" value={requestId} />

      {state?.error && <Notice tone="error">{state.error}</Notice>}

      <div className="grid items-start gap-6 lg:grid-cols-[270px_1fr_300px]">
        <div className="order-2 lg:order-none">{detailedAction}</div>

        <div className="order-first min-w-0 lg:order-none">
          <ElevatedCard>
            <SectionLabel icon={AlertTriangle} accent>
              Problem &amp; description
            </SectionLabel>
            <div className="flex flex-col gap-5">
              <div>
                <label htmlFor="asset_label" className={labelCls}>
                  Asset name / ID *
                </label>
                <input id="asset_label" name="asset_label" type="text" required className={inputCls} defaultValue={v.asset_label} />
                <p className="mt-1.5 text-xs text-portal-dim">Network type: {networkText}</p>
              </div>
              <div>
                <label htmlFor="problem_description" className={labelCls}>
                  Problem
                </label>
                <textarea id="problem_description" name="problem_description" rows={5} className={inputCls} defaultValue={v.problem_description} />
              </div>
            </div>
          </ElevatedCard>
        </div>

        <div className="order-1 flex min-w-0 flex-col gap-6 lg:order-none">
          <Card>
            {/* The address of the machine, not the client's own details. */}
            <SectionLabel icon={Building2}>Site</SectionLabel>
            <div className="flex flex-col gap-3.5">
              <div>
                <label htmlFor="site_name" className={labelCls}>Site name</label>
                <input id="site_name" name="site_name" type="text" className={inputCls} defaultValue={v.site_name} />
              </div>
              <div>
                <label htmlFor="address" className={labelCls}>Address *</label>
                <input id="address" name="address" type="text" required className={inputCls} defaultValue={v.address} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="city" className={labelCls}>City *</label>
                  <input id="city" name="city" type="text" required className={inputCls} defaultValue={v.city} />
                </div>
                <div>
                  <label htmlFor="zip_code" className={labelCls}>Postal code *</label>
                  <input id="zip_code" name="zip_code" type="text" required className={inputCls} defaultValue={v.zip_code} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="state" className={labelCls}>Region *</label>
                  <input id="state" name="state" type="text" required className={inputCls} defaultValue={v.state} />
                </div>
                <div>
                  <label htmlFor="country" className={labelCls}>Country *</label>
                  <input id="country" name="country" type="text" required className={inputCls} defaultValue={v.country} />
                </div>
              </div>
            </div>
          </Card>

          <Card>
            <SectionLabel icon={Wrench}>Asset</SectionLabel>
            <div className="flex flex-col gap-3.5">
              <div>
                <label htmlFor="service_type" className={labelCls}>Service type *</label>
                <select id="service_type" name="service_type" required value={service} onChange={(e) => setService(e.target.value)} className={inputCls}>
                  {SERVICE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
              <fieldset>
                <legend className={labelCls}>SLA tier *</legend>
                {/* The price follows the tier. Showing it here, as the new
                    request form does, means a change of tier is never a
                    silent change of price. */}
                <p className="mt-1 text-[12px] text-portal-dim">Changing the tier changes the price.</p>
                <div className="mt-1.5 flex flex-col gap-2">
                  {SLA_OPTIONS.map((o) => (
                    <label
                      key={o.value}
                      className="flex cursor-pointer items-center gap-3 rounded-xl border border-portal-border bg-portal-surface px-3 py-2.5 transition-colors hover:border-portal-muted has-[input:checked]:border-portal-accent-border has-[input:checked]:bg-portal-accent-bg"
                    >
                      <input type="radio" name="sla_tier" value={o.value} required defaultChecked={o.value === v.sla_tier} className="h-4 w-4 accent-[#7a5514]" />
                      <span className="flex-1">
                        <span className="block text-sm font-bold text-portal-text">{o.label}</span>
                        <span className="block text-[12px] text-portal-dim">{o.response}</span>
                      </span>
                      <span className="font-mono text-sm font-semibold text-portal-text">{formatMoney(prices?.[service]?.[o.value] ?? o.price)}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>
          </Card>
        </div>
      </div>

      {comment}

      <div className="flex items-center gap-4">
        <SubmitButton pendingLabel="Saving…" className={buttonPrimary}>
          Save changes
        </SubmitButton>
        <Link href="/client/requests" className="text-sm font-medium text-portal-dim hover:text-portal-text">
          Cancel
        </Link>
      </div>
    </form>
  );
}
