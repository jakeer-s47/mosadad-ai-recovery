"use client";

import Link from "next/link";
import {
  AlertOctagon,
  Banknote,
  GitBranch,
  Gauge,
  FileStack,
  ShieldCheck,
  ChevronRight,
} from "lucide-react";
import { useI18n, fmtNum, fmtDate } from "@/lib/i18n";
import { CLAIMS, DA_KPI } from "@/lib/mock-data";
import { KpiCard } from "@/components/kpi-card";
import { SectionTabs } from "@/components/section-tabs";

export default function OverviewPage() {
  const { t, lang, dir } = useI18n();
  const recent = [...CLAIMS]
    .sort((a, b) => b.reportedDate.getTime() - a.reportedDate.getTime())
    .slice(0, 5);

  return (
    <div className="mx-auto max-w-[1600px] space-y-6 p-4 md:p-6" dir={dir}>
      <header className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight md:text-3xl">
            {t.documentAnalyser.title}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{t.documentAnalyser.subtitle}</p>
        </div>
        <SectionTabs current="overview" />
      </header>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
        <KpiCard
          label={t.documentAnalyser.kpi.p1Critical}
          value={fmtNum(DA_KPI.p1Critical, lang)}
          icon={AlertOctagon}
          accent="critical"
        />
        <KpiCard
          label={t.documentAnalyser.kpi.undisputedUnpaid}
          value={`AED ${fmtNum(DA_KPI.undisputedUnpaidAed, lang)}`}
          icon={Banknote}
          accent="warning"
        />
        <KpiCard
          label={t.documentAnalyser.kpi.pendingSplits}
          value={fmtNum(DA_KPI.pendingOwnerSplits, lang)}
          icon={GitBranch}
          accent="info"
        />
        <KpiCard
          label={t.documentAnalyser.kpi.handlerProductivity}
          value={`${DA_KPI.handlerProductivityPct}%`}
          icon={Gauge}
          accent="primary"
        />
        <KpiCard
          label={t.documentAnalyser.kpi.totalClaims}
          value={fmtNum(DA_KPI.totalClaims, lang)}
          icon={FileStack}
          accent="info"
        />
        <KpiCard
          label={t.documentAnalyser.kpi.avgReadiness}
          value={`${DA_KPI.avgReadiness}`}
          icon={ShieldCheck}
          accent="success"
        />
      </div>

      <div className="rounded-xl border border-border bg-card p-4">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-base font-bold">
            {t.documentAnalyser.overview.recentTitle}
          </h2>
          <Link
            href="/queue"
            className="flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
          >
            {t.documentAnalyser.overview.viewQueue}{" "}
            <ChevronRight className="h-3 w-3 rtl:rotate-180" />
          </Link>
        </div>
        <ul className="divide-y divide-border">
          {recent.map((c) => (
            <li key={c.id}>
              <Link
                href={`/claims/${c.id}`}
                className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-4 py-3 transition-colors hover:bg-secondary/40"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold">{c.reference}</div>
                  <div className="truncate text-xs text-muted-foreground">
                    {c.claimant.name} · {c.claimant.insurer} ↔ {c.atFault.insurer}
                  </div>
                </div>
                <div className="hidden text-xs text-muted-foreground md:block">
                  {fmtDate(c.reportedDate, lang)}
                </div>
                <div className="font-mono text-sm tabular-nums">
                  AED {fmtNum(c.recoveryAmount, lang)}
                </div>
                <ReadinessChip value={c.readiness.value} />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function ReadinessChip({ value }: { value: number }) {
  const cls =
    value >= 90
      ? "bg-success/15 text-success"
      : value >= 70
        ? "bg-warning/20 text-warning-foreground"
        : value >= 40
          ? "bg-orange-500/15 text-orange-500"
          : "bg-critical/15 text-critical";
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums ${cls}`}>
      {value}
    </span>
  );
}
