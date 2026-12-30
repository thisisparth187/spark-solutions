const SHADES = ["#262626", "#4b4b4b", "#737373", "#f4f4f4", "#3a3a3a", "#5c5c5c"];

export function shadeFor(slotId) {
  let sum = 0;
  for (const char of slotId) sum += char.charCodeAt(0);
  return SHADES[sum % SHADES.length];
}

export default function Car({ fill }) {
  const glass = fill === "#f4f4f4" ? "#9a9a9a" : "rgba(0,0,0,.42)";
  return (
    <svg viewBox="0 0 60 112" aria-hidden="true" className="carSvg">
      <rect x="4" y="20" width="6" height="15" rx="3" fill="#171717" />
      <rect x="50" y="20" width="6" height="15" rx="3" fill="#171717" />
      <rect x="4" y="78" width="6" height="15" rx="3" fill="#171717" />
      <rect x="50" y="78" width="6" height="15" rx="3" fill="#171717" />
      <path
        d="M14 4 Q30 0 46 4 Q54 7 54 20 L54 92 Q54 106 44 108 L16 108 Q6 106 6 92 L6 20 Q6 7 14 4 Z"
        fill={fill}
      />
      <path d="M13 30 Q30 22 47 30 L45 46 Q30 41 15 46 Z" fill={glass} />
      <rect x="14" y="48" width="32" height="27" rx="5" fill="rgba(255,255,255,.14)" />
      <path d="M15 79 Q30 74 45 79 L47 92 Q30 97 13 92 Z" fill={glass} />
      <rect x="8" y="27" width="5" height="8" rx="2.5" fill={fill} />
      <rect x="47" y="27" width="5" height="8" rx="2.5" fill={fill} />
      <ellipse cx="15" cy="8" rx="5" ry="3" fill="rgba(255,255,255,.75)" />
      <ellipse cx="45" cy="8" rx="5" ry="3" fill="rgba(255,255,255,.75)" />
      <rect x="12" y="103" width="9" height="3.5" rx="1.75" fill="rgba(0,0,0,.35)" />
      <rect x="39" y="103" width="9" height="3.5" rx="1.75" fill="rgba(0,0,0,.35)" />
    </svg>
  );
}
