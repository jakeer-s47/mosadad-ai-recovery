"use client";

import Link from "next/link";
import { notFound, useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  ChevronLeft,
  ShieldAlert,
  Sparkles,
  FileText,
  ScanEye,
  ShieldCheck,
  History,
} from "lucide-react";
import { useI18n, fmtNum, fmtDate } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { getClaim } from "@/lib/mock-data";
import type {
  AuditEntry,
  Claim,
  DamageVerdict,
  ExtractedField,
  DocumentKind,
} from "@/lib/types";
import { DocumentPill } from "@/components/document-analyser/document-pill";
import { ExtractedFieldRow } from "@/components/document-analyser/extracted-field";
import { DamageOverlay } from "@/components/document-analyser/damage-overlay";
import { DamagePanelList } from "@/components/document-analyser/damage-panel-list";
import { ReadinessGauge } from "@/components/document-analyser/readiness-gauge";
import { ReadinessBlockers } from "@/components/document-analyser/readiness-blockers";
import { AuditTrailEntryRow } from "@/components/document-analyser/audit-trail-entry";

interface FieldOverride {
  value: string;
  editedAt: number;
}

type Overrides = Record<string, FieldOverride>;

function storageKey(claimId: string) {
  return `da-overrides-${claimId}`;
}

function loadOverrides(claimId: string): Overrides {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(storageKey(claimId));
    return raw ? (JSON.parse(raw) as Overrides) : {};
  } catch {
    return {};
  }
}

function saveOverrides(claimId: string, overrides: Overrides) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(storageKey(claimId), JSON.stringify(overrides));
}

export default function ClaimDetailPage() {
  const params = useParams<{ claimId: string }>();
  const claim = getClaim(params.claimId);
  if (!claim) notFound();
  return <ClaimDetail claim={claim} />;
}

function ClaimDetail({ claim }: { claim: Claim }) {
  const { t, lang, dir } = useI18n();
  const [overrides, setOverrides] = useState<Overrides>({});

  useEffect(() => {
    setOverrides(loadOverrides(claim.id));
  }, [claim.id]);

  const handleSave = (field: ExtractedField, next: string) => {
    setOverrides((prev) => {
      const updated = { ...prev, [field.id]: { value: next, editedAt: Date.now() } };
      saveOverrides(claim.id, updated);
      return updated;
    });
  };

  const sessionAudit: AuditEntry[] = Object.entries(overrides)
    .map(([fieldId, ov]) => {
      const field = claim.fields.find((f) => f.id === fieldId);
      if (!field) return null;
      return {
        id: `session-${fieldId}`,
        fieldId,
        fieldLabel: field.label,
        originalValue: field.value,
        finalValue: ov.value,
        source: field.source,
        editedBy: "you (session)",
        editedAt: new Date(ov.editedAt),
      } satisfies AuditEntry;
    })
    .filter((x): x is AuditEntry => x !== null);

  const allAudit = [...claim.auditTrail, ...sessionAudit].sort(
    (a, b) => b.editedAt.getTime() - a.editedAt.getTime(),
  );

  return (
    <div className="mx-auto max-w-[1400px] space-y-5 p-4 md:p-6" dir={dir}>
      <div>
        <Link
          href="/queue"
          className="inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="h-3.5 w-3.5 rtl:rotate-180" />
          {t.documentAnalyser.claim.backToQueue}
        </Link>
      </div>

      <ClaimSummary claim={claim} />

      <Tabs defaultValue="file" className="w-full">
        <TabsList className="h-10">
          <TabsTrigger value="file" className="gap-1.5">
            <FileText className="h-3.5 w-3.5" />
            {t.documentAnalyser.claim.tabs.file}
          </TabsTrigger>
          <TabsTrigger value="damage" className="gap-1.5">
            <ScanEye className="h-3.5 w-3.5" />
            {t.documentAnalyser.claim.tabs.damage}
          </TabsTrigger>
          <TabsTrigger value="readiness" className="gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5" />
            {t.documentAnalyser.claim.tabs.readiness}
          </TabsTrigger>
          <TabsTrigger value="audit" className="gap-1.5">
            <History className="h-3.5 w-3.5" />
            {t.documentAnalyser.claim.tabs.audit}
            {allAudit.length > 0 && (
              <span className="ms-1 rounded-full bg-warning/20 px-1.5 py-0 font-mono text-[10px] font-bold text-warning-foreground">
                {allAudit.length}
              </span>
            )}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="file" className="mt-4">
          <FileTab claim={claim} overrides={overrides} onSave={handleSave} />
        </TabsContent>
        <TabsContent value="damage" className="mt-4">
          <DamageTab claim={claim} />
        </TabsContent>
        <TabsContent value="readiness" className="mt-4">
          <ReadinessTab claim={claim} />
        </TabsContent>
        <TabsContent value="audit" className="mt-4">
          <AuditTab claim={claim} entries={allAudit} />
        </TabsContent>
      </Tabs>

      <p className="mt-2 text-xs text-muted-foreground">
        {fmtNum(claim.fields.length, lang)} fields extracted across{" "}
        {fmtNum(claim.documents.length, lang)} documents · last reported{" "}
        {fmtDate(claim.reportedDate, lang)}
      </p>
    </div>
  );
}

function ClaimSummary({ claim }: { claim: Claim }) {
  const { t, lang } = useI18n();
  const stageLabel: Record<Claim["stage"], string> = {
    intake: t.documentAnalyser.claim.stages.intake,
    review: t.documentAnalyser.claim.stages.review,
    submitted: t.documentAnalyser.claim.stages.submitted,
    disputed: t.documentAnalyser.claim.stages.disputed,
    settled: t.documentAnalyser.claim.stages.settled,
  };
  return (
    <header className="rounded-xl border border-border bg-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
            {t.documentAnalyser.claim.ref}
          </div>
          <h1 className="font-display text-xl font-bold tracking-tight md:text-2xl">
            {claim.reference}
          </h1>
          <div className="mt-1 text-sm text-muted-foreground">
            {claim.claimant.name} · {claim.claimant.insurer} ↔ {claim.atFault.insurer}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-md border border-border bg-muted px-2 py-1 text-[11px] font-semibold">
            {stageLabel[claim.stage]}
          </span>
          <span className="rounded-md bg-primary/10 px-2 py-1 font-mono text-[11px] font-bold text-primary">
            {t.documentAnalyser.queue.columns.score}: {claim.priorityScore}
          </span>
        </div>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-xs md:grid-cols-4 lg:grid-cols-6">
        <SummaryCell label={t.documentAnalyser.claim.plate} value={claim.plate} />
        <SummaryCell label={t.documentAnalyser.claim.chassis} value={claim.chassis} mono />
        <SummaryCell
          label={t.documentAnalyser.claim.accidentDate}
          value={fmtDate(claim.accidentDate, lang)}
        />
        <SummaryCell
          label={t.documentAnalyser.claim.aging}
          value={`${claim.agingDays} ${t.documentAnalyser.claim.days}`}
        />
        <SummaryCell
          label={t.documentAnalyser.claim.recoveryAmount}
          value={`AED ${fmtNum(claim.recoveryAmount, lang)}`}
        />
        <SummaryCell label={t.documentAnalyser.claim.owner} value={claim.owner} />
      </div>
    </header>
  );
}

function SummaryCell({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className={cn("truncate text-sm font-semibold", mono && "font-mono")}>{value}</div>
    </div>
  );
}

function FileTab({
  claim,
  overrides,
  onSave,
}: {
  claim: Claim;
  overrides: Overrides;
  onSave: (field: ExtractedField, next: string) => void;
}) {
  const { t } = useI18n();

  const grouped = useMemo(() => {
    const m = new Map<DocumentKind, ExtractedField[]>();
    for (const f of claim.fields) {
      const arr = m.get(f.group) ?? [];
      arr.push(f);
      m.set(f.group, arr);
    }
    return Array.from(m.entries());
  }, [claim.fields]);

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-border bg-card p-5">
        <div className="flex items-start gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
            <Sparkles className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-wider text-primary">
              {t.documentAnalyser.file.stepLabel}
            </div>
            <h2 className="mt-0.5 font-display text-lg font-bold tracking-tight">
              {t.documentAnalyser.file.title}
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {t.documentAnalyser.file.subtitle}
            </p>
          </div>
        </div>
      </section>

      <div className="space-y-3">
        {grouped.map(([kind, fields]) => {
          const doc = claim.documents.find((d) => d.kind === kind);
          return (
            <section key={kind} className="rounded-xl border border-border bg-card p-4">
              <header className="mb-2 flex items-center justify-between gap-2">
                <DocumentPill kind={kind} issuer={doc?.issuer} />
                {doc && (
                  <span className="truncate font-mono text-[10px] text-muted-foreground">
                    {doc.filename}
                  </span>
                )}
              </header>
              <div className="space-y-1">
                {fields.map((f) => {
                  const ov = overrides[f.id];
                  return (
                    <ExtractedFieldRow
                      key={f.id}
                      field={f}
                      docs={claim.documents}
                      currentValue={ov?.value ?? f.value}
                      edited={!!ov}
                      onSave={(next) => onSave(f, next)}
                    />
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function DamageTab({ claim }: { claim: Claim }) {
  const { t, lang } = useI18n();
  const { damage } = claim;
  const verdictKey: Record<DamageVerdict, keyof typeof t.documentAnalyser.damage.verdicts> = {
    supports: "supports",
    "partially-supports": "partiallySupports",
    "does-not-support": "doesNotSupport",
  };
  const verdictStyle: Record<DamageVerdict, string> = {
    supports: "border-success/40 bg-success/5 text-success",
    "partially-supports": "border-warning/40 bg-warning/5 text-warning-foreground",
    "does-not-support": "border-critical/40 bg-critical/5 text-critical",
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-display text-lg font-bold">{t.documentAnalyser.damage.title}</h2>
        <p className="text-sm text-muted-foreground">{t.documentAnalyser.damage.subtitle}</p>
      </div>

      <div className={cn("rounded-xl border p-4", verdictStyle[damage.verdict])}>
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <div className="text-[10px] uppercase tracking-wider opacity-70">
              {t.documentAnalyser.damage.verdictLabel}
            </div>
            <div className="text-sm font-bold">
              {t.documentAnalyser.damage.verdicts[verdictKey[damage.verdict]]}
            </div>
            <div className="mt-1 text-xs opacity-80">{damage.rationale[lang]}</div>
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                {t.documentAnalyser.damage.vehicle}
              </div>
              <div className="text-sm font-semibold">
                {damage.vehicle.make} {damage.vehicle.model}{" "}
                <span className="text-muted-foreground">{damage.vehicle.trim}</span>
              </div>
            </div>
          </div>
          {damage.images.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
              {t.documentAnalyser.damage.noImages}
            </div>
          ) : (
            <div className="space-y-4">
              {damage.images.map((img) => (
                <DamageOverlay key={img.id} image={img} />
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-border bg-card p-4">
          <div className="mb-3 text-sm font-bold">{t.documentAnalyser.damage.panels}</div>
          {damage.images[0]?.panels.length ? (
            <DamagePanelList panels={damage.images[0].panels} />
          ) : (
            <div className="text-sm text-muted-foreground">
              {t.documentAnalyser.damage.noImages}
            </div>
          )}
        </div>
      </div>

      <div className="rounded-lg border border-warning/40 bg-warning/5 p-3 text-xs text-warning-foreground">
        ⚠ {t.documentAnalyser.damage.goldenRule}
      </div>
    </div>
  );
}

function ReadinessTab({ claim }: { claim: Claim }) {
  const { t } = useI18n();
  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-display text-lg font-bold">{t.documentAnalyser.readiness.title}</h2>
        <p className="text-sm text-muted-foreground">{t.documentAnalyser.readiness.subtitle}</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <div className="rounded-xl border border-border bg-card p-5">
          <ReadinessGauge value={claim.readiness.value} band={claim.readiness.band} />
        </div>
        <div className="rounded-xl border border-border bg-card p-5">
          <ReadinessBlockers issues={claim.readiness.issues} />
        </div>
      </div>
    </div>
  );
}

function AuditTab({ claim, entries }: { claim: Claim; entries: AuditEntry[] }) {
  const { t } = useI18n();
  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-display text-lg font-bold">{t.documentAnalyser.audit.title}</h2>
        <p className="text-sm text-muted-foreground">{t.documentAnalyser.audit.subtitle}</p>
      </div>
      {entries.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
          {t.documentAnalyser.audit.empty}
        </div>
      ) : (
        <div className="space-y-2">
          {entries.map((e) => (
            <AuditTrailEntryRow key={e.id} entry={e} docs={claim.documents} />
          ))}
        </div>
      )}
    </div>
  );
}
