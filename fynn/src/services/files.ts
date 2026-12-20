import { isIOS } from './platform';

export interface SaveResult {
  /** How the file left the app. */
  method: 'share' | 'download';
  /** True when the share sheet was closed without saving. */
  cancelled?: boolean;
}

/**
 * Hands a generated file to the user. On iPhone the share sheet is used
 * ("Save to Files", AirDrop, Mail ...), which is the dependable route for a
 * Home Screen web app; elsewhere the file is downloaded.
 *
 * Call this directly from a tap handler: both routes need a user gesture.
 */
export async function saveFile(name: string, content: string, mimeType: string): Promise<SaveResult> {
  // A byte order mark makes Excel read CSV files as UTF-8.
  const body = mimeType.startsWith('text/csv') ? `\uFEFF${content}` : content;
  const blob = new Blob([body], { type: mimeType });

  if (isIOS() && typeof navigator.share === 'function' && typeof navigator.canShare === 'function') {
    try {
      const file = new File([blob], name, { type: mimeType.split(';')[0] });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: name });
        return { method: 'share' };
      }
    } catch (error) {
      // The user closing the share sheet is not an error.
      if (error instanceof DOMException && error.name === 'AbortError') return { method: 'share', cancelled: true };
      // Anything else: fall through to a normal download.
    }
  }

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return { method: 'download' };
}

export function readFileText(file: Blob): Promise<string> {
  if (typeof file.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read the file'));
    reader.readAsText(file);
  });
}
