// Small inline icons. Each takes the text color and is 14px square; `className` places it.

export function SparkleIcon({ className = "" }: { className?: string }) {
  return (
    <svg className={`inline size-3.5 flex-none ${className}`} viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d="M6 1.5 7.2 5a1.5 1.5 0 0 0 .9.9L11.5 7 8 8.2a1.5 1.5 0 0 0-.9.9L6 12.5 4.8 9a1.5 1.5 0 0 0-.9-.9L.5 7 4 5.8a1.5 1.5 0 0 0 .9-.9z" fill="currentColor" />
      <path d="M12.5 9.5 13 11l1.5.5-1.5.5-.5 1.5-.5-1.5-1.5-.5 1.5-.5z" fill="currentColor" />
    </svg>
  );
}

export function GlobeIcon({ className = "" }: { className?: string }) {
  return (
    <svg className={`inline size-3.5 flex-none ${className}`} viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeWidth="1.3">
        <circle cx="8" cy="8" r="6.35" />
        <path d="M1.65 8h12.7M8 1.65c-3.6 3.5-3.6 9.2 0 12.7M8 1.65c3.6 3.5 3.6 9.2 0 12.7" />
      </g>
    </svg>
  );
}
