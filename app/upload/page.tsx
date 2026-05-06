"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  UploadCloud,
  Loader2,
  X,
  FileText,
  CheckCircle2,
  Sparkles,
  Check,
  AlertTriangle,
  Copy,
} from "lucide-react";
import { useI18n, fmtNum } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { DocumentPill } from "@/components/document-analyser/document-pill";
import { ConfidenceBadge } from "@/components/document-analyser/confidence-badge";
import { ExcelUpload } from "@/components/document-analyser/excel-upload";
import { ExtractionTable } from "@/components/document-analyser/extraction-table";
import { MatchResultsTable } from "@/components/document-analyser/match-results-table";
import { PipelineStepper, type Stage, type StageState } from "@/components/document-analyser/pipeline-stepper";
import type { ParsedManifest } from "@/lib/excel";
import { matchManifest } from "@/lib/match";
import {
  classifyAndExtract,
  checkBackendHealth,
  type ClassifiedDoc,
  type ApiDocKind,
  type ApiDocIssuer,
} from "@/lib/api";
import type { DocumentKind, DocumentIssuer, ExtractedField, SourceDoc } from "@/lib/types";

type Phase = "idle" | "queued" | "processing" | "done";

export default function Step1Page() {
  const { t, dir } = useI18n();
  const [phase, setPhase] = useState<Phase>("idle");
  const [files, setFiles] = useState<File[]>([]);
  const [traceStep, setTraceStep] = useState(0);
  const [backendError, setBackendError] = useState<string | null>(null);
  const apiInflight = useRef(false);

  const [manifest, setManifest] = useState<ParsedManifest | null>(null);
  const [manifestFilename, setManifestFilename] = useState<string | null>(null);
  const [realDocs, setRealDocs] = useState<ClassifiedDoc[] | null>(null);

  type BackendHealth = { state: "checking" | "ok" | "down"; model: string; configured: boolean };
  const [health, setHealth] = useState<BackendHealth>({ state: "checking", model: "", configured: false });

  useEffect(() => {
    let cancelled = false;
    const ping = async () => {
      const h = await checkBackendHealth();
      if (cancelled) return;
      setHealth({
        state: h.ok ? "ok" : "down",
        model: h.model,
        configured: h.openaiConfigured,
      });
    };
    void ping();
    const id = window.setInterval(ping, 10_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, []);

  const effectiveDocs: SourceDoc[] = useMemo(
    () => (realDocs ? buildSourceDocsFromReal(realDocs) : []),
    [realDocs],
  );
  const effectiveFields: ExtractedField[] = useMemo(
    () => (realDocs ? buildFieldsFromReal(realDocs) : []),
    [realDocs],
  );

  useEffect(() => {
    if (phase !== "processing") return;
    if (traceStep >= 5) {
      const id = window.setTimeout(() => setPhase("done"), 350);
      return () => window.clearTimeout(id);
    }
    if (traceStep === 4 && apiInflight.current) return;
    const id = window.setTimeout(() => setTraceStep((n) => n + 1), 450);
    return () => window.clearTimeout(id);
  }, [phase, traceStep]);

  const startProcessing = () => {
    if (files.length === 0) return;
    setTraceStep(0);
    setBackendError(null);
    setRealDocs(null);
    setPhase("processing");

    apiInflight.current = true;
    void (async () => {
      try {
        // classifyAndExtract now returns ClassifiedDoc[] (one per page);
        // flatten across all uploaded files into a single ordered list.
        const nested = await Promise.all(files.map((f) => classifyAndExtract(f)));
        setRealDocs(nested.flat());
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn("[step1] backend unavailable:", msg);
        setBackendError(msg);
      } finally {
        apiInflight.current = false;
        setTraceStep((n) => Math.max(n, 5));
      }
    })();
  };

  const reset = () => {
    setFiles([]);
    setRealDocs(null);
    setBackendError(null);
    setPhase("idle");
    setTraceStep(0);
  };

  const issues = useMemo(() => {
    if (phase !== "done") return [];
    return effectiveFields
      .map((f) => {
        const bar = f.critical ? 0.95 : 0.85;
        if (f.confidence >= bar) return null;
        const level: "warn" | "fail" = f.confidence < 0.85 ? "fail" : "warn";
        return { field: f, level };
      })
      .filter((x): x is { field: ExtractedField; level: "warn" | "fail" } => x !== null);
  }, [phase, effectiveFields]);

  const matchResults = useMemo(() => {
    if (!manifest || !realDocs) return null;
    return matchManifest(manifest.rows, realDocs);
  }, [manifest, realDocs]);

  const stages: Stage[] = useMemo(
    () => buildStages({ manifest, files, phase, traceStep, realDocs, matchResults }),
    [manifest, files, phase, traceStep, realDocs, matchResults],
  );

  return (
    <div className="mx-auto w-full max-w-[1400px] space-y-5 overflow-x-hidden p-3 sm:p-4 md:p-6" dir={dir}>
      <header className="rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-7">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex min-w-0 items-start gap-4 sm:gap-5">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary sm:h-14 sm:w-14">
              <Sparkles className="h-6 w-6 sm:h-7 sm:w-7" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-bold uppercase tracking-wider text-primary sm:text-sm">
                Step 1 of 4 · {t.documentAnalyser.wizard.s1.label}
              </div>
              <h1 className="mt-1 font-display text-2xl font-bold tracking-tight sm:text-3xl md:text-4xl">
                {t.documentAnalyser.wizard.s1.title}
              </h1>
              <p className="mt-2 max-w-3xl text-sm text-muted-foreground sm:text-base">
                {t.documentAnalyser.wizard.s1.description}
              </p>
              <div className="mt-3 inline-flex items-center gap-2 rounded-md border border-border bg-background px-3 py-1.5 font-mono text-xs text-muted-foreground sm:text-sm">
                {t.documentAnalyser.wizard.s1.flow}
              </div>
            </div>
          </div>
          <BackendBadge health={health} />
        </div>
      </header>

      <PipelineStepper stages={stages} />

      <section className="grid items-stretch gap-4 lg:grid-cols-2">
        <div className="flex min-w-0 flex-col">
          <ExcelUpload
          manifest={manifest}
          filename={manifestFilename}
          onParsed={(m, file) => {
            setManifest(m);
            setManifestFilename(file.name);
          }}
          onClear={() => {
            setManifest(null);
            setManifestFilename(null);
          }}
        />
        </div>

        <div className="flex min-w-0 flex-col">
          <PdfUpload
          files={files}
          onAdd={(picked) => {
            setFiles((prev) => [...prev, ...picked]);
            if (phase === "idle") setPhase("queued");
          }}
          onRemove={(i) =>
            setFiles((prev) => {
              const next = prev.filter((_, idx) => idx !== i);
              if (next.length === 0 && phase === "queued") setPhase("idle");
              return next;
            })
          }
          onClear={() => {
            setFiles([]);
            setPhase("idle");
          }}
        />
        </div>
      </section>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
        {phase === "done" && (
          <Button variant="outline" size="sm" onClick={reset} className="w-full sm:w-auto">
            <X className="me-1 h-4 w-4" />
            Reset
          </Button>
        )}
        <Button
          size="lg"
          onClick={startProcessing}
          disabled={files.length === 0 || phase === "processing"}
          className="w-full sm:w-auto"
        >
          {phase === "processing" ? (
            <>
              <Loader2 className="me-2 h-4 w-4 animate-spin" />
              {t.documentAnalyser.wizard.s1.processing}
            </>
          ) : (
            <>
              <Sparkles className="me-2 h-4 w-4" />
              {t.documentAnalyser.wizard.s1.runButton}
            </>
          )}
        </Button>
      </div>

      {phase === "done" && realDocs && (
        <>
          <DonePanel
            title={t.documentAnalyser.wizard.s1.doneTitle}
            subtitle={t.documentAnalyser.wizard.s1.doneSubtitle}
          />

          <ResultActions
            realDocs={realDocs}
            effectiveDocs={effectiveDocs}
            effectiveFields={effectiveFields}
          />

          <LiveBanner realDocs={realDocs} />

          <ClassificationCards docs={effectiveDocs} reasoningByDocId={reasoningByDocId(realDocs)} />

          <ExtractionTable docs={realDocs} />

          <AccuracyTargets />

          <IssuesBanner issues={issues} />

          {manifest && (
            <>
              <SectionLabel title={t.documentAnalyser.wizard.s1.excel.sectionMatchTitle} />
              {matchResults && matchResults.length > 0 ? (
                <MatchResultsTable results={matchResults} />
              ) : (
                <div className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                  {t.documentAnalyser.wizard.s1.match.empty}
                </div>
              )}
            </>
          )}
        </>
      )}

      {phase === "done" && !realDocs && backendError && (
        <div className="rounded-lg border border-critical/40 bg-critical/5 p-4 text-sm text-critical">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <div className="font-bold">Backend unavailable</div>
              <div className="mt-1 text-xs">{backendError}</div>
              <div className="mt-2 text-xs text-muted-foreground">
                Start it with <span className="font-mono">uvicorn document_analyser_api:app --port 8001 --reload</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function BackendBadge({
  health,
}: {
  health: { state: "checking" | "ok" | "down"; model: string; configured: boolean };
}) {
  if (health.state === "checking") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full border border-border bg-card px-2.5 py-1 text-[11px] font-semibold text-muted-foreground">
        <Loader2 className="h-3 w-3 animate-spin" /> Checking backend
      </span>
    );
  }
  if (health.state === "down") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full border border-critical/40 bg-critical/5 px-2.5 py-1 text-[11px] font-semibold text-critical">
        <span className="h-1.5 w-1.5 rounded-full bg-critical" /> Backend offline
      </span>
    );
  }
  if (!health.configured) {
    return (
      <span className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full border border-warning/40 bg-warning/5 px-2.5 py-1 text-[11px] font-semibold text-warning-foreground">
        <span className="h-1.5 w-1.5 rounded-full bg-warning" /> No OPENAI_API_KEY
      </span>
    );
  }
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full border border-success/30 bg-success/5 px-2.5 py-1 text-[11px] font-semibold text-success">
      <span className="h-1.5 w-1.5 rounded-full bg-success" /> Live · {health.model}
    </span>
  );
}

// ── PDF dropzone (Excel has its own component) ─────────────────────────────

function PdfUpload({
  files,
  onAdd,
  onRemove,
  onClear,
}: {
  files: File[];
  onAdd: (files: File[]) => void;
  onRemove: (i: number) => void;
  onClear: () => void;
}) {
  const { t, lang } = useI18n();
  const [dragOver, setDragOver] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const onDrop = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setDragOver(false);
    const dropped = Array.from(e.dataTransfer.files ?? []);
    if (dropped.length) onAdd(dropped);
  };

  return (
    <div className="flex h-full flex-col rounded-xl border border-border bg-card p-5 sm:p-6">
      <div className="mb-2 flex items-center gap-2.5">
        <FileText className="h-6 w-6 shrink-0 text-primary" />
        <div className="font-display text-lg font-bold sm:text-xl">
          {t.documentAnalyser.wizard.s1.uploadTitle}
        </div>
      </div>
      <p className="mb-4 text-sm text-muted-foreground sm:text-base">
        {t.documentAnalyser.wizard.s1.uploadHint}
      </p>
      {/* The input is a SIBLING of the label (not a child) — nesting it inside
          the label while also using htmlFor causes a double-trigger in some
          browsers (picker opens then immediately closes). */}
      <Input
        id="da-pdf-files"
        ref={inputRef}
        type="file"
        accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/*"
        multiple
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          if (picked.length) onAdd(picked);
          // Allow re-selecting the same file after a removal.
          e.target.value = "";
        }}
        className="sr-only"
      />
      <Label
        htmlFor="da-pdf-files"
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
        className={cn(
          "flex flex-1 cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed p-6 text-center transition-colors sm:p-10",
          dragOver
            ? "border-primary bg-primary/5"
            : "border-border hover:border-primary/60 hover:bg-muted/40",
        )}
      >
        <UploadCloud className="mb-3 h-10 w-10 text-muted-foreground sm:h-12 sm:w-12" />
        <div className="text-base font-medium sm:text-lg">Drop PDFs here, or click to choose</div>
        <div className="mt-1.5 text-xs text-muted-foreground sm:text-sm">PDF, PNG, JPG (multiple files)</div>
      </Label>

      {files.length > 0 && (
        <div className="mt-4 rounded-lg border border-border bg-background p-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="text-sm font-bold uppercase tracking-wider text-muted-foreground">
              {t.documentAnalyser.wizard.s1.queueTitle} · {fmtNum(files.length, lang)}
            </div>
            <Button variant="ghost" size="sm" onClick={onClear}>
              {t.documentAnalyser.upload.clear}
            </Button>
          </div>
          <ul className="space-y-2">
            {files.map((f, i) => (
              <li
                key={`${f.name}-${i}`}
                className="flex items-center justify-between rounded-md border border-border bg-card px-3 py-2 text-sm sm:text-base"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="truncate">{f.name}</span>
                  <span className="shrink-0 font-mono text-xs text-muted-foreground">
                    {(f.size / 1024).toFixed(0)} KB
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onRemove(i)}
                  className="grid h-7 w-7 place-items-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// ── Stepper-state derivation ──────────────────────────────────────────────

function buildStages(args: {
  manifest: ParsedManifest | null;
  files: File[];
  phase: Phase;
  traceStep: number;
  realDocs: ClassifiedDoc[] | null;
  matchResults: ReturnType<typeof matchManifest> | null;
}): Stage[] {
  const { manifest, phase, traceStep, realDocs, matchResults } = args;

  const manifestState: StageState = manifest ? "done" : "idle";

  let classifierState: StageState = "idle";
  let extractorState: StageState = "idle";
  let normalizerState: StageState = "idle";
  if (phase === "processing") {
    classifierState = traceStep <= 2 ? "active" : "done";
    extractorState = traceStep >= 3 ? (traceStep <= 4 ? "active" : "done") : "idle";
    normalizerState = traceStep === 5 ? "active" : traceStep > 5 ? "done" : "idle";
  } else if (phase === "done" && realDocs) {
    classifierState = "done";
    extractorState = "done";
    normalizerState = "done";
  }

  let mapperState: StageState = "idle";
  if (matchResults) mapperState = "done";
  else if (phase === "done" && realDocs && manifest) mapperState = "active";

  return [
    { id: "manifest",   label: "Manifest",   sub: "Excel → rows",     state: manifestState },
    { id: "classifier", label: "Classifier", sub: "Document kind",     state: classifierState },
    { id: "extractor",  label: "Extractor",  sub: "Field values",      state: extractorState },
    { id: "normalizer", label: "Normalizer", sub: "Plates · dates · VINs", state: normalizerState },
    { id: "mapper",     label: "Mapper",     sub: "Excel ↔ PDFs",      state: mapperState },
  ];
}

// ── Done banner ───────────────────────────────────────────────────────────

function DonePanel({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-success/30 bg-success/5 p-5 sm:p-6">
      <CheckCircle2 className="mt-0.5 h-7 w-7 shrink-0 text-success" />
      <div>
        <div className="text-lg font-bold text-success sm:text-xl">{title}</div>
        <div className="mt-1 text-sm text-muted-foreground sm:text-base">{subtitle}</div>
      </div>
    </div>
  );
}

// ── Copy-JSON action bar ──────────────────────────────────────────────────

function ResultActions({
  realDocs,
  effectiveDocs,
  effectiveFields,
}: {
  realDocs: ClassifiedDoc[];
  effectiveDocs: SourceDoc[];
  effectiveFields: ExtractedField[];
}) {
  const [copied, setCopied] = useState(false);

  const copyJson = async () => {
    const json = JSON.stringify({ source: "live", docs: realDocs }, null, 2);
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(json);
      } else {
        const ta = document.createElement("textarea");
        ta.value = json;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch (err) {
      console.error("[copy-json] failed:", err);
    }
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-5">
      <div className="flex items-center gap-3">
        <span className="grid h-12 w-12 place-items-center rounded-lg bg-primary/10 text-primary">
          <Sparkles className="h-6 w-6" />
        </span>
        <div>
          <div className="text-base font-bold sm:text-lg">Extraction results</div>
          <div className="text-sm text-muted-foreground">
            {effectiveDocs.length} document{effectiveDocs.length === 1 ? "" : "s"} ·{" "}
            {effectiveFields.length} fields ·{" "}
            <span className="font-semibold text-success">live OpenAI</span>
          </div>
        </div>
      </div>
      <button
        type="button"
        onClick={copyJson}
        className={cn(
          "inline-flex items-center gap-2 rounded-lg border-2 px-4 py-2.5 text-sm font-bold transition-all",
          copied
            ? "border-success bg-success text-success-foreground"
            : "border-primary bg-primary text-primary-foreground hover:scale-[1.02] hover:shadow-elevated",
        )}
      >
        {copied ? (
          <>
            <Check className="h-4 w-4" />
            Copied!
          </>
        ) : (
          <>
            <Copy className="h-4 w-4" />
            Copy JSON
          </>
        )}
      </button>
    </div>
  );
}

function LiveBanner({ realDocs }: { realDocs: ClassifiedDoc[] }) {
  const model = realDocs[0]?.model ?? "openai";
  const total = realDocs.reduce((s, d) => s + d.elapsedSeconds, 0);
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-success/30 bg-success/5 p-3 text-xs text-success">
      <Sparkles className="h-4 w-4 shrink-0" />
      <span>
        Live AI extraction · model <span className="font-mono">{model}</span> · {realDocs.length}{" "}
        doc{realDocs.length === 1 ? "" : "s"} · {total.toFixed(1)}s total
      </span>
    </div>
  );
}

// ── Classification cards (top of done) ────────────────────────────────────

function ClassificationCards({
  docs,
  reasoningByDocId,
}: {
  docs: SourceDoc[];
  reasoningByDocId: Record<string, { confidence: number; reasoning: string }>;
}) {
  const { t } = useI18n();
  return (
    <div className="rounded-xl border border-border bg-card p-5">
      <div className="mb-4 text-sm font-bold uppercase tracking-wider text-muted-foreground">
        {t.documentAnalyser.wizard.s1.classificationTitle}
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {docs.map((d) => {
          const real = reasoningByDocId[d.id];
          const conf = real?.confidence ?? 0.9;
          return (
            <div
              key={d.id}
              className="flex flex-col gap-2 rounded-lg border border-border bg-background px-4 py-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1.5">
                  <DocumentPill kind={d.kind} issuer={d.issuer} />
                  <div className="truncate font-mono text-xs text-muted-foreground">
                    {d.filename}
                  </div>
                </div>
                <div className="shrink-0 text-end">
                  <ConfidenceBadge confidence={conf} />
                  <div className="mt-1 text-xs text-muted-foreground">
                    {t.documentAnalyser.wizard.s1.classificationConfidence}
                  </div>
                </div>
              </div>
              {real?.reasoning && (
                <div className="text-sm italic text-muted-foreground">“{real.reasoning}”</div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Accuracy targets + issue banner ───────────────────────────────────────

function AccuracyTargets() {
  const { t } = useI18n();
  return (
    <div className="rounded-xl border border-border bg-card p-5 sm:p-6">
      <div className="mb-3 text-sm font-bold uppercase tracking-wider text-muted-foreground sm:text-base">
        {t.documentAnalyser.wizard.s1.targetsTitle}
      </div>
      <ul className="space-y-2.5 text-sm text-muted-foreground sm:text-base">
        <li className="flex items-start gap-2.5">
          <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-success sm:mt-2 sm:h-2.5 sm:w-2.5" />
          {t.documentAnalyser.wizard.s1.targetCritical}
        </li>
        <li className="flex items-start gap-2.5">
          <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-warning sm:mt-2 sm:h-2.5 sm:w-2.5" />
          {t.documentAnalyser.wizard.s1.targetHigh}
        </li>
      </ul>
    </div>
  );
}

function IssuesBanner({
  issues,
}: {
  issues: { field: ExtractedField; level: "warn" | "fail" }[];
}) {
  const { t, lang } = useI18n();
  if (issues.length === 0) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-success/30 bg-success/5 p-5 text-base text-success sm:text-lg">
        <CheckCircle2 className="h-6 w-6 shrink-0" />
        {t.documentAnalyser.wizard.s1.issuesEmpty}
      </div>
    );
  }
  return (
    <div className="rounded-xl border border-warning/40 bg-warning/5 p-5 sm:p-6">
      <div className="mb-3 flex items-center gap-2 text-base font-bold text-warning-foreground sm:text-lg">
        <AlertTriangle className="h-6 w-6" />
        {t.documentAnalyser.wizard.s1.issuesTitle}
      </div>
      <ul className="space-y-2">
        {issues.map(({ field, level }) => (
          <li
            key={field.id}
            className="flex items-center justify-between gap-3 rounded-md border border-border bg-background px-3 py-2 text-sm"
          >
            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate font-semibold">{field.label[lang]}</span>
              <span className="font-mono text-sm text-muted-foreground">
                {field.value || "—"}
              </span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span
                className={cn(
                  "rounded-md px-2 py-0.5 text-xs font-bold uppercase tracking-wider",
                  level === "fail"
                    ? "bg-critical/15 text-critical"
                    : "bg-orange-500/15 text-orange-500",
                )}
              >
                {level === "fail"
                  ? t.documentAnalyser.wizard.s1.issueFail
                  : t.documentAnalyser.wizard.s1.issueWarn}
              </span>
              <ConfidenceBadge confidence={field.confidence} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SectionLabel({ title }: { title: string }) {
  return (
    <div className="flex items-center gap-3 pt-2">
      <div className="h-px flex-1 bg-border" />
      <div className="text-sm font-bold uppercase tracking-wider text-muted-foreground sm:text-base">
        {title}
      </div>
      <div className="h-px flex-1 bg-border" />
    </div>
  );
}

// ── Helpers (synthesise SourceDoc / ExtractedField from real OpenAI output) ──

const VALID_DOC_KINDS = new Set<DocumentKind>([
  "police-report",
  "mulkiya",
  "invoice",
  "policy",
  "claim-form",
]);
const VALID_ISSUERS = new Set<DocumentIssuer>([
  "dubai-police",
  "saeed",
  "rafid",
  "moi",
  "rta",
  "insurer",
  "garage",
  "unknown",
]);

function normalizeKind(k: ApiDocKind): DocumentKind {
  return VALID_DOC_KINDS.has(k as DocumentKind) ? (k as DocumentKind) : "claim-form";
}
function normalizeIssuer(i: ApiDocIssuer): DocumentIssuer {
  return VALID_ISSUERS.has(i as DocumentIssuer) ? (i as DocumentIssuer) : "unknown";
}

function buildSourceDocsFromReal(real: ClassifiedDoc[]): SourceDoc[] {
  return real.map((d, i) => ({
    id: `live-${i + 1}`,
    kind: normalizeKind(d.kind),
    issuer: normalizeIssuer(d.issuer),
    filename: d.filename,
    pageCount: d.pageCount,
    uploadedAt: new Date(),
  }));
}

function buildFieldsFromReal(real: ClassifiedDoc[]): ExtractedField[] {
  const out: ExtractedField[] = [];
  real.forEach((d, di) => {
    const docId = `live-${di + 1}`;
    const kind = normalizeKind(d.kind);
    d.fields.forEach((f, fi) => {
      out.push({
        id: `${docId}-f${fi + 1}`,
        group: kind,
        key: f.key,
        label: f.label,
        value: f.value,
        confidence: f.confidence,
        critical: f.isCritical,
        source: { docId, page: f.page },
      });
    });
  });
  return out;
}

function reasoningByDocId(
  real: ClassifiedDoc[] | null,
): Record<string, { confidence: number; reasoning: string }> {
  if (!real) return {};
  const out: Record<string, { confidence: number; reasoning: string }> = {};
  real.forEach((d, i) => {
    out[`live-${i + 1}`] = {
      confidence: d.classificationConfidence,
      reasoning: d.classificationReasoning,
    };
  });
  return out;
}
