"use client";

import { useI18n } from "@/lib/i18n";
import { CLAIMS } from "@/lib/mock-data";
import { ClaimsQueueTable } from "@/components/document-analyser/claims-queue-table";
import { PriorityScoreBar } from "@/components/document-analyser/priority-score-bar";
import { SectionTabs } from "@/components/section-tabs";

export default function QueuePage() {
  const { t, dir } = useI18n();
  const sorted = [...CLAIMS].sort((a, b) => b.priorityScore - a.priorityScore);

  return (
    <div className="mx-auto max-w-[1600px] space-y-6 p-4 md:p-6" dir={dir}>
      <header className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight md:text-3xl">
            {t.documentAnalyser.queue.title}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{t.documentAnalyser.queue.subtitle}</p>
        </div>
        <SectionTabs current="queue" />
      </header>

      <div className="rounded-xl border border-border bg-card p-4">
        <PriorityScoreBar />
      </div>

      <ClaimsQueueTable claims={sorted} />
    </div>
  );
}
