"use client";

import Link from "next/link";
import { Sparkles } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { t, lang, setLang, dir } = useI18n();

  return (
    <div className={cn("flex min-h-screen w-full flex-col bg-background", dir === "rtl" && "font-arabic")}>
      <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-border/70 bg-background/85 px-4 py-3 backdrop-blur-md md:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="grid h-9 w-9 place-items-center rounded-lg bg-gradient-primary shadow-glow">
            <Sparkles className="h-5 w-5 text-primary-foreground" />
          </div>
          <div className="leading-tight">
            <div className="font-display text-sm font-bold">{t.appName}</div>
            <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
              {t.appTagline}
            </div>
          </div>
        </Link>

        <div className="ms-auto flex items-center rounded-lg border border-border bg-card p-0.5 text-xs font-semibold">
          <button
            onClick={() => setLang("en")}
            className={cn(
              "rounded-md px-2.5 py-1 transition-colors",
              lang === "en"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            EN
          </button>
          <button
            onClick={() => setLang("ar")}
            className={cn(
              "rounded-md px-2.5 py-1 transition-colors",
              lang === "ar"
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <span className="font-arabic">عربي</span>
          </button>
        </div>
      </header>

      <main className="flex-1">{children}</main>
    </div>
  );
}
