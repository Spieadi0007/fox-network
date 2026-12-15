"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  Menu,
  X,
  ClipboardList,
  FolderOpen,
  FileText,
  Wrench,
  Receipt,
  MapPin,
  Cpu,
  Map,
  Tag,
} from "lucide-react";
import { signOut } from "@fox/supabase/auth/actions";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn } from "@/lib/cn";

const NAV = [
  { href: "/client/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/client/requests", label: "Requests", icon: ClipboardList },
  { href: "/client/map", label: "Map", icon: Map },
  { href: "/client/locations", label: "Locations", icon: MapPin },
  { href: "/client/assets", label: "Assets", icon: Cpu },
  {
    href: "/client/library/sops",
    label: "Library",
    icon: FolderOpen,
    // Library is a section, not a page: the two children are the real
    // destinations, and either of them lights the parent.
    activePrefix: "/client/library",
    children: [
      { href: "/client/library/sops", label: "SOPs", icon: FileText },
      { href: "/client/library/spare-parts", label: "Spare parts", icon: Wrench },
    ],
  },
  { href: "/client/prices", label: "Prices", icon: Tag },
  { href: "/client/invoices", label: "Invoices", icon: Receipt },
] as const;

type Identity = { email: string; orgName: string };

/** The desktop sidebar: always there from lg up, hidden below. */
export function ClientSidebar(props: Identity) {
  return (
    <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r border-portal-border bg-portal-sunken lg:flex">
      <SidebarContent {...props} />
    </aside>
  );
}

/**
 * Below lg the sidebar would take a quarter of a phone's width on every
 * page, so it gives way to a slim top bar whose menu button opens the same
 * navigation as a drawer.
 */
export function ClientMobileNav(props: Identity) {
  const pathname = usePathname();
  // Remember which page the drawer was opened on rather than a plain boolean:
  // once a link inside it changes the path, the drawer no longer matches and
  // is closed, with no effect needed to notice the navigation.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const menuButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const button = menuButton.current;
    closeButton.current?.focus();
    // The page behind should not scroll under a finger on the drawer.
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpenOn(null);
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      // Hand focus back to where the keyboard user started.
      button?.focus();
    };
  }, [open]);

  const initial = (props.orgName || "O")[0].toUpperCase();

  return (
    <>
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-portal-border bg-portal-sunken/95 px-4 py-3 backdrop-blur lg:hidden">
        <button
          ref={menuButton}
          type="button"
          onClick={() => setOpenOn(pathname)}
          aria-label="Open menu"
          aria-expanded={open}
          aria-controls="client-mobile-nav"
          className="-ml-1 inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl text-portal-text transition-colors hover:bg-portal-surface"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-portal-text text-xs font-extrabold text-white">
          {initial}
        </div>
        <p className="min-w-0 flex-1 truncate text-sm font-extrabold text-portal-text">{props.orgName}</p>
      </header>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            aria-hidden="true"
            onClick={() => setOpenOn(null)}
            className="absolute inset-0 bg-portal-text/30"
          />
          <div
            id="client-mobile-nav"
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
            className="absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col border-r border-portal-border bg-portal-sunken shadow-xl"
          >
            <button
              ref={closeButton}
              type="button"
              onClick={() => setOpenOn(null)}
              aria-label="Close menu"
              className="absolute top-4 right-3 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-portal-dim transition-colors hover:bg-portal-surface hover:text-portal-text"
            >
              <X className="h-4 w-4" />
            </button>
            <SidebarContent {...props} />
          </div>
        </div>
      )}
    </>
  );
}

function SidebarContent({ email, orgName }: Identity) {
  const pathname = usePathname();

  function isActive(href: string, prefix?: string) {
    const base = prefix ?? href;
    return pathname === base || pathname.startsWith(`${base}/`);
  }

  const initial = (orgName || "O")[0].toUpperCase();

  return (
    <>
      <div className="flex items-center gap-3 border-b border-portal-border py-4 pr-12 pl-5 lg:pr-5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-portal-text text-sm font-extrabold text-white">
          {initial}
        </div>
        <p className="min-w-0 flex-1 truncate text-sm font-extrabold text-portal-text">
          {orgName}
        </p>
      </div>

      <nav aria-label="Client portal" className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {NAV.map((item) => {
          const Icon = item.icon;
          const active = isActive(
            item.href,
            (item as { activePrefix?: string }).activePrefix,
          );
          const children = (item as { children?: readonly { href: string; label: string; icon: typeof Icon }[] }).children;

          return (
            <div key={item.label}>
              <Link
                href={item.href}
                aria-current={active && !children ? "page" : undefined}
                className={cn(
                  "flex items-center gap-2.5 rounded-xl border px-3 py-2 text-sm font-semibold transition-colors",
                  active
                    ? "border-portal-border bg-portal-surface text-portal-text shadow-[0_1px_4px_rgba(32,31,28,0.05)]"
                    : "border-transparent text-portal-dim hover:bg-portal-surface/60 hover:text-portal-text",
                )}
              >
                <Icon className="h-4 w-4" />
                {item.label}
              </Link>

              {/* Sub-items only while you are in that section — an always-open
                  tree makes a three-item sidebar feel like a filing cabinet. */}
              {children && active && (
                <div className="mt-1 ml-5 space-y-0.5 border-l border-portal-border pl-3">
                  {children.map((child) => {
                    const ChildIcon = child.icon;
                    const childActive = isActive(child.href);
                    return (
                      <Link
                        key={child.href}
                        href={child.href}
                        aria-current={childActive ? "page" : undefined}
                        className={cn(
                          "flex items-center gap-2 rounded-lg px-3 py-1.5 text-[13px] transition-colors",
                          childActive
                            ? "font-bold text-portal-text"
                            : "text-portal-dim hover:text-portal-text",
                        )}
                      >
                        <ChildIcon className="h-3.5 w-3.5" />
                        {child.label}
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      <div className="border-t border-portal-border px-4 py-3">
        <p className="truncate text-sm font-semibold text-portal-text">{email}</p>
        <div className="mt-1 flex items-center justify-between">
          <span className="inline-flex items-center rounded-full border border-portal-accent-border bg-portal-accent-bg px-2 py-0.5 text-[11px] font-bold text-portal-accent">
            Client
          </span>
          <form action={signOut}>
            <SubmitButton className="cursor-pointer text-xs font-medium text-portal-dim hover:text-portal-text">
              Sign out
            </SubmitButton>
          </form>
        </div>
      </div>

      <div className="flex items-center justify-center gap-1.5 border-t border-portal-border-soft px-4 py-2.5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/fox-logo.png" alt="" className="h-4 w-4" />
        <span className="font-[family-name:var(--font-heading)] text-[11px] font-semibold tracking-[-0.02em] text-portal-muted">
          Fox<span className="text-fox-orange/60">Network</span>
        </span>
      </div>
    </>
  );
}
