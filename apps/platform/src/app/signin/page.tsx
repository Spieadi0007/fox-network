"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { GridBackground } from "@/components/grid-background";
import {
  signInWithEmail,
  signInWithOAuth,
  signOut,
} from "@fox/supabase/auth/actions";
import { SubmitButton } from "@/components/ui/submit-button";

function GoogleIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24">
      <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4" />
      <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853" />
      <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18A10.96 10.96 0 0 0 1 12c0 1.77.42 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05" />
      <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335" />
    </svg>
  );
}

function MicrosoftIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 23 23">
      <rect x="1" y="1" width="10" height="10" fill="#F25022" />
      <rect x="12" y="1" width="10" height="10" fill="#7FBA00" />
      <rect x="1" y="12" width="10" height="10" fill="#00A4EF" />
      <rect x="12" y="12" width="10" height="10" fill="#FFB900" />
    </svg>
  );
}

function SignInForm() {
  const searchParams = useSearchParams();
  const error = searchParams.get("error");
  const incomplete = searchParams.get("incomplete");

  return (
    <div className="relative z-10 w-full max-w-md">
      {/* Logo */}
      <Link href="/" className="group mb-8 flex items-center justify-center gap-1.5">
        <img src="/fox-logo.png" alt="Fox" className="h-8 w-8 transition-transform duration-300 group-hover:rotate-[-4deg]" />
        <span className="font-[family-name:var(--font-heading)] text-[17px] font-bold tracking-[-0.03em] text-stone-900">
          Fox<span className="text-fox-orange">Network</span>
        </span>
      </Link>

      {/* Card */}
      <div className="rounded-2xl border border-stone-200/80 bg-white/80 p-8 shadow-xl shadow-stone-200/40 backdrop-blur-xl">
        <h1 className="font-[family-name:var(--font-heading)] text-2xl font-bold tracking-tight text-stone-900">
          Sign in to FoxNetwork
        </h1>
        <p className="mt-2 text-sm text-stone-500">
          Welcome back. Sign in to continue.
        </p>

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* Set by middleware when a signed-in account belongs to no
            organisation. Without both ways out, signing in again just returns
            them here — the form alone is a dead end. */}
        {incomplete && (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            <p>
              You&rsquo;re signed in, but your account isn&rsquo;t linked to a
              company yet.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
              <Link
                href="/signup?step=company-2"
                className="font-medium text-amber-900 underline underline-offset-2"
              >
                Finish setting up your company
              </Link>
              {/* signOut lands on the home page, so the label says what it
                  does rather than promising the sign-in form. */}
              <form action={signOut}>
                <SubmitButton
                  pendingLabel="Signing out…"
                  className="cursor-pointer font-medium text-amber-900 underline underline-offset-2"
                >
                  Sign out
                </SubmitButton>
              </form>
            </div>
          </div>
        )}

        {/* Email/password form */}
        <form action={signInWithEmail} className="mt-6 space-y-4">
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-stone-700">
              Email
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              className="mt-1 block w-full rounded-lg border border-stone-200 bg-white px-3 py-2.5 text-sm text-stone-900 placeholder-stone-400 focus:border-fox-orange focus:outline-none focus:ring-1 focus:ring-fox-orange"
              placeholder="you@company.com"
            />
          </div>
          <div>
            <div className="flex items-baseline justify-between gap-3">
              <label htmlFor="password" className="block text-sm font-medium text-stone-700">
                Password
              </label>
              <Link
                href="/forgot-password"
                className="text-xs font-medium text-fox-orange transition-colors hover:text-fox-orange/80"
              >
                Forgot password?
              </Link>
            </div>
            <input
              id="password"
              name="password"
              type="password"
              required
              className="mt-1 block w-full rounded-lg border border-stone-200 bg-white px-3 py-2.5 text-sm text-stone-900 placeholder-stone-400 focus:border-fox-orange focus:outline-none focus:ring-1 focus:ring-fox-orange"
              placeholder="••••••••"
            />
          </div>
          <SubmitButton
            pendingLabel="Signing in…"
            className="w-full cursor-pointer rounded-full bg-stone-900 px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-stone-800"
          >
            Sign in
          </SubmitButton>
        </form>

        <div className="relative mt-6">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-stone-200" />
          </div>
          <div className="relative flex justify-center text-xs uppercase">
            <span className="bg-white/80 px-2 text-stone-400">or</span>
          </div>
        </div>

        <div className="mt-6 space-y-3">
          <form action={() => signInWithOAuth("google")}>
            <SubmitButton
              className="flex w-full cursor-pointer items-center justify-center gap-3 rounded-full border border-stone-200/80 bg-white px-5 py-3 text-sm font-medium text-stone-700 shadow-sm shadow-stone-200/20 transition-all duration-200 hover:border-stone-300 hover:bg-stone-50"
            >
              <GoogleIcon className="h-5 w-5" />
              Continue with Google
            </SubmitButton>
          </form>

          <button
            type="button"
            disabled
            className="flex w-full items-center justify-center gap-3 rounded-full border border-stone-200/80 bg-white px-5 py-3 text-sm font-medium text-stone-400 shadow-sm shadow-stone-200/20 opacity-60"
          >
            <MicrosoftIcon className="h-5 w-5 opacity-50" />
            Microsoft — Coming soon
          </button>
        </div>
      </div>

      {/* Toggle link */}
      <p className="mt-6 text-center text-sm text-stone-500">
        Don&apos;t have an account?{" "}
        <Link
          href="/signup"
          className="font-medium text-fox-orange hover:text-fox-orange/80 transition-colors"
        >
          Sign up
        </Link>
      </p>
    </div>
  );
}

export default function SignInPage() {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4">
      <div className="mesh-gradient pointer-events-none absolute inset-0" />
      <GridBackground />
      <Suspense>
        <SignInForm />
      </Suspense>
    </div>
  );
}
