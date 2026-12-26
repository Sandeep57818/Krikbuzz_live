// Small inline SVG icons (no extra dependencies). Decorative: hidden from screen readers.
const base = (size) => ({ width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': 'true', focusable: 'false' });

export const BallIcon = ({ size = 20 }) => (
  <svg {...base(size)}>
    <circle cx="12" cy="12" r="10.5" fill="#d62839" />
    <path d="M5.2 4.8c3.6 3.1 3.6 11.3 0 14.4M18.8 4.8c-3.6 3.1-3.6 11.3 0 14.4" fill="none" stroke="#fff" strokeWidth="1.2" strokeLinecap="round" />
    <path d="M7 8.5l1.6.7M7.4 12h1.7M7 15.5l1.6-.7M17 8.5l-1.6.7M16.6 12h-1.7M17 15.5l-1.6-.7" stroke="#fff" strokeWidth=".9" strokeLinecap="round" />
  </svg>
);

export const StumpsIcon = ({ size = 20 }) => (
  <svg {...base(size)}>
    <g fill="currentColor">
      <rect x="5" y="7" width="2.4" height="14" rx="1.1" />
      <rect x="10.8" y="7" width="2.4" height="14" rx="1.1" />
      <rect x="16.6" y="7" width="2.4" height="14" rx="1.1" />
      <rect x="4.6" y="4" width="6.4" height="1.8" rx=".9" />
      <rect x="13" y="4" width="6.4" height="1.8" rx=".9" />
    </g>
  </svg>
);

export const BatIcon = ({ size = 20 }) => (
  <svg {...base(size)}>
    <g transform="rotate(35 12 12)">
      <rect x="9" y="1.5" width="6" height="13" rx="2.2" fill="#e3b778" />
      <rect x="11" y="14" width="2" height="8" rx="1" fill="#7a4a21" />
      <rect x="10.4" y="17" width="3.2" height="1.5" fill="#1f1f1f" />
    </g>
  </svg>
);

export const TrophyIcon = ({ size = 20 }) => (
  <svg {...base(size)}>
    <path d="M7 3h10v4a5 5 0 0 1-10 0V3z" fill="currentColor" />
    <path d="M7 4H4v2a3 3 0 0 0 3 3M17 4h3v2a3 3 0 0 1-3 3" fill="none" stroke="currentColor" strokeWidth="1.6" />
    <rect x="10.8" y="12" width="2.4" height="5" fill="currentColor" />
    <rect x="7.5" y="17" width="9" height="2.8" rx="1" fill="currentColor" />
  </svg>
);

export const BellIcon = ({ size = 20 }) => (
  <svg {...base(size)}>
    <path d="M12 3a6 6 0 0 0-6 6v3.5L4.5 16h15L18 12.5V9a6 6 0 0 0-6-6zM10 18.2a2 2 0 0 0 4 0" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round" />
  </svg>
);

export const ChatIcon = ({ size = 20 }) => (
  <svg {...base(size)}>
    <path d="M4 5h16v11H9l-5 4V5z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
  </svg>
);

export const BookIcon = ({ size = 20 }) => (
  <svg {...base(size)}>
    <path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    <path d="M8 8h7M8 12h7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
  </svg>
);
