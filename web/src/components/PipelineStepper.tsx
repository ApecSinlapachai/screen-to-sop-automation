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
  elapsedMs,
}: PipelineStepperProps) {
  const activeIdx = currentStage ? STAGE_INDEX[currentStage] : -1;

  return (
    <section
      aria-label="Live pipeline progress"
      className="rounded-lg border border-slate-200 bg-white p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-sm font-semibold text-slate-900">
            Pipeline status
          </span>
          {currentStage === "complete" && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800 ring-1 ring-inset ring-emerald-200">
              <ShieldCheck className="h-3.5 w-3.5" />
              Verified
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          {modelUsed && (
            <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-700">
              {modelUsed}
            </span>
          )}
          {redactionCount !== null && (
            <span className="rounded-md bg-blue-50 px-2 py-0.5 font-mono text-[11px] text-blue-800">
              {redactionCount} secret{redactionCount === 1 ? "" : "s"} redacted
            </span>
          )}
          {elapsedMs !== null && (
            <span className="font-mono text-[11px] text-slate-500">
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
              className={`flex items-center gap-2 rounded-md border px-2.5 py-2 text-xs font-medium transition-colors ${
                isDone
                  ? "border-emerald-200 bg-emerald-50/70 text-emerald-900"
                  : isCurrent
                    ? "border-blue-300 bg-blue-50 text-blue-900"
                    : "border-slate-200 bg-slate-50/60 text-slate-500"
              }`}
            >
              {isDone ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              ) : isCurrent ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-blue-700" />
              ) : (
                <Circle className="h-4 w-4 shrink-0 text-slate-300" />
              )}
              <span className="truncate">{stage.label}</span>
            </li>
          );
        })}
      </ol>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <p className="text-slate-600">
          {statusMessage ||
            "Select a synthetic sample or extract keyframes from a short recording to start."}
        </p>
        {usedFallback && (
          <span
            title={fallbackReason ?? undefined}
            className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-inset ring-amber-200"
          >
            Deterministic fallback active
          </span>
        )}
      </div>
    </section>
  );
}
