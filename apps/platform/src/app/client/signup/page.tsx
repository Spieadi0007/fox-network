"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { MailCheck } from "lucide-react";
import { GridBackground } from "@/components/grid-background";
import {
  signUpClient,
  signInWithOAuthClient,
  completeClientSetup,
} from "@fox/supabase/auth/actions";
import { GoogleIcon } from "@/components/google-icon";
import { SubmitButton } from "@/components/ui/submit-button";

const inputCls =
  "mt-1 block w-full rounded-xl border border-portal-border bg-portal-surface px-3 py-2.5 text-sm text-portal-text placeholder:text-portal-muted focus:border-portal-accent focus:outline-none focus:ring-2 focus:ring-portal-accent-bg";

function Wordmark() {
  return (
    <Link href="/" className="group mb-8 flex items-center justify-center gap-1.5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/fox-logo.png"
        alt="Fox"
        className="h-8 w-8 transition-transform duration-300 group-hover:rotate-[-4deg]"
      />
      <span className="font-[family-name:var(--font-heading)] text-[17px] font-bold tracking-[-0.03em] text-portal-text">
        Fox<span className="text-fox-orange">Network</span>
      </span>
    </Link>
  );
}

function SignUpForm() {
  const searchParams = useSearchParams();
  const error = searchParams.get("error");
  const success = searchParams.get("success");
  const step = searchParams.get("step");

  // Back from Google. The account exists, but it has no organisation: OAuth
  // hands over a name and an email and nothing else, so the one thing the
  // password form collects up front has to be asked here instead. Anyone who
  // already has an organisation never sees this — middleware sends them
  // straight to their dashboard.
  if (step === "company") {
    return (
      <div className="relative z-10 w-full max-w-md">
        <Wordmark />

        <div className="rounded-2xl border border-portal-border bg-portal-surface p-8 shadow-xl shadow-[rgba(32,31,28,0.06)] backdrop-blur-xl">
          <h1 className="font-[family-name:var(--font-heading)] text-2xl font-bold tracking-tight text-portal-text">
            One last thing
          </h1>
          <p className="mt-2 text-sm text-portal-dim">
            What&apos;s your company called? It&apos;s the name our team will
            see on your requests.
          </p>

          {error && (
            <div className="mt-4 rounded-xl border border-portal-bad-border bg-portal-bad-bg px-4 py-3 text-sm font-medium text-portal-bad">
              {error}
            </div>
          )}

          <form action={completeClientSetup} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="companyName"
                className="block text-sm font-medium text-portal-text"
              >
                Company name
              </label>
              <input
                id="companyName"
                name="companyName"
                type="text"
                required
                autoFocus
                className={inputCls}
                placeholder="Acme Locker Networks"
              />
            </div>
            <SubmitButton
              pendingLabel="Setting up…"
              className="w-full cursor-pointer rounded-full bg-portal-text px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-black"
            >
              Finish setup
            </SubmitButton>
          </form>
        </div>
      </div>
    );
  }

  // Signed up with a password: the account exists but needs confirming. The
  // form used to stay on screen under the notice, which read as if it still
  // wanted filling in; a finished step should look finished.
  if (success) {
    return (
      <div className="relative z-10 w-full max-w-md">
        <Wordmark />

        <div className="rounded-2xl border border-portal-border bg-portal-surface p-8 text-center shadow-xl shadow-[rgba(32,31,28,0.06)] backdrop-blur-xl">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-portal-good-border bg-portal-good-bg text-portal-good">
            <MailCheck className="h-6 w-6" />
          </div>
          <h1 className="mt-4 font-[family-name:var(--font-heading)] text-2xl font-bold tracking-tight text-portal-text">
            Check your email
          </h1>
          <p role="status" className="mt-2 text-sm text-portal-dim">
            We&apos;ve sent you a link to confirm your account. Open it to
            finish signing up, then sign in.
          </p>
          <Link
            href="/client/signin"
            className="mt-6 inline-flex w-full items-center justify-center rounded-full bg-portal-text px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-black"
          >
            Go to sign in
          </Link>
        </div>

        <p className="mt-6 text-center text-sm text-portal-dim">
          Nothing arrived? Check your spam folder, or{" "}
          <Link
            href="/client/signup"
            className="font-semibold text-portal-accent transition-colors hover:text-portal-text"
          >
            try again
          </Link>
          .
        </p>
      </div>
    );
  }

  return (
    <div className="relative z-10 w-full max-w-md">
      <Wordmark />

      <div className="rounded-2xl border border-portal-border bg-portal-surface p-8 shadow-xl shadow-[rgba(32,31,28,0.06)] backdrop-blur-xl">
        <h1 className="font-[family-name:var(--font-heading)] text-2xl font-bold tracking-tight text-portal-text">
          Create your client account
        </h1>
        <p className="mt-2 text-sm text-portal-dim">
          Set up access, then book your first intervention in minutes.
        </p>

        {error && (
          <div className="mt-4 rounded-xl border border-portal-bad-border bg-portal-bad-bg px-4 py-3 text-sm font-medium text-portal-bad">
            {error}
          </div>
        )}

        <form action={signUpClient} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="companyName"
              className="block text-sm font-medium text-portal-text"
            >
              Company name
            </label>
            <input
              id="companyName"
              name="companyName"
              type="text"
              required
              className="mt-1 block w-full rounded-xl border border-portal-border bg-portal-surface px-3 py-2.5 text-sm text-portal-text placeholder:text-portal-muted focus:border-portal-accent focus:outline-none focus:ring-2 focus:ring-portal-accent-bg"
              placeholder="Acme Locker Networks"
            />
          </div>
          <div>
            <label
              htmlFor="name"
              className="block text-sm font-medium text-portal-text"
            >
              Your name
            </label>
            <input
              id="name"
              name="name"
              type="text"
              required
              className="mt-1 block w-full rounded-xl border border-portal-border bg-portal-surface px-3 py-2.5 text-sm text-portal-text placeholder:text-portal-muted focus:border-portal-accent focus:outline-none focus:ring-2 focus:ring-portal-accent-bg"
              placeholder="Jane Doe"
            />
          </div>
          <div>
            <label
              htmlFor="email"
              className="block text-sm font-medium text-portal-text"
            >
              Work email
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              className="mt-1 block w-full rounded-xl border border-portal-border bg-portal-surface px-3 py-2.5 text-sm text-portal-text placeholder:text-portal-muted focus:border-portal-accent focus:outline-none focus:ring-2 focus:ring-portal-accent-bg"
              placeholder="you@company.com"
            />
          </div>
          <div>
            <label
              htmlFor="password"
              className="block text-sm font-medium text-portal-text"
            >
              Password
            </label>
            <input
              id="password"
              name="password"
              type="password"
              required
              minLength={8}
              className="mt-1 block w-full rounded-xl border border-portal-border bg-portal-surface px-3 py-2.5 text-sm text-portal-text placeholder:text-portal-muted focus:border-portal-accent focus:outline-none focus:ring-2 focus:ring-portal-accent-bg"
              placeholder="At least 8 characters"
            />
          </div>
          <SubmitButton
            pendingLabel="Creating account…"
            className="w-full cursor-pointer rounded-full bg-portal-text px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-black"
          >
            Create account
          </SubmitButton>
        </form>

        <div className="relative mt-6">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-portal-border" />
          </div>
          <div className="relative flex justify-center text-xs uppercase">
            <span className="bg-portal-surface px-2 text-portal-muted">or</span>
          </div>
        </div>

        <form
          action={() => signInWithOAuthClient("google")}
          className="mt-6"
        >
          <SubmitButton className="flex w-full cursor-pointer items-center justify-center gap-3 rounded-full border border-portal-border bg-portal-surface px-5 py-3 text-sm font-medium text-portal-text shadow-sm shadow-[rgba(32,31,28,0.06)] transition-all duration-200 hover:border-portal-muted hover:bg-portal-sunken">
            <GoogleIcon className="h-5 w-5" />
            Continue with Google
          </SubmitButton>
        </form>
      </div>

      <p className="mt-6 text-center text-sm text-portal-dim">
        Already have an account?{" "}
        <Link
          href="/client/signin"
          className="font-semibold text-portal-accent transition-colors hover:text-portal-text"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}

export default function ClientSignUpPage() {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-portal-bg px-4 py-16">
      <div className="mesh-gradient pointer-events-none absolute inset-0" />
      <GridBackground />
      <Suspense>
        <SignUpForm />
      </Suspense>
    </div>
  );
}
