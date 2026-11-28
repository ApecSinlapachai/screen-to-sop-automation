import type { ExtractedKeyframe } from "./types";

const MAX_DURATION_SEC = 90;
const MIN_KEYFRAMES = 6;
const MAX_KEYFRAMES = 14;
const MAX_FRAME_BYTES = 307_200; // 300 KB hard cap (ADR-0001)
const MAX_CAPTURE_WIDTH = 1280;
const DIFF_WIDTH = 64;
const DIFF_HEIGHT = 36;
const DIFF_THRESHOLD = 10.5;

export interface ExtractionSummary {
  durationSec: number;
  keyframes: ExtractedKeyframe[];
  totalBytes: number;
}

function loadVideoMetadata(video: HTMLVideoElement, url: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      video.onloadedmetadata = null;
      video.onerror = null;
    };

    video.onloadedmetadata = async () => {
      cleanup();
      // MediaRecorder WebM blobs sometimes report Infinity duration until seeked.
      if (!Number.isFinite(video.duration) || video.duration === 0) {
        try {
          await seekVideo(video, 1e6);
          const resolved = Number.isFinite(video.duration) ? video.duration : 0;
          await seekVideo(video, 0);
          resolve(resolved);
          return;
        } catch {
          resolve(0);
          return;
        }
      }
      resolve(video.duration);
    };

    video.onerror = () => {
      cleanup();
      reject(
        new Error(
          "Could not decode this video in the browser. Use MP4 or WebM format."
        )
      );
    };

    video.src = url;
    video.load();
  });
}

function seekVideo(video: HTMLVideoElement, timeSec: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const target = Math.max(0, timeSec);
    if (Math.abs(video.currentTime - target) < 0.02 && video.readyState >= 2) {
      resolve();
      return;
    }

    const onSeeked = () => {
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
      resolve();
    };
    const onError = () => {
      video.removeEventListener("seeked", onSeeked);
      video.removeEventListener("error", onError);
      reject(new Error(`Failed to seek video to ${target.toFixed(1)}s.`));
    };

    video.addEventListener("seeked", onSeeked, { once: true });
    video.addEventListener("error", onError, { once: true });
    video.currentTime = target;
  });
}

function computeGrayscaleSignature(
  video: HTMLVideoElement,
  diffCanvas: HTMLCanvasElement,
  diffCtx: CanvasRenderingContext2D
): Uint8Array {
  diffCtx.drawImage(video, 0, 0, DIFF_WIDTH, DIFF_HEIGHT);
  const { data } = diffCtx.getImageData(0, 0, DIFF_WIDTH, DIFF_HEIGHT);
  const gray = new Uint8Array(DIFF_WIDTH * DIFF_HEIGHT);
  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    gray[p] = Math.round(
      data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114
    );
  }
  return gray;
}

function meanAbsoluteDiff(a: Uint8Array, b: Uint8Array): number {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) {
    sum += Math.abs(a[i] - b[i]);
  }
  return sum / a.length;
}

function estimateBase64Bytes(base64: string): number {
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.floor((base64.length * 3) / 4) - padding;
}

function encodeFrameUnderBudget(
  video: HTMLVideoElement,
  captureCanvas: HTMLCanvasElement,
  captureCtx: CanvasRenderingContext2D
): { dataUrl: string; base64: string; sizeBytes: number } {
  const naturalWidth = video.videoWidth || 1280;
  const naturalHeight = video.videoHeight || 720;
  let scale = Math.min(1, MAX_CAPTURE_WIDTH / naturalWidth);

  const qualities = [0.78, 0.66, 0.54, 0.44];

  for (let pass = 0; pass < 2; pass += 1) {
    captureCanvas.width = Math.max(320, Math.round(naturalWidth * scale));
    captureCanvas.height = Math.max(180, Math.round(naturalHeight * scale));
    captureCtx.drawImage(
      video,
      0,
      0,
      captureCanvas.width,
      captureCanvas.height
    );

    for (const quality of qualities) {
      const dataUrl = captureCanvas.toDataURL("image/jpeg", quality);
      const base64 = dataUrl.split(",")[1] ?? "";
      const sizeBytes = estimateBase64Bytes(base64);
      if (sizeBytes <= MAX_FRAME_BYTES) {
        return { dataUrl, base64, sizeBytes };
      }
    }
    scale *= 0.72;
  }

  const fallbackUrl = captureCanvas.toDataURL("image/jpeg", 0.36);
  const fallbackBase64 = fallbackUrl.split(",")[1] ?? "";
  return {
    dataUrl: fallbackUrl,
    base64: fallbackBase64,
    sizeBytes: estimateBase64Bytes(fallbackBase64),
  };
}

interface CandidateFrame {
  timestampSec: number;
  diffScore: number;
  signature: Uint8Array;
}

export async function extractKeyframesFromVideo(
  fileOrBlob: Blob,
  onProgress?: (percent: number) => void
): Promise<ExtractionSummary> {
  const objectUrl = URL.createObjectURL(fileOrBlob);
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";

  try {
    const durationSec = await loadVideoMetadata(video, objectUrl);

    if (durationSec <= 0) {
      throw new Error(
        "Video duration could not be read. Try recording at least 2 seconds or uploading an MP4/WebM clip."
      );
    }
    if (durationSec > MAX_DURATION_SEC + 0.5) {
      throw new Error(
        `Clip is ${durationSec.toFixed(1)}s long. Keep recordings to 90 seconds or less.`
      );
    }

    const diffCanvas = document.createElement("canvas");
    diffCanvas.width = DIFF_WIDTH;
    diffCanvas.height = DIFF_HEIGHT;
    const diffCtx = diffCanvas.getContext("2d", { willReadFrequently: true });
    const captureCanvas = document.createElement("canvas");
    const captureCtx = captureCanvas.getContext("2d");

    if (!diffCtx || !captureCtx) {
      throw new Error("Browser canvas 2D context is unavailable.");
    }

    // Probe up to 32 timestamps evenly across the clip for pixel-diff scoring
    const probeCount = Math.min(
      32,
      Math.max(MIN_KEYFRAMES, Math.ceil(durationSec * 1.2))
    );
    const candidates: CandidateFrame[] = [];
    let prevSignature: Uint8Array | null = null;

    for (let i = 0; i < probeCount; i += 1) {
      const ratio = probeCount === 1 ? 0 : i / (probeCount - 1);
      const ts = Math.min(durationSec - 0.05, Math.max(0, ratio * durationSec));
      await seekVideo(video, ts);
      const sig = computeGrayscaleSignature(video, diffCanvas, diffCtx);
      const diffScore = prevSignature
        ? meanAbsoluteDiff(prevSignature, sig)
        : 100;
      candidates.push({ timestampSec: ts, diffScore, signature: sig });
      prevSignature = sig;
      onProgress?.(Math.round(((i + 1) / probeCount) * 65));
    }

    // 1. Keep first, last, and frames crossing the pixel-diff threshold
    const selectedIndices = new Set<number>([0, candidates.length - 1]);
    let lastKeptSig = candidates[0].signature;

    for (let i = 1; i < candidates.length - 1; i += 1) {
      const delta = meanAbsoluteDiff(lastKeptSig, candidates[i].signature);
      if (delta >= DIFF_THRESHOLD) {
        selectedIndices.add(i);
        lastKeptSig = candidates[i].signature;
      }
    }

    // 2. If fewer than MIN_KEYFRAMES, top up with highest-diff remaining frames
    const targetMin = Math.min(MIN_KEYFRAMES, candidates.length);
    if (selectedIndices.size < targetMin) {
      const remaining = candidates
        .map((c, idx) => ({ idx, score: c.diffScore }))
        .filter((item) => !selectedIndices.has(item.idx))
        .sort((a, b) => b.score - a.score);

      for (const item of remaining) {
        if (selectedIndices.size >= targetMin) break;
        selectedIndices.add(item.idx);
      }
    }

    // 3. If more than MAX_KEYFRAMES, keep endpoints + highest visual-change frames
    let orderedIndices = Array.from(selectedIndices).sort((a, b) => a - b);
    if (orderedIndices.length > MAX_KEYFRAMES) {
      const interior = orderedIndices
        .slice(1, -1)
        .sort((a, b) => candidates[b].diffScore - candidates[a].diffScore)
        .slice(0, MAX_KEYFRAMES - 2);
      orderedIndices = [
        orderedIndices[0],
        ...interior,
        orderedIndices[orderedIndices.length - 1],
      ].sort((a, b) => a - b);
    }

    // 4. Encode selected keyframes to <= 300 KB JPEG
    const keyframes: ExtractedKeyframe[] = [];
    let totalBytes = 0;

    for (let i = 0; i < orderedIndices.length; i += 1) {
      const candidate = candidates[orderedIndices[i]];
      await seekVideo(video, candidate.timestampSec);
      const encoded = encodeFrameUnderBudget(video, captureCanvas, captureCtx);
      totalBytes += encoded.sizeBytes;
      keyframes.push({
        timestamp_sec: Number(candidate.timestampSec.toFixed(2)),
        mime_type: "image/jpeg",
        data_base64: encoded.base64,
        previewUrl: encoded.dataUrl,
        sizeBytes: encoded.sizeBytes,
      });
      onProgress?.(65 + Math.round(((i + 1) / orderedIndices.length) * 35));
    }

    return {
      durationSec: Number(durationSec.toFixed(1)),
      keyframes,
      totalBytes,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
