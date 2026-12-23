"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const NAV = [
  { href: "/", label: "Home" },
  { href: "/meetings", label: "Race Meetings" },
  { href: "/analysis", label: "Race Analysis" },
  { href: "/compare", label: "Horse Comparison" },
  { href: "/results", label: "Results" },
  { href: "/accuracy", label: "Accuracy History" },
  { href: "/settings", label: "Settings" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [dark, setDark] = useState(false);

  useEffect(() => {
    const stored = localStorage.getItem("hra-theme");
    const enabled = stored === "dark";
    setDark(enabled);
    document.documentElement.classList.toggle("dark", enabled);
  }, []);

  function toggleTheme() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("hra-theme", next ? "dark" : "light");
  }

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b px-3 py-2" style={{ borderColor: "var(--line)", background: "var(--panel)" }}>
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2">
          <Link href="/" className="mr-2 text-base font-semibold">
            Horse Racing Analytics
          </Link>
          <nav className="flex flex-wrap gap-1">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={`chip ${pathname === item.href ? "chip-active" : ""}`}
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <button className="chip ml-auto" onClick={toggleTheme} type="button">
            {dark ? "Light" : "Dark"}
          </button>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-3 py-3">{children}</main>
    </div>
  );
}
