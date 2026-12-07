import React from 'react';
import { CustomIcon, NodeKind, NodeRole } from '../types/topology';

interface NodeIconProps {
  role: NodeRole;
  kind: NodeKind;
  customIcon?: CustomIcon;
  size?: number;
}

export const NodeIcon: React.FC<NodeIconProps> = ({
  role,
  kind,
  customIcon,
  size = 46,
}) => {
  const half = size / 2;

  const ringColor =
    kind === 'backbone'
      ? '#38bdf8'
      : kind === 'uplink'
        ? '#f59e0b'
        : '#a855f7';

  if (customIcon) {
    return (
      <g>
        <circle
          r={half + 4}
          fill="#0f172a"
          stroke={ringColor}
          strokeWidth={2.5}
        />
        <image
          href={customIcon.data_url}
          x={-half + 4}
          y={-half + 4}
          width={size - 8}
          height={size - 8}
          preserveAspectRatio="xMidYMid meet"
        />
      </g>
    );
  }

  if (role === 'switch') {
    return (
      <g>
        <rect
          x={-half}
          y={-half * 0.72}
          width={size}
          height={size * 0.72 * 2}
          rx={8}
          fill="#0f172a"
          stroke={ringColor}
          strokeWidth={2.5}
        />
        {/* Bidirectional switch arrows */}
        <path
          d="M-12 -5 L8 -5 M4 -9 L9 -5 L4 -1 M12 5 L-8 5 M-4 1 L-9 5 L-4 9"
          stroke="#e2e8f0"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      </g>
    );
  }

  if (role === 'endpoint') {
    return (
      <g>
        <rect
          x={-half}
          y={-half}
          width={size}
          height={size}
          rx={10}
          fill="#0f172a"
          stroke={ringColor}
          strokeWidth={2.5}
        />
        {/* Server / Endpoint stack */}
        <rect x={-11} y={-10} width={22} height={7} rx={2} fill="#334155" stroke="#cbd5e1" strokeWidth={1.3} />
        <rect x={-11} y={1} width={22} height={7} rx={2} fill="#334155" stroke="#cbd5e1" strokeWidth={1.3} />
        <circle cx={-6} cy={-6.5} r={1.3} fill="#22c55e" />
        <circle cx={-6} cy={4.5} r={1.3} fill="#38bdf8" />
      </g>
    );
  }

  // Default: Router
  return (
    <g>
      <circle
        r={half}
        fill="#0f172a"
        stroke={ringColor}
        strokeWidth={2.5}
      />
      {/* Classic router cross-arrows */}
      <path
        d="M-11 0 L-3 0 M-6 -3 L-3 0 L-6 3 M11 0 L3 0 M6 -3 L3 0 L6 3 M0 -11 L0 -3 M-3 -6 L0 -3 L3 -6 M0 11 L0 3 M-3 6 L0 3 L3 6"
        stroke="#e2e8f0"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
      />
    </g>
  );
};
