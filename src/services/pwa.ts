/**
 * Service worker registration. The worker caches the whole app, so after the
 * first visit Fynn Fit opens and runs workouts without a connection. When a new
 * version has been downloaded the app asks before switching to it, so an
 * update never interrupts something that is being typed.
 */

export interface PwaCallbacks {
  /** A new version is ready; call `apply()` to switch to it (reloads). */
  onUpdateReady(apply: () => void): void;
  /** Everything needed to work offline has been stored. */
  onOfflineReady?(): void;
}

export function registerServiceWorker(callbacks: PwaCallbacks): void {
  if (!import.meta.env.PROD) return;
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  // The registration helper is loaded lazily so a failure (for example in a
  // sandboxed preview that forbids service workers) cannot break start-up.
  import('virtual:pwa-register')
    .then(({ registerSW }) => {
      const update = registerSW({
        onNeedRefresh() {
          callbacks.onUpdateReady(() => void update(true));
        },
        onOfflineReady() {
          callbacks.onOfflineReady?.();
        },
        onRegisteredSW(_url, registration) {
          if (!registration) return;
          // Check for a new version whenever the app comes back to the front.
          document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') void registration.update().catch(() => undefined);
          });
        },
        onRegisterError(error) {
          console.warn('Offline support could not be enabled.', error);
        },
      });
    })
    .catch((error: unknown) => {
      console.warn('Offline support could not be enabled.', error);
    });
}
