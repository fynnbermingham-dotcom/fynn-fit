/**
 * GTIN (EAN-8, UPC-A, EAN-13, GTIN-14) helpers. Every retail barcode ends in
 * a check digit, which lets the scanner reject misreads before a lookup.
 */

/** The check digit for a GTIN body (all digits except the last one). */
export function gtinCheckDigit(body: string): number {
  let sum = 0;
  // Weights alternate 3,1,3,1... starting from the rightmost body digit.
  for (let index = 0; index < body.length; index += 1) {
    const digit = body.charCodeAt(body.length - 1 - index) - 48;
    sum += digit * (index % 2 === 0 ? 3 : 1);
  }
  return (10 - (sum % 10)) % 10;
}

export function withCheckDigit(body: string): string {
  return `${body}${gtinCheckDigit(body)}`;
}

/** True for an EAN-8, UPC-A, EAN-13 or GTIN-14 with a correct check digit. */
export function isValidGtin(code: string): boolean {
  if (!/^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(code)) return false;
  const body = code.slice(0, -1);
  return gtinCheckDigit(body) === Number(code.slice(-1));
}

/** Strips spaces and dashes from typed or scanned barcode text. */
export function cleanBarcode(raw: string): string {
  return raw.replace(/[^\d]/g, '');
}

/**
 * Two barcodes are the same product when they match after removing leading
 * zeros (a 12-digit UPC-A and its 13-digit EAN form differ only by a zero).
 */
export function sameBarcode(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return false;
  return a.replace(/^0+/, '') === b.replace(/^0+/, '');
}

/**
 * Expands an 8-digit UPC-E code (the short barcode on small US packages) to
 * the 12-digit UPC-A that shops and product databases use.
 */
export function expandUpcE(code: string): string | undefined {
  if (!/^[01]\d{7}$/.test(code)) return undefined;
  const system = code.charAt(0);
  const digits = code.slice(1, 7);
  const check = code.charAt(7);
  const last = digits.charAt(5);
  let body: string;
  if (last === '0' || last === '1' || last === '2') {
    body = `${digits.slice(0, 2)}${last}0000${digits.slice(2, 5)}`;
  } else if (last === '3') {
    body = `${digits.slice(0, 3)}00000${digits.slice(3, 5)}`;
  } else if (last === '4') {
    body = `${digits.slice(0, 4)}00000${digits.charAt(4)}`;
  } else {
    body = `${digits.slice(0, 5)}0000${last}`;
  }
  const upcA = `${system}${body}${check}`;
  return isValidGtin(upcA) ? upcA : undefined;
}

/**
 * The GTIN inside a GS1 Digital Link QR code, for example
 * `https://id.gs1.org/01/09506000134352/10/ABC` or a brand's own domain
 * with the same `/01/<gtin>` path. Also accepts the bracketed element string
 * `(01)09506000134352` and the raw GS1 QR form `0109506000134352…`. A 14-digit GTIN that starts with 0 is shortened to
 * the 13-digit EAN that product databases use. Returns undefined for any
 * other QR code (for example a link to a promotion).
 */
export function gtinFromDigitalLink(text: string): string | undefined {
  const raw = text.trim();
  let digits: string | undefined;
  const path = /^https?:\/\/[^/?#\s]+(?:\/[^?#\s]*)?\/(?:01|gtin)\/(\d{8,14})(?=[/?#]|$)/i.exec(raw);
  if (path) digits = path[1];
  // Bracketed "(01)…" or the raw GS1 QR form "01…" (no brackets).
  // eslint-disable-next-line no-control-regex -- \x1d is the GS1 group separator
  const element = /^(?:\(01\)\s*|01)(\d{14})(?!\d)|^01(\d{14})(?:\x1d|\d{2,})/.exec(raw);
  if (!digits && element) digits = element[1] ?? element[2];
  if (!digits) return undefined;
  if (digits.length === 14 && digits.startsWith('0')) digits = digits.slice(1);
  return isValidGtin(digits) ? digits : undefined;
}
