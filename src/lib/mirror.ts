/**
 * Flips a finished take left-right, for front-camera takes saved mirrored.
 *
 * The video is decoded, flipped and re-encoded on the phone (WebCodecs, using
 * the iPhone's hardware encoder) at a higher bitrate than the original, so the
 * second encode isn't visible. The audio is copied over untouched. Nothing
 * leaves the phone.
 */
import type { Take } from './media';

export type Progress = (fraction: number) => void;

interface Job {
  promise: Promise<Blob>;
  progress: number;
  listeners: Set<Progress>;
}

// One job per take, kept outside React so it survives leaving the review
// screen (an upload may still be waiting on it).
const jobs = new Map<Blob, Job>();

/** Starts (or joins) mirroring this take. Rejects if the phone can't do it. */
export function mirroredFile(take: Take, onProgress?: Progress): Promise<Blob> {
  let job = jobs.get(take.blob);
  if (!job) {
    const created: Job = { progress: 0, listeners: new Set(), promise: Promise.resolve(new Blob()) };
    created.promise = flip(take.blob, (f) => {
      created.progress = f;
      created.listeners.forEach((l) => l(f));
    });
    created.promise.catch(() => jobs.delete(take.blob)); // a later attempt can retry
    jobs.set(take.blob, created);
    job = created;
  }
  if (onProgress) {
    job.listeners.add(onProgress);
    onProgress(job.progress);
    const j = job;
    j.promise.finally(() => j.listeners.delete(onProgress)).catch(() => undefined);
  }
  return job.promise;
}

/** Drops a take's mirrored copy once nothing needs it. */
export function forgetMirrored(take: Take): void {
  jobs.delete(take.blob);
}

async function flip(blob: Blob, onProgress: Progress): Promise<Blob> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoDecoder === 'undefined') {
    throw new Error('This browser can’t re-encode video (no WebCodecs).');
  }
  const {
    Input, ALL_FORMATS, BlobSource, Output, Mp4OutputFormat, BufferTarget, Conversion, QUALITY_VERY_HIGH,
  } = await import('mediabunny');
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(blob) });
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const conversion = await Conversion.init({
    input,
    output,
    video: {
      flip: true,
      // Bake the flip into the pixels: editors and social apps ignore flip metadata.
      allowTransformationMetadata: false,
      forceTranscode: true,
      codec: 'avc',
      quality: QUALITY_VERY_HIGH,
      keyFrameInterval: 2,
    },
  });
  // A conversion that dropped the video would still be "valid" (audio only): require the picture.
  if (!conversion.isValid || !conversion.utilizedTracks.some((t) => t.isVideoTrack())) {
    const why = conversion.discardedTracks.map((t) => `${t.track.type}: ${t.reason}`).join(', ');
    throw new Error(`This phone can’t mirror the take${why ? ` (${why})` : ''}.`);
  }
  conversion.onProgress = (p) => onProgress(Math.min(1, Math.max(0, p)));
  await conversion.execute();
  const buffer = output.target.buffer;
  if (!buffer) throw new Error('Mirroring produced no file.');
  onProgress(1);
  return new Blob([buffer], { type: 'video/mp4' });
}
