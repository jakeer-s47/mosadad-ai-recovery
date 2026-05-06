"use client";

import { useRef, useState } from "react";
import { FileSpreadsheet, UploadCloud, X, Check, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { useI18n, fmtNum } from "@/lib/i18n";
import { parseManifest, type ParsedManifest } from "@/lib/excel";

export function ExcelUpload({
  manifest,
  filename,
  onParsed,
  onClear,
}: {
  manifest: ParsedManifest | null;
  filename: string | null;
  onParsed: (m: ParsedManifest, file: File) => void;
  onClear: () => void;
}) {
  const { t, lang } = useI18n();
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = async (file: File) => {
    setBusy(true);
    setError(null);
    try {
      const m = await parseManifest(file);
      onParsed(m, file);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const onDrop = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setDragOver(false);
    const f = Array.from(e.dataTransfer.files ?? [])[0];
    if (f) void handleFile(f);
  };

  // Empty state — drop zone
  if (!manifest) {
    return (
      <div className="flex h-full flex-col rounded-xl border border-border bg-card p-5 sm:p-6">
        <div className="mb-2 flex items-center gap-2.5">
          <FileSpreadsheet className="h-6 w-6 shrink-0 text-success" />
          <div className="font-display text-lg font-bold sm:text-xl">
            {t.documentAnalyser.wizard.s1.excel.uploadTitle}
          </div>
        </div>
        <p className="mb-4 text-sm text-muted-foreground sm:text-base">
          {t.documentAnalyser.wizard.s1.excel.uploadHint}
        </p>
        {/* Sibling input pattern — see PdfUpload for rationale. */}
        <Input
          id="da-excel-file"
          ref={inputRef}
          type="file"
          accept=".xlsx,.xls,.xlsm,.csv"
          onChange={(e) => {
            const f = Array.from(e.target.files ?? [])[0];
            if (f) void handleFile(f);
            e.target.value = "";
          }}
          className="sr-only"
        />
        <Label
          htmlFor="da-excel-file"
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={onDrop}
          className={cn(
            "flex flex-1 cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed p-6 text-center transition-colors sm:p-10",
            dragOver
              ? "border-success bg-success/5"
              : "border-border hover:border-success/60 hover:bg-muted/40",
          )}
        >
          <UploadCloud className="mb-3 h-10 w-10 text-muted-foreground sm:h-12 sm:w-12" />
          <div className="text-base font-medium sm:text-lg">
            {t.documentAnalyser.wizard.s1.excel.dropHint}
          </div>
          <div className="mt-1.5 text-xs text-muted-foreground sm:text-sm">
            {t.documentAnalyser.wizard.s1.excel.formats}
          </div>
        </Label>
        {busy && (
          <div className="mt-3 text-xs text-muted-foreground">
            {t.documentAnalyser.wizard.s1.excel.parsing}
          </div>
        )}
        {error && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-critical/30 bg-critical/5 p-3 text-xs text-critical">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>
    );
  }

  // Loaded state — preview table of parsed claim rows
  return (
    <div className="flex h-full flex-col rounded-xl border border-success/30 bg-success/5 p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <Check className="h-6 w-6 shrink-0 text-success" />
          <div className="text-base font-bold sm:text-lg">
            {t.documentAnalyser.wizard.s1.excel.loadedTitle}
          </div>
          <span className="truncate font-mono text-xs text-muted-foreground sm:text-sm">{filename}</span>
        </div>
        <Button variant="ghost" size="sm" onClick={onClear}>
          <X className="me-1 h-4 w-4" />
          {t.documentAnalyser.wizard.s1.excel.replace}
        </Button>
      </div>

      {(manifest.customerName || manifest.portfolioCount > 0) && (
        <div className="mb-3 rounded-lg border border-info/30 bg-info/5 px-3 py-2 text-sm">
          <span className="text-[10px] font-bold uppercase tracking-wider text-info">Customer</span>
          <div className="mt-0.5 font-semibold">
            {manifest.customerName ?? manifest.rows.find((r) => r.beneficiaryName)?.beneficiaryName ?? "(unnamed)"}
            <span className="ms-2 font-normal text-muted-foreground">
              · {manifest.portfolioCount} claim{manifest.portfolioCount === 1 ? "" : "s"} on file
            </span>
          </div>
        </div>
      )}

      <div className="mb-4 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4 sm:gap-3">
        <Stat label={t.documentAnalyser.wizard.s1.excel.totalRows} value={fmtNum(manifest.totalRows, lang)} />
        <Stat label={t.documentAnalyser.wizard.s1.excel.fastTrackRows} value={fmtNum(manifest.fastTrackCount, lang)} />
        <Stat label={t.documentAnalyser.wizard.s1.excel.standardRows} value={fmtNum(manifest.standardCount, lang)} />
        <Stat label="Portfolio" value={fmtNum(manifest.portfolioCount, lang)} />
      </div>

      {manifest.warnings.length > 0 && (
        <div className="mb-3 space-y-1.5">
          {manifest.warnings.map((w, i) => (
            <div key={i} className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/5 p-2.5 text-xs text-warning-foreground">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border bg-background px-3 py-2.5 sm:px-4">
      <div className="text-[11px] uppercase tracking-wider text-muted-foreground sm:text-xs">{label}</div>
      <div className="mt-0.5 font-mono text-lg font-bold tabular-nums sm:text-xl">{value}</div>
    </div>
  );
}
