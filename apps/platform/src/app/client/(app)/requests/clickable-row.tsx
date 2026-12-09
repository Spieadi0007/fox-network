"use client";

import { useRouter } from "next/navigation";

/**
 * A table row that opens `href` when clicked anywhere on it.
 *
 * The row is only a convenience for the mouse. The real way in is the link
 * the page puts in the first cell: that is what a keyboard tabs to, what a
 * screen reader announces, and what a middle-click or Cmd-click opens in a
 * new tab. A <tr onClick> on its own offered none of those.
 */
export function ClickableRow({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: React.ReactNode;
}) {
  const router = useRouter();

  function onClick(event: React.MouseEvent<HTMLTableRowElement>) {
    // The link handles its own clicks, including modified ones.
    if ((event.target as HTMLElement).closest("a, button")) return;
    // Someone selecting text in the row is not asking to leave the page.
    if (window.getSelection()?.toString()) return;
    if (event.metaKey || event.ctrlKey) {
      window.open(href, "_blank", "noopener");
      return;
    }
    router.push(href);
  }

  return (
    <tr
      onClick={onClick}
      className={`cursor-pointer transition-colors hover:bg-portal-sunken ${className ?? ""}`}
    >
      {children}
    </tr>
  );
}
