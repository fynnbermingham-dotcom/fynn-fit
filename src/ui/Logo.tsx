/**
 * The Hoes! mark: two crossed oars on the boathouse wall. The same drawing
 * makes the PWA icons (scripts/generate-icons.mjs).
 */
export function Logo({ size = 72, className }: { size?: number; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 512 512" role="img" aria-label="Hoes!">
      <rect width="512" height="512" rx="112" fill="#8a2f1a" />
      <path d="M0 128H512M0 256H512M0 384H512" stroke="#5e1f10" strokeWidth="7" />
      <g transform="translate(256 262) rotate(38)">
        <rect x="-15" y="-60" width="30" height="262" rx="8" fill="#e9c792" />
        <path d="M-54-190Q-54-212-32-212H40Q60-212 60-192V-70Q60-44 30-40L14-12H-14L-26-40Q-54-46-54-74Z" fill="#f4b81f" />
        <path d="M-54-92L60-178V-112L-36-42Q-54-50-54-74Z" fill="#173f63" />
      </g>
      <g transform="translate(256 262) rotate(-38) scale(-1 1)">
        <rect x="-15" y="-60" width="30" height="262" rx="8" fill="#e9c792" />
        <path d="M-54-190Q-54-212-32-212H40Q60-212 60-192V-70Q60-44 30-40L14-12H-14L-26-40Q-54-46-54-74Z" fill="#fff3d8" />
        <path d="M-54-158H60V-100H-54Z" fill="#d9381f" />
      </g>
    </svg>
  );
}

/** The enamel sign with the app's name. */
export function Sign() {
  return <span className="sign">Hoes!</span>;
}
