"use client";

import { useEffect, useId, useState } from "react";
import { Code2, Eye } from "lucide-react";

interface MermaidDiagramProps {
  chart: string;
}

export function MermaidDiagram({ chart }: MermaidDiagramProps) {
  const uniqueId = useId().replace(/:/g, "");
  const [svg, setSvg] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [showSource, setShowSource] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function renderChart() {
      if (!chart.trim()) {
        setSvg("");
        return;
      }

      try {
        const mermaid = (await import("mermaid")).default;
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          theme: "base",
          themeVariables: {
            primaryColor: "#eff6ff",
            primaryTextColor: "#0f172a",
            primaryBorderColor: "#1d4ed8",
            lineColor: "#475569",
            secondaryColor: "#f8fafc",
            tertiaryColor: "#ffffff",
            fontFamily: "var(--font-sans)",
          },
          flowchart: {
            curve: "basis",
            useMaxWidth: true,
          },
        });

        const { svg: renderedSvg } = await mermaid.render(
          `sop-mermaid-${uniqueId}`,
          chart
        );
        if (!cancelled) {
          setSvg(renderedSvg);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Could not render Mermaid diagram."
          );
          setSvg("");
        }
      }
    }

    renderChart();
    return () => {
      cancelled = true;
    };
  }, [chart, uniqueId]);

  return (
    <div className="rounded-lg border border-slate-200 bg-white">
      <div className="flex items-center justify-between border-b border-slate-200 px-3.5 py-2.5">
        <span className="text-xs font-semibold text-slate-700">
          Workflow Flowchart (Mermaid)
        </span>
        <button
          type="button"
          onClick={() => setShowSource((prev) => !prev)}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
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
      </div>

      {showSource || error ? (
        <div className="p-3.5">
          {error && (
            <p className="mb-2 text-xs text-amber-700">
              Diagram preview unavailable ({error}). Showing Mermaid source:
            </p>
          )}
          <pre className="overflow-x-auto rounded-md bg-slate-900 p-3 font-mono text-xs text-slate-100">
            <code>{chart}</code>
          </pre>
        </div>
      ) : svg ? (
        <div
          className="overflow-x-auto p-4 [&_svg]:mx-auto [&_svg]:max-w-full"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      ) : (
        <div className="p-6 text-center text-xs text-slate-500">
          Rendering flowchart...
        </div>
      )}
    </div>
  );
}
