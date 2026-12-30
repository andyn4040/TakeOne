export type Facing = 'user' | 'environment';

export async function openCamera(facing: Facing, withAudio = true): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Camera access needs HTTPS and a browser that supports it.');
  }
  const audio = withAudio
    ? { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    : false;
  const video = { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1080 } };
  try {
    // Cap at 30 fps: the takes are 30 fps, and a camera running faster only makes heat.
    return await navigator.mediaDevices.getUserMedia({ video: { ...video, frameRate: { ideal: 30, max: 30 } }, audio });
  } catch (err) {
    if ((err as DOMException)?.name !== 'OverconstrainedError') throw err;
    return navigator.mediaDevices.getUserMedia({ video: { ...video, frameRate: { ideal: 30 } }, audio });
  }
}

export function stopStream(stream: MediaStream | null | undefined): void {
  stream?.getTracks().forEach((t) => t.stop());
}

export function describeMediaError(err: unknown): string {
  const e = err as DOMException;
  switch (e?.name) {
    case 'NotAllowedError':
      return 'Camera or microphone access was denied. On iPhone: Settings › Safari › Camera / Microphone › Allow, then reopen TakeOne.';
    case 'NotFoundError':
      return 'No camera or microphone was found.';
    case 'NotReadableError':
      return 'The camera or microphone is in use by another app. Close it and try again.';
    case 'OverconstrainedError':
      return 'This camera does not support the requested settings.';
    default:
      return e?.message || String(err);
  }
}

/** Formats in preference order: MP4 (H.264/AAC) is what Photos accepts. */
const CANDIDATE_TYPES = [
  'video/mp4;codecs=avc1.640028,mp4a.40.2',
  'video/mp4;codecs=avc1,mp4a',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

export function pickRecorderType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  return CANDIDATE_TYPES.find((t) => MediaRecorder.isTypeSupported(t)) ?? '';
}

export function extensionFor(mime: string): string {
  return mime.includes('mp4') ? 'mp4' : mime.includes('webm') ? 'webm' : 'mp4';
}

export interface Take {
  blob: Blob;
  mime: string;
  url: string;
  durationMs: number;
  fileName: string;
}

/**
 * MediaRecorder wrapper. Chunks are collected every second so a long take
 * isn't one giant buffer flushed at the end.
 */
/**
 * A copy of the camera stream with the picture flipped left-right, drawn
 * frame by frame from a playing <video> onto a canvas. Used to save
 * front-camera takes the way they looked in the (mirrored) preview.
 */
export function mirroredStream(source: MediaStream, video: HTMLVideoElement): { stream: MediaStream; ready: Promise<void>; stop: () => void } {
  const canvas = document.createElement('canvas');
  const settings = source.getVideoTracks()[0]?.getSettings() ?? {};
  canvas.width = video.videoWidth || settings.width || 1080;
  canvas.height = video.videoHeight || settings.height || 1920;
  const ctx = canvas.getContext('2d', { alpha: false })!;
  let stopped = false;
  let firstFrame: () => void = () => undefined;
  const ready = new Promise<void>((resolve) => { firstFrame = resolve; });
  const fps = source.getVideoTracks()[0]?.getSettings().frameRate ?? 30;
  // Capture first, then draw: the canvas track only carries frames drawn after it exists.
  const canvasStream = canvas.captureStream(fps);
  // Redraw on every screen refresh. (requestVideoFrameCallback looked tidier
  // but doesn't reliably fire, which left takes with no video track at all.)
  const draw = () => {
    if (stopped) return;
    if (video.videoWidth && video.readyState >= 2) {
      if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
      }
      ctx.setTransform(-1, 0, 0, 1, canvas.width, 0);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      firstFrame();
    }
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
  const stream = new MediaStream([...canvasStream.getVideoTracks(), ...source.getAudioTracks()]);
  return {
    stream,
    ready,
    stop: () => {
      stopped = true;
      canvasStream.getVideoTracks().forEach((t) => t.stop());
    },
  };
}

export class TakeRecorder {
  private rec: MediaRecorder | null = null;
  private mirror: ReturnType<typeof mirroredStream> | null = null;
  private chunks: Blob[] = [];
  private startedAt = 0;
  private pausedAt = 0;
  private pausedTotal = 0;

  /** `mirrorFrom`: the playing preview video, to record flipped left-right. */
  constructor(private readonly stream: MediaStream, private readonly mirrorFrom?: HTMLVideoElement) {}

  get state(): RecordingState | 'none' {
    return this.rec?.state ?? 'none';
  }

  get canPause(): boolean {
    return typeof MediaRecorder !== 'undefined' && 'pause' in MediaRecorder.prototype;
  }

  elapsedMs(now = performance.now()): number {
    if (!this.startedAt) return 0;
    const pausedNow = this.pausedAt ? now - this.pausedAt : 0;
    return now - this.startedAt - this.pausedTotal - pausedNow;
  }

  /** Resolves once recording has actually begun (mirroring waits for its first frame). */
  async start(onError: (msg: string) => void): Promise<void> {
    if (typeof MediaRecorder === 'undefined') throw new Error('This browser cannot record video (no MediaRecorder).');
    const mimeType = pickRecorderType();
    let input = this.stream;
    if (this.mirrorFrom) {
      this.mirror = mirroredStream(this.stream, this.mirrorFrom);
      input = this.mirror.stream;
      await Promise.race([this.mirror.ready, new Promise((r) => setTimeout(r, 1500))]);
      // Two more frames so the encoder starts with a picture, not an empty canvas.
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }
    const rec = new MediaRecorder(input, {
      ...(mimeType ? { mimeType } : {}),
      videoBitsPerSecond: 8_000_000,
      audioBitsPerSecond: 128_000,
    });
    this.chunks = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size > 0) this.chunks.push(e.data); };
    rec.onerror = (e) => onError(`Recording error: ${(e as unknown as { error?: Error }).error?.message ?? 'unknown'}`);
    rec.start(1000);
    this.rec = rec;
    this.startedAt = performance.now();
    this.pausedAt = 0;
    this.pausedTotal = 0;
  }

  pause(): void {
    if (this.rec?.state === 'recording') {
      this.rec.pause();
      this.pausedAt = performance.now();
    }
  }

  resume(): void {
    if (this.rec?.state === 'paused') {
      this.rec.resume();
      this.pausedTotal += performance.now() - this.pausedAt;
      this.pausedAt = 0;
    }
  }

  stop(): Promise<Take> {
    const rec = this.rec;
    if (!rec) return Promise.reject(new Error('Not recording.'));
    const durationMs = this.elapsedMs();
    return new Promise((resolve) => {
      rec.onstop = () => {
        const mime = rec.mimeType || pickRecorderType() || 'video/mp4';
        const blob = new Blob(this.chunks, { type: mime.split(';')[0] });
        this.chunks = [];
        this.rec = null;
        this.mirror?.stop();
        this.mirror = null;
        resolve({
          blob,
          mime: blob.type,
          url: URL.createObjectURL(blob),
          durationMs,
          fileName: `TakeOne-${timestamp()}.${extensionFor(mime)}`,
        });
      };
      if (rec.state !== 'inactive') rec.stop();
      else rec.onstop?.(new Event('stop'));
    });
  }
}

function timestamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Hands the video to the iOS share sheet, whose "Save Video" puts it in
 * Photos. Falls back to a download (Files) where file sharing isn't offered.
 */
export async function shareOrDownload(take: Take): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([take.blob], take.fileName, { type: take.mime });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (err) {
      if ((err as DOMException).name === 'AbortError') return 'cancelled';
      // fall through to download
    }
  }
  const a = document.createElement('a');
  a.href = take.url;
  a.download = take.fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  return 'downloaded';
}

/** Keeps the screen awake during a take, where supported (iOS 16.4+). */
export async function keepAwake(): Promise<() => void> {
  try {
    const lock = await (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } })
      .wakeLock?.request('screen');
    return () => { lock?.release().catch(() => undefined); };
  } catch {
    return () => undefined;
  }
}
