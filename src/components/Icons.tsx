type IconProps = { size?: number; className?: string }

export function BoltLogo({ size = 30 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="logo">
      <rect width="64" height="64" rx="15" fill="#0B0D11" />
      <path d="M37 6 18 36h12l-5 22 21-32H34l7-20z" fill="#FF5A43" />
    </svg>
  )
}

export function UploadIcon({ size = 26 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M12 16V4m0 0-5 5m5-5 5 5M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function PlayIcon({ size = 18 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M8 5v14l11-7z" fill="currentColor" />
    </svg>
  )
}

export function PauseIcon({ size = 16 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor" />
    </svg>
  )
}

export function DragIcon({ size = 18 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M9 6 3 12l6 6M15 6l6 6-6 6"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function SoundIcon({ muted, size = 18 }: IconProps & { muted: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M4 9v6h4l5 4V5L8 9H4z"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      {muted ? (
        <path d="M17 9l4 6m0-6-4 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      ) : (
        <path
          d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        />
      )}
    </svg>
  )
}

export function UserIcon({ size = 16 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="8.5" r="3.6" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M4.8 20c.9-3.6 3.8-5.5 7.2-5.5s6.3 1.9 7.2 5.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

export function CheckIcon({ size = 26 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M5 12.5 10 17l9-10"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function CloseIcon({ size = 18 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  )
}

export function GoogleIcon({ size = 20 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.3 0-9.7-3.3-11.3-8l-6.6 5.1C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.3-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z" />
    </svg>
  )
}

export function TikTokIcon({ size = 26 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#25F4EE" d="M15.2 2.5h-2.9v12.4a2.6 2.6 0 1 1-2.6-2.6c.27 0 .53.04.78.12V9.5a5.6 5.6 0 1 0 4.72 5.53V8.7a6.6 6.6 0 0 0 3.9 1.27V7.1a3.9 3.9 0 0 1-3.9-3.9z" transform="translate(-.7 -.6)" />
      <path fill="#FE2C55" d="M15.2 2.5h-2.9v12.4a2.6 2.6 0 1 1-2.6-2.6c.27 0 .53.04.78.12V9.5a5.6 5.6 0 1 0 4.72 5.53V8.7a6.6 6.6 0 0 0 3.9 1.27V7.1a3.9 3.9 0 0 1-3.9-3.9z" transform="translate(.7 .6)" />
      <path fill="#fff" d="M15.2 2.5h-2.9v12.4a2.6 2.6 0 1 1-2.6-2.6c.27 0 .53.04.78.12V9.5a5.6 5.6 0 1 0 4.72 5.53V8.7a6.6 6.6 0 0 0 3.9 1.27V7.1a3.9 3.9 0 0 1-3.9-3.9z" />
    </svg>
  )
}

export function MalaysiaFlag({ size = 16 }: IconProps) {
  const stripes = Array.from({ length: 7 }).map((_, index) => (
    <rect key={index} x="0" y={index * 2.857} width="28" height="1.4285" fill="#CC1B2B" />
  ))

  return (
    <svg
      width={size}
      height={size * 0.714}
      viewBox="0 0 28 20"
      aria-hidden="true"
      className="flag-my"
    >
      <rect width="28" height="20" fill="#fff" />
      {stripes}
      <rect width="14" height="10" fill="#1A2C6B" />
      <circle cx="5.1" cy="5" r="2.7" fill="#FFCC00" />
      <circle cx="6.2" cy="4.6" r="2.35" fill="#1A2C6B" />
      <path
        d="M8.9 2.5l.62 1.5 1.6.13-1.22 1.06.38 1.56-1.38-.86-1.38.86.38-1.56L6.68 4.13l1.6-.13z"
        fill="#FFCC00"
      />
    </svg>
  )
}

export function SparkIcon({ size = 18 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 2l2.2 6.2L20 10l-5.8 1.8L12 18l-2.2-6.2L4 10l5.8-1.8z" fill="currentColor" />
    </svg>
  )
}
