"use client";

import Link from "next/link";
import { useActionState } from "react";
import { MailCheck } from "lucide-react";
import {
  requestPasswordReset,
  updatePassword,
  type ResetRequestState,
  type UpdatePasswordState,
} from "@fox/supabase/auth/actions";
import { GridBackground } from "@/components/grid-background";
import { SubmitButton } from "@/components/ui/submit-button";

/**
 * The two password-reset steps, shared by the client portal and the staff
 * side. Each side keeps its own look — the portal's warm tokens, the staff
 * pages' stone — so a reset feels like part of the sign-in page it came from.
 */

type Scope = "client" | "staff";

const LOOK = {
  client: {
    page: "bg-portal-bg",
    wordmark: "text-portal-text",
    card: "border-portal-border bg-portal-surface shadow-[rgba(32,31,28,0.06)]",
    title: "text-portal-text",
    body: "text-portal-dim",
    label: "text-portal-text",
    input:
      "rounded-xl border-portal-border bg-portal-surface text-portal-text placeholder:text-portal-muted focus:border-portal-accent focus:ring-2 focus:ring-portal-accent-bg",
    button: "bg-portal-text hover:bg-black",
    error: "rounded-xl border-portal-bad-border bg-portal-bad-bg font-medium text-portal-bad",
    sent: "rounded-xl border-portal-good-border bg-portal-good-bg text-portal-good",
    link: "font-semibold text-portal-accent hover:text-portal-text",
  },
  staff: {
    page: "",
    wordmark: "text-stone-900",
    card: "border-stone-200/80 bg-white/80 shadow-stone-200/40",
    title: "text-stone-900",
    body: "text-stone-500",
    label: "text-stone-700",
    input:
      "rounded-lg border-stone-200 bg-white text-stone-900 placeholder-stone-400 focus:border-fox-orange focus:ring-1 focus:ring-fox-orange",
    button: "bg-stone-900 hover:bg-stone-800",
    error: "rounded-lg border-red-200 bg-red-50 text-red-700",
    sent: "rounded-lg border-emerald-200 bg-emerald-50 text-emerald-800",
    link: "font-medium text-fox-orange hover:text-fox-orange/80",
  },
} as const;

const SIGN_IN: Record<Scope, string> = { client: "/client/signin", staff: "/signin" };
const FORGOT: Record<Scope, string> = { client: "/client/forgot-password", staff: "/forgot-password" };

function Frame({ scope, children }: { scope: Scope; children: React.ReactNode }) {
  const look = LOOK[scope];
  return (
    <div className={`relative flex min-h-screen items-center justify-center overflow-hidden px-4 py-16 ${look.page}`}>
      <div className="mesh-gradient pointer-events-none absolute inset-0" />
      <GridBackground />
      <div className="relative z-10 w-full max-w-md">
        <Link href={SIGN_IN[scope]} className="group mb-8 flex items-center justify-center gap-1.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/fox-logo.png"
            alt=""
            className="h-8 w-8 transition-transform duration-300 group-hover:rotate-[-4deg]"
          />
          <span className={`font-[family-name:var(--font-heading)] text-[17px] font-bold tracking-[-0.03em] ${look.wordmark}`}>
            Fox<span className="text-fox-orange">Network</span>
          </span>
        </Link>
        <div className={`rounded-2xl border p-8 shadow-xl backdrop-blur-xl ${look.card}`}>{children}</div>
        <p className={`mt-6 text-center text-sm ${look.body}`}>
          Remembered it?{" "}
          <Link href={SIGN_IN[scope]} className={`transition-colors ${look.link}`}>
            Back to sign in
          </Link>
        </p>
      </div>
    </div>
  );
}

export function ForgotPasswordForm({ scope }: { scope: Scope }) {
  const look = LOOK[scope];
  const [state, formAction] = useActionState<ResetRequestState, FormData>(requestPasswordReset, null);

  return (
    <Frame scope={scope}>
      <h1 className={`font-[family-name:var(--font-heading)] text-2xl font-bold tracking-tight ${look.title}`}>
        Reset your password
      </h1>

      {state && "sent" in state ? (
        // The same words whether or not the address has an account, so the
        // page can't be used to find out who our customers are.
        <div role="status" className={`mt-6 flex gap-3 border px-4 py-4 text-sm ${look.sent}`}>
          <MailCheck className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-semibold">Check your email</p>
            <p className="mt-1">
              If an account exists for that address, we&apos;ve sent a link to reset your password. Open it in
              this browser.
            </p>
          </div>
        </div>
      ) : (
        <>
          <p className={`mt-2 text-sm ${look.body}`}>
            Enter the email you sign in with and we&apos;ll send you a link to choose a new password.
          </p>

          {state && "error" in state && (
            <div role="alert" className={`mt-4 border px-4 py-3 text-sm ${look.error}`}>
              {state.error}
            </div>
          )}

          <form action={formAction} className="mt-6 space-y-4">
            <input type="hidden" name="scope" value={scope} />
            <div>
              <label htmlFor="email" className={`block text-sm font-medium ${look.label}`}>
                Email
              </label>
              <input
                id="email"
                name="email"
                type="email"
                required
                autoComplete="email"
                autoFocus
                className={`mt-1 block w-full border px-3 py-2.5 text-sm focus:outline-none ${look.input}`}
                placeholder="you@company.com"
              />
            </div>
            <SubmitButton
              pendingLabel="Sending…"
              className={`w-full cursor-pointer rounded-full px-5 py-3 text-sm font-medium text-white transition-colors ${look.button}`}
            >
              Send reset link
            </SubmitButton>
          </form>
        </>
      )}
    </Frame>
  );
}

export function UpdatePasswordForm({ scope }: { scope: Scope }) {
  const look = LOOK[scope];
  const [state, formAction] = useActionState<UpdatePasswordState, FormData>(updatePassword, null);

  return (
    <Frame scope={scope}>
      <h1 className={`font-[family-name:var(--font-heading)] text-2xl font-bold tracking-tight ${look.title}`}>
        Choose a new password
      </h1>
      <p className={`mt-2 text-sm ${look.body}`}>You&apos;ll be signed in with it straight away.</p>

      {state?.error && (
        <div role="alert" className={`mt-4 border px-4 py-3 text-sm ${look.error}`}>
          {state.error}
          {state.expired && (
            <>
              {" "}
              <Link href={FORGOT[scope]} className="underline underline-offset-2">
                Send a new link
              </Link>
            </>
          )}
        </div>
      )}

      <form action={formAction} className="mt-6 space-y-4">
        <input type="hidden" name="scope" value={scope} />
        <div>
          <label htmlFor="password" className={`block text-sm font-medium ${look.label}`}>
            New password
          </label>
          <input
            id="password"
            name="password"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            className={`mt-1 block w-full border px-3 py-2.5 text-sm focus:outline-none ${look.input}`}
            placeholder="At least 8 characters"
          />
        </div>
        <div>
          <label htmlFor="confirm" className={`block text-sm font-medium ${look.label}`}>
            Confirm new password
          </label>
          <input
            id="confirm"
            name="confirm"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            className={`mt-1 block w-full border px-3 py-2.5 text-sm focus:outline-none ${look.input}`}
          />
        </div>
        <SubmitButton
          pendingLabel="Saving…"
          className={`w-full cursor-pointer rounded-full px-5 py-3 text-sm font-medium text-white transition-colors ${look.button}`}
        >
          Update password
        </SubmitButton>
      </form>
    </Frame>
  );
}
