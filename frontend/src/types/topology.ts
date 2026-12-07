export type NodeRole = 'router' | 'switch' | 'endpoint';
export type NodeKind = 'backbone' | 'client' | 'uplink';
export type TrafficDirection = 'none' | 'a_to_b' | 'b_to_a' | 'both';

export interface OSPFNode {
  id: string;
  label: string;
  router_id: string;
  role: NodeRole;
  kind: 'backbone';
  spf_cost: number | null;
  is_spf_root: boolean;
  x: number;
  y: number;
  custom_icon_id?: string;
}

export interface ManualNode {
  id: string;
  label: string;
  kind: 'client' | 'uplink';
  role: NodeRole;
  x: number;
  y: number;
  custom_icon_id?: string;
}

export type MapNode = (OSPFNode | ManualNode) & {
  spf_cost?: number | null;
  is_spf_root?: boolean;
  router_id?: string;
};

export interface OSPFLink {
  id: string;
  source: string;
  target: string;
  cost_a_to_b: number | null;
  cost_b_to_a: number | null;
  source_iface: string;
  target_iface: string;
  status: 'up' | 'down';
  in_use: boolean;
  traffic_direction: TrafficDirection;
  kind: 'ospf';
  description?: string;
}

export interface ManualLink {
  id: string;
  source: string;
  target: string;
  cost_a_to_b: number | null;
  cost_b_to_a: number | null;
  status: 'up' | 'down';
  in_use: boolean;
  traffic_direction?: TrafficDirection;
  kind: 'manual';
  description?: string;
}

export type MapLink = OSPFLink | ManualLink;

export interface BackgroundShape {
  id: string;
  type: 'rect' | 'triangle' | 'circle' | 'text';
  x: number;
  y: number;
  width: number;
  height: number;
  fill: string;
  stroke: string;
  opacity: number;
  text?: string;
  font_size?: number;
  bold?: boolean;
}

export interface BackgroundImage {
  id: string;
  name: string;
  data_url: string;
  x: number;
  y: number;
  width: number;
  height: number;
  opacity: number;
}

export interface CustomIcon {
  id: string;
  name: string;
  role: NodeRole;
  data_url: string;
}

export interface OSPFNeighbor {
  router_id: string;
  peer_addr: string;
  transport: string;
  state: string;
  area_id: string;
  lsas_received: number;
  last_seen_sec_ago: number;
}

export interface LSAItem {
  ls_type: number;
  link_state_id: string;
  advertising_router: string;
  sequence_number: string;
  age: number;
  checksum: string;
  links: Array<{
    link_id: string;
    link_data: string;
    link_type: number;
    metric: number;
  }>;
}

export interface UIState {
  backbone_locked: boolean;
  node_positions: Record<string, { x: number; y: number }>;
  node_overrides: Record<string, { label?: string; role?: NodeRole; custom_icon_id?: string }>;
  manual_nodes: ManualNode[];
  manual_links: ManualLink[];
  link_descriptions: Record<string, string>;
  link_curves: Record<string, number>;
  background_images: BackgroundImage[];
  background_shapes: BackgroundShape[];
  custom_icons: CustomIcon[];
}

export interface TopologySnapshot {
  ospf: {
    spf_root: string | null;
    traffic_flows: Array<{ source: string; target: string }>;
    nodes: OSPFNode[];
    links: OSPFLink[];
    lsas: LSAItem[];
    last_updated: number;
    neighbors: OSPFNeighbor[];
    speaker: {
      router_id: string;
      listen_port: number;
      raw_socket_active: boolean;
      raw_socket_status: string;
      simulator_running: boolean;
    };
  };
  ui: UIState;
}

export type EditorTool =
  | 'select'
  | 'add-client'
  | 'add-uplink'
  | 'connect-link'
  | 'shape-rect'
  | 'shape-triangle'
  | 'shape-circle'
  | 'shape-text';
