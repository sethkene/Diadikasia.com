import React from 'react';

export interface SplashProps {
  fadingOut?: boolean;
}

export const Splash: React.FC<SplashProps> = ({ fadingOut = false }) => {
  return (
    <div
      className={fadingOut ? 'splash splash-fade-out' : 'splash'}
      id="splash"
      aria-hidden={fadingOut || undefined}
    >
      <svg className="ecg" viewBox="0 0 250 80" fill="none">
        <path
          pathLength={1}
          d="M0 40 H80 L92 40 L102 12 L116 66 L128 40 H250"
          stroke="#1a9db3"
          strokeWidth={3}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      <svg className="logo" viewBox="0 0 248 320" fill="none">
        <defs>
          <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#1e5fb4" />
            <stop offset="1" stopColor="#19a9b8" />
          </linearGradient>
        </defs>
        <path
          d="M124 0 L248 31 V156 C248 235 190 290 124 320 C58 290 0 235 0 156 V31 Z"
          fill="url(#g)"
        />
        <path
          className="cross"
          d="M131 31 H157 V57 H183 V83 H157 V110 H131 V83 H104 V57 H131 Z"
          fill="#fff"
        />
        <g
          stroke="#fff"
          strokeWidth={9}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path
            className="steth"
            pathLength={1}
            d="M56 115 V136 C56 162 72 186 96 199 C116 218 150 228 176 218 C196 210 208 194 213 180"
          />
          <path className="steth" pathLength={1} d="M107 115 V150" />
          <circle cx="218" cy="168" r="12" />
          <path
            className="heart"
            d="M146 205 C128 192 108 178 104 160 C101 146 112 136 124 137 C134 138 142 144 146 152 C150 144 158 138 168 137 C181 136 192 147 189 162 C185 179 164 192 146 205 Z"
            fill="#e5213f"
          />
        </g>
      </svg>

      <div className="rg"></div>
      <div className="rg"></div>
    </div>
  );
};
