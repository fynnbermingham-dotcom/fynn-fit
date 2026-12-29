/**
 * The app mark: the C from the Chapsels sign with a bite taken out of it. The
 * same drawing is used for the PWA icons (see scripts/generate-icons.mjs).
 */
const LETTER_C =
  'M51 263Q51 323 72 393Q118 543 211 610Q304 676 410 676Q467 676 511 659Q555 642 592 610L619 631Q646 652 664 660Q683 668 706 668Q731 668 746 657Q761 646 761 625Q761 614 757 603L701 447Q692 420 680 409Q667 398 642 398Q616 398 600 416Q583 435 562 480Q538 527 523 542Q508 557 479 557Q438 557 400 506Q362 456 331 355Q305 270 305 213Q305 163 324 138Q343 114 375 114Q422 114 452 135Q483 156 515 192Q535 214 548 224Q560 235 574 235Q592 235 612 217Q632 199 631 181Q632 159 596 113Q559 67 494 30Q430 -6 348 -6Q264 -6 197 25Q130 56 90 116Q51 177 51 263Z';

export function Logo({ size = 72, className }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 512 512" role="img" aria-label="Chapsels">
      <rect width="512" height="512" rx="112" fill="#d9381f" />
      <path d={LETTER_C} fill="#fff3d8" transform="translate(45 431) scale(0.52 -0.52)" />
      <g fill="#d9381f">
        <circle cx="428" cy="112" r="42" />
        <circle cx="384" cy="150" r="30" />
        <circle cx="430" cy="178" r="30" />
      </g>
    </svg>
  );
}

/** The enamel sign with the app's name. */
export function Sign({ large }: { large?: boolean }) {
  return <span className={`sign${large ? ' sign--large' : ''}`}>Chapsels</span>;
}
