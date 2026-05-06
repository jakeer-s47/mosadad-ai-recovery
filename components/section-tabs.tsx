"use client";

import Link from "next/link";
import { ListChecks, FileStack, Plus } from "lucide-react";
import { useI18n } from "@/lib/i18n";

export function SectionTabs({ current }: { current: "overview" | "queue" | "upload" }) {
  const { t } = useI18n();
  const tabs = [
    {
      key: "overview" as const,
      href: "/",
      icon: ListChecks,
      label: t.documentAnalyser.sectionTabs.overview,
    },
    {
      key: "queue" as const,
      href: "/queue",
      icon: FileStack,
      label: t.documentAnalyser.sectionTabs.queue,
    },
  ];
  const uploadActive = current === "upload";

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center gap-1 rounded-xl border border-border bg-card p-1">
        {tabs.map(({ key, href, icon: Icon, label }) => {
          const active = key === current;
          return (
            <Link
              key={key}
              href={href}
              className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                active
                  ? "bg-primary text-primary-foreground shadow-elevated"
                  : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </Link>
          );
        })}
      </div>

      <Link
        href="/upload"
        className={`group inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition-all ${
          uploadActive
            ? "bg-primary text-primary-foreground shadow-elevated"
            : "bg-gradient-to-br from-primary to-info text-primary-foreground shadow-elevated hover:scale-[1.02] hover:shadow-glow"
        }`}
      >
        <span className="grid h-5 w-5 place-items-center rounded-md bg-white/20">
          <Plus className="h-3.5 w-3.5" />
        </span>
        {t.documentAnalyser.sectionTabs.upload}
      </Link>
    </div>
  );
}
