import React, { useRef, useState } from 'react';
import { Trash2, Upload, Activity, Layers, Sliders } from 'lucide-react';
import { clearOspf } from '../services/api';
import {
  BackgroundImage,
  BackgroundShape,
  CustomIcon,
  ManualLink,
  MapLink,
  MapNode,
  NodeRole,
  TopologySnapshot,
} from '../types/topology';

interface SidebarProps {
  snapshot: TopologySnapshot;
  selectedNode: MapNode | null;
  selectedLink: MapLink | null;
  selectedShape: BackgroundShape | null;
  selectedImage: BackgroundImage | null;
  onUpdateNodeOverride: (id: string, patch: { label?: string; role?: NodeRole; custom_icon_id?: string }) => void;
  onDeleteManualNode: (id: string) => void;
  onUpdateLinkDescription: (linkId: string, description: string) => void;
  onUpdateLinkCurve: (linkId: string, curveOffset: number) => void;
  onUpdateManualLink: (linkId: string, patch: Partial<ManualLink>) => void;
  onDeleteManualLink: (linkId: string) => void;
  onToggleOspfLink: (source: string, target: string, down: boolean) => void;
  onUpdateOspfLinkCost: (source: string, target: string, costAB: number, costBA: number) => void;
  onSetSpfRoot: (routerId: string) => void;
  onSetTrafficFlows: (flows: Array<{ source: string; target: string }>) => void;
  onUpdateShape: (id: string, patch: Partial<BackgroundShape>) => void;
  onDeleteShape: (id: string) => void;
  onUpdateImage: (id: string, patch: Partial<BackgroundImage>) => void;
  onDeleteImage: (id: string) => void;
  onAddCustomIcon: (role: NodeRole, file: File) => void;
  onDeleteCustomIcon: (id: string) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  snapshot,
  selectedNode,
  selectedLink,
  selectedShape,
  selectedImage,
  onUpdateNodeOverride,
  onDeleteManualNode,
  onUpdateLinkDescription,
  onUpdateLinkCurve,
  onUpdateManualLink,
  onDeleteManualLink,
  onToggleOspfLink,
  onUpdateOspfLinkCost,
  onSetSpfRoot,
  onSetTrafficFlows,
  onUpdateShape,
  onDeleteShape,
  onUpdateImage,
  onDeleteImage,
  onAddCustomIcon,
  onDeleteCustomIcon,
}) => {
  const [tab, setTab] = useState<'props' | 'icons' | 'ospf'>('props');
  const [iconRole, setIconRole] = useState<NodeRole>('router');
  const [flowSrc, setFlowSrc] = useState<string>(snapshot.ospf.nodes[0]?.id || '');
  const [flowDst, setFlowDst] = useState<string>(snapshot.ospf.nodes[snapshot.ospf.nodes.length - 1]?.id || '');
  const iconFileRef = useRef<HTMLInputElement | null>(null);

  const [costAB, setCostAB] = useState<number>(selectedLink?.cost_a_to_b ?? 10);
  const [costBA, setCostBA] = useState<number>(selectedLink?.cost_b_to_a ?? 10);

  React.useEffect(() => {
    if (selectedLink) {
      setCostAB(selectedLink.cost_a_to_b ?? 10);
      setCostBA(selectedLink.cost_b_to_a ?? 10);
    }
  }, [selectedLink?.id, selectedLink?.cost_a_to_b, selectedLink?.cost_b_to_a]);

  return (
    <aside className="w-80 bg-slate-950 border-l border-slate-800 flex flex-col h-full shrink-0">
      <div className="flex border-b border-slate-800 text-xs font-medium">
        <button
          onClick={() => setTab('props')}
          className={`flex-1 py-2.5 flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
            tab === 'props'
              ? 'border-sky-500 text-sky-400 bg-slate-900/60'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Sliders className="w-3.5 h-3.5" />
          Propriedades
        </button>
        <button
          onClick={() => setTab('icons')}
          className={`flex-1 py-2.5 flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
            tab === 'icons'
              ? 'border-sky-500 text-sky-400 bg-slate-900/60'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          Ícones
        </button>
        <button
          onClick={() => setTab('ospf')}
          className={`flex-1 py-2.5 flex items-center justify-center gap-1.5 border-b-2 transition-colors ${
            tab === 'ospf'
              ? 'border-sky-500 text-sky-400 bg-slate-900/60'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Activity className="w-3.5 h-3.5" />
          OSPF / LSDB
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
        {tab === 'props' && (
          <>
            {!selectedNode && !selectedLink && !selectedShape && !selectedImage && (
              <div className="text-slate-400 space-y-2 bg-slate-900/60 border border-slate-800 rounded-lg p-3">
                <p className="font-semibold text-slate-200">Nenhum elemento selecionado</p>
                <p>
                  Clique em um <strong>roteador</strong>, <strong>link</strong>,{' '}
                  <strong>forma de fundo</strong> ou <strong>imagem</strong> no mapa para editar suas
                  propriedades.
                </p>
                <p className="text-[11px] text-slate-500">
                  Dica: use a barra superior para adicionar clientes, uplinks, conectar links ou
                  desenhar formas de fundo.
                </p>
              </div>
            )}

            {selectedNode && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-slate-100">
                    Node ({selectedNode.kind})
                  </span>
                  {selectedNode.kind !== 'backbone' && (
                    <button
                      onClick={() => onDeleteManualNode(selectedNode.id)}
                      className="text-rose-400 hover:text-rose-300 flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Excluir
                    </button>
                  )}
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">Nome / Label</label>
                  <input
                    type="text"
                    value={selectedNode.label}
                    onChange={(e) => onUpdateNodeOverride(selectedNode.id, { label: e.target.value })}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">Tipo de Ícone (Role)</label>
                  <select
                    value={selectedNode.role}
                    onChange={(e) =>
                      onUpdateNodeOverride(selectedNode.id, { role: e.target.value as NodeRole })
                    }
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                  >
                    <option value="router">Roteador</option>
                    <option value="switch">Switch</option>
                    <option value="endpoint">Endpoint</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">Ícone Personalizado</label>
                  <select
                    value={selectedNode.custom_icon_id || ''}
                    onChange={(e) =>
                      onUpdateNodeOverride(selectedNode.id, {
                        custom_icon_id: e.target.value || undefined,
                      })
                    }
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                  >
                    <option value="">Padrão / Automático por tipo</option>
                    {snapshot.ui.custom_icons.map((ic) => (
                      <option key={ic.id} value={ic.id}>
                        {ic.name} ({ic.role})
                      </option>
                    ))}
                  </select>
                </div>

                {selectedNode.kind === 'backbone' && (
                  <div className="pt-2 border-t border-slate-800 space-y-2">
                    <div className="flex justify-between text-slate-400">
                      <span>Custo SPF atual:</span>
                      <span className="font-mono text-emerald-400 font-semibold">
                        {selectedNode.spf_cost ?? 'Inacessível'}
                      </span>
                    </div>
                    <button
                      onClick={() => onSetSpfRoot(selectedNode.id)}
                      className="w-full py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white font-medium"
                    >
                      Definir como SPF Root
                    </button>
                  </div>
                )}
              </div>
            )}

            {selectedLink && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-slate-100">
                    Link ({selectedLink.kind === 'ospf' ? 'OSPF LSDB' : 'Manual'})
                  </span>
                  {selectedLink.kind === 'manual' && (
                    <button
                      onClick={() => onDeleteManualLink(selectedLink.id)}
                      className="text-rose-400 hover:text-rose-300 flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Excluir
                    </button>
                  )}
                </div>

                <div className="bg-slate-900/70 border border-slate-800 rounded p-2.5 space-y-1 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Origem:</span>
                    <span className="font-mono text-slate-200">{selectedLink.source}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Destino:</span>
                    <span className="font-mono text-slate-200">{selectedLink.target}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Status:</span>
                    <span
                      className={
                        selectedLink.status === 'up'
                          ? 'text-emerald-400 font-semibold'
                          : 'text-rose-400 font-semibold'
                      }
                    >
                      {selectedLink.status.toUpperCase()}
                    </span>
                  </div>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">Descrição do Link</label>
                  <input
                    type="text"
                    placeholder="Ex: Fibra 10G POP-A <-> POP-B"
                    value={selectedLink.description || ''}
                    onChange={(e) => onUpdateLinkDescription(selectedLink.id, e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-slate-400 mb-1">
                    <span>Curvatura do Link ({snapshot.ui.link_curves?.[selectedLink.id] ?? 0}px)</span>
                    <button
                      type="button"
                      onClick={() => onUpdateLinkCurve(selectedLink.id, 0)}
                      className="text-[10px] text-sky-400 hover:underline"
                    >
                      Reta (0)
                    </button>
                  </div>
                  <input
                    type="range"
                    min={-240}
                    max={240}
                    step={5}
                    value={snapshot.ui.link_curves?.[selectedLink.id] ?? 0}
                    onChange={(e) => onUpdateLinkCurve(selectedLink.id, Number(e.target.value))}
                    className="w-full"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-slate-400 mb-1">Custo A → B</label>
                    <input
                      type="number"
                      min={1}
                      value={costAB}
                      onChange={(e) => setCostAB(Number(e.target.value))}
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Custo B → A</label>
                    <input
                      type="number"
                      min={1}
                      value={costBA}
                      onChange={(e) => setCostBA(Number(e.target.value))}
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-slate-100"
                    />
                  </div>
                </div>

                {selectedLink.kind === 'ospf' ? (
                  <div className="space-y-2 pt-1">
                    <button
                      onClick={() =>
                        onUpdateOspfLinkCost(
                          selectedLink.source,
                          selectedLink.target,
                          costAB,
                          costBA
                        )
                      }
                      className="w-full py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white font-medium"
                    >
                      Aplicar Custos via LSU
                    </button>
                    <button
                      onClick={() =>
                        onToggleOspfLink(
                          selectedLink.source,
                          selectedLink.target,
                          selectedLink.status === 'up'
                        )
                      }
                      className={`w-full py-1.5 rounded font-medium ${
                        selectedLink.status === 'up'
                          ? 'bg-rose-600/80 hover:bg-rose-600 text-white'
                          : 'bg-emerald-600/80 hover:bg-emerald-600 text-white'
                      }`}
                    >
                      {selectedLink.status === 'up'
                        ? 'Simular Queda de Link (DOWN)'
                        : 'Restaurar Link (UP)'}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2 pt-1">
                    <button
                      onClick={() =>
                        onUpdateManualLink(selectedLink.id, {
                          cost_a_to_b: costAB,
                          cost_b_to_a: costBA,
                        })
                      }
                      className="w-full py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white font-medium"
                    >
                      Salvar Custos
                    </button>
                    <div className="flex gap-2">
                      <button
                        onClick={() =>
                          onUpdateManualLink(selectedLink.id, { in_use: !selectedLink.in_use })
                        }
                        className="flex-1 py-1.5 rounded bg-emerald-600/20 border border-emerald-500/40 text-emerald-300"
                      >
                        {selectedLink.in_use ? 'Marcar Reserva' : 'Marcar Em Uso'}
                      </button>
                      <button
                        onClick={() =>
                          onUpdateManualLink(selectedLink.id, {
                            status: selectedLink.status === 'up' ? 'down' : 'up',
                          })
                        }
                        className="flex-1 py-1.5 rounded bg-slate-800 border border-slate-700 text-slate-200"
                      >
                        {selectedLink.status === 'up' ? 'Marcar DOWN' : 'Marcar UP'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {selectedShape && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-slate-100">
                    Forma ({selectedShape.type})
                  </span>
                  <button
                    onClick={() => onDeleteShape(selectedShape.id)}
                    className="text-rose-400 hover:text-rose-300 flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Excluir
                  </button>
                </div>

                {selectedShape.type === 'text' ? (
                  <>
                    <div>
                      <label className="block text-slate-400 mb-1">Texto</label>
                      <input
                        type="text"
                        value={selectedShape.text || ''}
                        onChange={(e) => onUpdateShape(selectedShape.id, { text: e.target.value })}
                        className="w-full bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 text-slate-100"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-slate-400 mb-1">Tamanho da Fonte</label>
                        <input
                          type="number"
                          min={10}
                          max={96}
                          value={selectedShape.font_size || 18}
                          onChange={(e) =>
                            onUpdateShape(selectedShape.id, { font_size: Number(e.target.value) })
                          }
                          className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-slate-100"
                        />
                      </div>
                      <div className="flex items-end">
                        <label className="flex items-center gap-2 cursor-pointer bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 w-full">
                          <input
                            type="checkbox"
                            checked={Boolean(selectedShape.bold)}
                            onChange={(e) =>
                              onUpdateShape(selectedShape.id, { bold: e.target.checked })
                            }
                          />
                          <span>Negrito</span>
                        </label>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-slate-400 mb-1">Largura</label>
                      <input
                        type="number"
                        min={20}
                        value={selectedShape.width}
                        onChange={(e) =>
                          onUpdateShape(selectedShape.id, { width: Number(e.target.value) })
                        }
                        className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-slate-100"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-400 mb-1">Altura</label>
                      <input
                        type="number"
                        min={20}
                        value={selectedShape.height}
                        onChange={(e) =>
                          onUpdateShape(selectedShape.id, { height: Number(e.target.value) })
                        }
                        className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-slate-100"
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-slate-400 mb-1">Cor</label>
                    <input
                      type="color"
                      value={selectedShape.fill}
                      onChange={(e) => onUpdateShape(selectedShape.id, { fill: e.target.value })}
                      className="w-full h-8 bg-slate-900 border border-slate-700 rounded"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Opacidade</label>
                    <input
                      type="range"
                      min={0.1}
                      max={1}
                      step={0.05}
                      value={selectedShape.opacity}
                      onChange={(e) =>
                        onUpdateShape(selectedShape.id, { opacity: Number(e.target.value) })
                      }
                      className="w-full mt-2"
                    />
                  </div>
                </div>
              </div>
            )}

            {selectedImage && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-slate-100">Imagem de Fundo</span>
                  <button
                    onClick={() => onDeleteImage(selectedImage.id)}
                    className="text-rose-400 hover:text-rose-300 flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Excluir
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-slate-400 mb-1">Largura</label>
                    <input
                      type="number"
                      min={40}
                      value={selectedImage.width}
                      onChange={(e) =>
                        onUpdateImage(selectedImage.id, { width: Number(e.target.value) })
                      }
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-slate-100"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Altura</label>
                    <input
                      type="number"
                      min={40}
                      value={selectedImage.height}
                      onChange={(e) =>
                        onUpdateImage(selectedImage.id, { height: Number(e.target.value) })
                      }
                      className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-slate-100"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Opacidade</label>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={selectedImage.opacity}
                    onChange={(e) =>
                      onUpdateImage(selectedImage.id, { opacity: Number(e.target.value) })
                    }
                    className="w-full"
                  />
                </div>
              </div>
            )}
          </>
        )}

        {tab === 'icons' && (
          <div className="space-y-3">
            <p className="text-slate-400">
              Suba ícones personalizados (PNG/SVG) para aplicar automaticamente ou por equipamento.
            </p>
            <div className="flex gap-2">
              <select
                value={iconRole}
                onChange={(e) => setIconRole(e.target.value as NodeRole)}
                className="flex-1 bg-slate-900 border border-slate-700 rounded px-2 py-1.5 text-slate-100"
              >
                <option value="router">Roteador</option>
                <option value="switch">Switch</option>
                <option value="endpoint">Endpoint</option>
              </select>
              <input
                ref={iconFileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onAddCustomIcon(iconRole, f);
                  e.target.value = '';
                }}
              />
              <button
                onClick={() => iconFileRef.current?.click()}
                className="px-3 py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white font-medium flex items-center gap-1"
              >
                <Upload className="w-3.5 h-3.5" /> Subir
              </button>
            </div>

            <div className="space-y-2 pt-2">
              {snapshot.ui.custom_icons.length === 0 && (
                <p className="text-slate-500 italic">Nenhum ícone personalizado cadastrado.</p>
              )}
              {snapshot.ui.custom_icons.map((ic: CustomIcon) => (
                <div
                  key={ic.id}
                  className="flex items-center justify-between bg-slate-900 border border-slate-800 rounded p-2"
                >
                  <div className="flex items-center gap-2">
                    <img src={ic.data_url} alt={ic.name} className="w-7 h-7 object-contain" />
                    <div>
                      <div className="text-slate-200 font-medium truncate max-w-[130px]">
                        {ic.name}
                      </div>
                      <div className="text-[10px] text-slate-400 uppercase">{ic.role}</div>
                    </div>
                  </div>
                  <button
                    onClick={() => onDeleteCustomIcon(ic.id)}
                    className="text-rose-400 hover:text-rose-300 p-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'ospf' && (
          <div className="space-y-4">
            <div className="bg-slate-900/70 border border-slate-800 rounded-lg p-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <div className="font-semibold text-slate-200">DummyOSPF Speaker</div>
                <button
                  type="button"
                  onClick={() => clearOspf()}
                  className="px-2 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 text-[10px]"
                >
                  Limpar LSDB
                </button>
              </div>
              <div className="text-[11px] text-slate-400">
                Router ID: <span className="font-mono text-sky-400">{snapshot.ospf.speaker.router_id}</span>
              </div>
              <div className="text-[11px] text-slate-400">
                Raw IP 89: <span className="text-slate-300">{snapshot.ospf.speaker.raw_socket_status}</span>
              </div>
            </div>

            {/* Traffic flows */}
            <div className="space-y-2">
              <div className="font-semibold text-slate-200">Fluxos de Tráfego Ativos (SPF)</div>
              <div className="flex gap-1.5">
                <select
                  value={flowSrc}
                  onChange={(e) => setFlowSrc(e.target.value)}
                  className="flex-1 bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-[11px]"
                >
                  {snapshot.ospf.nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.label}
                    </option>
                  ))}
                </select>
                <span className="self-center text-slate-500">→</span>
                <select
                  value={flowDst}
                  onChange={(e) => setFlowDst(e.target.value)}
                  className="flex-1 bg-slate-900 border border-slate-700 rounded px-1.5 py-1 text-[11px]"
                >
                  {snapshot.ospf.nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.label}
                    </option>
                  ))}
                </select>
                <button
                  onClick={() => {
                    if (flowSrc && flowDst && flowSrc !== flowDst) {
                      onSetTrafficFlows([
                        ...snapshot.ospf.traffic_flows,
                        { source: flowSrc, target: flowDst },
                      ]);
                    }
                  }}
                  className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-medium"
                >
                  +
                </button>
              </div>
              <div className="space-y-1">
                {snapshot.ospf.traffic_flows.map((f, idx) => (
                  <div
                    key={`${f.source}-${f.target}-${idx}`}
                    className="flex items-center justify-between bg-slate-900 border border-slate-800 rounded px-2 py-1"
                  >
                    <span className="font-mono text-[11px] text-emerald-300">
                      {f.source} → {f.target}
                    </span>
                    <button
                      onClick={() =>
                        onSetTrafficFlows(snapshot.ospf.traffic_flows.filter((_, i) => i !== idx))
                      }
                      className="text-rose-400 hover:text-rose-300"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Neighbors */}
            <div className="space-y-1.5">
              <div className="font-semibold text-slate-200">
                Vizinhos OSPF ({snapshot.ospf.neighbors.length})
              </div>
              {snapshot.ospf.neighbors.map((nbr) => (
                <div
                  key={nbr.router_id}
                  className="flex items-center justify-between bg-slate-900 border border-slate-800 rounded px-2 py-1.5 text-[11px]"
                >
                  <div>
                    <div className="font-mono text-slate-200">{nbr.router_id}</div>
                    <div className="text-[10px] text-slate-500">
                      {nbr.transport.toUpperCase()} · LSAs: {nbr.lsas_received}
                    </div>
                  </div>
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-semibold">
                    {nbr.state}
                  </span>
                </div>
              ))}
            </div>

            {/* LSDB */}
            <div className="space-y-1.5">
              <div className="font-semibold text-slate-200">
                LSDB Capturada ({snapshot.ospf.lsas.length} LSAs)
              </div>
              {snapshot.ospf.lsas.map((lsa) => (
                <div
                  key={`${lsa.ls_type}-${lsa.link_state_id}-${lsa.advertising_router}`}
                  className="bg-slate-900 border border-slate-800 rounded p-2 text-[11px] space-y-1"
                >
                  <div className="flex justify-between font-mono text-sky-300">
                    <span>Type-{lsa.ls_type} · {lsa.advertising_router}</span>
                    <span className="text-slate-500">{lsa.sequence_number}</span>
                  </div>
                  {lsa.links.map((l, i) => (
                    <div key={i} className="flex justify-between text-slate-400 pl-2">
                      <span>↳ {l.link_id} ({l.link_data})</span>
                      <span className="text-amber-300 font-mono">cost {l.metric}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
