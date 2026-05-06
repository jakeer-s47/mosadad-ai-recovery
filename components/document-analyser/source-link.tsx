"use client";

import { ExternalLink } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import type { FieldSource, SourceDoc } from "@/lib/types";

export function SourceLink({
  source,
  docs,
  onOpen,
}: {
  source: FieldSource;
  docs: SourceDoc[];
  onOpen?: (docId: string, page: number) => void;
}) {
  const { t } = useI18n();
  const doc = docs.find((d) => d.id === source.docId);
  const filename = doc?.filename ?? source.docId;

  return (
    <button
      type="button"
      onClick={() => onOpen?.(source.docId, source.page)}
      className="group inline-flex items-center gap-1.5 rounded-md border border-transparent px-1.5 py-0.5 text-[10px] font-mono text-muted-foreground transition-colors hover:border-border hover:bg-secondary/40 hover:text-foreground"
      title={`${filename} — ${t.documentAnalyser.file.sourcePage} ${source.page}`}
    >
      <ExternalLink className="h-3 w-3 opacity-60 group-hover:opacity-100" />
      <span className="max-w-[180px] truncate">{filename}</span>
      <span className="text-muted-foreground">·</span>
      <span>
        {t.documentAnalyser.file.sourcePage} {source.page}
      </span>
    </button>
  );
}
