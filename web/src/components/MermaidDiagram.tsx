"use client";

import { useState } from "react";
import {
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Eye,
  KeyRound,
  PlayCircle,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

interface MermaidDiagramProps {
  chart: string;
}

interface ParsedNode {
  id: string;
  kind: "start" | "step" | "end";
  stepNumber?: string;
  actionType?: string;
  label: string;
  hasEnv: boolean;
}

const MIN_ZOOM = 0.6;
const MAX_ZOOM = 1.6;
const ZOOM_STEP = 0.15;

/**
 * Parse the `flowchart TD` lines emitted by `sop_composer.py` into structured
 * nodes so the visual flowchart stays crisp, compact, and theme-reactive
 * without Mermaid v11's dagre bounding-box inflation bug.
 */
function parseMermaidFlowchart(chart: string): ParsedNode[] {
  const nodes: ParsedNode[] = [];
  const seenIds = new Set<string>();

  for (const rawLine of chart.split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("flowchart") || line.includes("-->")) {
      continue;
    }

    const terminalMatch = line.match(/^([A-Za-z0-9_]+)\(\["(.+?)"\]\)$/);
    if (terminalMatch) {
      const [, id, rawLabel] = terminalMatch;
      if (seenIds.has(id)) continue;
      seenIds.add(id);
      nodes.push({
        id,
        kind: id.toLowerCase() === "start" ? "start" : "end",
        label: rawLabel.trim(),
        hasEnv: false,
      });
      continue;
    }

    const stepMatch = line.match(/^([A-Za-z0-9_]+)\["(.+?)"\]$/);
    if (stepMatch) {
      const [, id, rawLabel] = stepMatch;
      if (seenIds.has(id)) continue;
      seenIds.add(id);

      let working = rawLabel.trim();
      const hasEnv = /\s*(?:\(ENV\)|\[ENV\])\s*$/i.test(working);
      working = working.replace(/\s*(?:\(ENV\)|\[ENV\])\s*$/i, "").trim();

      let stepNumber: string | undefined;
      const numMatch = working.match(/^(\d+)\.\s*(.+)$/);
      if (numMatch) {
        stepNumber = numMatch[1];
        working = numMatch[2].trim();
      }

      let actionType: string | undefined;
      const actionMatch = working.match(/^([A-Z_]+):\s*(.+)$/);
      if (actionMatch) {
        actionType = actionMatch[1];
        working = actionMatch[2].trim();
      }

      nodes.push({
        id,
        kind: "step",
        stepNumber,
        actionType,
        label: working,
        hasEnv,
      });
    }
  }

  return nodes;
}

export function MermaidDiagram({ chart }: MermaidDiagramProps) {
  const [showSource, setShowSource] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [copied, setCopied] = useState(false);

  const nodes = parseMermaidFlowchart(chart);
  const fallbackToSource = nodes.length === 0;

  async function handleCopyMermaid() {
    try {
      await navigator.clipboard.writeText(chart);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable in restricted context
    }
  }

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3.5 py-2.5 dark:border-slate-800">
        <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
          Workflow Flowchart (Mermaid)
        </span>

        <div className="flex flex-wrap items-center gap-1.5">
          {!showSource && !fallbackToSource && (
            <div className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800">
              <button
                type="button"
                onClick={() =>
                  setZoom((z) =>
                    Math.max(MIN_ZOOM, Number((z - ZOOM_STEP).toFixed(2)))
                  )
                }
                disabled={zoom <= MIN_ZOOM}
                aria-label="Zoom out flowchart"
                title="Zoom out"
                className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-slate-600 transition-colors hover:bg-white hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                title="Reset zoom to 100%"
                className="cursor-pointer px-1.5 font-mono text-[11px] font-medium text-slate-700 hover:text-blue-700 dark:text-slate-200 dark:hover:text-blue-400"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() =>
                  setZoom((z) =>
                    Math.min(MAX_ZOOM, Number((z + ZOOM_STEP).toFixed(2)))
                  )
                }
                disabled={zoom >= MAX_ZOOM}
                aria-label="Zoom in flowchart"
                title="Zoom in"
                className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded text-slate-600 transition-colors hover:bg-white hover:text-slate-900 disabled:cursor-not-allowed disabled:opacity-40 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handleCopyMermaid}
            className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy
              </>
            )}
          </button>

          {!fallbackToSource && (
            <button
              type="button"
              onClick={() => setShowSource((prev) => !prev)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {showSource ? (
                <>
                  <Eye className="h-3.5 w-3.5" />
                  View diagram
                </>
              ) : (
                <>
                  <Code2 className="h-3.5 w-3.5" />
                  View source
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {showSource || fallbackToSource ? (
        <div className="p-3.5">
          <pre className="overflow-x-auto rounded-md bg-slate-900 p-3 font-mono text-xs text-slate-100 dark:bg-slate-950">
            <code>{chart}</code>
          </pre>
        </div>
      ) : (
        <div className="max-h-[540px] overflow-auto bg-slate-50/50 p-5 dark:bg-slate-950/50">
          <ol
            aria-label="Workflow steps flowchart"
            className="mx-auto flex w-full max-w-lg flex-col items-center"
            style={{ zoom }}
          >
            {nodes.map((node, index) => (
              <li
                key={node.id}
                className="flex w-full flex-col items-center"
              >
                {index > 0 && (
                  <div
                    aria-hidden="true"
                    className="flex h-6 flex-col items-center justify-center text-slate-400 dark:text-slate-500"
                  >
                    <svg
                      width="14"
                      height="24"
                      viewBox="0 0 14 24"
                      fill="none"
                      className="overflow-visible"
                    >
                      <line
                        x1="7"
                        y1="0"
                        x2="7"
                        y2="19"
                        stroke="currentColor"
                        strokeWidth="1.5"
                      />
                      <path
                        d="M3 15.5L7 20.5L11 15.5"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>
                )}

                {node.kind === "start" && (
                  <div className="inline-flex max-w-full items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-4 py-1.5 text-xs font-semibold text-blue-900 shadow-xs dark:border-blue-800 dark:bg-blue-950/70 dark:text-blue-200">
                    <PlayCircle className="h-3.5 w-3.5 shrink-0 text-blue-700 dark:text-blue-400" />
                    <span className="truncate">{node.label}</span>
                  </div>
                )}

                {node.kind === "step" && (
                  <div className="flex w-full max-w-md items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 shadow-xs dark:border-slate-700 dark:bg-slate-900">
                    {node.stepNumber && (
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-100 font-mono text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        {node.stepNumber}
                      </span>
                    )}

                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                      {node.actionType && (
                        <span className="shrink-0 rounded bg-blue-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wide text-blue-800 ring-1 ring-inset ring-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:ring-blue-800">
                          {node.actionType}
                        </span>
                      )}
                      <span className="min-w-0 flex-1 break-words text-xs font-medium leading-snug text-slate-800 dark:text-slate-100">
                        {node.label}
                      </span>
                    </div>

                    {node.hasEnv && (
                      <span
                        title="Parameterized via environment variable"
                        className="inline-flex shrink-0 items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-900 ring-1 ring-inset ring-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-800"
                      >
                        <KeyRound className="h-2.5 w-2.5" />
                        ENV
                      </span>
                    )}
                  </div>
                )}

                {node.kind === "end" && (
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-4 py-1.5 text-xs font-semibold text-emerald-900 shadow-xs dark:border-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-200">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    <span>{node.label}</span>
                  </div>
                )}
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
