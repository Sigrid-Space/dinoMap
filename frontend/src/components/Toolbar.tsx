import React, { useRef, useState } from 'react';
import {
  ChevronDown,
  Circle,
  ImagePlus,
  Link2,
  Lock,
  LogOut,
  MousePointer2,
  Plus,
  RotateCcw,
  Square,
  Triangle,
  Type,
  Unlock,
  UserPlus,
  Wifi,
  WifiOff,
  ArrowUpRightFromSquare,
} from 'lucide-react';
import { EditorTool } from '../types/topology';
import { DinoIcon } from './DinoIcon';

interface ToolbarProps {
  activeTool: EditorTool;
  setActiveTool: (tool: EditorTool) => void;
  backboneLocked: boolean;
  onToggleBackboneLock: () => void;
  wsConnected: boolean;
  speakerPort: number;
  username: string;
  onLogout: () => void;
  onUploadBgImage: (file: File) => void;
  onResetSimulator: () => void;
}

export const Toolbar: React.FC<ToolbarProps> = ({
  activeTool,
  setActiveTool,
  backboneLocked,
  onToggleBackboneLock,
  wsConnected,
  speakerPort,
  username,
  onLogout,
  onUploadBgImage,
  onResetSimulator,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [shapesOpen, setShapesOpen] = useState(false);

  const toolBtn = (tool: EditorTool, label: string, icon: React.ReactNode) => {
    const active = activeTool === tool;
    return (
      <button
        onClick={() => {
          setShapesOpen(false);
          setActiveTool(tool);
        }}
        title={label}
        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
          active
            ? 'bg-sky-600 text-white shadow-sm'
            : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700 hover:text-white'
        }`}
      >
        {icon}
        <span className="hidden lg:inline">{label}</span>
      </button>
    );
  };

  const isShapeActive = activeTool.startsWith('shape-');

  return (
    <header className="h-14 bg-slate-950 border-b border-slate-800 px-4 flex items-center justify-between gap-3 shrink-0">
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/35 flex items-center justify-center">
            <DinoIcon className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-sm font-bold text-slate-100 leading-tight">DinaMap</h1>
            <p className="text-[10px] text-slate-400 leading-tight">
              DummyOSPF · UDP/TCP :{speakerPort}
            </p>
          </div>
        </div>

        <div className="h-6 w-px bg-slate-800 mx-1" />

        <div className="flex items-center gap-1">
          {toolBtn('select', 'Selecionar', <MousePointer2 className="w-3.5 h-3.5" />)}
          {toolBtn('add-client', '+ Cliente', <UserPlus className="w-3.5 h-3.5" />)}
          {toolBtn('add-uplink', '+ Uplink', <ArrowUpRightFromSquare className="w-3.5 h-3.5" />)}
          {toolBtn('connect-link', 'Conectar', <Link2 className="w-3.5 h-3.5" />)}
        </div>

        <div className="h-6 w-px bg-slate-800 mx-1" />

        {/* Dynamic Shapes & Background Menu */}
        <div className="relative">
          <button
            onClick={() => setShapesOpen((o) => !o)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
              isShapeActive
                ? 'bg-sky-600 text-white'
                : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700 hover:text-white'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Adicionar Forma</span>
            <ChevronDown className="w-3.5 h-3.5" />
          </button>

          {shapesOpen && (
            <div className="absolute left-0 mt-1.5 w-48 bg-slate-900 border border-slate-700 rounded-xl shadow-2xl py-1.5 z-50 text-xs">
              <button
                onClick={() => {
                  setActiveTool('shape-rect');
                  setShapesOpen(false);
                }}
                className="w-full px-3 py-2 flex items-center gap-2 text-slate-200 hover:bg-slate-800 text-left"
              >
                <Square className="w-3.5 h-3.5 text-sky-400" /> Quadrado / Retângulo
              </button>
              <button
                onClick={() => {
                  setActiveTool('shape-triangle');
                  setShapesOpen(false);
                }}
                className="w-full px-3 py-2 flex items-center gap-2 text-slate-200 hover:bg-slate-800 text-left"
              >
                <Triangle className="w-3.5 h-3.5 text-amber-400" /> Triângulo
              </button>
              <button
                onClick={() => {
                  setActiveTool('shape-circle');
                  setShapesOpen(false);
                }}
                className="w-full px-3 py-2 flex items-center gap-2 text-slate-200 hover:bg-slate-800 text-left"
              >
                <Circle className="w-3.5 h-3.5 text-emerald-400" /> Círculo / Elipse
              </button>
              <button
                onClick={() => {
                  setActiveTool('shape-text');
                  setShapesOpen(false);
                }}
                className="w-full px-3 py-2 flex items-center gap-2 text-slate-200 hover:bg-slate-800 text-left"
              >
                <Type className="w-3.5 h-3.5 text-purple-400" /> Texto Simples
              </button>
              <div className="my-1 border-t border-slate-800" />
              <button
                onClick={() => {
                  setShapesOpen(false);
                  fileRef.current?.click();
                }}
                className="w-full px-3 py-2 flex items-center gap-2 text-slate-200 hover:bg-slate-800 text-left"
              >
                <ImagePlus className="w-3.5 h-3.5 text-rose-400" /> Subir Imagem de Fundo
              </button>
            </div>
          )}

          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onUploadBgImage(f);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          onClick={onToggleBackboneLock}
          title={
            backboneLocked
              ? 'Backbone fixo (clique para destravar posição)'
              : 'Backbone livre para arrastar (clique para fixar)'
          }
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors ${
            backboneLocked
              ? 'bg-amber-500/10 border-amber-500/40 text-amber-300 hover:bg-amber-500/20'
              : 'bg-slate-800 border-slate-700 text-slate-300 hover:bg-slate-700'
          }`}
        >
          {backboneLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
          <span>{backboneLocked ? 'Backbone Fixo' : 'Backbone Livre'}</span>
        </button>

        <button
          onClick={onResetSimulator}
          title="Popular com topologia de teste OSPF"
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Demo OSPF</span>
        </button>

        <div
          className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border ${
            wsConnected
              ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/40 text-rose-300'
          }`}
        >
          {wsConnected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
          <span>{wsConnected ? 'Tempo Real' : 'Reconectando'}</span>
        </div>

        <button
          onClick={onLogout}
          title={`Sair (${username})`}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium bg-slate-800 hover:bg-rose-600/20 hover:text-rose-300 text-slate-300 border border-slate-700"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span className="hidden md:inline">{username}</span>
        </button>
      </div>
    </header>
  );
};
