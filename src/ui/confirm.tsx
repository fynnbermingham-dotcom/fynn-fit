/**
 * iOS-style alerts and action sheets, rendered by the app instead of
 * `window.confirm` (which looks foreign in a Home Screen app and blocks).
 */
import { useEffect, useRef, type KeyboardEvent } from 'react';
import { create } from 'zustand';
import { haptic } from '@/services/haptics';

export interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel: string;
  cancelLabel?: string;
  /** Shows the confirm button in red, for deleting things. */
  destructive?: boolean;
}

export interface SheetAction {
  label: string;
  destructive?: boolean;
  run(): void;
}

export interface ActionSheetOptions {
  title?: string;
  message?: string;
  actions: SheetAction[];
}

type Dialog =
  | ({ kind: 'confirm'; id: number; resolve(ok: boolean): void } & ConfirmOptions)
  | ({ kind: 'actions'; id: number } & ActionSheetOptions);

interface DialogState {
  dialog: Dialog | undefined;
  open(dialog: Dialog): void;
  close(): void;
}

let nextId = 1;

const useDialogs = create<DialogState>()((set, get) => ({
  dialog: undefined,
  open(dialog) {
    const previous = get().dialog;
    // A new dialog replaces an open one; the old question counts as cancelled.
    if (previous?.kind === 'confirm') previous.resolve(false);
    set({ dialog });
  },
  close() {
    set({ dialog: undefined });
  },
}));

/** Asks a yes/no question. Resolves to true when confirmed. */
export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  if (options.destructive) haptic('warning');
  return new Promise((resolve) => {
    useDialogs.getState().open({ kind: 'confirm', id: nextId++, resolve, ...options });
  });
}

/** Shows a list of choices that slides up from the bottom. */
export function actionSheet(options: ActionSheetOptions): void {
  useDialogs.getState().open({ kind: 'actions', id: nextId++, ...options });
}

export function DialogHost() {
  const dialog = useDialogs((state) => state.dialog);
  const close = useDialogs((state) => state.close);
  const firstButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!dialog) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
    firstButton.current?.focus({ preventScroll: true });
    return () => {
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, [dialog]);

  if (!dialog) return null;

  const cancel = () => {
    if (dialog.kind === 'confirm') dialog.resolve(false);
    close();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      cancel();
    }
  };

  if (dialog.kind === 'confirm') {
    return (
      <div className="dialog-layer" onKeyDown={onKeyDown}>
        <div className="dialog-backdrop" onClick={cancel} aria-hidden="true" />
        <div
          className="alert"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby={`alert-title-${dialog.id}`}
          aria-describedby={dialog.message ? `alert-message-${dialog.id}` : undefined}
        >
          <div className="alert__body">
            <h2 className="alert__title" id={`alert-title-${dialog.id}`}>
              {dialog.title}
            </h2>
            {dialog.message ? (
              <p className="alert__message" id={`alert-message-${dialog.id}`}>
                {dialog.message}
              </p>
            ) : null}
          </div>
          <div className="alert__actions">
            <button type="button" className="alert__btn" onClick={cancel} ref={firstButton}>
              {dialog.cancelLabel ?? 'Cancel'}
            </button>
            <button
              type="button"
              className={`alert__btn alert__btn--strong${dialog.destructive ? ' alert__btn--danger' : ''}`}
              onClick={() => {
                dialog.resolve(true);
                close();
              }}
            >
              {dialog.confirmLabel}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="dialog-layer dialog-layer--bottom" onKeyDown={onKeyDown}>
      <div className="dialog-backdrop" onClick={cancel} aria-hidden="true" />
      <div className="action-sheet" role="dialog" aria-modal="true" aria-label={dialog.title ?? 'Choose an action'}>
        <div className="action-sheet__group">
          {dialog.title || dialog.message ? (
            <div className="action-sheet__head">
              {dialog.title ? <div className="action-sheet__title">{dialog.title}</div> : null}
              {dialog.message ? <div className="action-sheet__message">{dialog.message}</div> : null}
            </div>
          ) : null}
          {dialog.actions.map((action, index) => (
            <button
              key={action.label}
              type="button"
              ref={index === 0 ? firstButton : undefined}
              className={`action-sheet__btn${action.destructive ? ' action-sheet__btn--danger' : ''}`}
              onClick={() => {
                close();
                action.run();
              }}
            >
              {action.label}
            </button>
          ))}
        </div>
        <button type="button" className="action-sheet__btn action-sheet__btn--cancel" onClick={cancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
