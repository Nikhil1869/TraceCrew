/** A trace that fails at one pad and reroutes to the next. */
export function Logo() {
  return (
    <span className="flex items-center gap-2">
      <svg aria-hidden viewBox="0 0 32 32" className="size-7" fill="none" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M2 9h10" stroke="var(--fault)" />
        <circle cx="16" cy="9" r="3" stroke="var(--fault)" />
        <path d="M2 9h4l11 13h9" stroke="var(--trace-fill)" />
        <circle cx="28" cy="22" r="2.6" fill="var(--trace-fill)" />
      </svg>
      <span className="text-[17px] font-semibold tracking-tight [font-stretch:112%]">TraceCrew</span>
    </span>
  );
}
