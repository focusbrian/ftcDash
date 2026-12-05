import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { drawRect, isWindow, moveRect, resizeRect, type Corner, type Rect } from '../lib/crop';

interface Props {
  file: File;
  /** Only the wording changes: a logo is small and square, a robot photo is not. */
  kind: 'logo' | 'robot';
  onCancel: () => void;
  onUse: (cropped: File) => void;
}

interface OrtSession {
  inputNames: string[];
  outputNames: string[];
  run: (feeds: Record<string, unknown>) => Promise<Record<string, { data: Float32Array }>>;
}

interface Ort {
  env: { wasm: { wasmPaths: string; numThreads: number }; logLevel: string };
  InferenceSession: { create: (url: string, options: Record<string, unknown>) => Promise<OrtSession> };
  Tensor: new (type: 'float32', data: Float32Array, dims: number[]) => unknown;
}

/** u2netp: Apache-2.0, 4.6 MB, and quick enough for a dialog. */
const MODEL_SIZE = 320;
const MODEL_MEAN = [0.485, 0.456, 0.406];
const MODEL_SPREAD = [0.229, 0.224, 0.225];
/** Highest resolution the cut-out keeps; the stored robot is 200 px, so this is plenty. */
const CUT_MAX = 1400;
/** Mask values below this fade to fully transparent, which softens the model's hard edge. */
const MASK_FLOOR = 0.35;

// Absolute, because onnxruntime resolves wasmPaths against its own script URL.
function assetUrl(path: string): string {
  return new URL(`${import.meta.env.BASE_URL}${path}`, window.location.href).href;
}

let runtime: Promise<Ort> | null = null;
let session: Promise<OrtSession> | null = null;

function loadRuntime(): Promise<Ort> {
  if (runtime) return runtime;
  runtime = new Promise<Ort>((resolve, reject) => {
    const ready = (window as unknown as { ort?: Ort }).ort;
    if (ready) {
      resolve(ready);
      return;
    }
    const script = document.createElement('script');
    script.src = assetUrl('vendor/ort/ort.wasm.min.js');
    script.async = true;
    script.onload = () => {
      const loaded = (window as unknown as { ort?: Ort }).ort;
      if (loaded) resolve(loaded);
      else reject(new Error('The cut-out runtime did not start.'));
    };
    script.onerror = () =>
      reject(new Error('The cut-out runtime could not be downloaded — check the connection.'));
    document.head.append(script);
  }).catch((error: unknown) => {
    runtime = null;
    throw error;
  });
  return runtime;
}

async function loadSession(): Promise<OrtSession> {
  if (session) return session;
  const ort = await loadRuntime();
  const base = assetUrl('vendor/ort/');
  ort.env.wasm.wasmPaths = base;
  // The site sends no COOP/COEP headers, so the threaded build would refuse to start.
  ort.env.wasm.numThreads = 1;
  ort.env.logLevel = 'error';
  session = ort.InferenceSession.create(assetUrl('models/u2netp.onnx'), {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'all',
  }).catch((error: unknown) => {
    session = null;
    throw error;
  });
  return session;
}

/**
 * Runs the model over **the window**, letterboxed into its square input, and returns that window
 * with everything behind the subject knocked out. Feeding it the window rather than the whole photo
 * is what keeps cables and thin parts: a 2500 px photo squeezed into 320 px loses them, a window
 * does not.
 */
async function cutOut(
  image: HTMLImageElement,
  rect: Rect,
  onStatus: (text: string) => void,
): Promise<HTMLCanvasElement> {
  const ort = await loadRuntime();
  const ready = await loadSession();
  onStatus('Cutting out the window…');

  const size = MODEL_SIZE;
  const fit = Math.min(size / rect.w, size / rect.h);
  const drawnW = Math.max(1, Math.round(rect.w * fit));
  const drawnH = Math.max(1, Math.round(rect.h * fit));
  const dx = Math.round((size - drawnW) / 2);
  const dy = Math.round((size - drawnH) / 2);

  const input = document.createElement('canvas');
  input.width = size;
  input.height = size;
  const inputContext = input.getContext('2d', { willReadFrequently: true });
  if (!inputContext) throw new Error('This browser cannot process images.');
  inputContext.fillStyle = '#808080';
  inputContext.fillRect(0, 0, size, size);
  inputContext.drawImage(image, rect.x, rect.y, rect.w, rect.h, dx, dy, drawnW, drawnH);

  const { data } = inputContext.getImageData(0, 0, size, size);
  const count = size * size;
  const flat = new Float32Array(count * 3);
  for (let pixel = 0; pixel < count; pixel += 1) {
    const at = pixel * 4;
    for (let channel = 0; channel < 3; channel += 1) {
      flat[channel * count + pixel] =
        (data[at + channel]! / 255 - MODEL_MEAN[channel]!) / MODEL_SPREAD[channel]!;
    }
  }

  const results = await ready.run({
    [ready.inputNames[0]!]: new ort.Tensor('float32', flat, [1, 3, size, size]),
  });
  const scores = results[ready.outputNames[0]!]!.data;

  let low = Infinity;
  let high = -Infinity;
  for (const score of scores) {
    if (score < low) low = score;
    if (score > high) high = score;
  }
  const span = high - low || 1;

  // The mask at the model's resolution, softened so the edge is not a hard staircase.
  const mask = document.createElement('canvas');
  mask.width = size;
  mask.height = size;
  const maskContext = mask.getContext('2d');
  if (!maskContext) throw new Error('This browser cannot process images.');
  const maskImage = maskContext.createImageData(size, size);
  for (let pixel = 0; pixel < count; pixel += 1) {
    const value = (scores[pixel]! - low) / span;
    const alpha = Math.min(1, Math.max(0, (value - MASK_FLOOR) / MASK_FLOOR));
    maskImage.data[pixel * 4] = 255;
    maskImage.data[pixel * 4 + 1] = 255;
    maskImage.data[pixel * 4 + 2] = 255;
    maskImage.data[pixel * 4 + 3] = Math.round(alpha * 255);
  }
  maskContext.putImageData(maskImage, 0, 0);

  const scale = Math.min(1, CUT_MAX / Math.max(rect.w, rect.h));
  const outW = Math.max(1, Math.round(rect.w * scale));
  const outH = Math.max(1, Math.round(rect.h * scale));
  const composite = document.createElement('canvas');
  composite.width = outW;
  composite.height = outH;
  const context = composite.getContext('2d');
  if (!context) throw new Error('This browser cannot process images.');
  context.drawImage(image, rect.x, rect.y, rect.w, rect.h, 0, 0, outW, outH);
  context.globalCompositeOperation = 'destination-in';
  context.drawImage(mask, dx, dy, drawnW, drawnH, 0, 0, outW, outH);
  return composite;
}

/** The plain crop: the photo inside the window, nothing removed. */
function cropRegion(image: HTMLImageElement, rect: Rect): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(rect.w));
  canvas.height = Math.max(1, Math.round(rect.h));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser cannot process images.');
  context.drawImage(image, rect.x, rect.y, rect.w, rect.h, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function toBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('That image could not be saved.'));
    }, 'image/png');
  });
}

/**
 * Frames an upload before it is stored: drag a window over the photo to crop it, and **Cut out**
 * removes the background in the browser so a robot photo keeps its transparency.
 */
export function ImageCropDialog({ file, kind, onCancel, onUse }: Props) {
  const imageRef = useRef<HTMLImageElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const cutViewRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<{
    mode: 'new' | 'move' | 'size';
    corner: Corner;
    start: { x: number; y: number };
    rect: Rect | null;
  } | null>(null);
  const selRef = useRef<Rect | null>(null);

  const [url, setUrl] = useState<string | null>(null);
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null);
  const [box, setBox] = useState({ width: 320, height: 320 });
  const [sel, setSel] = useState<Rect | null>(null);
  const [cut, setCut] = useState<HTMLCanvasElement | null>(null);
  const [showingCut, setShowingCut] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [failed, setFailed] = useState(false);

  // Created in an effect so a StrictMode re-mount gets a fresh URL instead of a revoked one.
  useEffect(() => {
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);

  useEffect(() => {
    const measure = () => {
      const element = stageRef.current;
      if (!element) return;
      setBox({
        width: Math.max(80, element.clientWidth || 320),
        height: Math.max(80, Math.min(window.innerHeight * 0.42, 420)),
      });
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  // The stage shows a copy of the cut-out, so it can be swapped for the photo in place.
  useEffect(() => {
    const view = cutViewRef.current;
    if (!view) return;
    if (!cut) {
      view.hidden = true;
      return;
    }
    if (view.width !== cut.width) view.width = cut.width;
    if (view.height !== cut.height) view.height = cut.height;
    const context = view.getContext('2d');
    context?.clearRect(0, 0, view.width, view.height);
    context?.drawImage(cut, 0, 0);
    view.hidden = !showingCut;
  }, [cut, showingCut]);

  const fit = natural
    ? Math.min(box.width / natural.width, box.height / natural.height)
    : 1;
  const shown = natural
    ? {
        width: Math.max(1, Math.round(natural.width * fit)),
        height: Math.max(1, Math.round(natural.height * fit)),
      }
    : null;

  const applySel = (next: Rect | null) => {
    selRef.current = next;
    setSel(next);
    // A window that moved no longer matches the mask, so the cut-out is dropped.
    if (cut) {
      setCut(null);
      setShowingCut(false);
    }
  };

  const toPhoto = (event: ReactPointerEvent) => {
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect || !natural) return { x: 0, y: 0 };
    return {
      x: ((event.clientX - rect.left) / rect.width) * natural.width,
      y: ((event.clientY - rect.top) / rect.height) * natural.height,
    };
  };

  const beginDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!natural || busy) return;
    const target = event.target as HTMLElement;
    const grip = target.closest('[data-grip]') as HTMLElement | null;
    const inside = Boolean(target.closest('[data-window]'));
    dragRef.current = {
      mode: grip ? 'size' : inside ? 'move' : 'new',
      corner: (grip?.dataset.grip ?? 'se') as Corner,
      start: toPhoto(event),
      rect: selRef.current,
    };
    if (!grip && !inside) applySel(null);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const drag = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = dragRef.current;
    if (!state || !natural) return;
    const point = toPhoto(event);
    const dx = point.x - state.start.x;
    const dy = point.y - state.start.y;
    if (state.mode === 'new') applySel(drawRect(state.start, point, natural));
    else if (state.rect) {
      applySel(
        state.mode === 'move'
          ? moveRect(state.rect, dx, dy, natural)
          : resizeRect(state.rect, state.corner, dx, dy, natural),
      );
    }
  };

  const endDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    if (!isWindow(selRef.current)) applySel(null);
  };

  const runCutOut = async () => {
    const image = imageRef.current;
    if (!image || !natural || busy) return;
    const rect = selRef.current ?? { x: 0, y: 0, w: natural.width, h: natural.height };
    setBusy(true);
    setFailed(false);
    setStatus('Loading the cut-out model — 4.6 MB, once per browser…');
    try {
      const mask = await cutOut(image, rect, setStatus);
      setCut(mask);
      setShowingCut(true);
      setStatus('Showing the cut-out — Keep shows the photo again, and Use photo stores it.');
    } catch (error) {
      setFailed(true);
      setStatus(error instanceof Error ? error.message : 'The cut-out could not be made.');
    } finally {
      setBusy(false);
    }
  };

  const use = async () => {
    const image = imageRef.current;
    if (!image || !natural || busy) return;
    setBusy(true);
    try {
      const rect = selRef.current ?? { x: 0, y: 0, w: natural.width, h: natural.height };
      const canvas = showingCut && cut ? cut : cropRegion(image, rect);
      const blob = await toBlob(canvas);
      onUse(new File([blob], `${kind}-crop.png`, { type: 'image/png' }));
    } catch (error) {
      setFailed(true);
      setStatus(error instanceof Error ? error.message : 'That image could not be saved.');
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div
      className="crop"
      role="dialog"
      aria-modal="true"
      aria-label="Crop the image"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div className="crop__panel">
        <div className="crop__head">
          <div>
            <p className="detail__kicker">Before it is stored</p>
            <h2 className="crop__title">Crop the {kind === 'logo' ? 'logo' : 'robot photo'}</h2>
          </div>
          <button type="button" className="button button--small button--ghost" onClick={onCancel}>
            Cancel
          </button>
        </div>

        <div className="crop__stage" ref={stageRef} data-cut={showingCut ? 'yes' : undefined}>
          <div
            className="crop__frame"
            ref={frameRef}
            style={shown ? { width: `${shown.width}px`, height: `${shown.height}px` } : undefined}
            onPointerDown={beginDrag}
            onPointerMove={drag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          >
            {url ? (
              <img
                ref={imageRef}
                className="crop__image"
                src={url}
                alt=""
                draggable={false}
                hidden={showingCut}
                onLoad={(event) =>
                  setNatural({
                    width: event.currentTarget.naturalWidth,
                    height: event.currentTarget.naturalHeight,
                  })
                }
              />
            ) : null}
            <canvas ref={cutViewRef} className="crop__image" hidden />
            {sel && natural && !showingCut ? (
              <div
                className="crop__window"
                data-window
                style={{
                  left: `${(sel.x / natural.width) * 100}%`,
                  top: `${(sel.y / natural.height) * 100}%`,
                  width: `${Math.max(0.5, (sel.w / natural.width) * 100)}%`,
                  height: `${Math.max(0.5, (sel.h / natural.height) * 100)}%`,
                }}
              >
                <span className="crop__grid" />
                {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => (
                  <span key={corner} className={`crop__grip crop__grip--${corner}`} data-grip={corner} />
                ))}
              </div>
            ) : null}
          </div>
        </div>

        <div className="crop__tools">
          <button
            type="button"
            className="button button--small button--ghost"
            aria-pressed={!showingCut}
            disabled={busy || !natural}
            onClick={() => setShowingCut(false)}
          >
            Keep
          </button>
          <button
            type="button"
            className="button button--small button--ghost"
            aria-pressed={showingCut}
            disabled={busy || !natural}
            onClick={() => void runCutOut()}
          >
            {busy ? 'Working…' : 'Cut out'}
          </button>
        </div>

        <p className="crop__hint">
          Drag a window over the {kind === 'logo' ? 'logo' : 'robot'} — the corners resize it and
          dragging inside moves it — and only what is inside it is stored. <strong>Cut out</strong>{' '}
          removes the background in the browser and keeps the transparency in the PNG, so the shape
          follows the subject instead of the photo.
        </p>
        <p className={failed ? 'crop__status crop__status--error' : 'crop__status'} role="status">
          {status}
        </p>

        <div className="crop__actions">
          <button type="button" className="button button--small button--ghost" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className="button button--small"
            disabled={busy || !natural}
            onClick={() => void use()}
          >
            Use photo
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
