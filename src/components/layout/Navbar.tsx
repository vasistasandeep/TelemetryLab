"use client";

import Link from "next/link";
import { useEffect, useState, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import type { User } from "@supabase/supabase-js";

const playgroundTools = [
  { name: "OTel Pipeline Builder", href: "/playground/otel-builder" },
  {
    name: "Cardinality Simulator",
    href: "/playground/cardinality-simulator",
  },
  { name: "Trace Waterfall", href: "/playground/trace-waterfall" },
  { name: "SLO Calculator", href: "/playground/slo-calculator" },
];

function TelemetryIcon() {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 28 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="text-accent drop-shadow-[0_0_6px_rgba(99,102,241,0.6)]"
      aria-hidden="true"
    >
      <circle cx="14" cy="14" r="4" fill="currentColor" />
      <circle
        cx="14"
        cy="14"
        r="8"
        stroke="currentColor"
        strokeWidth="1.5"
        opacity="0.6"
      />
      <circle
        cx="14"
        cy="14"
        r="12"
        stroke="currentColor"
        strokeWidth="1"
        opacity="0.3"
      />
      <path
        d="M14 2v4M14 22v4M2 14h4M22 14h4"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.5"
      />
    </svg>
  );
}

function PlaygroundDropdown() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((prev) => !prev)}
        className="flex items-center gap-1 px-3 py-2 text-sm text-muted hover:text-foreground transition-colors rounded-md hover:bg-white/5"
        aria-expanded={open}
        aria-haspopup="true"
      >
        Playground
        <svg
          width="12"
          height="12"
          viewBox="0 0 12 12"
          fill="none"
          className={`transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        >
          <path
            d="M3 5l3 3 3-3"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      {open && (
        <div className="absolute left-0 top-full mt-1 w-56 rounded-lg border border-border bg-card shadow-lg py-1 z-50">
          {playgroundTools.map((tool) => (
            <Link
              key={tool.href}
              href={tool.href}
              onClick={() => setOpen(false)}
              className="block px-4 py-2 text-sm text-muted hover:text-foreground hover:bg-white/5 transition-colors"
            >
              {tool.name}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function AuthButton() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => {
      setUser(data.user);
      setLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  async function handleManageBilling() {
    setMenuOpen(false);
    try {
      const res = await fetch("/api/stripe/portal", { method: "POST" });
      const data = await res.json();
      if (res.ok && data.url) {
        window.location.href = data.url;
      } else {
        // If user has no subscription yet, show a brief alert or redirect to pricing
        if (res.status === 400 && data.error === "no_subscription") {
          window.location.href = "/pricing";
        }
      }
    } catch {
      // Network error — silently fail or redirect to pricing
      window.location.href = "/pricing";
    }
  }

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    setMenuOpen(false);
    window.location.href = "/";
  }

  if (loading) {
    return (
      <div className="h-8 w-20 rounded-md bg-white/5 animate-pulse" />
    );
  }

  if (!user) {
    return (
      <Link
        href="/auth"
        className="px-4 py-2 text-sm font-medium rounded-md bg-accent text-white hover:bg-accent/90 transition-colors"
      >
        Sign In
      </Link>
    );
  }

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setMenuOpen((prev) => !prev)}
        className="flex items-center gap-2 px-3 py-2 text-sm rounded-md hover:bg-white/5 transition-colors"
        aria-expanded={menuOpen}
        aria-haspopup="true"
      >
        <span className="w-7 h-7 rounded-full bg-accent/20 text-accent flex items-center justify-center text-xs font-bold">
          {user.email?.charAt(0).toUpperCase() ?? "U"}
        </span>
        <span className="hidden sm:inline text-muted max-w-[120px] truncate">
          {user.email}
        </span>
      </button>
      {menuOpen && (
        <div className="absolute right-0 top-full mt-1 w-48 rounded-lg border border-border bg-card shadow-lg py-1 z-50">
          <button
            onClick={handleManageBilling}
            className="w-full text-left px-4 py-2 text-sm text-muted hover:text-foreground hover:bg-white/5 transition-colors"
          >
            Manage Billing
          </button>
          <button
            onClick={handleSignOut}
            className="w-full text-left px-4 py-2 text-sm text-muted hover:text-foreground hover:bg-white/5 transition-colors"
          >
            Sign Out
          </button>
        </div>
      )}
    </div>
  );
}

export default function Navbar() {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <nav className="sticky top-0 z-40 w-full border-b border-border bg-background/80 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6">
        {/* Logo */}
        <Link href="/" className="flex items-center gap-2 shrink-0">
          <TelemetryIcon />
          <span className="font-mono text-sm font-semibold tracking-tight text-foreground">
            TelemetryLab
          </span>
        </Link>

        {/* Desktop navigation */}
        <div className="hidden md:flex items-center gap-1">
          <PlaygroundDropdown />
          <Link
            href="/diagnose"
            className="px-3 py-2 text-sm text-muted hover:text-foreground transition-colors rounded-md hover:bg-white/5"
          >
            Diagnose
          </Link>
          <Link
            href="/pricing"
            className="px-3 py-2 text-sm text-muted hover:text-foreground transition-colors rounded-md hover:bg-white/5"
          >
            Pricing
          </Link>
        </div>

        {/* Desktop auth */}
        <div className="hidden md:flex items-center">
          <AuthButton />
        </div>

        {/* Mobile hamburger */}
        <button
          onClick={() => setMobileOpen((prev) => !prev)}
          className="md:hidden p-2 rounded-md hover:bg-white/5 transition-colors"
          aria-label="Toggle navigation menu"
          aria-expanded={mobileOpen}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 20 20"
            fill="none"
            aria-hidden="true"
          >
            {mobileOpen ? (
              <path
                d="M5 5l10 10M15 5L5 15"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            ) : (
              <path
                d="M3 6h14M3 10h14M3 14h14"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            )}
          </svg>
        </button>
      </div>

      {/* Mobile menu */}
      {mobileOpen && (
        <div className="md:hidden border-t border-border bg-background px-4 py-4 space-y-2">
          <p className="px-3 py-1 text-xs font-mono text-muted uppercase tracking-wider">
            Playground
          </p>
          {playgroundTools.map((tool) => (
            <Link
              key={tool.href}
              href={tool.href}
              onClick={() => setMobileOpen(false)}
              className="block px-3 py-2 text-sm text-muted hover:text-foreground transition-colors rounded-md hover:bg-white/5"
            >
              {tool.name}
            </Link>
          ))}
          <div className="border-t border-border my-2" />
          <Link
            href="/diagnose"
            onClick={() => setMobileOpen(false)}
            className="block px-3 py-2 text-sm text-muted hover:text-foreground transition-colors rounded-md hover:bg-white/5"
          >
            Diagnose
          </Link>
          <Link
            href="/pricing"
            onClick={() => setMobileOpen(false)}
            className="block px-3 py-2 text-sm text-muted hover:text-foreground transition-colors rounded-md hover:bg-white/5"
          >
            Pricing
          </Link>
          <div className="border-t border-border my-2" />
          <AuthButton />
        </div>
      )}
    </nav>
  );
}
