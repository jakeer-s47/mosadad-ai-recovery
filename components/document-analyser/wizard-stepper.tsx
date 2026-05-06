"use client";

import { type LucideIcon, Check } from "lucide-react";
import { cn } from "@/lib/utils";

export interface WizardStep {
  num: number;
  title: string;
  subtitle: string;
  icon: LucideIcon;
}

export function WizardStepper({
  steps,
  current,
  onStepClick,
}: {
  steps: WizardStep[];
  current: number;
  onStepClick?: (num: number) => void;
}) {
  return (
    <nav aria-label="wizard progress" className="rounded-2xl border border-border bg-card p-5">
      <ol className="flex items-stretch gap-0">
        {steps.map((step, idx) => {
          const isActive = step.num === current;
          const isDone = step.num < current;
          const isLast = idx === steps.length - 1;
          const Icon = step.icon;
          const clickable = !!onStepClick && step.num <= current;

          return (
            <li key={step.num} className="flex flex-1 items-start">
              <div className="flex flex-1 flex-col items-center">
                <button
                  type="button"
                  disabled={!clickable}
                  onClick={() => clickable && onStepClick?.(step.num)}
                  className={cn(
                    "group relative grid h-11 w-11 place-items-center rounded-full font-display text-sm font-bold transition-all md:h-12 md:w-12",
                    isActive
                      ? "scale-110 bg-primary text-primary-foreground shadow-glow ring-4 ring-primary/15"
                      : isDone
                        ? "bg-success text-success-foreground hover:scale-105"
                        : "bg-muted text-muted-foreground/70",
                    clickable && !isActive && "cursor-pointer",
                    !clickable && !isActive && "cursor-not-allowed",
                  )}
                  aria-current={isActive ? "step" : undefined}
                >
                  {isDone ? <Check className="h-4 w-4" /> : isActive ? <Icon className="h-4 w-4" /> : step.num}
                </button>

                <div className="mt-3 max-w-[140px] text-center">
                  <div
                    className={cn(
                      "text-[11px] font-bold uppercase tracking-wider",
                      isActive ? "text-primary" : isDone ? "text-success" : "text-muted-foreground",
                    )}
                  >
                    Step {step.num}
                  </div>
                  <div
                    className={cn(
                      "mt-0.5 text-sm font-bold leading-tight",
                      isActive ? "text-foreground" : isDone ? "text-foreground" : "text-muted-foreground",
                    )}
                  >
                    {step.title}
                  </div>
                  <div className="mt-0.5 text-[11px] leading-tight text-muted-foreground">
                    {step.subtitle}
                  </div>
                </div>
              </div>

              {!isLast && (
                <div
                  aria-hidden
                  className={cn(
                    "mt-5 h-1 flex-1 self-start rounded-full transition-colors md:mt-6",
                    isDone ? "bg-success" : "bg-muted",
                  )}
                />
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
