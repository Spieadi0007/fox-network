"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Building2, Send, Wrench } from "lucide-react";
import {
  submitClientRequest,
  type RequestFormState,
} from "@fox/supabase/actions/client-requests";
import { SubmitButton } from "@/components/ui/submit-button";
import { formatMoney } from "@/lib/format";
import {
  Card,
  ElevatedCard,
  Notice,
  SLA_OPTIONS,
  SERVICE_OPTIONS,
  SectionLabel,
  buttonPrimary,
  inputCls,
  labelCls,
} from "../../portal-ui";

/**
 * The new-request form. A client component only so a failed submit can hand
 * back the message and everything typed: the server action returns them
 * instead of redirecting, and each field takes its default from what came
 * back. A successful submit still redirects to the list.
 */
/** service type → SLA tier code → price in euros, from the client's price list. */
export type RequestPrices = Record<string, Record<string, number>>;

export function NewRequestForm({ submissionKey, prices }: { submissionKey: string; prices?: RequestPrices }) {
  const [state, formAction] = useActionState<RequestFormState, FormData>(
    submitClientRequest,
    null,
  );
  const v = state?.values ?? {};
  const tier = v.sla_tier ?? "standard";
  const [service, setService] = useState(v.service_type ?? "maintenance");

  return (
    <form action={formAction} className="grid items-start gap-6 lg:grid-cols-[1fr_320px]">
      {/* After a failed attempt the server sends a new key: the first may
          already be claimed, and reusing it would read as a double-click. */}
      <input type="hidden" name="submission_key" value={state?.submissionKey ?? submissionKey} />

      {state?.error && (
        <div className="lg:col-span-2">
          <Notice tone="error">{state.error}</Notice>
        </div>
      )}

      <div className="flex min-w-0 flex-col gap-6">
        <ElevatedCard>
          <SectionLabel icon={AlertTriangle} accent>
            Problem &amp; description
          </SectionLabel>
          <div className="flex flex-col gap-5">
            <div>
              <label htmlFor="asset_label" className={labelCls}>
                Asset name / ID *
              </label>
              <input
                id="asset_label"
                name="asset_label"
                type="text"
                required
                defaultValue={v.asset_label}
                className={inputCls}
                placeholder="LK-204"
              />
              <p className="mt-1.5 text-xs text-portal-dim">The machine that needs attention.</p>
            </div>
            <div>
              <label htmlFor="problem_description" className={labelCls}>
                What&apos;s the problem?
              </label>
              <textarea
                id="problem_description"
                name="problem_description"
                rows={4}
                defaultValue={v.problem_description}
                className={inputCls}
                placeholder="Door won't open. Payment terminal seems unresponsive."
              />
            </div>
          </div>
        </ElevatedCard>

        <Card>
          <SectionLabel icon={Building2}>Where it is</SectionLabel>
          <p className="-mt-1.5 mb-4 text-[13px] text-portal-dim">The site address, so we can dispatch a technician.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="site_name" className={labelCls}>Site name</label>
              <input id="site_name" name="site_name" type="text" defaultValue={v.site_name} className={inputCls} placeholder="Carrefour Lyon Part-Dieu" />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="address" className={labelCls}>Address *</label>
              <input id="address" name="address" type="text" required defaultValue={v.address} className={inputCls} placeholder="17 Rue du Docteur Bouchut" />
            </div>
            <div>
              <label htmlFor="city" className={labelCls}>City *</label>
              <input id="city" name="city" type="text" required defaultValue={v.city} className={inputCls} placeholder="Lyon" />
            </div>
            <div>
              <label htmlFor="state" className={labelCls}>Region / state *</label>
              <input id="state" name="state" type="text" required defaultValue={v.state} className={inputCls} placeholder="Auvergne-Rhône-Alpes" />
            </div>
            <div>
              <label htmlFor="zip_code" className={labelCls}>Postal code *</label>
              <input id="zip_code" name="zip_code" type="text" required defaultValue={v.zip_code} className={inputCls} placeholder="69003" />
            </div>
            <div>
              <label htmlFor="country" className={labelCls}>Country *</label>
              <input id="country" name="country" type="text" required defaultValue={v.country ?? "FR"} className={inputCls} placeholder="FR" />
            </div>
          </div>
        </Card>

        <Card>
          <SectionLabel icon={Wrench}>What you need</SectionLabel>
          <p className="-mt-1.5 mb-4 text-[13px] text-portal-dim">Service type and SLA. The price is locked in before you submit.</p>
          <div className="flex flex-col gap-4">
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
              <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
                {SLA_OPTIONS.map((o) => (
                  <label
                    key={o.value}
                    className="flex cursor-pointer items-center gap-3 rounded-xl border border-portal-border bg-portal-surface px-3.5 py-3 transition-colors hover:border-portal-muted has-[input:checked]:border-portal-accent-border has-[input:checked]:bg-portal-accent-bg"
                  >
                    <input type="radio" name="sla_tier" value={o.value} required defaultChecked={o.value === tier} className="h-4 w-4 accent-[#7a5514]" />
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

      <aside className="lg:sticky lg:top-8">
        <ElevatedCard className="px-6 py-6 sm:px-6 sm:py-6">
          <SectionLabel icon={Send}>Ready to submit?</SectionLabel>
          <p className="text-[14px] leading-relaxed text-portal-dim">
            Your request goes to our team for approval. You can follow its status under Requests, and change the
            details yourself until it&apos;s approved.
          </p>
          <SubmitButton pendingLabel="Submitting…" className={`${buttonPrimary} mt-5 w-full py-3`}>
            Submit request
          </SubmitButton>
          <Link href="/client/requests" className="mt-3 block text-center text-[13px] font-medium text-portal-dim hover:text-portal-text">
            Cancel
          </Link>
        </ElevatedCard>
      </aside>
    </form>
  );
}
