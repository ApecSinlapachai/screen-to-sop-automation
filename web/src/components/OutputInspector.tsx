"use client";

import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileCode2,
  FileText,
  KeyRound,
  ListOrdered,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import type { AnalyzeWorkflowResponse } from "@/lib/types";
import { MermaidDiagram } from "./MermaidDiagram";

type OutputTab = "sop" | "script" | "env" | "steps";

interface OutputInspectorProps {
  result: AnalyzeWorkflowResponse;
}

function downloadTextFile(filename: string, content: string, mime = "text/plain") {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

/**
 * Strip the duplicate Mermaid section from the Markdown preview because the
 * interactive MermaidDiagram viewer is rendered right above the document.
 * The raw `sop.markdown` sent to Copy/Download remains untouched.
 */
function stripMermaidFences(markdown: string): string {
  return markdown
    .replace(/(?:^|\n)##\s+Workflow Flowchart\s*\n+```mermaid[\s\S]*?```\s*/gi, "\n")
    .replace(/```mermaid[\s\S]*?```\s*/gi, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function OutputInspector({ result }: OutputInspectorProps) {
  const [activeTab, setActiveTab] = useState<OutputTab>("sop");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const { workflow, sanitization, sop, script } = result;
  const { verification } = script;
  const previewMarkdown = stripMermaidFences(sop.markdown);

  async function handleCopy(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((current) => (current === key ? null : current));
      }, 1800);
    } catch {
      // Clipboard API unavailable in restricted context
    }
  }

  const tabs: Array<{
    id: OutputTab;
    label: string;
    icon: typeof FileText;
    badge?: string;
  }> = [
    {
      id: "sop",
      label: "SOP Document",
      icon: FileText,
    },
    {
      id: "script",
      label:
        script.automation_mode === "playwright_python"
          ? "Playwright Script"
          : "n8n Workflow JSON",
      icon: FileCode2,
      badge: verification.overall_passed ? "PASS" : "FAIL",
    },
    {
      id: "env",
      label: "Secrets & .env",
      icon: KeyRound,
      badge: String(sanitization.env_vars.length),
    },
    {
      id: "steps",
      label: "Steps",
      icon: ListOrdered,
      badge: String(workflow.steps.length),
    },
  ];

  const scriptLines = script.script_content.split("\n");

  return (
    <section className="min-w-0 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
      <div className="border-b border-slate-200 px-4 pt-4 dark:border-slate-800">
        <div className="flex flex-wrap items-start justify-between gap-2 pb-3">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {workflow.workflow_title}
            </h2>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {workflow.goal_summary}
            </p>
          </div>
          {workflow.target_app_or_url && (
            <span className="max-w-full truncate rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {workflow.target_app_or_url}
            </span>
          )}
        </div>

        <div
          role="tablist"
          aria-label="Generated artifacts"
          className="-mb-px flex flex-wrap gap-1"
        >
          {tabs.map(({ id, label, icon: Icon, badge }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setActiveTab(id)}
                className={`inline-flex cursor-pointer items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  active
                    ? "border-blue-700 text-blue-800 dark:border-blue-400 dark:text-blue-400"
                    : "border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:text-slate-400 dark:hover:border-slate-600 dark:hover:text-slate-100"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
                {badge && (
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                      badge === "PASS"
                        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                        : badge === "FAIL"
                          ? "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
                          : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="min-w-0 p-4">
        {activeTab === "sop" && (
          <div className="min-w-0 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {sop.step_count} documented steps &bull; Markdown + Mermaid
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopy("sop", sop.markdown)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  {copiedKey === "sop" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy Markdown
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile("workflow_sop.md", sop.markdown, "text/markdown")
                  }
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download .md
                </button>
              </div>
            </div>

            <MermaidDiagram chart={sop.mermaid_flowchart} />

            <article className="sop-markdown min-w-0 rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900/60">
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                  table: ({ children, ...props }) => (
                    <div className="my-4 w-full overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-700/80">
                      <table
                        {...props}
                        className="!my-0 w-full min-w-[640px] border-collapse"
                      >
                        {children}
                      </table>
                    </div>
                  ),
                }}
              >
                {previewMarkdown}
              </ReactMarkdown>
            </article>
          </div>
        )}

        {activeTab === "script" && (
          <div className="min-w-0 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold ${
                    verification.overall_passed
                      ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-300"
                      : "bg-rose-100 text-rose-900 dark:bg-rose-950 dark:text-rose-300"
                  }`}
                >
                  {verification.overall_passed ? (
                    <ShieldCheck className="h-4 w-4" />
                  ) : (
                    <ShieldAlert className="h-4 w-4" />
                  )}
                  {verification.overall_passed
                    ? "Verification passed"
                    : "Verification failed"}
                </span>

                <BadgePill
                  ok={verification.syntax_valid}
                  label={
                    verification.syntax_valid ? "Syntax valid" : "Syntax error"
                  }
                />
                <BadgePill
                  ok={verification.schema_valid}
                  label={
                    verification.schema_valid ? "Schema valid" : "Schema invalid"
                  }
                />
                <BadgePill
                  ok={verification.hardcoded_secret_count === 0}
                  label={`${verification.hardcoded_secret_count} hardcoded secrets`}
                />
                <BadgePill
                  ok={verification.forbidden_ops_detected.length === 0}
                  label={`${verification.forbidden_ops_detected.length} forbidden ops`}
                />
                {script.repair_attempts > 0 && (
                  <span className="rounded-md bg-blue-50 px-2 py-1 font-mono text-[11px] text-blue-800 ring-1 ring-inset ring-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:ring-blue-800">
                    Self-repaired ({script.repair_attempts}x)
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopy("script", script.script_content)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  {copiedKey === "script" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy code
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      script.filename,
                      script.script_content,
                      script.automation_mode === "n8n_json"
                        ? "application/json"
                        : "text/x-python"
                    )
                  }
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-blue-700 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download {script.filename}
                </button>
              </div>
            </div>

            {verification.warnings.length > 0 && (
              <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
                <div className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="h-4 w-4" />
                  Verification notes
                </div>
                <ul className="mt-1.5 list-disc space-y-1 pl-5">
                  {verification.warnings.map((warning, idx) => (
                    <li key={idx}>{warning}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="overflow-hidden rounded-lg border border-slate-800 bg-slate-950">
              <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-3.5 py-2 font-mono text-[11px] text-slate-300">
                <span>{script.filename}</span>
                <span>{scriptLines.length} lines</span>
              </div>
              <pre className="max-h-[540px] overflow-auto p-4 font-mono text-xs leading-relaxed text-slate-100">
                <code>
                  {scriptLines.map((line, index) => (
                    <div key={index} className="table-row">
                      <span className="table-cell select-none pr-4 text-right text-slate-500">
                        {index + 1}
                      </span>
                      <span className="table-cell whitespace-pre">{line}</span>
                    </div>
                  ))}
                </code>
              </pre>
            </div>
          </div>
        )}

        {activeTab === "env" && (
          <div className="min-w-0 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                All detected emails, Thai phones, Thai National IDs, tokens, and
                passwords were replaced with environment variable placeholders.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    handleCopy("env", sanitization.env_example || "# No secrets detected")
                  }
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  {copiedKey === "env" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy .env.example
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      ".env.example",
                      sanitization.env_example || "# No environment variables required\n"
                    )
                  }
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download .env.example
                </button>
              </div>
            </div>

            <div className="overflow-hidden rounded-lg border border-slate-800 bg-slate-950">
              <div className="border-b border-slate-800 bg-slate-900 px-3.5 py-2 font-mono text-[11px] text-slate-300">
                .env.example
              </div>
              <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-emerald-300">
                <code>
                  {sanitization.env_example ||
                    "# No sensitive values detected in this workflow."}
                </code>
              </pre>
            </div>

            {sanitization.findings.length > 0 ? (
              <div className="w-full overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="bg-slate-50 text-slate-700 dark:bg-slate-800/80 dark:text-slate-200">
                    <tr>
                      <th className="border-b border-slate-200 px-3 py-2 font-semibold dark:border-slate-700">
                        Step
                      </th>
                      <th className="border-b border-slate-200 px-3 py-2 font-semibold dark:border-slate-700">
                        Detected Category
                      </th>
                      <th className="border-b border-slate-200 px-3 py-2 font-semibold dark:border-slate-700">
                        Environment Variable
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white dark:divide-slate-800 dark:bg-slate-900">
                    {sanitization.findings.map((finding, idx) => (
                      <tr key={`${finding.step_number}-${finding.env_var_name}-${idx}`}>
                        <td className="px-3 py-2 font-mono text-slate-700 dark:text-slate-300">
                          #{finding.step_number}
                        </td>
                        <td className="px-3 py-2">
                          <span className="rounded bg-amber-50 px-2 py-0.5 font-mono text-[11px] text-amber-900 ring-1 ring-inset ring-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-800">
                            {finding.category}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono text-blue-800 dark:text-blue-400">
                          {finding.env_var_name}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                Zero raw secrets or PII were found in the extracted workflow steps.
              </div>
            )}
          </div>
        )}

        {activeTab === "steps" && (
          <div className="w-full overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <thead className="bg-slate-50 text-slate-700 dark:bg-slate-800/80 dark:text-slate-200">
                <tr>
                  <th className="whitespace-nowrap border-b border-slate-200 px-3 py-2 font-semibold dark:border-slate-700">
                    #
                  </th>
                  <th className="whitespace-nowrap border-b border-slate-200 px-3 py-2 font-semibold dark:border-slate-700">
                    Time
                  </th>
                  <th className="whitespace-nowrap border-b border-slate-200 px-3 py-2 font-semibold dark:border-slate-700">
                    Action
                  </th>
                  <th className="border-b border-slate-200 px-3 py-2 font-semibold dark:border-slate-700">
                    UI Target &amp; Selector
                  </th>
                  <th className="border-b border-slate-200 px-3 py-2 font-semibold dark:border-slate-700">
                    Expected Result
                  </th>
                  <th className="whitespace-nowrap border-b border-slate-200 px-3 py-2 font-semibold dark:border-slate-700">
                    Risk
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white dark:divide-slate-800 dark:bg-slate-900">
                {workflow.steps.map((step) => (
                  <tr key={step.step_number}>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono text-slate-600 dark:text-slate-400">
                      {step.step_number}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono text-slate-500 dark:text-slate-400">
                      {step.timestamp_sec.toFixed(1)}s
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                        {step.action_type}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-slate-900 dark:text-slate-100">
                        {step.ui_target}
                      </div>
                      {step.selector_hint && (
                        <div className="mt-0.5 break-all font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {step.selector_hint}
                        </div>
                      )}
                      {step.input_value && (
                        <div className="mt-1 inline-block break-all rounded bg-blue-50 px-1.5 py-0.5 font-mono text-[11px] text-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
                          input: {step.input_value}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-slate-700 dark:text-slate-300">
                      {step.expected_result}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[11px] font-medium ${
                          step.risk_level === "high"
                            ? "bg-rose-50 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
                            : step.risk_level === "medium"
                              ? "bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                              : "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300"
                        }`}
                      >
                        {step.risk_level}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

function BadgePill({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-mono text-[11px] ring-1 ring-inset ${
        ok
          ? "bg-white text-slate-700 ring-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700"
          : "bg-rose-50 text-rose-800 ring-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:ring-rose-800"
      }`}
    >
      {ok ? (
        <CheckCircle2 className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
      ) : (
        <AlertTriangle className="h-3 w-3 text-rose-600 dark:text-rose-400" />
      )}
      {label}
    </span>
  );
}
