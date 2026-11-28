"use client";

import { CheckCircle2, Circle, Loader2, ShieldCheck } from "lucide-react";
import type { PipelineStage } from "@/lib/types";

interface StageDefinition {
  id: Exclude<PipelineStage, "complete">;
  label: string;
}

const STAGES: StageDefinition[] = [
  { id: "extracting", label: "Extract steps" },
  { id: "sanitizing", label: "Sanitize PII" },
  { id: "composing_sop", label: "Compose SOP" },
  { id: "synthesizing_script", label: "Verify script" },
];

const STAGE_INDEX: Record<PipelineStage, number> = {
  extracting: 0,
  sanitizing: 1,
  composing_sop: 2,
  synthesizing_script: 3,
  complete: 4,
};

interface PipelineStepperProps {
  currentStage: PipelineStage | null;
  statusMessage: string;
  isRunning: boolean;
  modelUsed: string | null;
  usedFallback: boolean;
  fallbackReason: string | null;
  redactionCount: number | null;
  envVarCount?: number | null;
  elapsedMs: number | null;
}

export function PipelineStepper({
  currentStage,
  statusMessage,
  isRunning,
  modelUsed,
  usedFallback,
  fallbackReason,
  redactionCount,
  envVarCount,
  elapsedMs,
}: PipelineStepperProps) {
  const activeIdx = currentStage ? STAGE_INDEX[currentStage] : -1;

  return (
    <section
      aria-label="Live pipeline progress"
      className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Pipeline status
          </span>
          {currentStage === "complete" && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800 ring-1 ring-inset ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800">
              <ShieldCheck className="h-3.5 w-3.5" />
              Verified
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
          {modelUsed && (
            <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700 dark:bg-slate-800 dark:text-slate-200">
              {modelUsed}
            </span>
          )}
          {redactionCount !== null && redactionCount > 0 && (
            <span className="rounded-md bg-blue-50 px-2 py-0.5 font-mono text-[11px] text-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
              {redactionCount} secret{redactionCount === 1 ? "" : "s"} redacted
            </span>
          )}
          {envVarCount !== null &&
            envVarCount !== undefined &&
            envVarCount > 0 && (
              <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-[11px] text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300">
                {envVarCount} .env var{envVarCount === 1 ? "" : "s"}
              </span>
            )}
          {redactionCount === 0 &&
            (envVarCount === null || envVarCount === undefined || envVarCount === 0) && (
              <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                0 secrets
              </span>
            )}
          {elapsedMs !== null && (
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              {(elapsedMs / 1000).toFixed(2)}s
            </span>
          )}
        </div>
      </div>

      <ol className="mt-3.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {STAGES.map((stage, idx) => {
          const isDone = activeIdx > idx;
          const isCurrent = activeIdx === idx && isRunning;

          return (
            <li
              key={stage.id}
              className={`flex items-center gap-2 rounded-md border px-2.5 py-2 text-xs font-medium transition-colors duration-150 ${
                isDone
                  ? "border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200"
                  : isCurrent
                    ? "border-blue-300 bg-blue-50 text-blue-900 dark:border-blue-700 dark:bg-blue-950/50 dark:text-blue-200"
                    : "border-slate-200 bg-slate-50/60 text-slate-500 dark:border-slate-800 dark:bg-slate-950/50 dark:text-slate-400"
              }`}
            >
              {isDone ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : isCurrent ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-blue-700 dark:text-blue-400" />
              ) : (
                <Circle className="h-4 w-4 shrink-0 text-slate-300 dark:text-slate-600" />
              )}
              <span className="truncate">{stage.label}</span>
            </li>
          );
        })}
      </ol>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <p className="text-slate-600 dark:text-slate-400">
          {statusMessage ||
            "Select a synthetic sample or record/upload a short clip to start."}
        </p>
        {usedFallback && (
          <span
            title={fallbackReason ?? undefined}
            className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-inset ring-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:ring-amber-800"
          >
            Deterministic fallback active
          </span>
        )}
      </div>
    </section>
  );
}
