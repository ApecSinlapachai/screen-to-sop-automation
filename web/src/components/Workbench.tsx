"use client";

import { useEffect, useRef, useState } from "react";
import { Activity, AlertCircle, Cpu, Layers, ShieldCheck } from "lucide-react";
import { fetchHealth, fetchSamples, streamAnalyzeWorkflow } from "@/lib/api";
import type {
  AnalyzeWorkflowRequest,
  AnalyzeWorkflowResponse,
  AutomationMode,
  ExtractedKeyframe,
  HealthResponse,
  PipelineStage,
  SampleWorkflowSummary,
} from "@/lib/types";
import { CapturePanel } from "./CapturePanel";
import { OutputInspector } from "./OutputInspector";
import { PipelineStepper } from "./PipelineStepper";
import { ThemeToggle } from "./ThemeToggle";

type ModePreference = "auto" | AutomationMode;

export function Workbench() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthLoading, setHealthLoading] = useState(true);
  const [healthError, setHealthError] = useState<string | null>(null);

  const [samples, setSamples] = useState<SampleWorkflowSummary[]>([]);
  const [samplesLoading, setSamplesLoading] = useState(true);
  const [samplesError, setSamplesError] = useState<string | null>(null);

  const [modePreference, setModePreference] = useState<ModePreference>("auto");
  const [activeSampleId, setActiveSampleId] = useState<string | null>(null);

  // Live SSE run state
  const [isRunning, setIsRunning] = useState(false);
  const [currentStage, setCurrentStage] = useState<PipelineStage | null>(null);
  const [statusMessage, setStatusMessage] = useState("");
  const [modelUsed, setModelUsed] = useState<string | null>(null);
  const [usedFallback, setUsedFallback] = useState(false);
  const [fallbackReason, setFallbackReason] = useState<string | null>(null);
  const [redactionCount, setRedactionCount] = useState<number | null>(null);
  const [elapsedMs, setElapsedMs] = useState<number | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalyzeWorkflowResponse | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const outputRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;

    async function bootstrap() {
      try {
        const healthData = await fetchHealth();
        if (active) {
          setHealth(healthData);
          setHealthError(null);
        }
      } catch (err) {
        if (active) {
          setHealthError(
            err instanceof Error ? err.message : "Backend API unavailable."
          );
        }
      } finally {
        if (active) {
          setHealthLoading(false);
        }
      }

      try {
        const sampleList = await fetchSamples();
        if (active) {
          setSamples(sampleList);
          setSamplesError(null);
        }
      } catch (err) {
        if (active) {
          setSamplesError(
            err instanceof Error
              ? err.message
              : "Could not load sample workflows."
          );
        }
      } finally {
        if (active) {
          setSamplesLoading(false);
        }
      }
    }

    void bootstrap();
    return () => {
      active = false;
      abortControllerRef.current?.abort();
    };
  }, []);

  function scrollToOutputOnMobile() {
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      outputRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  async function executeStream(request: AnalyzeWorkflowRequest) {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const startedAt = performance.now();
    setIsRunning(true);
    setRunError(null);
    setCurrentStage("extracting");
    setStatusMessage("Connecting to FastAPI SSE pipeline...");
    setModelUsed(null);
    setUsedFallback(false);
    setFallbackReason(null);
    setRedactionCount(null);
    setElapsedMs(null);

    try {
      const completed = await streamAnalyzeWorkflow(
        request,
        {
          onProgress: (event) => {
            setCurrentStage(event.stage);
            setStatusMessage(event.message);

            if (typeof event.payload.model_used === "string") {
              setModelUsed(event.payload.model_used);
            }
            if (typeof event.payload.used_fallback === "boolean") {
              setUsedFallback(event.payload.used_fallback);
            }
            if (typeof event.payload.redaction_count === "number") {
              setRedactionCount(event.payload.redaction_count);
            }
          },
          onComplete: (finalPayload) => {
            setResult(finalPayload);
            setModelUsed(finalPayload.model_used);
            setUsedFallback(finalPayload.used_fallback);
            setFallbackReason(finalPayload.fallback_reason);
            setRedactionCount(finalPayload.sanitization.findings.length);
            setCurrentStage("complete");
            setStatusMessage("SOP and verified automation script ready.");
            setElapsedMs(Math.round(performance.now() - startedAt));
          },
        },
        controller.signal
      );

      setResult(completed);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      setRunError(
        err instanceof Error
          ? err.message
          : "Pipeline run failed unexpectedly."
      );
      setStatusMessage("Pipeline interrupted.");
    } finally {
      setIsRunning(false);
    }
  }

  function handleRunSample(sampleId: string) {
    setActiveSampleId(sampleId);
    scrollToOutputOnMobile();
    void executeStream({
      sample_id: sampleId,
      target_mode: modePreference === "auto" ? null : modePreference,
    });
  }

  function handleRunKeyframes(keyframes: ExtractedKeyframe[]) {
    setActiveSampleId(null);
    scrollToOutputOnMobile();
    void executeStream({
      keyframes: keyframes.map(({ timestamp_sec, mime_type, data_base64 }) => ({
        timestamp_sec,
        mime_type,
        data_base64,
      })),
      target_mode: modePreference === "auto" ? null : modePreference,
    });
  }

  return (
    <div className="min-h-screen overflow-x-clip bg-[var(--surface-canvas)] text-[var(--ink-primary)] transition-colors duration-200">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 sm:px-6 sm:py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-blue-700 text-white dark:bg-blue-600">
              <Layers className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-sm font-bold tracking-tight text-slate-900 sm:text-base dark:text-slate-100">
                Screen-to-SOP Workbench
              </h1>
              <p className="hidden text-[11px] text-slate-500 sm:block dark:text-slate-400">
                Client-side keyframes &bull; PDPA sanitizer &bull; Verified
                Playwright / n8n output
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
            <div className="flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 p-0.5 text-xs dark:border-slate-700 dark:bg-slate-800/80">
              <span className="hidden px-2 text-[11px] font-medium text-slate-500 sm:inline dark:text-slate-400">
                Output
              </span>
              {(
                [
                  { id: "auto", label: "Auto" },
                  { id: "playwright_python", label: "Playwright" },
                  { id: "n8n_json", label: "n8n JSON" },
                ] as const
              ).map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setModePreference(option.id)}
                  className={`cursor-pointer rounded px-2 py-1 text-xs font-medium transition-colors duration-150 ${
                    modePreference === option.id
                      ? "bg-white text-slate-900 shadow-xs ring-1 ring-slate-200 dark:bg-slate-700 dark:text-white dark:ring-slate-600"
                      : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800">
              <Activity
                className={`h-3.5 w-3.5 ${
                  healthLoading
                    ? "animate-pulse text-amber-500"
                    : health
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                }`}
              />
              <span className="font-mono text-[11px] text-slate-700 dark:text-slate-200">
                {healthLoading
                  ? "Connecting..."
                  : health
                    ? `API ${health.auth_mode}`
                    : "API offline"}
              </span>
            </div>

            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6">
        {!healthLoading && healthError && (
          <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 dark:border-amber-800/80 dark:bg-amber-950/40 dark:text-amber-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" />
            <div>
              <p className="font-semibold">FastAPI backend is not reachable</p>
              <p className="mt-0.5 text-amber-900 dark:text-amber-300">
                {healthError}
              </p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[380px_minmax(0,1fr)]">
          <CapturePanel
            samples={samples}
            samplesLoading={samplesLoading}
            samplesError={samplesError}
            activeSampleId={activeSampleId}
            isRunning={isRunning}
            onRunSample={handleRunSample}
            onRunKeyframes={handleRunKeyframes}
          />

          <div ref={outputRef} className="flex min-w-0 flex-col gap-4 scroll-mt-20">
            <PipelineStepper
              currentStage={currentStage}
              statusMessage={statusMessage}
              isRunning={isRunning}
              modelUsed={modelUsed}
              usedFallback={usedFallback}
              fallbackReason={fallbackReason}
              redactionCount={redactionCount}
              envVarCount={result?.sanitization.env_vars.length ?? null}
              elapsedMs={elapsedMs}
            />

            {runError && (
              <div className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-700 dark:text-rose-400" />
                <div>
                  <p className="font-semibold">Analysis failed</p>
                  <p className="mt-0.5">{runError}</p>
                </div>
              </div>
            )}

            {result ? (
              <OutputInspector result={result} />
            ) : (
              <section className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center shadow-xs dark:border-slate-700 dark:bg-slate-900">
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-blue-50 text-blue-700 dark:bg-blue-950/70 dark:text-blue-400">
                  <Cpu className="h-5 w-5" />
                </div>
                <h2 className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Run a workflow to generate an SOP and verified script
                </h2>
                <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Click any synthetic sample on the left for an instant 15-second
                  walkthrough, or record/upload a short screen clip to extract
                  sparse keyframes locally in your browser.
                </p>

                <div className="mx-auto mt-5 grid max-w-lg grid-cols-1 gap-2.5 text-left sm:grid-cols-3">
                  <div className="rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Sparse keyframes
                    </div>
                    <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
                      6–14 Canvas frames (&le; 300 KB each) keep RAM tiny.
                    </p>
                  </div>
                  <div className="rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                    <div className="flex items-center gap-1 text-xs font-semibold text-slate-900 dark:text-slate-100">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      Zero secret leaks
                    </div>
                    <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
                      Emails, Thai IDs, phones &amp; tokens map to{" "}
                      <code className="font-mono">.env</code>.
                    </p>
                  </div>
                  <div className="rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Verified output
                    </div>
                    <p className="mt-1 text-[11px] text-slate-600 dark:text-slate-400">
                      AST &amp; schema checks gate every generated script.
                    </p>
                  </div>
                </div>
              </section>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
