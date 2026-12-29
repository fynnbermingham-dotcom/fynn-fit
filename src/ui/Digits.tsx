/** Clock digits in fixed-width cells: the sign lettering has no tabular figures, so plain text would jump every second. */
export function Digits({ value, className }: { value: string; className?: string }) {
  return (
    <span className={`digits${className ? ` ${className}` : ''}`}>
      <span className="sr-only">{value}</span>
      {[...value].map((char, index) => (
        <span key={index} aria-hidden="true" className={/\d/.test(char) ? 'digits__cell' : 'digits__mark'}>
          {char}
        </span>
      ))}
    </span>
  );
}
