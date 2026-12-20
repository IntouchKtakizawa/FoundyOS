interface BrandMarkProps {
  size?: number;
  className?: string;
}

/** Original FoundyOS monogram: a rounded gradient tile with a geometric F. */
export function BrandMark({ size = 28, className = '' }: BrandMarkProps) {
  return (
    <span
      className={`brand-mark ${className}`}
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.3) }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 32 32" width={size} height={size} focusable="false">
        <path
          d="M10 8.5h12.5v4.2h-7.6v2.9h6.4v4.1h-6.4v4.8H10z"
          fill="currentColor"
        />
        <circle cx="23.4" cy="22.8" r="1.8" fill="currentColor" opacity="0.85" />
      </svg>
    </span>
  );
}
