import { useEffect } from 'react';
import { useRouter } from '@/state/router';
import { useToasts } from '@/state/toast';
import { Icon } from './Icon';

/** Shows the current toast above the tab bar (or above a page's footer). */
export function ToastHost() {
  const current = useToasts((state) => state.current);
  const dismiss = useToasts((state) => state.dismiss);
  const raised = useRouter((state) => state.overlays.some((overlay) => !overlay.closing));

  useEffect(() => {
    if (!current) return;
    const timer = window.setTimeout(() => dismiss(current.id), current.duration);
    return () => window.clearTimeout(timer);
  }, [current, dismiss]);

  return (
    <div className={`toast-host${raised ? ' toast-host--raised' : ''}`} aria-live="polite" role="status">
      {current ? (
        <div className="toast" key={current.id}>
          {current.tone === 'success' ? (
            <Icon name="check-circle" size={20} className="toast__icon icon--good" />
          ) : current.tone === 'error' ? (
            <Icon name="alert-circle" size={20} className="toast__icon toast__icon--error" />
          ) : null}
          <span className="toast__text">{current.message}</span>
          {current.action ? (
            <button
              type="button"
              className="toast__action"
              onClick={() => {
                current.action?.run();
                dismiss(current.id);
              }}
            >
              {current.action.label}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
