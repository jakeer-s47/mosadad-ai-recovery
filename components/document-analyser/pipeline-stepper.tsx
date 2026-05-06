"use client";

import {
  type LucideIcon,
  Check,
  Loader2,
  FileSpreadsheet,
  Tags,
  ScanLine,
  Wand2,
  GitMerge,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type StageState = "idle" | "active" | "done";
export type StageId = "manifest" | "classifier" | "extractor" | "normalizer" | "mapper";

export interface Stage {
  id: StageId;
  label: string;
  sub: string;
  state: StageState;
}

const ICONS: Record<StageId, LucideIcon> = {
  manifest: FileSpreadsheet,
  classifier: Tags,
  extractor: ScanLine,
  normalizer: Wand2,
  mapper: GitMerge,
};

// Fits any viewport (no horizontal scroll). 5-col grid distributes evenly;
// labels truncate, the secondary sub-label only appears at sm+.
export function PipelineStepper({ stages }: { stages: Stage[] }) {
  return (
    <ol className="grid grid-cols-5 gap-1 rounded-xl border border-border bg-card px-2 py-4 sm:gap-2 sm:px-4 sm:py-5">
      {stages.map((stage, idx) => {
        const Icon = ICONS[stage.id];
        const done = stage.state === "done";
        const active = stage.state === "active";
        return (
          <li key={stage.id} className="flex min-w-0 flex-col items-center gap-2 text-center">
            <span
              className={cn(
                "grid h-9 w-9 shrink-0 place-items-center rounded-full transition-all sm:h-11 sm:w-11",
                done
                  ? "bg-success text-success-foreground shadow-sm"
                  : active
                    ? "bg-primary text-primary-foreground shadow-glow ring-2 ring-primary/20 sm:ring-4"
                    : "bg-muted text-muted-foreground/70",
              )}
              aria-current={active ? "step" : undefined}
            >
              {done ? (
                <Check className="h-4 w-4 sm:h-5 sm:w-5" />
              ) : active ? (
                <Loader2 className="h-4 w-4 animate-spin sm:h-5 sm:w-5" />
              ) : (
                <Icon className="h-4 w-4 sm:h-5 sm:w-5" />
              )}
            </span>
            <div className="w-full min-w-0">
              <div
                className={cn(
                  "truncate text-sm font-bold uppercase tracking-wider sm:text-sm",
                  done ? "text-success" : active ? "text-primary" : "text-muted-foreground",
                )}
                title={`${idx + 1}. ${stage.label}`}
              >
                {stage.label}
              </div>
              <div
                className="mt-0.5 hidden truncate text-xs text-muted-foreground sm:block"
                title={stage.sub}
              >
                {stage.sub}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
