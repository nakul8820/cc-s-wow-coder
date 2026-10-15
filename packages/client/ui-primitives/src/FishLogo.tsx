// CodeBTO logo mark primitive; default size 24.

import type { IconProps } from './icons/props.ts'

/**
 * Render the CodeBTO logo mark.
 * @param props.size - width in px (default 24).
 * @param props.className - extra class for layout placement.
 * @returns the logo svg.
 */
export function FishLogo({ size = 24, className }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      className={className}
      aria-label="CodeBTO Logo"
    >
      <style>{`
        .bto-bracket { stroke: #009A89; transition: all 0.3s ease; }
        .bto-slash { stroke: #1E1E1E; transition: all 0.3s ease; }
        .bto-dot { fill: #009A89; transition: all 0.3s ease; }
        
        body[data-ds-dark-theme] .bto-bracket,
        [data-ds-dark-theme] .bto-bracket,
        .dark .bto-bracket {
          stroke: #00E5FF !important;
          filter: drop-shadow(0 0 4px rgba(0, 229, 255, 0.6));
        }
        body[data-ds-dark-theme] .bto-slash,
        [data-ds-dark-theme] .bto-slash,
        .dark .bto-slash {
          stroke: #FFFFFF !important;
        }
        body[data-ds-dark-theme] .bto-dot,
        [data-ds-dark-theme] .bto-dot,
        .dark .bto-dot {
          fill: #00E5FF !important;
          filter: drop-shadow(0 0 6px rgba(0, 229, 255, 0.8));
        }

        @media (prefers-color-scheme: dark) {
          body:not([data-ds-light-theme]) .bto-bracket {
            stroke: #00E5FF !important;
            filter: drop-shadow(0 0 4px rgba(0, 229, 255, 0.6));
          }
          body:not([data-ds-light-theme]) .bto-slash {
            stroke: #FFFFFF !important;
          }
          body:not([data-ds-light-theme]) .bto-dot {
            fill: #00E5FF !important;
            filter: drop-shadow(0 0 6px rgba(0, 229, 255, 0.8));
          }
        }
      `}</style>

      {/* Left Bracket { */}
      <path
        d="M 14,7 C 10,7 9,9 9,13 L 9,17 C 9,19 7,20 4,20 C 7,20 9,21 9,23 L 9,27 C 9,31 10,33 14,33"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="bto-bracket"
      />

      {/* Right Bracket } */}
      <path
        d="M 26,7 C 30,7 31,9 31,13 L 31,17 C 31,19 33,20 36,20 C 33,20 31,21 31,23 L 31,27 C 31,31 30,33 26,33"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="bto-bracket"
      />

      {/* Middle Slash / */}
      <path
        d="M 15.5,27.5 L 24.5,12.5"
        strokeWidth="3"
        strokeLinecap="round"
        className="bto-slash"
      />

      {/* Center Dot */}
      <circle
        cx="20"
        cy="20"
        r="3"
        className="bto-dot"
      />
    </svg>
  )
}
