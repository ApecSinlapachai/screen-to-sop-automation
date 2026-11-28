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

export function OutputInspector({ result }: OutputInspectorProps) {
  const [activeTab, setActiveTab] = useState<OutputTab>("sop");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const { workflow, sanitization, sop, script } = result;
  const { verification } = script;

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
    <section className="rounded-lg border border-slate-200 bg-white">
      <div className="border-b border-slate-200 px-4 pt-4">
        <div className="flex flex-wrap items-start justify-between gap-2 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              {workflow.workflow_title}
            </h2>
            <p className="mt-0.5 text-xs leading-relaxed text-slate-600">
              {workflow.goal_summary}
            </p>
          </div>
          {workflow.target_app_or_url && (
            <span className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 font-mono text-[11px] text-slate-700">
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
                className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition-colors ${
                  active
                    ? "border-blue-700 text-blue-800"
                    : "border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
                {badge && (
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
                      badge === "PASS"
                        ? "bg-emerald-100 text-emerald-800"
                        : badge === "FAIL"
                          ? "bg-rose-100 text-rose-800"
                          : "bg-slate-100 text-slate-700"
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

      <div className="p-4">
        {activeTab === "sop" && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-slate-500">
                {sop.step_count} documented steps &bull; Markdown + Mermaid
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopy("sop", sop.markdown)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {copiedKey === "sop" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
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
                  className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download .md
                </button>
              </div>
            </div>

            <MermaidDiagram chart={sop.mermaid_flowchart} />

            <article className="sop-markdown rounded-lg border border-slate-200 bg-white p-5">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {sop.markdown}
              </ReactMarkdown>
            </article>
          </div>
        )}

        {activeTab === "script" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold ${
                    verification.overall_passed
                      ? "bg-emerald-100 text-emerald-900"
                      : "bg-rose-100 text-rose-900"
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
                  <span className="rounded-md bg-blue-50 px-2 py-1 font-mono text-[11px] text-blue-800 ring-1 ring-inset ring-blue-200">
                    Self-repaired ({script.repair_attempts}x)
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCopy("script", script.script_content)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {copiedKey === "script" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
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
                  className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download {script.filename}
                </button>
              </div>
            </div>

            {verification.warnings.length > 0 && (
              <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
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
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-600">
                All detected emails, Thai phones, Thai National IDs, tokens, and
                passwords were replaced with environment variable placeholders.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    handleCopy("env", sanitization.env_example || "# No secrets detected")
                  }
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  {copiedKey === "env" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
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
                  className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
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
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="bg-slate-50 text-slate-700">
                    <tr>
                      <th className="border-b border-slate-200 px-3 py-2 font-semibold">
                        Step
                      </th>
                      <th className="border-b border-slate-200 px-3 py-2 font-semibold">
                        Detected Category
                      </th>
                      <th className="border-b border-slate-200 px-3 py-2 font-semibold">
                        Environment Variable
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {sanitization.findings.map((finding, idx) => (
                      <tr key={`${finding.step_number}-${finding.env_var_name}-${idx}`}>
                        <td className="px-3 py-2 font-mono text-slate-700">
                          #{finding.step_number}
                        </td>
                        <td className="px-3 py-2">
                          <span className="rounded bg-amber-50 px-2 py-0.5 font-mono text-[11px] text-amber-900 ring-1 ring-inset ring-amber-200">
                            {finding.category}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono text-blue-800">
                          {finding.env_var_name}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                Zero raw secrets or PII were found in the extracted workflow steps.
              </div>
            )}
          </div>
        )}

        {activeTab === "steps" && (
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="bg-slate-50 text-slate-700">
                <tr>
                  <th className="border-b border-slate-200 px-3 py-2 font-semibold">
                    #
                  </th>
                  <th className="border-b border-slate-200 px-3 py-2 font-semibold">
                    Time
                  </th>
                  <th className="border-b border-slate-200 px-3 py-2 font-semibold">
                    Action
                  </th>
                  <th className="border-b border-slate-200 px-3 py-2 font-semibold">
                    UI Target &amp; Selector
                  </th>
                  <th className="border-b border-slate-200 px-3 py-2 font-semibold">
                    Expected Result
                  </th>
                  <th className="border-b border-slate-200 px-3 py-2 font-semibold">
                    Risk
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {workflow.steps.map((step) => (
                  <tr key={step.step_number}>
                    <td className="px-3 py-2.5 font-mono text-slate-600">
                      {step.step_number}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-slate-500">
                      {step.timestamp_sec.toFixed(1)}s
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-800">
                        {step.action_type}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-slate-900">
                        {step.ui_target}
                      </div>
                      {step.selector_hint && (
                        <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                          {step.selector_hint}
                        </div>
                      )}
                      {step.input_value && (
                        <div className="mt-1 inline-block rounded bg-blue-50 px-1.5 py-0.5 font-mono text-[11px] text-blue-800">
                          input: {step.input_value}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-slate-700">
                      {step.expected_result}
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[11px] font-medium ${
                          step.risk_level === "high"
                            ? "bg-rose-50 text-rose-800"
                            : step.risk_level === "medium"
                              ? "bg-amber-50 text-amber-800"
                              : "bg-emerald-50 text-emerald-800"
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
          ? "bg-white text-slate-700 ring-slate-200"
          : "bg-rose-50 text-rose-800 ring-rose-200"
      }`}
    >
      {ok ? (
        <CheckCircle2 className="h-3 w-3 text-emerald-600" />
      ) : (
        <AlertTriangle className="h-3 w-3 text-rose-600" />
      )}
      {label}
    </span>
  );
}
