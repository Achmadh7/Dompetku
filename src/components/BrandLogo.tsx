interface BrandLogoProps {
  size?: number
  /** 'badge' fills its own Aegean Cerulean rounded tile; 'glyph' renders the inner wallet mark cleanly inside an existing badge. */
  variant?: 'badge' | 'glyph'
  className?: string
}

export function BrandLogo({ size = 32, variant = 'badge', className }: BrandLogoProps) {
  if (variant === 'glyph') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="16 20 88 80"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={className}
        aria-hidden="true"
      >
        <path
          d="M27 42 C27 32.5 34.5 26 44 26 L77 26 C81.4 26 85 29.6 85 34 L85 40 L27 40 Z"
          fill="#7DD3FC"
        />
        <rect x="23" y="36" width="74" height="58" rx="18" fill="#FFFFFF" />
        <path
          d="M68 53 L97 53 L97 77 L68 77 C61.4 77 56 71.6 56 65 C56 58.4 61.4 53 68 53 Z"
          fill="#0C4A6E"
        />
        <circle cx="69" cy="65" r="5.5" fill="#38BDF8" />
      </svg>
    )
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect width="120" height="120" rx="28" fill="#0369A1" />
      <path
        d="M27 42 C27 32.5 34.5 26 44 26 L77 26 C81.4 26 85 29.6 85 34 L85 40 L27 40 Z"
        fill="#7DD3FC"
      />
      <rect x="23" y="36" width="74" height="58" rx="18" fill="#FFFFFF" />
      <path
        d="M68 53 L97 53 L97 77 L68 77 C61.4 77 56 71.6 56 65 C56 58.4 61.4 53 68 53 Z"
        fill="#0C4A6E"
      />
      <circle cx="69" cy="65" r="5.5" fill="#38BDF8" />
    </svg>
  )
}
