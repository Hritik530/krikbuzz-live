"use client";

import Link from "next/link";
import {
  Building2,
  CalendarDays,
  Globe2,
  Shield,
  Trophy,
  Users,
} from "lucide-react";

const QUICK_ACCESS_ITEMS = [
  {
    href: "/teams?filter=india-men",
    label: "India Men",
    icon: Shield,
    iconBg: "bg-blue-50 text-blue-700",
  },
  {
    href: "/teams?filter=india-women",
    label: "India Women",
    icon: Users,
    iconBg: "bg-sky-50 text-sky-700",
  },
  {
    href: "/schedule?scope=international",
    label: "International Cricket",
    icon: Globe2,
    iconBg: "bg-emerald-50 text-brand-dark",
  },
  {
    href: "/schedule?scope=domestic",
    label: "Domestic Cricket",
    icon: Building2,
    iconBg: "bg-amber-50 text-amber-700",
  },
  {
    href: "/series?format=T20",
    label: "T20 Leagues",
    icon: Trophy,
    iconBg: "bg-purple-50 text-purple-700",
  },
  {
    href: "/schedule",
    label: "Series Schedule",
    icon: CalendarDays,
    iconBg: "bg-rose-50 text-rose-700",
  },
];

export function QuickAccess() {
  return (
    <section
      aria-label="Quick Access"
      className="rounded-lg border border-line bg-white px-4 py-3.5 shadow-card"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <h2 className="text-[14px] font-bold text-ink-primary whitespace-nowrap shrink-0 pr-2">
          Quick Access
        </h2>
        <div className="flex-1 flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 sm:pb-0">
          {QUICK_ACCESS_ITEMS.map(({ href, label, icon: Icon, iconBg }) => (
            <Link
              key={href}
              href={href}
              className="inline-flex items-center gap-2 rounded-md border border-line bg-surface-subtle px-3 py-1.5 text-[12px] font-medium text-ink-primary whitespace-nowrap hover:bg-brand-light hover:border-brand-border hover:text-brand-darker transition shrink-0"
            >
              <span
                className={`inline-flex h-5 w-5 items-center justify-center rounded ${iconBg} shrink-0`}
              >
                <Icon className="h-3.5 w-3.5" />
              </span>
              {label}
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
