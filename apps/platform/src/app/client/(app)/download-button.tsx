"use client";

import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";

export type DownloadResult = { url: string } | { error: string };

/**
 * Opens a private file in a new tab.
 *
 * The file sits behind a signed URL that lives for a minute. Redirecting the
 * current tab to it took the person out of the portal and left them on a
 * link that stopped working shortly after; a new tab keeps the portal where
 * it was.
 *
 * The tab is opened at the click, before the server has answered, and only
 * pointed at the file once the URL arrives: browsers block a window.open
 * that happens after an await, because it no longer looks like the click
 * asked for it.
 */
export function DownloadButton({
  id,
  action,
  className,
  label,
  children,
}: {
  id: string;
  action: (id: string) => Promise<DownloadResult>;
  className?: string;
  /** Accessible name, for buttons whose visible text is short ("PDF"). */
  label?: string;
  children: React.ReactNode;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function open() {
    setError(null);
    const tab = window.open("", "_blank");
    startTransition(async () => {
      const result = await action(id).catch(
        () => ({ error: "We couldn't open that file. Please try again." }) as DownloadResult,
      );
      if ("url" in result) {
        if (tab) {
          // The new tab must not be able to reach back into the portal.
          tab.opener = null;
          tab.location.href = result.url;
        } else {
          // Popups blocked outright: fall back to this tab rather than
          // doing nothing.
          window.location.href = result.url;
        }
      } else {
        tab?.close();
        setError(result.error);
      }
    });
  }

  return (
    <span className="inline-flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={open}
        disabled={pending}
        aria-busy={pending}
        aria-label={label}
        className={cn(pending && "cursor-not-allowed opacity-70", className)}
      >
        {pending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
        {pending ? "Opening…" : children}
      </button>
      {error && (
        <span role="alert" className="max-w-[220px] text-right text-[11.5px] text-portal-bad">
          {error}
        </span>
      )}
    </span>
  );
}
