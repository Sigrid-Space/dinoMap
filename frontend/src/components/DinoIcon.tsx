import React from 'react';

interface DinoIconProps {
  className?: string;
}

export const DinoIcon: React.FC<DinoIconProps> = ({ className = 'w-8 h-8' }) => (
  <svg
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-label="DinaMap Dino"
  >
    <path d="M22 14 L26 8 L30 14 Z" fill="#10b981" />
    <path d="M18 22 L21 16 L25 22 Z" fill="#10b981" />
    <path d="M14 31 L16 25 L21 30 Z" fill="#10b981" />
    <path
      d="M14 44 C10 44 7 41 6 37 C10 38 13 37 16 33 L20 20 C21 14 26 11 33 11 L43 11 C48 11 52 14 52 19 C52 24 48 27 43 27 L38 27 L38 33 L43 33 C45 33 46 35 45 37 L41 37 L41 44 L44 48 L44 54 L37 54 L37 46 L28 46 L28 54 L21 54 L21 44 Z"
      fill="#34d399"
    />
    <path d="M26 30 L34 30 L34 44 L24 44 Z" fill="#a7f3d0" opacity="0.7" />
    <circle cx="43" cy="17" r="2.5" fill="#0f172a" />
    <circle cx="43.8" cy="16.2" r="0.8" fill="#ffffff" />
    <path
      d="M44 23 Q48 23 50 21"
      stroke="#065f46"
      strokeWidth="2"
      strokeLinecap="round"
    />
  </svg>
);
