import type {
  AnalyzeWorkflowRequest,
  AnalyzeWorkflowResponse,
  HealthResponse,
  SampleWorkflowSummary,
  SseProgressEvent,
} from "./types";

const PROXY_BASE = "/backend";

export async function fetchHealth(): Promise<HealthResponse> {
  const response = await fetch(`${PROXY_BASE}/health`, {
    cache: "no-store",
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(
      typeof body.detail === "string"
        ? body.detail
        : `Health check failed (${response.status})`
    );
  }
  return (await response.json()) as HealthResponse;
}

export async function fetchSamples(): Promise<SampleWorkflowSummary[]> {
  const response = await fetch(`${PROXY_BASE}/api/v1/samples`, {
    cache: "no-store",
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(
      typeof body.detail === "string"
        ? body.detail
        : `Could not load sample workflows (${response.status})`
    );
  }
  return (await response.json()) as SampleWorkflowSummary[];
}

export interface StreamAnalyzeCallbacks {
  onProgress: (event: SseProgressEvent) => void;
  onComplete: (result: AnalyzeWorkflowResponse) => void;
}

function parseSseBlock(block: string): SseProgressEvent | null {
  const lines = block.split(/\r?\n/);
  let eventName: "progress" | "complete" = "progress";
  const dataLines: string[] = [];

  for (const line of lines) {
    if (line.startsWith("event:")) {
      const value = line.slice(6).trim();
      if (value === "complete" || value === "progress") {
        eventName = value;
      }
    } else if (line.startsWith("data:")) {
      dataLines.push(line.slice(5).trim());
    }
  }

  if (dataLines.length === 0) {
    return null;
  }

  const parsed = JSON.parse(dataLines.join("\n")) as {
    stage: SseProgressEvent["stage"];
    message: string;
    payload?: Record<string, unknown>;
  };

  return {
    event: eventName,
    stage: parsed.stage,
    message: parsed.message,
    payload: parsed.payload ?? {},
  };
}

export async function streamAnalyzeWorkflow(
  request: AnalyzeWorkflowRequest,
  callbacks: StreamAnalyzeCallbacks,
  signal?: AbortSignal
): Promise<AnalyzeWorkflowResponse> {
  const response = await fetch(`${PROXY_BASE}/api/v1/analyze/stream`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "text/event-stream",
    },
    body: JSON.stringify(request),
    signal,
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(
      typeof body.detail === "string"
        ? body.detail
        : `Analysis request failed (${response.status})`
    );
  }

  if (!response.body) {
    throw new Error("Streaming response body was empty.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finalResult: AnalyzeWorkflowResponse | null = null;

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }

    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split(/\r?\n\r?\n/);
    buffer = chunks.pop() ?? "";

    for (const chunk of chunks) {
      const trimmed = chunk.trim();
      if (!trimmed) continue;
      const parsed = parseSseBlock(trimmed);
      if (!parsed) continue;

      callbacks.onProgress(parsed);
      if (parsed.event === "complete" || parsed.stage === "complete") {
        finalResult = parsed.payload as unknown as AnalyzeWorkflowResponse;
        callbacks.onComplete(finalResult);
      }
    }
  }

  if (buffer.trim()) {
    const parsed = parseSseBlock(buffer.trim());
    if (parsed) {
      callbacks.onProgress(parsed);
      if (parsed.event === "complete" || parsed.stage === "complete") {
        finalResult = parsed.payload as unknown as AnalyzeWorkflowResponse;
        callbacks.onComplete(finalResult);
      }
    }
  }

  if (!finalResult) {
    throw new Error("Stream ended before returning the completed SOP artifact.");
  }

  return finalResult;
}
