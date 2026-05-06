"use client";

import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { DamageImage, PanelMatch } from "@/lib/types";

const PANEL_COLORS: Record<PanelMatch, string> = {
  match: "border-success bg-success/10",
  unverified: "border-warning bg-warning/15",
  mismatch: "border-critical bg-critical/15",
};

export function DamageOverlay({ image }: { image: DamageImage }) {
  const { t, lang } = useI18n();
  return (
    <figure className="space-y-2">
      <div className="relative overflow-hidden rounded-lg border border-border bg-secondary">
        <div className="aspect-video w-full">
          <PlaceholderVehicle />
        </div>
        {image.panels.map((p) => (
          <div
            key={p.id}
            className={cn(
              "absolute rounded-md border-2 backdrop-blur-[1px]",
              PANEL_COLORS[p.match],
            )}
            style={{
              left: `${p.bbox.x}%`,
              top: `${p.bbox.y}%`,
              width: `${p.bbox.w}%`,
              height: `${p.bbox.h}%`,
            }}
            title={p.label[lang]}
          >
            <span className="absolute -top-5 start-0 whitespace-nowrap rounded bg-background/90 px-1 py-0.5 text-[10px] font-bold text-foreground">
              {p.label[lang]}
            </span>
          </div>
        ))}
      </div>
      <figcaption className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>{image.caption[lang]}</span>
        <span className="font-mono">
          {t.documentAnalyser.damage.imageQuality}: {Math.round(image.imageQuality * 100)}% ·{" "}
          {t.documentAnalyser.damage.angleScore}: {Math.round(image.angleScore * 100)}%
        </span>
      </figcaption>
    </figure>
  );
}

function PlaceholderVehicle() {
  return (
    <svg
      viewBox="0 0 800 450"
      xmlns="http://www.w3.org/2000/svg"
      className="h-full w-full"
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="hsl(220, 14%, 96%)" />
          <stop offset="100%" stopColor="hsl(220, 14%, 88%)" />
        </linearGradient>
        <linearGradient id="body" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="hsl(220, 10%, 38%)" />
          <stop offset="100%" stopColor="hsl(220, 10%, 22%)" />
        </linearGradient>
      </defs>
      <rect width="800" height="450" fill="url(#bg)" />
      <ellipse cx="400" cy="380" rx="320" ry="18" fill="hsl(220, 8%, 70%)" opacity="0.4" />
      <path
        d="M 100 320 L 160 240 Q 200 200 280 195 L 540 195 Q 620 200 660 250 L 720 320 Q 720 360 680 360 L 140 360 Q 100 360 100 320 Z"
        fill="url(#body)"
      />
      <path
        d="M 215 245 Q 240 215 290 210 L 510 210 Q 570 215 600 250 L 600 285 L 215 285 Z"
        fill="hsl(210, 30%, 18%)"
        opacity="0.85"
      />
      <line x1="410" y1="215" x2="410" y2="285" stroke="hsl(220, 10%, 22%)" strokeWidth="3" />
      <circle cx="220" cy="360" r="42" fill="hsl(220, 10%, 14%)" />
      <circle cx="220" cy="360" r="20" fill="hsl(220, 10%, 30%)" />
      <circle cx="600" cy="360" r="42" fill="hsl(220, 10%, 14%)" />
      <circle cx="600" cy="360" r="20" fill="hsl(220, 10%, 30%)" />
      <ellipse cx="115" cy="290" rx="22" ry="14" fill="hsl(50, 90%, 80%)" opacity="0.85" />
    </svg>
  );
}
