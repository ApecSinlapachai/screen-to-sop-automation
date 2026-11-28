import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const ALLOWED_PREFIXES = ["health", "api/v1/"];

function getBackendBaseUrl(): string {
  return (process.env.BACKEND_API_URL || "http://127.0.0.1:8000").replace(
    /\/+$/,
    ""
  );
}

function isAllowedPath(joinedPath: string): boolean {
  if (joinedPath.includes("..")) {
    return false;
  }
  return ALLOWED_PREFIXES.some(
    (prefix) => joinedPath === prefix || joinedPath.startsWith(prefix)
  );
}

async function proxyRequest(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<Response> {
  const { path } = await context.params;
  const joinedPath = path.join("/");

  if (!isAllowedPath(joinedPath)) {
    return NextResponse.json(
      { detail: "Unsupported backend proxy path." },
      { status: 404 }
    );
  }

  const upstreamUrl = new URL(`${getBackendBaseUrl()}/${joinedPath}`);
  upstreamUrl.search = request.nextUrl.search;

  const headers = new Headers();
  const contentType = request.headers.get("content-type");
  const accept = request.headers.get("accept");
  if (contentType) headers.set("content-type", contentType);
  if (accept) headers.set("accept", accept);

  const method = request.method.toUpperCase();
  const body =
    method === "GET" || method === "HEAD" ? undefined : await request.text();

  try {
    const upstream = await fetch(upstreamUrl.toString(), {
      method,
      headers,
      body,
      cache: "no-store",
      signal: request.signal,
    });

    const responseHeaders = new Headers();
    const upstreamContentType =
      upstream.headers.get("content-type") || "application/json";
    responseHeaders.set("content-type", upstreamContentType);

    if (upstreamContentType.includes("text/event-stream")) {
      responseHeaders.set("cache-control", "no-cache, no-transform");
      responseHeaders.set("connection", "keep-alive");
      responseHeaders.set("x-accel-buffering", "no");
    }

    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: responseHeaders,
    });
  } catch (error) {
    const detail =
      error instanceof Error ? error.message : "Failed to reach backend API.";
    return NextResponse.json(
      {
        detail: `Backend API is unreachable at ${getBackendBaseUrl()}. Start FastAPI on port 8000 or check BACKEND_API_URL. (${detail})`,
      },
      { status: 502 }
    );
  }
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<Response> {
  return proxyRequest(request, context);
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> }
): Promise<Response> {
  return proxyRequest(request, context);
}
