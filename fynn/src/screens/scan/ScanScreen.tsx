/**
 * The camera screen. Three modes:
 * - Barcode: read continuously from the live video, then look the code up
 *   in the user's foods and in Open Food Facts.
 * - Label: photograph a nutrition table or ingredient list; AI reads it and
 *   the result opens in the review screen.
 * - Meal: photograph a plate; AI estimates the foods and portions.
 * A photo from the library works in every mode, so the app stays usable when
 * the camera is not available.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { cleanBarcode, isValidGtin } from '@/domain/barcode';
import { mealForTime, todayISO } from '@/domain/dates';
import { getBarcodeReader } from '@/services/barcodeReader';
import { CameraError, startCamera, type CameraSession } from '@/services/camera';
import { haptic } from '@/services/haptics';
import { makeThumbnail, prepareImage } from '@/services/image';
import { resolveProvider, scanLabel, scanMeal, ScanFailure } from '@/services/ai';
import { AI_SCANNING_ENABLED } from '@/services/features';
import { lookupBarcode, OffError } from '@/services/openFoodFacts';
import { recordLookup } from '@/services/scanStats';
import { navigate, type LogTarget, type ScanMode } from '@/state/router';
import { useApp } from '@/state/store';
import { deviceLanguage } from '@/screens/foods/search';
import { Spinner } from '@/ui/controls';
import { Icon } from '@/ui/Icon';
import { Page, useOverlay } from '@/ui/overlay';
import { findByBarcode } from './catalog';

type Phase =
  | { kind: 'live' }
  | { kind: 'manual' }
  | { kind: 'lookup'; barcode: string }
  | { kind: 'not-found'; barcode: string }
  | { kind: 'reading'; task: 'label' | 'meal'; preview: string }
  | { kind: 'error'; title: string; message: string; retry?: () => void };

type CameraState = { status: 'starting' } | { status: 'on'; session: CameraSession } | { status: 'off'; message?: string };

const ALL_MODES: { value: ScanMode; label: string }[] = [
  { value: 'barcode', label: 'Barcode' },
  { value: 'label', label: 'Label' },
  { value: 'meal', label: 'Meal' },
];
/** Label and meal scans need the paid Claude API, so they only exist when switched on. */
const MODES = AI_SCANNING_ENABLED ? ALL_MODES : ALL_MODES.filter((option) => option.value === 'barcode');

const TITLES: Record<ScanMode, string> = {
  barcode: 'Scan a barcode',
  label: 'Scan a label',
  meal: 'Photo of a meal',
};

const HINTS: Record<ScanMode, string> = {
  barcode: 'Point at the barcode. It is read automatically.',
  label: 'Fit the nutrition table or ingredients in the frame, then tap the shutter.',
  meal: 'Photograph the plate from above, with everything in view.',
};

export function ScanScreen({ mode: initialMode, target }: { mode?: ScanMode; target?: LogTarget }) {
  const { active, close } = useOverlay();
  const settings = useApp((state) => state.settings);
  const customNutrients = useApp((state) => state.customNutrients);
  const [mode, setMode] = useState<ScanMode>(AI_SCANNING_ENABLED ? (initialMode ?? 'barcode') : 'barcode');
  const [phase, setPhase] = useState<Phase>({ kind: 'live' });
  const [camera, setCamera] = useState<CameraState>({ status: 'starting' });
  const [torch, setTorch] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [readerProblem, setReaderProblem] = useState(false);
  const [visible, setVisible] = useState(() => document.visibilityState === 'visible');
  const video = useRef<HTMLVideoElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const abort = useRef<AbortController | undefined>(undefined);
  // A barcode that was not found; a label scanned next gets this code.
  const pendingBarcode = useRef<string | undefined>(undefined);
  const logTarget: LogTarget = target ?? { meal: mealForTime(), date: todayISO() };
  const provider = resolveProvider(settings);

  // --- Camera lifecycle: on while this screen is on top and the app is visible.
  useEffect(() => {
    const onVisibility = () => setVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const wantCamera = active && visible;
  useEffect(() => {
    if (!wantCamera) return;
    const element = video.current;
    if (!element) return;
    let cancelled = false;
    let session: CameraSession | undefined;
    setCamera({ status: 'starting' });
    startCamera(element)
      .then((started) => {
        if (cancelled) {
          started.stop();
          return;
        }
        session = started;
        setCamera({ status: 'on', session: started });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setCamera({ status: 'off', message: error instanceof CameraError ? error.message : 'The camera could not be started.' });
      });
    return () => {
      cancelled = true;
      session?.stop();
      setTorch(false);
    };
  }, [wantCamera]);

  // Cancel any running request when leaving.
  useEffect(() => () => abort.current?.abort(), []);

  // --- Barcode handling --------------------------------------------------------
  const handleBarcode = useCallback(
    async (code: string) => {
      haptic('success');
      const local = findByBarcode(useApp.getState().products, code);
      if (local && Object.keys(local.nutrients.values).length > 0) {
        recordLookup('saved');
        setPhase({ kind: 'live' });
        navigate.sheet({ name: 'log', productId: local.id, target: logTarget, origin: 'barcode' });
        return;
      }
      setPhase({ kind: 'lookup', barcode: code });
      abort.current?.abort();
      const controller = new AbortController();
      abort.current = controller;
      try {
        const result = await lookupBarcode(code, { signal: controller.signal, language: deviceLanguage() });
        if (controller.signal.aborted) return;
        recordLookup(result.status === 'found' ? (result.hasNutrition ? 'found' : 'incomplete') : 'not-found');
        if (result.status === 'found') {
          setPhase({ kind: 'live' });
          navigate.push({
            name: 'review',
            product: local ? { ...result.product, id: local.id } : result.product,
            origin: 'barcode',
            incomplete: !result.hasNutrition,
            target: logTarget,
          });
        } else {
          pendingBarcode.current = code;
          setPhase({ kind: 'not-found', barcode: code });
        }
      } catch (error) {
        if (error instanceof OffError && error.kind === 'aborted') return;
        pendingBarcode.current = code;
        setPhase({
          kind: 'error',
          title: error instanceof OffError && error.kind === 'offline' ? 'You are offline' : 'Lookup failed',
          message: error instanceof Error ? error.message : 'The barcode could not be looked up.',
          retry: () => void handleBarcodeRef.current(code),
        });
      }
    },
    // logTarget is rebuilt each render but only its values matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [logTarget.meal, logTarget.date],
  );
  const handleBarcodeRef = useRef(handleBarcode);
  useLayoutEffect(() => {
    handleBarcodeRef.current = handleBarcode;
  }, [handleBarcode]);

  // Read barcodes from the live video while in barcode mode.
  const session = camera.status === 'on' ? camera.session : undefined;
  useEffect(() => {
    if (mode !== 'barcode' || !session || phase.kind !== 'live' || !active) return;
    let cancelled = false;
    let timer: number | undefined;
    const tick = async () => {
      if (cancelled) return;
      try {
        const reader = await getBarcodeReader();
        const element = video.current;
        if (!cancelled && element && element.readyState >= 2 && element.videoWidth > 0) {
          const code = await reader.detect(element);
          if (cancelled) return;
          if (code) {
            void handleBarcodeRef.current(code);
            return;
          }
        }
      } catch {
        if (!cancelled) setReaderProblem(true);
        return;
      }
      if (!cancelled) timer = window.setTimeout(() => void tick(), 160);
    };
    timer = window.setTimeout(() => void tick(), 350);
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [mode, session, phase.kind, active]);

  // --- AI scans ------------------------------------------------------------------
  const runAiScan = async (task: 'label' | 'meal', source: Blob | HTMLCanvasElement) => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    let preview = '';
    try {
      const prepared = await prepareImage(source, task === 'label' ? 1600 : 1280, 0.85);
      preview = URL.createObjectURL(prepared.blob);
      setPhase({ kind: 'reading', task, preview });
      const options = {
        settings,
        customNutrients,
        language: deviceLanguage(),
        signal: controller.signal,
      };
      if (task === 'label') {
        const [result, thumbnail] = await Promise.all([scanLabel(prepared, options), makeThumbnail(prepared.blob)]);
        if (controller.signal.aborted) return;
        if (!result.recognized) {
          setPhase({
            kind: 'error',
            title: 'No label found',
            message: 'No nutrition table or ingredient list could be read in this photo. Try again closer and with more light.',
          });
          return;
        }
        const barcode = pendingBarcode.current ?? result.product.barcode;
        pendingBarcode.current = undefined;
        setPhase({ kind: 'live' });
        navigate.push({
          name: 'review',
          product: { ...result.product, ...(thumbnail ? { image: thumbnail } : {}), ...(barcode ? { barcode } : {}) },
          origin: 'label-scan',
          scan: result,
          target: logTarget,
        });
      } else {
        const [result, photo] = await Promise.all([scanMeal(prepared, options), makeThumbnail(prepared.blob, 320)]);
        if (controller.signal.aborted) return;
        if (!result.recognized || result.items.length === 0) {
          setPhase({
            kind: 'error',
            title: 'No food recognised',
            message: 'The photo did not show a meal that could be estimated. Try again from above, with the whole plate in view.',
          });
          return;
        }
        setPhase({ kind: 'live' });
        navigate.push({ name: 'mealReview', scan: result, photo, target: logTarget });
      }
    } catch (error) {
      if (controller.signal.aborted || (error instanceof ScanFailure && error.kind === 'cancelled')) {
        setPhase({ kind: 'live' });
        return;
      }
      setPhase({
        kind: 'error',
        title: 'The scan did not work',
        message: error instanceof Error ? error.message : 'Something went wrong while scanning.',
        retry: () => void runAiScan(task, source),
      });
    } finally {
      if (preview) window.setTimeout(() => URL.revokeObjectURL(preview), 60_000);
    }
  };

  const shoot = () => {
    if (!session) {
      fileInput.current?.click();
      return;
    }
    haptic('tap');
    if (mode === 'barcode') {
      // A still frame gets a slower, more thorough search.
      const frame = session.capture(1600);
      setPhase({ kind: 'lookup', barcode: '' });
      void getBarcodeReader()
        .then((reader) => reader.detect(frame))
        .then((code) => {
          if (code) void handleBarcodeRef.current(code);
          else
            setPhase({
              kind: 'error',
              title: 'No barcode found',
              message: 'Hold the barcode flat and well lit inside the frame, or type the number instead.',
            });
        })
        .catch(() => setPhase({ kind: 'error', title: 'Barcode reading is unavailable', message: 'Type the number under the barcode instead.' }));
      return;
    }
    void runAiScan(mode, session.capture(2048));
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (mode === 'barcode') {
      setPhase({ kind: 'lookup', barcode: '' });
      try {
        const reader = await getBarcodeReader();
        const code = await reader.detect(file);
        if (code) void handleBarcodeRef.current(code);
        else
          setPhase({
            kind: 'error',
            title: 'No barcode found',
            message: 'No barcode could be read in this photo. Try a sharper photo, or type the number.',
          });
      } catch {
        setPhase({ kind: 'error', title: 'Barcode reading is unavailable', message: 'Type the number under the barcode instead.' });
      }
      return;
    }
    void runAiScan(mode, file);
  };

  const submitManual = () => {
    const code = cleanBarcode(manualCode);
    if (!/^\d{8,14}$/.test(code)) return;
    setManualCode('');
    void handleBarcodeRef.current(code);
  };

  const changeMode = (next: ScanMode) => {
    if (next === mode) return;
    haptic('tap');
    abort.current?.abort();
    setMode(next);
    setPhase({ kind: 'live' });
  };

  const busy = phase.kind === 'lookup' || phase.kind === 'reading';
  const manualValid = isValidGtin(cleanBarcode(manualCode)) || /^\d{8,14}$/.test(cleanBarcode(manualCode));

  return (
    <Page title={TITLES[mode]} bare className="scan-page">
      <div className="scan" data-mode={mode}>
        <video ref={video} className="scan__video" playsInline muted autoPlay aria-hidden="true" />
        <div className={`scan__frame scan__frame--${mode}`} aria-hidden="true" />

        <header className="scan__top">
          <button type="button" className="scan__round-btn" onClick={close} aria-label="Close scanner">
            <Icon name="close" size={22} strokeWidth={2.4} />
          </button>
          <h1 className="scan__title">{TITLES[mode]}</h1>
          {session?.hasTorch ? (
            <button
              type="button"
              className="scan__round-btn"
              aria-pressed={torch}
              aria-label={torch ? 'Turn the light off' : 'Turn the light on'}
              onClick={() => {
                const next = !torch;
                void session.setTorch(next).then((ok) => {
                  if (ok) setTorch(next);
                });
              }}
            >
              <Icon name="bolt" size={22} filled={torch} />
            </button>
          ) : (
            <span className="scan__round-btn scan__round-btn--ghost" aria-hidden="true" />
          )}
        </header>

        {mode !== 'barcode' && !provider.live ? (
          <button type="button" className="scan__pill" onClick={() => navigate.push({ name: 'ai' })}>
            <Icon name="sparkles" size={16} /> Demo mode: scans return an example. Set up AI
          </button>
        ) : null}

        {phase.kind === 'reading' ? (
          <div className="scan__busy" role="status">
            <img className="scan__still" src={phase.preview} alt="" />
            <div className="scan__busy-card">
              <Spinner light label={phase.task === 'label' ? 'Reading the label' : 'Estimating the meal'} />
              <div className="scan__busy-title">{phase.task === 'label' ? 'Reading the label…' : 'Estimating your meal…'}</div>
              <div className="scan__busy-text">This usually takes a few seconds.</div>
              <button
                type="button"
                className="btn btn--small scan__cancel"
                onClick={() => {
                  abort.current?.abort();
                  setPhase({ kind: 'live' });
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : null}

        <div className="scan__bottom">
          {phase.kind === 'live' ? (
            <p className="scan__hint">
              {camera.status === 'off'
                ? camera.message
                : readerProblem && mode === 'barcode'
                  ? 'Live barcode reading is unavailable right now. Take a photo or type the number.'
                  : HINTS[mode]}
            </p>
          ) : null}

          {phase.kind === 'lookup' ? (
            <div className="scan-card" role="status">
              <Spinner />
              <span>{phase.barcode ? `Looking up ${phase.barcode}…` : 'Reading the barcode…'}</span>
            </div>
          ) : null}

          {phase.kind === 'not-found' ? (
            <div className="scan-card scan-card--column" role="alert">
              <div className="scan-card__title">Not in Open Food Facts yet</div>
              <div className="scan-card__text">
                {AI_SCANNING_ENABLED
                  ? `Barcode ${phase.barcode} is unknown. Scan the nutrition label and Chapsels creates the food for you.`
                  : `Barcode ${phase.barcode} is unknown. Add the label once and Chapsels remembers the food. Tip: copy the nutrition table with Live Text and use Paste label text.`}
              </div>
              <div className="btn-row">
                {AI_SCANNING_ENABLED ? (
                  <button type="button" className="btn btn--small btn--primary" onClick={() => changeMode('label')}>
                    Scan the label
                  </button>
                ) : null}
                <button
                  type="button"
                  className={AI_SCANNING_ENABLED ? 'btn btn--small btn--tinted' : 'btn btn--small btn--primary'}
                  onClick={() => navigate.push({ name: 'productEdit', barcode: phase.barcode })}
                >
                  Add the label
                </button>
              </div>
              <button type="button" className="text-btn" onClick={() => setPhase({ kind: 'live' })}>
                Scan another
              </button>
            </div>
          ) : null}

          {phase.kind === 'error' ? (
            <div className="scan-card scan-card--column" role="alert">
              <div className="scan-card__title">{phase.title}</div>
              <div className="scan-card__text">{phase.message}</div>
              <div className="btn-row">
                {phase.retry ? (
                  <button type="button" className="btn btn--small btn--primary" onClick={phase.retry}>
                    Try again
                  </button>
                ) : null}
                <button type="button" className="btn btn--small btn--tinted" onClick={() => setPhase({ kind: 'live' })}>
                  {phase.retry ? 'Back' : 'OK'}
                </button>
              </div>
              {mode === 'label' ? (
                <button
                  type="button"
                  className="text-btn"
                  onClick={() => navigate.push({ name: 'productEdit', barcode: pendingBarcode.current })}
                >
                  Fill in the label by hand
                </button>
              ) : null}
            </div>
          ) : null}

          {phase.kind === 'manual' ? (
            <form
              className="scan-card scan-card--column"
              onSubmit={(event) => {
                event.preventDefault();
                submitManual();
              }}
            >
              <label className="scan-card__title" htmlFor="manual-barcode">
                Type the barcode number
              </label>
              <input
                id="manual-barcode"
                className="input"
                inputMode="numeric"
                autoComplete="off"
                enterKeyHint="search"
                placeholder="e.g. 8710398500106"
                value={manualCode}
                autoFocus
                onChange={(event) => setManualCode(event.target.value)}
              />
              <div className="btn-row">
                <button type="button" className="btn btn--small btn--tinted" onClick={() => setPhase({ kind: 'live' })}>
                  Cancel
                </button>
                <button type="submit" className="btn btn--small btn--primary" disabled={!manualValid}>
                  Look up
                </button>
              </div>
            </form>
          ) : null}

          {!AI_SCANNING_ENABLED && phase.kind === 'live' ? (
            <button
              type="button"
              className="scan__pill scan__pill--inline"
              onClick={() => navigate.replaceTop({ name: 'importMeal', target: logTarget })}
            >
              <Icon name="receipt" size={16} /> Meal photo? Get a meal code from Claude
            </button>
          ) : null}

          {MODES.length > 1 ? (
          <div className="scan-modes" role="radiogroup" aria-label="What to scan">
            {MODES.map((option) => (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={mode === option.value}
                className="scan-modes__btn"
                onClick={() => changeMode(option.value)}
                disabled={busy}
              >
                {option.label}
              </button>
            ))}
          </div>
          ) : null}

          <div className="scan__controls">
            <button
              type="button"
              className="scan__side-btn"
              aria-label="Choose a photo"
              onClick={() => fileInput.current?.click()}
              disabled={busy}
            >
              <Icon name="image" size={24} />
            </button>
            <button
              type="button"
              className="shutter"
              aria-label={mode === 'barcode' ? 'Read the barcode from a still photo' : 'Take the photo'}
              onClick={shoot}
              disabled={busy || camera.status === 'starting'}
            />
            {mode === 'barcode' ? (
              <button
                type="button"
                className="scan__side-btn scan__side-btn--end"
                aria-label="Type the barcode"
                onClick={() => setPhase({ kind: 'manual' })}
                disabled={busy}
              >
                <Icon name="keyboard" size={24} />
              </button>
            ) : (
              <button
                type="button"
                className="scan__side-btn scan__side-btn--end"
                aria-label="Enter the food by hand"
                onClick={() => navigate.push({ name: 'productEdit', barcode: pendingBarcode.current })}
                disabled={busy}
              >
                <Icon name="edit" size={22} />
              </button>
            )}
          </div>
        </div>

        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            void onFile(file);
          }}
        />
      </div>
    </Page>
  );
}
