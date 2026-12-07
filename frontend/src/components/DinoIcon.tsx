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
    <path
      d="M12 42
         C7 42 5 38 6 34
         C9 36 13 35 16 31
         C19 27 21 21 23 16
         C25 11 30 9 37 9
         L44 9
         C50 9 54 13 54 19
         C54 25 50 28 44 28
         L39 28
         L39 33
         L43 33
         C45 33 46 34.5 46 36
         C46 37.5 45 39 43 39
         L39 39
         L39 53
         C39 55 37.5 56 35.5 56
         C33.5 56 32 55 32 53
         L32 46
         L26 46
         L26 53
         C26 55 24.5 56 22.5 56
         C20.5 56 19 55 19 53
         L19 45
         C17 43 14 42 12 42 Z"
      fill="#34d399"
    />
    <path
      d="M27 30
         C27 29 28 28 29.5 28
         L34 28
         L34 44
         C34 45 32.5 45.5 30.5 45.5
         C28.5 45.5 27 44.5 27 43 Z"
      fill="#a7f3d0"
      opacity="0.7"
    />
    <circle cx="44" cy="17" r="2.6" fill="#0f172a" />
    <circle cx="44.8" cy="16.2" r="0.9" fill="#ffffff" />
    <path
      d="M44 23 Q48 23.5 50.5 21.5"
      stroke="#065f46"
      strokeWidth="2"
      strokeLinecap="round"
    />
  </svg>
);
