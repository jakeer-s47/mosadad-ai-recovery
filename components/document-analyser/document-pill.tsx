"use client";

import { FileText, IdCard, Receipt, ShieldCheck, ClipboardList } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { DocumentKind, DocumentIssuer } from "@/lib/types";

const ICONS: Record<DocumentKind, typeof FileText> = {
  "police-report": FileText,
  mulkiya: IdCard,
  invoice: Receipt,
  policy: ShieldCheck,
  "claim-form": ClipboardList,
};

const STYLES: Record<DocumentKind, string> = {
  "police-report": "bg-info/10 text-info border-info/30",
  mulkiya: "bg-success/10 text-success border-success/30",
  invoice: "bg-warning/15 text-warning-foreground border-warning/40",
  policy: "bg-primary/10 text-primary border-primary/30",
  "claim-form": "bg-secondary text-foreground border-border",
};

const KIND_KEY: Record<
  DocumentKind,
  "policeReport" | "mulkiya" | "invoice" | "policy" | "claimForm"
> = {
  "police-report": "policeReport",
  mulkiya: "mulkiya",
  invoice: "invoice",
  policy: "policy",
  "claim-form": "claimForm",
};

const ISSUER_KEY: Record<
  DocumentIssuer,
  "dubaiPolice" | "saeed" | "rafid" | "moi" | "rta" | "insurer" | "garage" | "unknown"
> = {
  "dubai-police": "dubaiPolice",
  saeed: "saeed",
  rafid: "rafid",
  moi: "moi",
  rta: "rta",
  insurer: "insurer",
  garage: "garage",
  unknown: "unknown",
};

export function DocumentPill({
  kind,
  issuer,
  className,
}: {
  kind: DocumentKind;
  issuer?: DocumentIssuer;
  className?: string;
}) {
  const { t } = useI18n();
  const Icon = ICONS[kind];
  const label = t.documentAnalyser.file.documents[KIND_KEY[kind]];
  const issuerLabel = issuer ? t.documentAnalyser.file.issuers[ISSUER_KEY[issuer]] : null;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-sm font-semibold",
        STYLES[kind],
        className,
      )}
    >
      <Icon className="h-3 w-3" />
      {label}
      {issuerLabel && (
        <>
          <span className="opacity-50">·</span>
          <span className="font-normal">{issuerLabel}</span>
        </>
      )}
    </span>
  );
}
