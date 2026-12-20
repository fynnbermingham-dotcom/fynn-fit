import { drawScaled } from './image';

export type CameraErrorKind = 'unsupported' | 'insecure' | 'denied' | 'not-found' | 'in-use' | 'unknown';

export class CameraError extends Error {
  constructor(
    readonly kind: CameraErrorKind,
    message: string,
  ) {
    super(message);
    this.name = 'CameraError';
  }
}

const MESSAGES: Record<CameraErrorKind, string> = {
  unsupported: 'This browser cannot open the camera here. You can still choose a photo.',
  insecure: 'The camera only works on a secure (https) address. You can still choose a photo.',
  denied: 'Camera access is switched off for this app. Allow it in Settings, or choose a photo instead.',
  'not-found': 'No camera was found on this device. You can still choose a photo.',
  'in-use': 'The camera is being used by another app. Close it and try again, or choose a photo.',
  unknown: 'The camera could not be started. You can still choose a photo.',
};

function toCameraError(error: unknown): CameraError {
  const name = error instanceof DOMException || error instanceof Error ? error.name : '';
  let kind: CameraErrorKind = 'unknown';
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') kind = 'denied';
  else if (name === 'NotFoundError' || name === 'OverconstrainedError' || name === 'DevicesNotFoundError') kind = 'not-found';
  else if (name === 'NotReadableError' || name === 'AbortError' || name === 'TrackStartError') kind = 'in-use';
  return new CameraError(kind, MESSAGES[kind]);
}

interface TorchCapabilities extends MediaTrackCapabilities {
  torch?: boolean;
}

export interface CameraSession {
  readonly stream: MediaStream;
  /** True when the device lets the page switch the flashlight on. */
  readonly hasTorch: boolean;
  setTorch(on: boolean): Promise<boolean>;
  /** The current video frame, scaled so its long edge fits `maxEdge`. */
  capture(maxEdge: number): HTMLCanvasElement;
  stop(): void;
}

/**
 * Starts the rear camera and plays it in the given video element.
 * Rejects with a `CameraError` whose message can be shown as is.
 */
export async function startCamera(video: HTMLVideoElement): Promise<CameraSession> {
  if (typeof navigator === 'undefined' || typeof navigator.mediaDevices?.getUserMedia !== 'function') {
    const insecure = typeof window !== 'undefined' && window.isSecureContext === false;
    const kind: CameraErrorKind = insecure ? 'insecure' : 'unsupported';
    throw new CameraError(kind, MESSAGES[kind]);
  }

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1920 },
        height: { ideal: 1080 },
      },
    });
  } catch (error) {
    throw toCameraError(error);
  }

  // iOS only plays camera video inline when these are set before `play()`.
  video.setAttribute('playsinline', '');
  video.muted = true;
  video.autoplay = true;
  video.srcObject = stream;
  try {
    await video.play();
  } catch {
    // Autoplay can be refused until the first tap; the stream is still live
    // and the element starts as soon as the user interacts.
  }

  const track = stream.getVideoTracks()[0];
  let hasTorch = false;
  try {
    hasTorch = (track?.getCapabilities?.() as TorchCapabilities | undefined)?.torch === true;
  } catch {
    hasTorch = false;
  }

  return {
    stream,
    hasTorch,
    async setTorch(on: boolean): Promise<boolean> {
      if (!track || !hasTorch) return false;
      try {
        await track.applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] });
        return true;
      } catch {
        return false;
      }
    },
    capture(maxEdge: number): HTMLCanvasElement {
      return drawScaled(video, maxEdge);
    },
    stop(): void {
      for (const mediaTrack of stream.getTracks()) mediaTrack.stop();
      if (video.srcObject === stream) video.srcObject = null;
    },
  };
}
