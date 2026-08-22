import type { HeroBrandMarkOwnerProps } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { SidebarBrandMarkOwnerProps } from '@deepseek-ai/dsh-client-ui-sidebar/client'

type OfficialBrandMarkProps = HeroBrandMarkOwnerProps & SidebarBrandMarkOwnerProps

/**
 * Render the official CodeBTO {/} bracket logo mark with Light/Dark theme support.
 */
export function OfficialBrandMark({ size = 28, className }: OfficialBrandMarkProps) {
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

/**
 * Render the official CodeBTO wordmark adaptively for Light and Dark themes.
 */
export function OfficialBrandName() {
  return (
    <svg
      viewBox="0 0 220 44"
      width="165"
      height="33"
      fill="none"
      aria-label="CodeBTO - BUILD • TRACK • OPTIMIZE"
      style={{ display: 'inline-block', verticalAlign: 'middle' }}
    >
      <style>{`
        .bto-title-code { fill: #1E1E1E; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, sans-serif; font-weight: 800; font-size: 28px; }
        .bto-title-bto { fill: #009A89; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, sans-serif; font-weight: 900; font-size: 28px; }
        .bto-subtext { fill: #6B7280; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, sans-serif; font-weight: 600; font-size: 8px; letter-spacing: 3px; }

        body[data-ds-dark-theme] .bto-title-code,
        [data-ds-dark-theme] .bto-title-code,
        .dark .bto-title-code { fill: #FFFFFF !important; }

        body[data-ds-dark-theme] .bto-title-bto,
        [data-ds-dark-theme] .bto-title-bto,
        .dark .bto-title-bto { fill: #00D2B8 !important; }

        body[data-ds-dark-theme] .bto-subtext,
        [data-ds-dark-theme] .bto-subtext,
        .dark .bto-subtext { fill: #9CA3AF !important; }

        @media (prefers-color-scheme: dark) {
          body:not([data-ds-light-theme]) .bto-title-code { fill: #FFFFFF !important; }
          body:not([data-ds-light-theme]) .bto-title-bto { fill: #00D2B8 !important; }
          body:not([data-ds-light-theme]) .bto-subtext { fill: #9CA3AF !important; }
        }
      `}</style>
      {/* Title Row: Code + BTO */}
      <text x="0" y="24" className="bto-title-code">Code</text>
      <text x="72" y="24" className="bto-title-bto">BTO</text>
      {/* Subtitle Row: BUILD • TRACK • OPTIMIZE */}
      <text x="1" y="38" className="bto-subtext">BUILD • TRACK • OPTIMIZE</text>
    </svg>
  )
}



