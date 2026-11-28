"use client";

import { useEffect, useRef, useState } from "react";
import {
  Film,
  FolderOpen,
  Loader2,
  Play,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Video,
} from "lucide-react";
import { extractKeyframesFromVideo } from "@/lib/keyframe-extractor";
import type { ExtractedKeyframe, SampleWorkflowSummary } from "@/lib/types";

type InputTab = "samples" | "capture";

interface CapturePanelProps {
  samples: SampleWorkflowSummary[];
  samplesLoading: boolean;
  samplesError: string | null;
  activeSampleId: string | null;
  isRunning: boolean;
  onRunSample: (sampleId: string) => void;
  onRunKeyframes: (keyframes: ExtractedKeyframe[]) => void;
}

const MAX_RECORD_SECONDS = 90;

function formatBytes(bytes: number): string {
  return `${Math.round(bytes / 1024)} KB`;
}

function isSupportedVideoFile(file: File): boolean {
  return (
    file.type.startsWith("video/") || /\.(mp4|webm|mov)$/i.test(file.name)
  );
}

export function CapturePanel({
  samples,
  samplesLoading,
  samplesError,
  activeSampleId,
  isRunning,
  onRunSample,
  onRunKeyframes,
}: CapturePanelProps) {
  const [tab, setTab] = useState<InputTab>("samples");
  const [keyframes, setKeyframes] = useState<ExtractedKeyframe[]>([]);
  const [clipDuration, setClipDuration] = useState<number | null>(null);
  const [totalBytes, setTotalBytes] = useState<number>(0);
  const [extracting, setExtracting] = useState(false);
  const [extractProgress, setExtractProgress] = useState(0);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Screen recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  async function processVideoBlob(blob: Blob) {
    setCaptureError(null);
    setExtracting(true);
    setExtractProgress(5);
    try {
      const result = await extractKeyframesFromVideo(blob, (pct) =>
        setExtractProgress(pct)
      );
      setKeyframes(result.keyframes);
      setClipDuration(result.durationSec);
      setTotalBytes(result.totalBytes);
    } catch (err) {
      setCaptureError(
        err instanceof Error
          ? err.message
          : "Could not extract keyframes from this video."
      );
      setKeyframes([]);
      setClipDuration(null);
      setTotalBytes(0);
    } finally {
      setExtracting(false);
    }
  }

  async function handleStartRecording() {
    setCaptureError(null);

    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getDisplayMedia
    ) {
      setCaptureError(
        "Screen recording is not supported in this browser. Drop a video file below or run a 1-click sample."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 15, max: 30 } },
        audio: false,
      });
      mediaStreamRef.current = stream;
      chunksRef.current = [];

      const mimeType = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
        ? "video/webm;codecs=vp9"
        : MediaRecorder.isTypeSupported("video/webm")
          ? "video/webm"
          : "";

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        if (timerRef.current) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        stream.getTracks().forEach((track) => track.stop());
        mediaStreamRef.current = null;
        setIsRecording(false);

        const blob = new Blob(chunksRef.current, {
          type: mimeType || "video/webm",
        });
        if (blob.size > 0) {
          void processVideoBlob(blob);
        }
      };

      // Stop cleanly if the user clicks the browser's built-in "Stop sharing" button
      const [videoTrack] = stream.getVideoTracks();
      if (videoTrack) {
        videoTrack.onended = () => {
          if (recorder.state !== "inactive") {
            recorder.stop();
          }
        };
      }

      setRecordSeconds(0);
      setIsRecording(true);
      recorder.start(500);

      timerRef.current = window.setInterval(() => {
        setRecordSeconds((prev) => {
          const next = prev + 1;
          if (next >= MAX_RECORD_SECONDS) {
            if (mediaRecorderRef.current?.state !== "inactive") {
              mediaRecorderRef.current?.stop();
            }
            return MAX_RECORD_SECONDS;
          }
          return next;
        });
      }, 1000);
    } catch (err) {
      if (err instanceof DOMException && err.name === "NotAllowedError") {
        setCaptureError("Screen sharing was cancelled before recording started.");
      } else {
        setCaptureError(
          err instanceof Error
            ? err.message
            : "Could not start screen recording."
        );
      }
      setIsRecording(false);
    }
  }

  function handleStopRecording() {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
  }

  function handleFileSelected(file: File | null) {
    if (!file) return;
    if (!isSupportedVideoFile(file)) {
      setCaptureError("Select a video file (.mp4, .webm, or .mov).");
      return;
    }
    void processVideoBlob(file);
  }

  function handleDragEnter(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    if (!extracting && !isRunning) {
      setIsDragging(true);
    }
  }

  function handleDragOver(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    if (!extracting && !isRunning && !isDragging) {
      setIsDragging(true);
    }
  }

  function handleDragLeave(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) {
      return;
    }
    setIsDragging(false);
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (extracting || isRunning) return;

    const droppedFile = e.dataTransfer.files?.[0] ?? null;
    handleFileSelected(droppedFile);
  }

  function clearKeyframes() {
    setKeyframes([]);
    setClipDuration(null);
    setTotalBytes(0);
    setCaptureError(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  return (
    <aside className="flex min-w-0 flex-col gap-4">
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div
          role="tablist"
          aria-label="Workflow input source"
          className="grid grid-cols-2 border-b border-slate-200 bg-slate-50/80 p-1 dark:border-slate-800 dark:bg-slate-950/60"
        >
          {(
            [
              { id: "samples", label: "Samples", icon: Sparkles },
              { id: "capture", label: "Record & Upload", icon: Video },
            ] as const
          ).map(({ id, label, icon: Icon }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setTab(id)}
                className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-md px-2.5 py-2 text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  active
                    ? "bg-white text-slate-900 shadow-xs ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-100 dark:ring-slate-700"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            );
          })}
        </div>

        <div className="p-4">
          {tab === "samples" && (
            <div className="space-y-2.5">
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Test the full SSE pipeline in seconds with synthetic enterprise
                workflows containing zero real PII.
              </p>

              {samplesLoading && (
                <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-300">
                  <Loader2 className="h-4 w-4 animate-spin text-blue-700 dark:text-blue-400" />
                  Loading sample workflows...
                </div>
              )}

              {samplesError && (
                <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-200">
                  {samplesError}
                </div>
              )}

              {!samplesLoading && !samplesError && (
                <ul className="space-y-2.5">
                  {samples.map((sample) => {
                    const isActive = activeSampleId === sample.sample_id;
                    return (
                      <li
                        key={sample.sample_id}
                        className={`rounded-md border p-3 transition-colors duration-150 ${
                          isActive
                            ? "border-blue-300 bg-blue-50/50 dark:border-blue-700 dark:bg-blue-950/30"
                            : "border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/60 dark:hover:border-slate-700"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {sample.title}
                            </h3>
                            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                              {sample.description}
                            </p>
                          </div>
                        </div>

                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                              {sample.recommended_automation_mode ===
                              "playwright_python"
                                ? "Playwright"
                                : "n8n JSON"}
                            </span>
                            <span>{sample.keyframe_count} frames</span>
                            <span>{sample.duration_sec}s</span>
                          </div>

                          <button
                            type="button"
                            disabled={isRunning}
                            onClick={() => onRunSample(sample.sample_id)}
                            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-blue-700 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors duration-150 hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
                          >
                            {isRunning && isActive ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                Running
                              </>
                            ) : (
                              <>
                                <Play className="h-3.5 w-3.5" />
                                Run sample
                              </>
                            )}
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          {tab === "capture" && (
            <div className="space-y-4">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    1. Record screen
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    Max {MAX_RECORD_SECONDS}s
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  Capture a browser tab or window. Keyframes are sampled locally
                  via Canvas pixel-diff—raw video never leaves your device.
                </p>

                <div className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-950/60">
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-2.5 w-2.5 rounded-full ${
                        isRecording
                          ? "animate-pulse bg-rose-600"
                          : "bg-slate-300 dark:bg-slate-600"
                      }`}
                    />
                    <span className="font-mono text-xs font-medium text-slate-800 dark:text-slate-200">
                      {isRecording
                        ? `Recording ${recordSeconds}s / ${MAX_RECORD_SECONDS}s`
                        : "Ready to capture"}
                    </span>
                  </div>

                  {isRecording ? (
                    <button
                      type="button"
                      onClick={handleStopRecording}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-rose-800"
                    >
                      <Square className="h-3.5 w-3.5" />
                      Stop
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={extracting || isRunning}
                      onClick={handleStartRecording}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
                    >
                      <Video className="h-3.5 w-3.5" />
                      Start recording
                    </button>
                  )}
                </div>
              </div>

              <div className="relative flex items-center py-0.5">
                <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
                <span className="mx-3 shrink-0 text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  or upload a video
                </span>
                <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    2. Upload recording
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    6–14 frames &le; 300 KB
                  </span>
                </div>

                <div
                  role="region"
                  aria-label="Video file dropzone"
                  onDragEnter={handleDragEnter}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  onClick={() => {
                    if (!extracting && !isRunning) {
                      fileInputRef.current?.click();
                    }
                  }}
                  className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-4 py-6 text-center transition-colors duration-150 ${
                    isDragging
                      ? "border-blue-500 bg-blue-50/80 dark:border-blue-400 dark:bg-blue-950/40"
                      : "border-slate-300 bg-slate-50/70 hover:border-blue-400 hover:bg-blue-50/40 dark:border-slate-700 dark:bg-slate-950/50 dark:hover:border-blue-500 dark:hover:bg-slate-800/60"
                  }`}
                >
                  <div
                    className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
                      isDragging
                        ? "bg-blue-100 text-blue-700 dark:bg-blue-900/60 dark:text-blue-300"
                        : "bg-slate-200/70 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                    }`}
                  >
                    {isDragging ? (
                      <Upload className="h-5 w-5" />
                    ) : (
                      <Film className="h-5 w-5" />
                    )}
                  </div>

                  <p className="mt-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
                    {isDragging
                      ? "Drop video file to extract keyframes"
                      : "Drag & drop video here"}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    MP4, WebM, or MOV &bull; up to 90 seconds
                  </p>

                  <button
                    type="button"
                    disabled={extracting || isRunning}
                    onClick={(e) => {
                      e.stopPropagation();
                      fileInputRef.current?.click();
                    }}
                    className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    Browse file
                  </button>

                  <input
                    id="video-upload-input"
                    ref={fileInputRef}
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime,video/*"
                    disabled={extracting || isRunning}
                    onChange={(e) =>
                      handleFileSelected(e.target.files?.[0] ?? null)
                    }
                    className="sr-only"
                  />
                </div>
              </div>
            </div>
          )}

          {extracting && (
            <div className="mt-3 space-y-1.5 rounded-md border border-blue-200 bg-blue-50/70 p-3 dark:border-blue-900/60 dark:bg-blue-950/40">
              <div className="flex items-center justify-between text-xs font-medium text-blue-900 dark:text-blue-200">
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Extracting keyframes on Canvas...
                </span>
                <span className="font-mono">{extractProgress}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-blue-200 dark:bg-blue-900">
                <div
                  className="h-full bg-blue-700 transition-all dark:bg-blue-400"
                  style={{ width: `${extractProgress}%` }}
                />
              </div>
            </div>
          )}

          {captureError && (
            <div className="mt-3 rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
              {captureError}
            </div>
          )}
        </div>
      </div>

      {keyframes.length > 0 && (
        <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Extracted keyframes ({keyframes.length})
              </h2>
              <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                {clipDuration !== null ? `${clipDuration}s clip` : ""} &bull;{" "}
                {formatBytes(totalBytes)} total
              </p>
            </div>
            <button
              type="button"
              onClick={clearKeyframes}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </button>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2">
            {keyframes.map((frame, index) => (
              <div
                key={`${frame.timestamp_sec}-${index}`}
                className="overflow-hidden rounded border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-950"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={frame.previewUrl}
                  alt={`Keyframe ${index + 1} at ${frame.timestamp_sec}s`}
                  className="aspect-video w-full object-cover"
                />
                <div className="flex items-center justify-between px-1.5 py-1 font-mono text-[10px] text-slate-600 dark:text-slate-400">
                  <span>{frame.timestamp_sec.toFixed(1)}s</span>
                  <span>{formatBytes(frame.sizeBytes)}</span>
                </div>
              </div>
            ))}
          </div>

          <button
            type="button"
            disabled={isRunning}
            onClick={() => onRunKeyframes(keyframes)}
            className="mt-3.5 inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-blue-700 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            {isRunning ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Generating SOP &amp; script...
              </>
            ) : (
              <>
                <Play className="h-4 w-4" />
                Generate SOP &amp; verified script
              </>
            )}
          </button>
        </div>
      )}
    </aside>
  );
}
