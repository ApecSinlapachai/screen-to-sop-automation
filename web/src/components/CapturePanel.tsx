"use client";

import { useEffect, useRef, useState } from "react";
import {
  Film,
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

type InputTab = "samples" | "record" | "upload";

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
        "Screen recording is not supported in this browser. Switch to Upload Video or run a 1-click sample."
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
    if (!file.type.startsWith("video/")) {
      setCaptureError("Select a video file (.mp4, .webm, or .mov).");
      return;
    }
    void processVideoBlob(file);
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
    <aside className="flex flex-col gap-4">
      <div className="rounded-lg border border-slate-200 bg-white">
        <div
          role="tablist"
          aria-label="Workflow input source"
          className="grid grid-cols-3 border-b border-slate-200 bg-slate-50/70 p-1"
        >
          {(
            [
              { id: "samples", label: "Samples", icon: Sparkles },
              { id: "record", label: "Record", icon: Video },
              { id: "upload", label: "Upload", icon: Upload },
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
                className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-2 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-white text-slate-900 shadow-xs ring-1 ring-slate-200"
                    : "text-slate-600 hover:text-slate-900"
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
              <p className="text-xs leading-relaxed text-slate-600">
                Test the full SSE pipeline in seconds with synthetic enterprise
                workflows containing zero real PII.
              </p>

              {samplesLoading && (
                <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-4 text-xs text-slate-600">
                  <Loader2 className="h-4 w-4 animate-spin text-blue-700" />
                  Loading sample workflows...
                </div>
              )}

              {samplesError && (
                <div className="rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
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
                        className={`rounded-md border p-3 transition-colors ${
                          isActive
                            ? "border-blue-300 bg-blue-50/50"
                            : "border-slate-200 bg-white hover:border-slate-300"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-sm font-semibold text-slate-900">
                              {sample.title}
                            </h3>
                            <p className="mt-1 text-xs leading-relaxed text-slate-600">
                              {sample.description}
                            </p>
                          </div>
                        </div>

                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-slate-500">
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">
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
                            className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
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

          {tab === "record" && (
            <div className="space-y-3">
              <p className="text-xs leading-relaxed text-slate-600">
                Record a browser tab or window (up to 90 seconds). Keyframes are
                extracted locally in your browser via Canvas pixel-diff—raw video
                never leaves your machine.
              </p>

              <div className="flex items-center justify-between rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5">
                <div className="flex items-center gap-2">
                  <span
                    className={`h-2.5 w-2.5 rounded-full ${
                      isRecording ? "animate-pulse bg-rose-600" : "bg-slate-300"
                    }`}
                  />
                  <span className="font-mono text-xs font-medium text-slate-800">
                    {isRecording
                      ? `Recording ${recordSeconds}s / ${MAX_RECORD_SECONDS}s`
                      : "Ready to capture"}
                  </span>
                </div>

                {isRecording ? (
                  <button
                    type="button"
                    onClick={handleStopRecording}
                    className="inline-flex items-center gap-1.5 rounded-md bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800"
                  >
                    <Square className="h-3.5 w-3.5" />
                    Stop
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={extracting || isRunning}
                    onClick={handleStartRecording}
                    className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                  >
                    <Video className="h-3.5 w-3.5" />
                    Start recording
                  </button>
                )}
              </div>
            </div>
          )}

          {tab === "upload" && (
            <div className="space-y-3">
              <p className="text-xs leading-relaxed text-slate-600">
                Upload a short screen recording (MP4 or WebM, max 90s). We sample
                6–14 compressed keyframes client-side under 300 KB per frame.
              </p>

              <label
                htmlFor="video-upload-input"
                className="flex cursor-pointer flex-col items-center justify-center rounded-md border border-dashed border-slate-300 bg-slate-50/70 px-4 py-6 text-center transition-colors hover:border-blue-400 hover:bg-blue-50/40"
              >
                <Film className="h-6 w-6 text-slate-500" />
                <span className="mt-2 text-xs font-semibold text-slate-800">
                  Choose a screen recording
                </span>
                <span className="mt-0.5 text-[11px] text-slate-500">
                  MP4, WebM, or MOV &bull; up to 90 seconds
                </span>
                <input
                  id="video-upload-input"
                  ref={fileInputRef}
                  type="file"
                  accept="video/*"
                  disabled={extracting || isRunning}
                  onChange={(e) =>
                    handleFileSelected(e.target.files?.[0] ?? null)
                  }
                  className="sr-only"
                />
              </label>
            </div>
          )}

          {extracting && (
            <div className="mt-3 space-y-1.5 rounded-md border border-blue-200 bg-blue-50/70 p-3">
              <div className="flex items-center justify-between text-xs font-medium text-blue-900">
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Extracting keyframes on Canvas...
                </span>
                <span className="font-mono">{extractProgress}%</span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-blue-200">
                <div
                  className="h-full bg-blue-700 transition-all"
                  style={{ width: `${extractProgress}%` }}
                />
              </div>
            </div>
          )}

          {captureError && (
            <div className="mt-3 rounded-md border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
              {captureError}
            </div>
          )}
        </div>
      </div>

      {keyframes.length > 0 && (
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-semibold text-slate-900">
                Extracted keyframes ({keyframes.length})
              </h2>
              <p className="font-mono text-[11px] text-slate-500">
                {clipDuration !== null ? `${clipDuration}s clip` : ""} &bull;{" "}
                {formatBytes(totalBytes)} total
              </p>
            </div>
            <button
              type="button"
              onClick={clearKeyframes}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear
            </button>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-2">
            {keyframes.map((frame, index) => (
              <div
                key={`${frame.timestamp_sec}-${index}`}
                className="overflow-hidden rounded border border-slate-200 bg-slate-50"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={frame.previewUrl}
                  alt={`Keyframe ${index + 1} at ${frame.timestamp_sec}s`}
                  className="aspect-video w-full object-cover"
                />
                <div className="flex items-center justify-between px-1.5 py-1 font-mono text-[10px] text-slate-600">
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
            className="mt-3.5 inline-flex w-full items-center justify-center gap-2 rounded-md bg-blue-700 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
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
