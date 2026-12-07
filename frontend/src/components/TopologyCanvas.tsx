import React, { useRef, useState } from 'react';
import {
  BackgroundImage,
  BackgroundShape,
  CustomIcon,
  EditorTool,
  MapLink,
  MapNode,
} from '../types/topology';
import { NodeIcon } from './DefaultIcons';

interface TopologyCanvasProps {
  nodes: MapNode[];
  links: MapLink[];
  linkCurves: Record<string, number>;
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
  onResizeShape: (id: string, width: number, height: number, commit: boolean) => void;
  onMoveImage: (id: string, x: number, y: number, commit: boolean) => void;
  onResizeImage: (id: string, width: number, height: number, commit: boolean) => void;
  onUpdateLinkCurve: (linkId: string, curveOffset: number, commit: boolean) => void;
  onCanvasCreate: (x: number, y: number) => void;
  onConnectNodeClick: (nodeId: string) => void;
}

function quadPoint(
  p0: { x: number; y: number },
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  t: number
) {
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
    y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
  };
}

export const TopologyCanvas: React.FC<TopologyCanvasProps> = ({
  nodes,
  links,
  linkCurves,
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
  onResizeShape,
  onMoveImage,
  onResizeImage,
  onUpdateLinkCurve,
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
    | { type: 'resize-shape'; id: string; startX: number; startY: number; origW: number; origH: number }
    | { type: 'image'; id: string; offsetX: number; offsetY: number }
    | { type: 'resize-image'; id: string; startX: number; startY: number; origW: number; origH: number }
    | { type: 'link-curve'; id: string; mx: number; my: number; nx: number; ny: number }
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

  const computeDragValues = (
    e: React.MouseEvent<SVGSVGElement>
  ):
    | { kind: 'pos'; x: number; y: number }
    | { kind: 'size'; w: number; h: number }
    | { kind: 'curve'; offset: number }
    | null => {
    if (!dragState) return null;
    const world = clientToWorld(e.clientX, e.clientY);
    if (dragState.type === 'node' || dragState.type === 'shape' || dragState.type === 'image') {
      return {
        kind: 'pos',
        x: Math.round(world.x - dragState.offsetX),
        y: Math.round(world.y - dragState.offsetY),
      };
    }
    if (dragState.type === 'resize-shape' || dragState.type === 'resize-image') {
      return {
        kind: 'size',
        w: Math.max(24, Math.round(dragState.origW + (world.x - dragState.startX))),
        h: Math.max(24, Math.round(dragState.origH + (world.y - dragState.startY))),
      };
    }
    if (dragState.type === 'link-curve') {
      const vx = world.x - dragState.mx;
      const vy = world.y - dragState.my;
      const offset = Math.round((vx * dragState.nx + vy * dragState.ny) * 2);
      return { kind: 'curve', offset: Math.max(-240, Math.min(240, offset)) };
    }
    return null;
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
    const vals = computeDragValues(e);
    if (!vals) return;
    if (dragState.type === 'node' && vals.kind === 'pos') {
      onMoveNode(dragState.id, vals.x, vals.y, false);
    } else if (dragState.type === 'shape' && vals.kind === 'pos') {
      onMoveShape(dragState.id, vals.x, vals.y, false);
    } else if (dragState.type === 'image' && vals.kind === 'pos') {
      onMoveImage(dragState.id, vals.x, vals.y, false);
    } else if (dragState.type === 'resize-shape' && vals.kind === 'size') {
      onResizeShape(dragState.id, vals.w, vals.h, false);
    } else if (dragState.type === 'resize-image' && vals.kind === 'size') {
      onResizeImage(dragState.id, vals.w, vals.h, false);
    } else if (dragState.type === 'link-curve' && vals.kind === 'curve') {
      onUpdateLinkCurve(dragState.id, vals.offset, false);
    }
  };

  const handleMouseUp = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!dragState) return;
    if (dragState.type !== 'pan') {
      const vals = computeDragValues(e);
      if (vals) {
        if (dragState.type === 'node' && vals.kind === 'pos') {
          onMoveNode(dragState.id, vals.x, vals.y, true);
        } else if (dragState.type === 'shape' && vals.kind === 'pos') {
          onMoveShape(dragState.id, vals.x, vals.y, true);
        } else if (dragState.type === 'image' && vals.kind === 'pos') {
          onMoveImage(dragState.id, vals.x, vals.y, true);
        } else if (dragState.type === 'resize-shape' && vals.kind === 'size') {
          onResizeShape(dragState.id, vals.w, vals.h, true);
        } else if (dragState.type === 'resize-image' && vals.kind === 'size') {
          onResizeImage(dragState.id, vals.w, vals.h, true);
        } else if (dragState.type === 'link-curve' && vals.kind === 'curve') {
          onUpdateLinkCurve(dragState.id, vals.offset, true);
        }
      }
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

      {/* Empty state hint when no nodes exist yet */}
      {nodes.length === 0 && backgroundShapes.length === 0 && backgroundImages.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-0">
          <div className="bg-slate-950/75 border border-slate-800 rounded-2xl px-6 py-4 text-center max-w-md space-y-1">
            <p className="text-sm font-semibold text-slate-200">
              Aguardando conexões OSPF ou nodes manuais
            </p>
            <p className="text-xs text-slate-400">
              Conecte roteadores ao DummyOSPF na porta configurada ou use a barra superior para
              adicionar Clientes, Uplinks e Formas.
            </p>
          </div>
        </div>
      )}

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
                  <>
                    <rect
                      width={img.width}
                      height={img.height}
                      fill="none"
                      stroke="#38bdf8"
                      strokeWidth={2}
                      strokeDasharray="6 4"
                    />
                    <rect
                      x={img.width - 6}
                      y={img.height - 6}
                      width={12}
                      height={12}
                      rx={2}
                      fill="#38bdf8"
                      stroke="#0f172a"
                      strokeWidth={1.5}
                      className="cursor-nwse-resize"
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        const world = clientToWorld(e.clientX, e.clientY);
                        setDragState({
                          type: 'resize-image',
                          id: img.id,
                          startX: world.x,
                          startY: world.y,
                          origW: img.width,
                          origH: img.height,
                        });
                      }}
                    />
                  </>
                )}
              </g>
            );
          })}

          {/* 2. Background Simple Shapes (Square, Triangle, Circle, Text) with Resize Handles */}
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
                  <ellipse
                    cx={shape.width / 2}
                    cy={shape.height / 2}
                    rx={shape.width / 2}
                    ry={shape.height / 2}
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
                {isSel && shape.type !== 'text' && (
                  <>
                    <rect
                      width={shape.width}
                      height={shape.height}
                      fill="none"
                      stroke="#38bdf8"
                      strokeWidth={1.5}
                      strokeDasharray="4 3"
                      pointerEvents="none"
                    />
                    <rect
                      x={shape.width - 6}
                      y={shape.height - 6}
                      width={12}
                      height={12}
                      rx={2}
                      fill="#38bdf8"
                      stroke="#0f172a"
                      strokeWidth={1.5}
                      className="cursor-nwse-resize"
                      onMouseDown={(e) => {
                        e.stopPropagation();
                        const world = clientToWorld(e.clientX, e.clientY);
                        setDragState({
                          type: 'resize-shape',
                          id: shape.id,
                          startX: world.x,
                          startY: world.y,
                          origW: shape.width,
                          origH: shape.height,
                        });
                      }}
                    />
                  </>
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

          {/* 3. Links Layer (with Quadratic Bézier Curve support) */}
          {links.map((lnk) => {
            const src = nodeMap.get(lnk.source);
            const dst = nodeMap.get(lnk.target);
            if (!src || !dst) return null;

            const isSelected = lnk.id === selectedLinkId;
            const isDown = lnk.status === 'down';
            const isInUse = lnk.in_use && !isDown;

            const dx = dst.x - src.x;
            const dy = dst.y - src.y;
            const len = Math.hypot(dx, dy) || 1;
            const nx = -dy / len;
            const ny = dx / len;
            const mx = (src.x + dst.x) / 2;
            const my = (src.y + dst.y) / 2;

            const curveOffset = linkCurves[lnk.id] ?? 0;
            const ctrl = { x: mx + nx * curveOffset, y: my + ny * curveOffset };
            const pathD = `M ${src.x} ${src.y} Q ${ctrl.x} ${ctrl.y} ${dst.x} ${dst.y}`;

            const sideA = quadPoint(src, ctrl, dst, 0.25);
            const midPt = quadPoint(src, ctrl, dst, 0.5);
            const sideB = quadPoint(src, ctrl, dst, 0.75);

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
                <path d={pathD} fill="none" stroke="transparent" strokeWidth={20} />

                {/* Green background highlight when link is in use */}
                {isInUse && (
                  <path
                    d={pathD}
                    fill="none"
                    stroke="rgba(34, 197, 94, 0.35)"
                    strokeWidth={16}
                    strokeLinecap="round"
                  />
                )}

                {/* Selection halo */}
                {isSelected && (
                  <path
                    d={pathD}
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth={10}
                    strokeOpacity={0.5}
                    strokeLinecap="round"
                  />
                )}

                {/* Disconnected link outer casing */}
                {isDown && (
                  <path
                    d={pathD}
                    fill="none"
                    stroke="#475569"
                    strokeWidth={7}
                    strokeLinecap="round"
                  />
                )}

                {/* Main link path */}
                <path
                  d={pathD}
                  fill="none"
                  stroke={isDown ? '#000000' : isInUse ? '#22c55e' : '#64748b'}
                  strokeWidth={isDown ? 4.5 : isInUse ? 3.5 : 2.5}
                  strokeLinecap="round"
                />

                {/* Animated packets along curved path when in use */}
                {isInUse && (flowDir === 'a_to_b' || flowDir === 'both') && (
                  <path
                    d={pathD}
                    fill="none"
                    stroke="#bbf7d0"
                    strokeWidth={3.5}
                    strokeLinecap="round"
                    className="packet-flow-forward"
                  />
                )}
                {isInUse && (flowDir === 'b_to_a' || flowDir === 'both') && (
                  <path
                    d={pathD}
                    fill="none"
                    stroke="#fde047"
                    strokeWidth={3}
                    strokeLinecap="round"
                    className="packet-flow-backward"
                  />
                )}

                {/* Cost legend on side A (A -> B) */}
                {lnk.cost_a_to_b !== null && lnk.cost_a_to_b !== undefined && (
                  <g transform={`translate(${sideA.x}, ${sideA.y})`}>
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
                  <g transform={`translate(${sideB.x}, ${sideB.y})`}>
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
                  <g transform={`translate(${midPt.x}, ${midPt.y})`}>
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

                {/* Draggable curve handle when link is selected */}
                {isSelected && (
                  <g
                    transform={`translate(${midPt.x}, ${midPt.y})`}
                    className="cursor-grab active:cursor-grabbing"
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      setDragState({
                        type: 'link-curve',
                        id: lnk.id,
                        mx,
                        my,
                        nx,
                        ny,
                      });
                    }}
                  >
                    <circle r={7} fill="#38bdf8" stroke="#0f172a" strokeWidth={2} />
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
                {/* Solid hit area for reliable drag & drop */}
                <circle r={28} fill="transparent" />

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
