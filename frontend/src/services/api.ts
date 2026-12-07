import { TopologySnapshot, UIState } from '../types/topology';

const API_BASE = '';
const TOKEN_KEY = 'dinamap_auth_token';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const token = getStoredToken();
  return token ? { ...extra, Authorization: `Bearer ${token}` } : extra;
}

export interface AuthUser {
  id: number;
  username: string;
  role: string;
}

export interface AuthStatusResponse {
  needs_setup: boolean;
  settings: Record<string, string>;
}

export interface SetupPayload {
  username: string;
  password: string;
  ospf_router_id: string;
  ospf_listen_port: number;
  ospf_area_id: string;
  ospf_enable_simulator: boolean;
  app_port: number;
}

export async function getAuthStatus(): Promise<AuthStatusResponse> {
  const res = await fetch(`${API_BASE}/api/auth/status`);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function setupApp(
  payload: SetupPayload
): Promise<{ token: string; user: AuthUser; settings: Record<string, string> }> {
  const res = await fetch(`${API_BASE}/api/auth/setup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `HTTP ${res.status}`);
  }
  const data = await res.json();
  setStoredToken(data.token);
  return data;
}

export async function login(
  username: string,
  password: string
): Promise<{ token: string; user: AuthUser }> {
  const res = await fetch(`${API_BASE}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Credenciais inválidas');
  }
  const data = await res.json();
  setStoredToken(data.token);
  return data;
}

export async function logout(): Promise<void> {
  await fetch(`${API_BASE}/api/auth/logout`, {
    method: 'POST',
    headers: authHeaders(),
  }).catch(() => {});
  setStoredToken(null);
}

export async function getMe(): Promise<{ user: AuthUser; settings: Record<string, string> }> {
  const res = await fetch(`${API_BASE}/api/auth/me`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function fetchTopology(): Promise<TopologySnapshot> {
  const res = await fetch(`${API_BASE}/api/topology`, {
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function patchLayout(patch: Partial<UIState>): Promise<TopologySnapshot> {
  const res = await fetch(`${API_BASE}/api/layout`, {
    method: 'PUT',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(patch),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function setSpfRoot(routerId: string): Promise<TopologySnapshot> {
  const res = await fetch(`${API_BASE}/api/ospf/spf-root`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ router_id: routerId }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function setTrafficFlows(
  flows: Array<{ source: string; target: string }>
): Promise<TopologySnapshot> {
  const res = await fetch(`${API_BASE}/api/ospf/traffic-flows`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ flows }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function toggleSimLink(
  source: string,
  target: string,
  down: boolean
): Promise<TopologySnapshot> {
  const res = await fetch(`${API_BASE}/api/simulator/toggle-link`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ source, target, down }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function updateSimLinkCost(
  source: string,
  target: string,
  costAToB: number,
  costBToA: number
): Promise<TopologySnapshot> {
  const res = await fetch(`${API_BASE}/api/simulator/link-cost`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({
      source,
      target,
      cost_a_to_b: costAToB,
      cost_b_to_a: costBToA,
    }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function resetSimulator(): Promise<TopologySnapshot> {
  const res = await fetch(`${API_BASE}/api/simulator/reset`, {
    method: 'POST',
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export async function clearOspf(): Promise<TopologySnapshot> {
  const res = await fetch(`${API_BASE}/api/ospf/clear`, {
    method: 'POST',
    headers: authHeaders(),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

export function connectTopologyWS(
  onUpdate: (snap: TopologySnapshot) => void,
  onStatus?: (connected: boolean) => void
): () => void {
  let ws: WebSocket | null = null;
  let closed = false;
  let timer: number | undefined;

  const connect = () => {
    if (closed) return;
    const token = getStoredToken();
    if (!token) return;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws/topology?token=${encodeURIComponent(token)}`;
    ws = new WebSocket(url);

    ws.onopen = () => onStatus?.(true);
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        if (msg.type === 'topology_update' && msg.data) {
          onUpdate(msg.data);
        }
      } catch {
        // ignore malformed frame
      }
    };
    ws.onclose = () => {
      onStatus?.(false);
      if (!closed) {
        timer = window.setTimeout(connect, 2000);
      }
    };
    ws.onerror = () => {
      ws?.close();
    };
  };

  connect();
  return () => {
    closed = true;
    if (timer) window.clearTimeout(timer);
    ws?.close();
  };
}
