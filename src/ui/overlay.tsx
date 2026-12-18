import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { Icon } from './Icon';

/** What a page or sheet knows about its place in the overlay stack. */
export interface OverlayContextValue {
  /** True while the exit animation plays. */
  closing: boolean;
  /** True while this overlay is the top one (not covered by another). */
  active: boolean;
  /** Closes this overlay. */
  close(): void;
}

export const OverlayContext = createContext<OverlayContextValue>({ closing: false, active: true, close: () => undefined });

export function useOverlay(): OverlayContextValue {
  return useContext(OverlayContext);
}

/** Moves focus into an overlay when it opens and back when it closes. */
function useFocusScope<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    ref.current?.focus({ preventScroll: true });
    return () => {
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  return ref;
}

// ---------------------------------------------------------------------------
// Page: slides in from the right, with a navigation bar.
// ---------------------------------------------------------------------------

export interface PageProps {
  title: string;
  children: ReactNode;
  /** Text next to the back chevron. */
  backLabel?: string;
  /** Called instead of closing, for pages that confirm before leaving. */
  onBack?: () => void;
  /** Button at the right of the navigation bar. */
  action?: ReactNode;
  /** Bar pinned to the bottom, for the main action. */
  footer?: ReactNode;
  className?: string;
  /** Replaces the default padded scroll area entirely. */
  bare?: boolean;
}

export function Page({ title, children, backLabel = 'Back', onBack, action, footer, className, bare }: PageProps) {
  const { closing, close } = useOverlay();
  const ref = useFocusScope<HTMLDivElement>();
  const goBack = onBack ?? close;
  return (
    <div
      ref={ref}
      className={`page${closing ? ' page--closing' : ''}${className ? ` ${className}` : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          goBack();
        }
      }}
    >
      {bare ? (
        children
      ) : (
        <>
          <header className="navbar">
            <div className="navbar__side">
              <button type="button" className="navbar__back" onClick={goBack}>
                <Icon name="chevron-left" size={24} strokeWidth={2.4} />
                <span>{backLabel}</span>
              </button>
            </div>
            <h1 className="navbar__title">{title}</h1>
            <div className="navbar__side navbar__side--end">{action}</div>
          </header>
          <div className="page__scroll">
            <div className="page__inner stack">{children}</div>
          </div>
          {footer ? (
            <footer className="page__footer">
              <div className="page__footer-inner">{footer}</div>
            </footer>
          ) : null}
        </>
      )}
    </div>
  );
}

/** A navigation-bar button, for the `action` slot of a page. */
export function NavAction({ children, onClick, disabled }: { children: ReactNode; onClick(): void; disabled?: boolean }) {
  return (
    <button type="button" className="navbar__action" onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Sheet: slides up from the bottom and can be dragged down to dismiss.
// ---------------------------------------------------------------------------

export interface SheetProps {
  title: string;
  children: ReactNode;
  /** Fills the screen height instead of hugging its content. */
  full?: boolean;
  /** Left side of the header. Defaults to nothing. */
  leading?: ReactNode;
  /** Right side of the header. Defaults to a close button. */
  trailing?: ReactNode;
  footer?: ReactNode;
  /** Set to false for sheets that must be answered (the welcome sheet). */
  dismissible?: boolean;
}

const DISMISS_DISTANCE = 110;
const DISMISS_VELOCITY = 0.7; // px per ms

export function Sheet({ title, children, full, leading, trailing, footer, dismissible = true }: SheetProps) {
  const { closing, close } = useOverlay();
  const ref = useFocusScope<HTMLDivElement>();
  const drag = useRef<{ startY: number; lastY: number; lastTime: number; velocity: number } | undefined>(undefined);

  const onPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      if (!dismissible || (event.target as HTMLElement).closest('button, input, a')) return;
      drag.current = { startY: event.clientY, lastY: event.clientY, lastTime: event.timeStamp, velocity: 0 };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    [dismissible],
  );

  const onPointerMove = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const state = drag.current;
      const sheet = ref.current;
      if (!state || !sheet) return;
      const delta = Math.max(0, event.clientY - state.startY);
      const elapsed = event.timeStamp - state.lastTime;
      if (elapsed > 0) state.velocity = (event.clientY - state.lastY) / elapsed;
      state.lastY = event.clientY;
      state.lastTime = event.timeStamp;
      sheet.style.transition = 'none';
      sheet.style.transform = `translate3d(0, ${delta}px, 0)`;
    },
    [ref],
  );

  const onPointerEnd = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      const state = drag.current;
      const sheet = ref.current;
      drag.current = undefined;
      if (!state || !sheet) return;
      const delta = Math.max(0, event.clientY - state.startY);
      if (delta > DISMISS_DISTANCE || (delta > 24 && state.velocity > DISMISS_VELOCITY)) {
        // The exit animation starts from where the finger let go.
        sheet.style.setProperty('--sheet-drag', `${delta}px`);
        close();
        return;
      }
      sheet.style.transition = 'transform 0.26s cubic-bezier(0.32, 0.72, 0, 1)';
      sheet.style.transform = '';
    },
    [close, ref],
  );

  return (
    <div className={`sheet-layer${closing ? ' sheet-layer--closing' : ''}`}>
      <div className="sheet-backdrop" onClick={dismissible ? close : undefined} aria-hidden="true" />
      <div
        ref={ref}
        className={`sheet${full ? ' sheet--full' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key === 'Escape' && dismissible) {
            event.stopPropagation();
            close();
          }
        }}
      >
        <div
          className="sheet__handle"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
        >
          <div className="sheet__grabber" />
          <div className="sheet__header">
            <div className="navbar__side">{leading}</div>
            <h2 className="sheet__title">{title}</h2>
            <div className="navbar__side navbar__side--end">
              {trailing ??
                (dismissible ? (
                  <button type="button" className="icon-btn" onClick={close} aria-label="Close">
                    <span className="icon-btn icon-btn--filled">
                      <Icon name="close" size={16} strokeWidth={2.6} />
                    </span>
                  </button>
                ) : null)}
            </div>
          </div>
        </div>
        <div className="sheet__scroll">{children}</div>
        {footer ? <div className="sheet__footer">{footer}</div> : null}
      </div>
    </div>
  );
}
