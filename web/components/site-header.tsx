"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "./logo";
import { WalletButton } from "./connect-button";

const NAV = [
  { href: "/pool", label: "The pool" },
  { href: "/proof", label: "Proof panel" },
];

export function SiteHeader() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-paper/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-5 sm:px-8">
        <Logo />
        <nav className="hidden items-center gap-1 sm:flex">
          {NAV.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`px-3 py-2 text-[0.82rem] font-medium transition-colors ${
                  active ? "text-royal" : "text-ink-soft hover:text-ink"
                }`}
              >
                {item.label}
                {active && <span className="mt-1 block h-px w-full bg-royal" aria-hidden />}
              </Link>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          <WalletButton />
        </div>
      </div>
    </header>
  );
}
