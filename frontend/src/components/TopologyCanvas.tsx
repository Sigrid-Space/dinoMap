import React, { useRef, useState } from 'react';
import {
  BackgroundImage,
  BackgroundShape,
  CustomIcon,
  EditorTool,
  ManualNode,
  MapLink,
  MapNode,
} from '../types/topology';
import { NodeIcon } from './DefaultIcons';

interface TopologyCanvasProps {
  nodes: MapNode[];
  links: MapLink[];
  backgroundImages: BackgroundImage[];
  backgroundShapes: BackgroundShape[];
  customIcons: CustomIcon[];
  backboneLocked: boolean;
  activeTool: EditorTool;
  selectedNodeId: string | null;
  selectedLinkId: string | null;
  selectedShapeId: string | null;
  selectedImageId: string | null;
  pendingLinkSource: string | null;
  onSelectNode: (id: string | null) => void;
  onSelectLink: (id: string | null) => void;
  onSelectShape: (id: string | null) => void;
  onSelectImage: (id: string | null) => void;
  onMoveNode: (id: string, x: number, y: number, commit: boolean) => void;
  onMoveShape: (id: string, x: number, y: number, commit: boolean) => void;
  onMoveImage: (id: string, x: number, y: number, commit: boolean) => void;
  onCanvasCreate: (x: number, y: number) => void;
  onConnectNodeClick: (nodeId: string) => void;
}

export const TopologyCanvas: React.FC<TopologyCanvasProps> = ({
  nodes,
  links,
  backgroundImages,
  backgroundShapes,
  customIcons,
  backboneLocked,
  activeTool,
  selectedNodeId,
  selectedLinkId,
  selectedShapeId,
  selectedImageId,
  pendingLinkSource,
  onSelectNode,
  onSelectLink,
  onSelectShape,
  onSelectImage,
  onMoveNode,
  onMoveShape,
  onMoveImage,
  onCanvasCreate,
  onConnectNodeClick,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);

  const [dragState, setDragState] = useState<
    | { type: 'pan'; startX: number; startY: number; origPanX: number; origPanY: number }
    | { type: 'node'; id: string; offsetX: number; offsetY: number }
    | { type: 'shape'; id: string; offsetX: number; offsetY: number }
    | { type: 'image'; id: string; offsetX: number; offsetY: number }
    | null
  >(null);

  const nodeMap = new Map<string, MapNode>(nodes.map((n) => [n.id, n]));
  const iconMap = new Map<string, CustomIcon>(customIcons.map((ic) => [ic.id, ic]));

  const clientToWorld = (clientX: number, clientY: number) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (clientX - rect.left - pan.x) / zoom,
      y: (clientY - rect.top - pan.y) / zoom,
    };
  };

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    setZoom((z) => Math.min(2.8, Math.max(0.35, Number((z * factor).toFixed(2)))));
  };

  const handleSvgMouseDown = (e: React.MouseEvent<SVGSVGElement>) => {
    if (e.target !== svgRef.current && (e.target as Element).getAttribute('data-bg') !== 'true') {
      return;
    }
    const world = clientToWorld(e.clientX, e.clientY);

    if (activeTool !== 'select' && activeTool !== 'connect-link') {
      onCanvasCreate(Math.round(world.x), Math.round(world.y));
      return;
    }

    onSelectNode(null);
    onSelectLink(null);
    onSelectShape(null);
    onSelectImage(null);
    setDragState({
      type: 'pan',
      startX: e.clientX,
      startY: e.clientY,
      origPanX: pan.x,
      origPanY: pan.y,
    });
  };

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!dragState) return;
    if (dragState.type === 'pan') {
      setPan({
        x: dragState.origPanX + (e.clientX - dragState.startX),
        y: dragState.origPanY + (e.clientY - dragState.startY),
      });
      return;
    }
    const world = clientToWorld(e.clientX, e.clientY);
    const nx = Math.round(world.x - dragState.offsetX);
    const ny = Math.round(world.y - dragState.offsetY);
    if (dragState.type === 'node') {
      onMoveNode(dragState.id, nx, ny, false);
    } else if (dragState.type === 'shape') {
      onMoveShape(dragState.id, nx, ny, false);
    } else if (dragState.type === 'image') {
      onMoveImage(dragState.id, nx, ny, false);
    }
  };

  const handleMouseUp = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!dragState) return;
    if (dragState.type !== 'pan') {
      const world = clientToWorld(e.clientX, e.clientY);
      const nx = Math.round(world.x - dragState.offsetX);
      const ny = Math.round(world.y - dragState.offsetY);
      if (dragState.type === 'node') onMoveNode(dragState.id, nx, ny, true);
      if (dragState.type === 'shape') onMoveShape(dragState.id, nx, ny, true);
      if (dragState.type === 'image') onMoveImage(dragState.id, nx, ny, true);
    }
    setDragState(null);
  };

  const resolveIcon = (node: MapNode): CustomIcon | undefined => {
    if (node.custom_icon_id && iconMap.has(node.custom_icon_id)) {
      return iconMap.get(node.custom_icon_id);
    }
    return customIcons.find((ic) => ic.role === node.role);
  };

  return (
    <div className="relative flex-1 h-full bg-slate-900 overflow-hidden select-none">
      {/* Zoom controls overlay */}
      <div className="absolute bottom-4 left-4 z-10 flex items-center gap-1.5 bg-slate-950/85 border border-slate-700/80 rounded-lg px-2.5 py-1.5 text-xs text-slate-300 shadow-lg">
        <button
          onClick={() => setZoom((z) => Math.max(0.35, Number((z - 0.15).toFixed(2))))}
          className="px-2 py-0.5 rounded hover:bg-slate-800"
          title="Diminuir zoom"
        >
          -
        </button>
        <span className="w-12 text-center font-mono">{Math.round(zoom * 100)}%</span>
        <button
          onClick={() => setZoom((z) => Math.min(2.8, Number((z + 0.15).toFixed(2))))}
          className="px-2 py-0.5 rounded hover:bg-slate-800"
          title="Aumentar zoom"
        >
          +
        </button>
        <button
          onClick={() => {
            setZoom(1);
            setPan({ x: 0, y: 0 });
          }}
          className="ml-1 px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
        >
          Reset
        </button>
      </div>

      {/* Legend overlay */}
      <div className="absolute top-3 left-4 z-10 flex flex-wrap items-center gap-3 bg-slate-950/80 backdrop-blur border border-slate-800 rounded-lg px-3 py-1.5 text-xs text-slate-300 pointer-events-none">
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-4 h-2.5 rounded-sm bg-green-500/40 border border-green-400" />
          Link em uso (tráfego ativo)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-4 h-1 bg-slate-400 rounded" />
          Link UP (reserva)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block w-4 h-1.5 bg-black border border-slate-500 rounded" />
          Sem conexão (DOWN)
        </span>
      </div>

      <svg
        ref={svgRef}
        className="w-full h-full cursor-grab active:cursor-grabbing"
        onWheel={handleWheel}
        onMouseDown={handleSvgMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
      >
        <defs>
          <pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse">
            <path d="M 32 0 L 0 0 0 32" fill="none" stroke="#1e293b" strokeWidth="1" />
          </pattern>
        </defs>

        <rect width="100%" height="100%" fill="url(#grid)" data-bg="true" />

        <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
          {/* 1. Background Images */}
          {backgroundImages.map((img) => {
            const isSel = img.id === selectedImageId;
            return (
              <g
                key={img.id}
                transform={`translate(${img.x}, ${img.y})`}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  onSelectImage(img.id);
                  const world = clientToWorld(e.clientX, e.clientY);
                  setDragState({
                    type: 'image',
                    id: img.id,
                    offsetX: world.x - img.x,
                    offsetY: world.y - img.y,
                  });
                }}
                className="cursor-move"
              >
                <image
                  href={img.data_url}
                  width={img.width}
                  height={img.height}
                  opacity={img.opacity}
                  preserveAspectRatio="none"
                />
                {isSel && (
                  <rect
                    width={img.width}
                    height={img.height}
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth={2}
                    strokeDasharray="6 4"
                  />
                )}
              </g>
            );
          })}

          {/* 2. Background Simple Shapes (Square, Triangle, Circle, Text) */}
          {backgroundShapes.map((shape) => {
            const isSel = shape.id === selectedShapeId;
            const handleDown = (e: React.MouseEvent) => {
              e.stopPropagation();
              onSelectShape(shape.id);
              const world = clientToWorld(e.clientX, e.clientY);
              setDragState({
                type: 'shape',
                id: shape.id,
                offsetX: world.x - shape.x,
                offsetY: world.y - shape.y,
              });
            };

            return (
              <g
                key={shape.id}
                transform={`translate(${shape.x}, ${shape.y})`}
                opacity={shape.opacity}
                onMouseDown={handleDown}
                className="cursor-move"
              >
                {shape.type === 'rect' && (
                  <rect
                    width={shape.width}
                    height={shape.height}
                    rx={6}
                    fill={shape.fill}
                    stroke={isSel ? '#38bdf8' : shape.stroke}
                    strokeWidth={isSel ? 3 : 2}
                  />
                )}
                {shape.type === 'circle' && (
                  <circle
                    cx={shape.width / 2}
                    cy={shape.height / 2}
                    r={Math.min(shape.width, shape.height) / 2}
                    fill={shape.fill}
                    stroke={isSel ? '#38bdf8' : shape.stroke}
                    strokeWidth={isSel ? 3 : 2}
                  />
                )}
                {shape.type === 'triangle' && (
                  <polygon
                    points={`${shape.width / 2},0 ${shape.width},${shape.height} 0,${shape.height}`}
                    fill={shape.fill}
                    stroke={isSel ? '#38bdf8' : shape.stroke}
                    strokeWidth={isSel ? 3 : 2}
                  />
                )}
                {shape.type === 'text' && (
                  <text
                    x={0}
                    y={shape.font_size || 18}
                    fill={shape.fill}
                    fontSize={shape.font_size || 18}
                    fontWeight={shape.bold ? 'bold' : 'normal'}
                    className="select-none"
                  >
                    {shape.text || 'Texto'}
                  </text>
                )}
                {isSel && shape.type === 'text' && (
                  <rect
                    x={-4}
                    y={-2}
                    width={Math.max(80, (shape.text?.length || 5) * ((shape.font_size || 18) * 0.6))}
                    height={(shape.font_size || 18) + 12}
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth={1.5}
                    strokeDasharray="4 3"
                  />
                )}
              </g>
            );
          })}

          {/* 3. Links Layer */}
          {links.map((lnk) => {
            const src = nodeMap.get(lnk.source);
            const dst = nodeMap.get(lnk.target);
            if (!src || !dst) return null;

            const isSelected = lnk.id === selectedLinkId;
            const isDown = lnk.status === 'down';
            const isInUse = lnk.in_use && !isDown;

            const dx = dst.x - src.x;
            const dy = dst.y - src.y;
            const mx = (src.x + dst.x) / 2;
            const my = (src.y + dst.y) / 2;

            // Positions for bidirectional cost legends on each side of the link
            const sideAX = src.x + dx * 0.25;
            const sideAY = src.y + dy * 0.25;
            const sideBX = src.x + dx * 0.75;
            const sideBY = src.y + dy * 0.75;

            const flowDir = lnk.traffic_direction || (isInUse ? 'a_to_b' : 'none');

            return (
              <g
                key={lnk.id}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectLink(lnk.id);
                }}
                className="cursor-pointer"
              >
                {/* Invisible wide hit target */}
                <line
                  x1={src.x}
                  y1={src.y}
                  x2={dst.x}
                  y2={dst.y}
                  stroke="transparent"
                  strokeWidth={20}
                />

                {/* Green background highlight when link is in use */}
                {isInUse && (
                  <line
                    x1={src.x}
                    y1={src.y}
                    x2={dst.x}
                    y2={dst.y}
                    stroke="rgba(34, 197, 94, 0.35)"
                    strokeWidth={16}
                    strokeLinecap="round"
                  />
                )}

                {/* Selection halo */}
                {isSelected && (
                  <line
                    x1={src.x}
                    y1={src.y}
                    x2={dst.x}
                    y2={dst.y}
                    stroke="#38bdf8"
                    strokeWidth={10}
                    strokeOpacity={0.5}
                    strokeLinecap="round"
                  />
                )}

                {/* Disconnected link outer casing so black stands out */}
                {isDown && (
                  <line
                    x1={src.x}
                    y1={src.y}
                    x2={dst.x}
                    y2={dst.y}
                    stroke="#475569"
                    strokeWidth={7}
                    strokeLinecap="round"
                  />
                )}

                {/* Main link line: black when down, green when in_use, slate when up standby */}
                <line
                  x1={src.x}
                  y1={src.y}
                  x2={dst.x}
                  y2={dst.y}
                  stroke={isDown ? '#000000' : isInUse ? '#22c55e' : '#64748b'}
                  strokeWidth={isDown ? 4.5 : isInUse ? 3.5 : 2.5}
                  strokeLinecap="round"
                />

                {/* Animated packets along path when in use */}
                {isInUse && (flowDir === 'a_to_b' || flowDir === 'both') && (
                  <line
                    x1={src.x}
                    y1={src.y}
                    x2={dst.x}
                    y2={dst.y}
                    stroke="#bbf7d0"
                    strokeWidth={3.5}
                    strokeLinecap="round"
                    className="packet-flow-forward"
                  />
                )}
                {isInUse && (flowDir === 'b_to_a' || flowDir === 'both') && (
                  <line
                    x1={src.x}
                    y1={src.y}
                    x2={dst.x}
                    y2={dst.y}
                    stroke="#fde047"
                    strokeWidth={3}
                    strokeLinecap="round"
                    className="packet-flow-backward"
                  />
                )}

                {/* Cost legend on side A (A -> B) */}
                {lnk.cost_a_to_b !== null && lnk.cost_a_to_b !== undefined && (
                  <g transform={`translate(${sideAX}, ${sideAY})`}>
                    <rect
                      x={-18}
                      y={-10}
                      width={36}
                      height={20}
                      rx={5}
                      fill="#0f172a"
                      stroke={isInUse ? '#22c55e' : '#475569'}
                      strokeWidth={1.2}
                    />
                    <text
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={10}
                      fontWeight="bold"
                      fill="#e2e8f0"
                    >
                      {lnk.cost_a_to_b}→
                    </text>
                  </g>
                )}

                {/* Cost legend on side B (B -> A) */}
                {lnk.cost_b_to_a !== null && lnk.cost_b_to_a !== undefined && (
                  <g transform={`translate(${sideBX}, ${sideBY})`}>
                    <rect
                      x={-18}
                      y={-10}
                      width={36}
                      height={20}
                      rx={5}
                      fill="#0f172a"
                      stroke={isInUse ? '#22c55e' : '#475569'}
                      strokeWidth={1.2}
                    />
                    <text
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={10}
                      fontWeight="bold"
                      fill="#e2e8f0"
                    >
                      ←{lnk.cost_b_to_a}
                    </text>
                  </g>
                )}

                {/* Link description or DOWN badge at midpoint */}
                {(lnk.description || isDown) && (
                  <g transform={`translate(${mx}, ${my})`}>
                    <rect
                      x={-Math.max(26, ((lnk.description || 'DOWN').length * 6.5) / 2 + 8)}
                      y={-11}
                      width={Math.max(52, (lnk.description || 'DOWN').length * 6.5 + 16)}
                      height={22}
                      rx={6}
                      fill={isDown ? '#000000' : '#1e293b'}
                      stroke={isDown ? '#ef4444' : '#64748b'}
                      strokeWidth={1.2}
                    />
                    <text
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={10}
                      fontWeight="600"
                      fill={isDown ? '#fca5a5' : '#cbd5e1'}
                    >
                      {isDown ? `DOWN${lnk.description ? ` · ${lnk.description}` : ''}` : lnk.description}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* 4. Nodes Layer */}
          {nodes.map((node) => {
            const isSelected = node.id === selectedNodeId;
            const isPendingSrc = node.id === pendingLinkSource;
            const canDrag = node.kind !== 'backbone' || !backboneLocked;
            const customIcon = resolveIcon(node);

            return (
              <g
                key={node.id}
                transform={`translate(${node.x}, ${node.y})`}
                onMouseDown={(e) => {
                  e.stopPropagation();
                  if (activeTool === 'connect-link') {
                    onConnectNodeClick(node.id);
                    return;
                  }
                  onSelectNode(node.id);
                  if (!canDrag) return;
                  const world = clientToWorld(e.clientX, e.clientY);
                  setDragState({
                    type: 'node',
                    id: node.id,
                    offsetX: world.x - node.x,
                    offsetY: world.y - node.y,
                  });
                }}
                className={
                  activeTool === 'connect-link'
                    ? 'cursor-crosshair'
                    : canDrag
                      ? 'cursor-move'
                      : 'cursor-pointer'
                }
              >
                {/* Selection / Pending connect ring */}
                {(isSelected || isPendingSrc) && (
                  <circle
                    r={32}
                    fill="none"
                    stroke={isPendingSrc ? '#f59e0b' : '#38bdf8'}
                    strokeWidth={3}
                    strokeDasharray={isPendingSrc ? '5 3' : undefined}
                  />
                )}

                <NodeIcon role={node.role} kind={node.kind} customIcon={customIcon} size={46} />

                {/* SPF Root crown/star badge */}
                {node.is_spf_root && (
                  <g transform="translate(-20, -22)">
                    <rect x={-14} y={-8} width={28} height={16} rx={4} fill="#0284c7" />
                    <text
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={9}
                      fontWeight="bold"
                      fill="#ffffff"
                    >
                      ROOT
                    </text>
                  </g>
                )}

                {/* Node SPF Cost badge */}
                {node.spf_cost !== undefined && node.spf_cost !== null && (
                  <g transform="translate(22, -22)">
                    <rect
                      x={-20}
                      y={-9}
                      width={40}
                      height={18}
                      rx={9}
                      fill="#065f46"
                      stroke="#34d399"
                      strokeWidth={1.2}
                    />
                    <text
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={9.5}
                      fontWeight="bold"
                      fill="#ecfdf5"
                    >
                      C:{node.spf_cost}
                    </text>
                  </g>
                )}

                {/* Node label */}
                <g transform="translate(0, 35)">
                  <rect
                    x={-Math.max(36, (node.label.length * 6.8) / 2 + 8)}
                    y={-10}
                    width={Math.max(72, node.label.length * 6.8 + 16)}
                    height={20}
                    rx={5}
                    fill="rgba(15, 23, 42, 0.9)"
                    stroke="#334155"
                    strokeWidth={1}
                  />
                  <text
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={11}
                    fontWeight="600"
                    fill="#f8fafc"
                  >
                    {node.label}
                  </text>
                </g>

                {/* Router ID / Kind sub-label */}
                <text
                  y={54}
                  textAnchor="middle"
                  fontSize={9.5}
                  fill="#94a3b8"
                  className="font-mono"
                >
                  {node.kind === 'backbone'
                    ? (node as { router_id?: string }).router_id || node.id
                    : node.kind.toUpperCase()}
                </text>
              </g>
            );
          })}
        </g>
      </svg>
    </div>
  );
};
