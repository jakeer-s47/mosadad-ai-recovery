"use client";

import { useState } from "react";
import { Pencil, Check, X } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { ExtractedField, SourceDoc } from "@/lib/types";
import { ConfidenceBadge } from "./confidence-badge";
import { SourceLink } from "./source-link";

export function ExtractedFieldRow({
  field,
  docs,
  currentValue,
  edited,
  onSave,
  onOpenSource,
}: {
  field: ExtractedField;
  docs: SourceDoc[];
  currentValue: string;
  edited: boolean;
  onSave: (next: string) => void;
  onOpenSource?: (docId: string, page: number) => void;
}) {
  const { t, lang } = useI18n();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(currentValue);

  const startEdit = () => {
    setDraft(currentValue);
    setEditing(true);
  };

  const commit = () => {
    if (draft.trim() && draft !== currentValue) onSave(draft.trim());
    setEditing(false);
  };

  return (
    <div
      className={cn(
        "grid grid-cols-[minmax(0,200px)_1fr_auto] items-start gap-3 rounded-lg border border-transparent px-3 py-2 transition-colors hover:border-border hover:bg-secondary/30",
        edited && "border-warning/40 bg-warning/5 hover:border-warning/60",
      )}
    >
      <div className="flex items-center gap-2 pt-1">
        <span className="text-xs font-semibold text-muted-foreground">{field.label[lang]}</span>
        {field.critical && (
          <span className="rounded-sm bg-critical/15 px-1 py-0.5 text-xs font-bold uppercase tracking-wider text-critical">
            {t.documentAnalyser.file.criticalBadge}
          </span>
        )}
      </div>

      <div className="min-w-0 space-y-1">
        {editing ? (
          <div className="flex items-center gap-1">
            <input
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") commit();
                if (e.key === "Escape") setEditing(false);
              }}
              className="w-full rounded-md border border-input bg-background px-2 py-1 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
            <button
              type="button"
              onClick={commit}
              className="grid h-7 w-7 place-items-center rounded-md bg-primary text-primary-foreground hover:bg-primary/90"
              title={t.documentAnalyser.file.save}
            >
              <Check className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="grid h-7 w-7 place-items-center rounded-md border border-border hover:bg-secondary"
              title={t.documentAnalyser.file.cancel}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <span className="break-words font-mono text-sm text-foreground">{currentValue}</span>
            {edited && (
              <span className="rounded-sm bg-warning/20 px-1.5 py-0.5 text-xs font-bold uppercase tracking-wider text-warning-foreground">
                {t.documentAnalyser.file.edited}
              </span>
            )}
          </div>
        )}
        <div className="flex items-center gap-2">
          <SourceLink source={field.source} docs={docs} onOpen={onOpenSource} />
        </div>
      </div>

      <div className="flex items-center gap-1.5 pt-1">
        <ConfidenceBadge confidence={field.confidence} />
        {!editing && (
          <button
            type="button"
            onClick={startEdit}
            className="grid h-7 w-7 place-items-center rounded-md border border-transparent text-muted-foreground transition-colors hover:border-border hover:bg-secondary hover:text-foreground"
            title={t.documentAnalyser.file.editValue}
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}
