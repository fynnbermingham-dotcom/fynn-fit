import type { ReactNode } from 'react';

/**
 * Line icons drawn on a 24 x 24 grid with a 2 px stroke, in the spirit of
 * the system icons on iOS. Icons inherit the text colour.
 */
const PATHS = {
  today: (
    <>
      <rect x="3" y="4.5" width="18" height="16.5" rx="4" />
      <path d="M8 2.5v4M16 2.5v4M3 10h18" />
      <circle cx="12" cy="15.3" r="1.4" fill="currentColor" stroke="none" />
    </>
  ),
  insights: <path d="M5 20v-8M12 20V4M19 20v-11" />,
  scan: <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M7.5 12h9" />,
  foods: <path d="M4 3v6a2.5 2.5 0 0 0 2.5 2.5h1A2.5 2.5 0 0 0 10 9V3M7 3v18M20 14V3a5 5 0 0 0-4 5v4.5a1.5 1.5 0 0 0 1.5 1.5H20Zm0 0v7" />,
  settings: (
    <>
      <path d="M4 6h9M19 6h1M4 12h3M13 12h7M4 18h10M20 18h0" />
      <circle cx="16" cy="6" r="2.4" />
      <circle cx="10" cy="12" r="2.4" />
      <circle cx="17" cy="18" r="2.4" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  'chevron-right': <path d="M9 5.5l6.5 6.5L9 18.5" />,
  'chevron-left': <path d="M15 5.5L8.5 12l6.5 6.5" />,
  'chevron-down': <path d="M5.5 9l6.5 6.5L18.5 9" />,
  'chevron-up': <path d="M5.5 15L12 8.5l6.5 6.5" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  trash: <path d="M4 7h16M9.5 7V4.5h5V7M6 7l1 13h10l1-13M10 11v5.5M14 11v5.5" />,
  edit: <path d="M4 20h4L19.5 8.5l-4-4L4 16v4zM13.5 6.5l4 4" />,
  copy: (
    <>
      <rect x="9" y="9" width="11" height="11" rx="2.5" />
      <path d="M5 15V6.5A2.5 2.5 0 0 1 7.5 4H15" />
    </>
  ),
  star: <path d="M12 3.6l2.6 5.2 5.8.9-4.2 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.2-4.1 5.8-.9z" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M20 20l-4.2-4.2" />
    </>
  ),
  camera: (
    <>
      <path d="M4.5 8H7l1.8-2.7h6.4L17 8h2.5A1.5 1.5 0 0 1 21 9.5V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9.5A1.5 1.5 0 0 1 4.5 8z" />
      <circle cx="12" cy="13.5" r="3.4" />
    </>
  ),
  image: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="3.5" />
      <circle cx="8.5" cy="9.5" r="1.6" />
      <path d="M21 15.5l-5-5L6 20" />
    </>
  ),
  barcode: <path d="M4 6v12M7.5 6v12M11 6v12M14 6v12M17.5 6v12M20.5 6v12" />,
  bolt: <path d="M13 2.5L4.5 13.5H11l-1 8 8.5-11H12l1-8z" />,
  receipt: <path d="M5 3h14v18l-2.3-1.6L14.3 21 12 19.4 9.7 21l-2.4-1.6L5 21zM9 8h6M9 12h6" />,
  sparkles: (
    <>
      <path d="M11 3.5l1.9 4.9 4.9 1.9-4.9 1.9L11 17.1l-1.9-4.9-4.9-1.9 4.9-1.9z" />
      <path d="M18.5 14.5l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z" />
    </>
  ),
  warning: <path d="M12 4l9.5 16h-19L12 4zM12 10v4.5M12 17.3v.01" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.5M12 7.7v.01" />
    </>
  ),
  'check-circle': (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 12.4l2.8 2.8L16 9.6" />
    </>
  ),
  'alert-circle': (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v5.5M12 16.3v.01" />
    </>
  ),
  export: <path d="M12 4v11M7 10.5l5 5 5-5M5 20h14" />,
  import: <path d="M12 16V5M7 9.5l5-5 5 5M5 20h14" />,
  share: <path d="M12 15V3M8 6.5L12 2.5l4 4M7 10.5H6a1.5 1.5 0 0 0-1.5 1.5v7.5A1.5 1.5 0 0 0 6 21h12a1.5 1.5 0 0 0 1.5-1.5V12a1.5 1.5 0 0 0-1.5-1.5h-1" />,
  coin: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M15.2 8.7a4.3 4.3 0 1 0 0 6.6M7 11h5.5M7 13.4h4.5" />
    </>
  ),
  flame: <path d="M12 3c.8 3.6 5 5.3 5 10a5 5 0 0 1-10 0c0-1.7.7-3 1.7-4 .3 1.5 1.1 2.3 2.1 2.6C10.3 9 10.8 5.5 12 3z" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.2 2" />
    </>
  ),
  more: <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth={3} />,
  lock: (
    <>
      <rect x="5" y="11" width="14" height="10" rx="2.5" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </>
  ),
  key: (
    <>
      <circle cx="8" cy="15.5" r="4" />
      <path d="M11 12.5l9-9M17 6.5l2.5 2.5M14 9.5l2 2" />
    </>
  ),
  refresh: <path d="M20 11.5A8 8 0 0 0 6.3 6.3L4 8.5M4 4v4.5h4.5M4 12.5a8 8 0 0 0 13.7 5.2L20 15.5M20 20v-4.5h-4.5" />,
  target: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" />
    </>
  ),
  keyboard: (
    <>
      <rect x="2.5" y="6" width="19" height="12" rx="2.5" />
      <path d="M6.5 10h.01M10 10h.01M14 10h.01M17.5 10h.01M7.5 14h9" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18" />
    </>
  ),
  database: (
    <>
      <ellipse cx="12" cy="6" rx="8" ry="3" />
      <path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" />
    </>
  ),
  phone: (
    <>
      <rect x="7" y="2.5" width="10" height="19" rx="2.5" />
      <path d="M11 18h2" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
    </>
  ),
  ruler: <path d="M3 8.5h18v7H3zM7 8.5v3M11 8.5v4M15 8.5v3M19 8.5v0" />,
  list: <path d="M4 7h16M4 12h11M4 17h14" />,
  flask: <path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3M7.5 15h9" />,
  tag: (
    <>
      <path d="M3.5 12V4.5H11l9.5 9.5-7.5 7.5L3.5 12z" />
      <circle cx="8" cy="9" r="1.3" fill="currentColor" stroke="none" />
    </>
  ),
  bookmark: <path d="M7 3.5h10a1 1 0 0 1 1 1V21l-6-4-6 4V4.5a1 1 0 0 1 1-1z" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;

export interface IconProps {
  name: IconName;
  /** Width and height in pixels. */
  size?: number;
  /** Fills the shape with the current colour (used for the filled star). */
  filled?: boolean;
  className?: string;
  /** Accessible name. Without one the icon is hidden from screen readers. */
  label?: string;
  strokeWidth?: number;
}

export function Icon({ name, size = 22, filled = false, className, label, strokeWidth = 2 }: IconProps) {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}
