/** A camera-lens illustration (white body, dark glass, green "ready" light), for hero cards and the app icon. */
export default function Lens({ size = 150 }: { size?: number }) {
  return (
    <svg className="lens-art" viewBox="0 0 160 160" width={size} height={size} aria-hidden>
      <defs>
        <radialGradient id="body" cx="38%" cy="30%" r="75%">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset=".7" stopColor="#e3e5e3" />
          <stop offset="1" stopColor="#b9bdb9" />
        </radialGradient>
        <radialGradient id="glass" cx="40%" cy="35%" r="70%">
          <stop offset="0" stopColor="#4b6bb0" />
          <stop offset=".45" stopColor="#1b2540" />
          <stop offset="1" stopColor="#07090f" />
        </radialGradient>
      </defs>
      <circle cx="80" cy="82" r="66" fill="rgba(0,0,0,.12)" />
      <circle cx="80" cy="78" r="66" fill="url(#body)" />
      <circle cx="80" cy="78" r="44" fill="#d5d8d5" />
      <circle cx="80" cy="78" r="36" fill="#2a2e30" />
      <circle cx="80" cy="78" r="27" fill="url(#glass)" />
      <circle cx="70" cy="68" r="7" fill="rgba(255,255,255,.55)" />
      <circle cx="80" cy="26" r="3.2" fill="#38d36b" />
    </svg>
  );
}
