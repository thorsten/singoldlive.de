/** Zeichen aus der Vorlage: Sonne über der Singold */
export function Logo({ size = 24 }: { size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 26 26">
      <circle cx="13" cy="8" r="5" fill="#E5484D" />
      <path d="M2 18q5.5-4 11 0t11 0M2 24q5.5-4 11 0t11 0" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}
