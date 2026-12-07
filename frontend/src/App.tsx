import React, { useEffect, useMemo, useState } from 'react';
import {
  AuthUser,
  connectTopologyWS,
  fetchTopology,
  getAuthStatus,
  getMe,
  getStoredToken,
  logout,
  patchLayout,
  resetSimulator,
  setSpfRoot,
  setStoredToken,
  setTrafficFlows,
  toggleSimLink,
  updateSimLinkCost,
} from './services/api';
import {
  BackgroundImage,
  BackgroundShape,
  CustomIcon,
  EditorTool,
  ManualLink,
  ManualNode,
  MapLink,
  MapNode,
  NodeRole,
  TopologySnapshot,
} from './types/topology';
import { Toolbar } from './components/Toolbar';
import { TopologyCanvas } from './components/TopologyCanvas';
import { Sidebar } from './components/Sidebar';
import { LoginPage } from './components/LoginPage';

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export function App() {
  const [authLoading, setAuthLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [initialSettings, setInitialSettings] = useState<Record<string, string>>({});
  const [user, setUser] = useState<AuthUser | null>(null);

  const [snapshot, setSnapshot] = useState<TopologySnapshot | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [activeTool, setActiveTool] = useState<EditorTool>('select');

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedLinkId, setSelectedLinkId] = useState<string | null>(null);
  const [selectedShapeId, setSelectedShapeId] = useState<string | null>(null);
  const [selectedImageId, setSelectedImageId] = useState<string | null>(null);
  const [pendingLinkSource, setPendingLinkSource] = useState<string | null>(null);

  useEffect(() => {
    const boot = async () => {
      try {
        const status = await getAuthStatus();
        setNeedsSetup(status.needs_setup);
        setInitialSettings(status.settings || {});
        if (!status.needs_setup && getStoredToken()) {
          try {
            const me = await getMe();
            setUser(me.user);
          } catch {
            setStoredToken(null);
          }
        }
      } catch (err) {
        console.error(err);
      } finally {
        setAuthLoading(false);
      }
    };
    boot();
  }, []);

  useEffect(() => {
    if (!user) return;
    fetchTopology().then(setSnapshot).catch(console.error);
    const disconnect = connectTopologyWS(setSnapshot, setWsConnected);
    return disconnect;
  }, [user]);

  const allNodes: MapNode[] = useMemo(() => {
    if (!snapshot) return [];
    const overrides = snapshot.ui.node_overrides || {};
    const manual = (snapshot.ui.manual_nodes || []).map((mn) => {
      const ov = overrides[mn.id] || {};
      return {
        ...mn,
        label: ov.label || mn.label,
        role: ov.role || mn.role,
        custom_icon_id: ov.custom_icon_id ?? mn.custom_icon_id,
      };
    });
    return [...snapshot.ospf.nodes, ...manual];
  }, [snapshot]);

  const allLinks: MapLink[] = useMemo(() => {
    if (!snapshot) return [];
    const descs = snapshot.ui.link_descriptions || {};
    const manual = (snapshot.ui.manual_links || []).map((ml) => ({
      ...ml,
      kind: 'manual' as const,
      description: descs[ml.id] ?? ml.description ?? '',
    }));
    return [...snapshot.ospf.links, ...manual];
  }, [snapshot]);

  if (authLoading) {
    return (
      <div className="h-screen w-screen bg-slate-950 text-slate-200 flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!user) {
    return (
      <LoginPage
        needsSetup={needsSetup}
        initialSettings={initialSettings}
        onAuthenticated={(u) => {
          setNeedsSetup(false);
          setUser(u);
        }}
      />
    );
  }

  if (!snapshot) {
    return (
      <div className="h-screen w-screen bg-slate-950 text-slate-200 flex items-center justify-center">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-2 border-sky-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-slate-400">Conectando ao DummyOSPF e carregando LSDB...</p>
        </div>
      </div>
    );
  }

  const selectedNode = allNodes.find((n) => n.id === selectedNodeId) || null;
  const selectedLink = allLinks.find((l) => l.id === selectedLinkId) || null;
  const selectedShape =
    snapshot.ui.background_shapes.find((s) => s.id === selectedShapeId) || null;
  const selectedImage =
    snapshot.ui.background_images.find((i) => i.id === selectedImageId) || null;

  const clearSelection = () => {
    setSelectedNodeId(null);
    setSelectedLinkId(null);
    setSelectedShapeId(null);
    setSelectedImageId(null);
  };

  const handleMoveNode = (id: string, x: number, y: number, commit: boolean) => {
    const isManual = snapshot.ui.manual_nodes.some((n) => n.id === id);
    if (isManual) {
      const updated = snapshot.ui.manual_nodes.map((n) => (n.id === id ? { ...n, x, y } : n));
      setSnapshot({ ...snapshot, ui: { ...snapshot.ui, manual_nodes: updated } });
      if (commit) patchLayout({ manual_nodes: updated });
    } else {
      const positions = { ...snapshot.ui.node_positions, [id]: { x, y } };
      const ospfNodes = snapshot.ospf.nodes.map((n) => (n.id === id ? { ...n, x, y } : n));
      setSnapshot({
        ...snapshot,
        ospf: { ...snapshot.ospf, nodes: ospfNodes },
        ui: { ...snapshot.ui, node_positions: positions },
      });
      if (commit) patchLayout({ node_positions: positions });
    }
  };

  const handleMoveShape = (id: string, x: number, y: number, commit: boolean) => {
    const updated = snapshot.ui.background_shapes.map((s) => (s.id === id ? { ...s, x, y } : s));
    setSnapshot({ ...snapshot, ui: { ...snapshot.ui, background_shapes: updated } });
    if (commit) patchLayout({ background_shapes: updated });
  };

  const handleResizeShape = (id: string, width: number, height: number, commit: boolean) => {
    const updated = snapshot.ui.background_shapes.map((s) =>
      s.id === id ? { ...s, width, height } : s
    );
    setSnapshot({ ...snapshot, ui: { ...snapshot.ui, background_shapes: updated } });
    if (commit) patchLayout({ background_shapes: updated });
  };

  const handleMoveImage = (id: string, x: number, y: number, commit: boolean) => {
    const updated = snapshot.ui.background_images.map((im) =>
      im.id === id ? { ...im, x, y } : im
    );
    setSnapshot({ ...snapshot, ui: { ...snapshot.ui, background_images: updated } });
    if (commit) patchLayout({ background_images: updated });
  };

  const handleResizeImage = (id: string, width: number, height: number, commit: boolean) => {
    const updated = snapshot.ui.background_images.map((im) =>
      im.id === id ? { ...im, width, height } : im
    );
    setSnapshot({ ...snapshot, ui: { ...snapshot.ui, background_images: updated } });
    if (commit) patchLayout({ background_images: updated });
  };

  const handleUpdateLinkCurve = (linkId: string, curveOffset: number, commit: boolean) => {
    const next = { ...(snapshot.ui.link_curves || {}), [linkId]: curveOffset };
    setSnapshot({ ...snapshot, ui: { ...snapshot.ui, link_curves: next } });
    if (commit) patchLayout({ link_curves: next });
  };

  const handleCanvasCreate = async (x: number, y: number) => {
    if (activeTool === 'add-client' || activeTool === 'add-uplink') {
      const kind = activeTool === 'add-client' ? 'client' : 'uplink';
      const id = `${kind}-${Date.now()}`;
      const newNode: ManualNode = {
        id,
        label: kind === 'client' ? `Cliente ${snapshot.ui.manual_nodes.length + 1}` : `Uplink ${snapshot.ui.manual_nodes.length + 1}`,
        kind,
        role: kind === 'client' ? 'endpoint' : 'router',
        x,
        y,
      };
      const updated = [...snapshot.ui.manual_nodes, newNode];
      await patchLayout({ manual_nodes: updated });
      clearSelection();
      setSelectedNodeId(id);
      setActiveTool('select');
      return;
    }

    if (activeTool.startsWith('shape-')) {
      const type = activeTool.replace('shape-', '') as BackgroundShape['type'];
      const id = `shape-${Date.now()}`;
      const newShape: BackgroundShape = {
        id,
        type,
        x,
        y,
        width: 140,
        height: 90,
        fill: type === 'text' ? '#e2e8f0' : '#1e293b',
        stroke: '#475569',
        opacity: type === 'text' ? 1 : 0.65,
        text: type === 'text' ? 'Área / Região' : undefined,
        font_size: 20,
        bold: true,
      };
      const updated = [...snapshot.ui.background_shapes, newShape];
      await patchLayout({ background_shapes: updated });
      clearSelection();
      setSelectedShapeId(id);
      setActiveTool('select');
    }
  };

  const handleConnectNodeClick = async (nodeId: string) => {
    if (!pendingLinkSource) {
      setPendingLinkSource(nodeId);
      return;
    }
    if (pendingLinkSource === nodeId) {
      setPendingLinkSource(null);
      return;
    }
    const id = `manual-${Date.now()}`;
    const newLink: ManualLink = {
      id,
      source: pendingLinkSource,
      target: nodeId,
      cost_a_to_b: 10,
      cost_b_to_a: 10,
      status: 'up',
      in_use: true,
      traffic_direction: 'both',
      kind: 'manual',
      description: '',
    };
    const updated = [...snapshot.ui.manual_links, newLink];
    await patchLayout({ manual_links: updated });
    setPendingLinkSource(null);
    setActiveTool('select');
    clearSelection();
    setSelectedLinkId(id);
  };

  const handleUploadBgImage = async (file: File) => {
    const data_url = await readFileAsDataUrl(file);
    const img: BackgroundImage = {
      id: `bg-${Date.now()}`,
      name: file.name,
      data_url,
      x: 120,
      y: 80,
      width: 600,
      height: 400,
      opacity: 0.45,
    };
    await patchLayout({ background_images: [...snapshot.ui.background_images, img] });
    clearSelection();
    setSelectedImageId(img.id);
  };

  const handleAddCustomIcon = async (role: NodeRole, file: File) => {
    const data_url = await readFileAsDataUrl(file);
    const icon: CustomIcon = {
      id: `icon-${Date.now()}`,
      name: file.name,
      role,
      data_url,
    };
    await patchLayout({ custom_icons: [...snapshot.ui.custom_icons, icon] });
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-950 text-slate-100 overflow-hidden">
      <Toolbar
        activeTool={activeTool}
        setActiveTool={(t) => {
          setPendingLinkSource(null);
          setActiveTool(t);
        }}
        backboneLocked={snapshot.ui.backbone_locked}
        onToggleBackboneLock={() =>
          patchLayout({ backbone_locked: !snapshot.ui.backbone_locked })
        }
        wsConnected={wsConnected}
        speakerPort={snapshot.ospf.speaker.listen_port}
        username={user.username}
        onLogout={async () => {
          await logout();
          setUser(null);
          setSnapshot(null);
        }}
        onUploadBgImage={handleUploadBgImage}
        onResetSimulator={resetSimulator}
      />

      <div className="flex-1 flex min-h-0">
        <TopologyCanvas
          nodes={allNodes}
          links={allLinks}
          linkCurves={snapshot.ui.link_curves || {}}
          backgroundImages={snapshot.ui.background_images}
          backgroundShapes={snapshot.ui.background_shapes}
          customIcons={snapshot.ui.custom_icons}
          backboneLocked={snapshot.ui.backbone_locked}
          activeTool={activeTool}
          selectedNodeId={selectedNodeId}
          selectedLinkId={selectedLinkId}
          selectedShapeId={selectedShapeId}
          selectedImageId={selectedImageId}
          pendingLinkSource={pendingLinkSource}
          onSelectNode={(id) => {
            clearSelection();
            setSelectedNodeId(id);
          }}
          onSelectLink={(id) => {
            clearSelection();
            setSelectedLinkId(id);
          }}
          onSelectShape={(id) => {
            clearSelection();
            setSelectedShapeId(id);
          }}
          onSelectImage={(id) => {
            clearSelection();
            setSelectedImageId(id);
          }}
          onMoveNode={handleMoveNode}
          onMoveShape={handleMoveShape}
          onResizeShape={handleResizeShape}
          onMoveImage={handleMoveImage}
          onResizeImage={handleResizeImage}
          onUpdateLinkCurve={handleUpdateLinkCurve}
          onCanvasCreate={handleCanvasCreate}
          onConnectNodeClick={handleConnectNodeClick}
        />

        <Sidebar
          snapshot={snapshot}
          selectedNode={selectedNode}
          selectedLink={selectedLink}
          selectedShape={selectedShape}
          selectedImage={selectedImage}
          onUpdateNodeOverride={(id, patch) => {
            const next = {
              ...snapshot.ui.node_overrides,
              [id]: { ...(snapshot.ui.node_overrides[id] || {}), ...patch },
            };
            patchLayout({ node_overrides: next });
          }}
          onDeleteManualNode={(id) => {
            patchLayout({
              manual_nodes: snapshot.ui.manual_nodes.filter((n) => n.id !== id),
              manual_links: snapshot.ui.manual_links.filter(
                (l) => l.source !== id && l.target !== id
              ),
            });
            setSelectedNodeId(null);
          }}
          onUpdateLinkDescription={(linkId, description) => {
            const next = { ...snapshot.ui.link_descriptions, [linkId]: description };
            patchLayout({ link_descriptions: next });
          }}
          onUpdateLinkCurve={(linkId, curveOffset) =>
            handleUpdateLinkCurve(linkId, curveOffset, true)
          }
          onUpdateManualLink={(linkId, patch) => {
            const next = snapshot.ui.manual_links.map((l) =>
              l.id === linkId ? { ...l, ...patch } : l
            );
            patchLayout({ manual_links: next });
          }}
          onDeleteManualLink={(linkId) => {
            patchLayout({
              manual_links: snapshot.ui.manual_links.filter((l) => l.id !== linkId),
            });
            setSelectedLinkId(null);
          }}
          onToggleOspfLink={(src, dst, down) => toggleSimLink(src, dst, down)}
          onUpdateOspfLinkCost={(src, dst, costAB, costBA) =>
            updateSimLinkCost(src, dst, costAB, costBA)
          }
          onSetSpfRoot={(rid) => setSpfRoot(rid)}
          onSetTrafficFlows={(flows) => setTrafficFlows(flows)}
          onUpdateShape={(id, patch) => {
            const next = snapshot.ui.background_shapes.map((s) =>
              s.id === id ? { ...s, ...patch } : s
            );
            patchLayout({ background_shapes: next });
          }}
          onDeleteShape={(id) => {
            patchLayout({
              background_shapes: snapshot.ui.background_shapes.filter((s) => s.id !== id),
            });
            setSelectedShapeId(null);
          }}
          onUpdateImage={(id, patch) => {
            const next = snapshot.ui.background_images.map((im) =>
              im.id === id ? { ...im, ...patch } : im
            );
            patchLayout({ background_images: next });
          }}
          onDeleteImage={(id) => {
            patchLayout({
              background_images: snapshot.ui.background_images.filter((im) => im.id !== id),
            });
            setSelectedImageId(null);
          }}
          onAddCustomIcon={handleAddCustomIcon}
          onDeleteCustomIcon={(id) =>
            patchLayout({
              custom_icons: snapshot.ui.custom_icons.filter((ic) => ic.id !== id),
            })
          }
        />
      </div>
    </div>
  );
}

export default App;
