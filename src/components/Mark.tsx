/** The TakeOne mark: a lens ring around a record dot. */
export default function Mark({ size = 30 }: { size?: number }) {
  return (
    <svg className="mark" viewBox="0 0 32 32" width={size} height={size} aria-hidden>
      <circle cx="16" cy="16" r="13" fill="none" stroke="currentColor" strokeWidth="1" />
      <circle cx="16" cy="16" r="9.5" fill="none" stroke="currentColor" strokeWidth=".6" opacity=".7" />
      <circle cx="16" cy="16" r="4" fill="var(--wax)" />
    </svg>
  );
}
