"""FastAPI application for DummyOSPF real-time topology collector and dynamic map."""

from __future__ import annotations

import asyncio
import math
import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Dict, List, Optional, Set

from fastapi import Depends, FastAPI, Header, HTTPException, Query, WebSocket, WebSocketDisconnect, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from .db import LocalDB
from .ospf.lsdb import LSDB
from .ospf.speaker import DummyOSPFSpeaker, OSPFNetworkSimulator
from .storage import TopologyStorage

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = Path(os.getenv("DINAMAP_DATA_DIR", str(BASE_DIR / "data")))
DATA_PATH = DATA_DIR / "topology_state.json"
DB_PATH = DATA_DIR / "dinamap.db"
FRONTEND_DIST = BASE_DIR.parent / "frontend" / "dist"


class ConnectionManager:
    def __init__(self) -> None:
        self.active: Set[WebSocket] = set()

    async def connect(self, ws: WebSocket) -> None:
        await ws.accept()
        self.active.add(ws)

    def disconnect(self, ws: WebSocket) -> None:
        self.active.discard(ws)

    async def broadcast(self, payload: Dict[str, Any]) -> None:
        dead: List[WebSocket] = []
        for ws in list(self.active):
            try:
                await ws.send_json(payload)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.active.discard(ws)


db = LocalDB(DB_PATH)
initial_settings = db.get_settings()

lsdb = LSDB(collector_router_id=initial_settings.get("OSPF_ROUTER_ID", "10.255.255.254"))
storage = TopologyStorage(DATA_PATH)
ws_manager = ConnectionManager()


async def broadcast_topology() -> None:
    snapshot = build_full_snapshot()
    await ws_manager.broadcast({"type": "topology_update", "data": snapshot})


speaker = DummyOSPFSpeaker(
    lsdb=lsdb,
    router_id=initial_settings.get("OSPF_ROUTER_ID", "10.255.255.254"),
    area_id=initial_settings.get("OSPF_AREA_ID", "0.0.0.0"),
    listen_port=int(initial_settings.get("OSPF_LISTEN_PORT", "8989")),
    enable_raw_socket=True,
    on_change=broadcast_topology,
)
simulator = OSPFNetworkSimulator(speaker=speaker)


def _auto_assign_positions(nodes: List[Dict[str, Any]]) -> None:
    """Assign stable initial positions for backbone nodes that don't have saved coordinates yet."""
    positions = storage.state["node_positions"]
    missing = [n for n in nodes if n["id"] not in positions]
    if not missing:
        return

    cx, cy = 560.0, 340.0
    radius = 220.0
    total = max(len(nodes), 1)
    changed = False
    for idx, node in enumerate(nodes):
        nid = node["id"]
        if nid not in positions:
            angle = (2 * math.pi * idx / total) - math.pi / 2
            positions[nid] = {
                "x": round(cx + radius * math.cos(angle), 1),
                "y": round(cy + radius * math.sin(angle), 1),
            }
            changed = True
    if changed:
        storage.save()


def build_full_snapshot() -> Dict[str, Any]:
    ospf_data = lsdb.build_topology()
    _auto_assign_positions(ospf_data["nodes"])

    state = storage.get_state()
    positions = state["node_positions"]
    overrides = state["node_overrides"]
    descriptions = state["link_descriptions"]

    for node in ospf_data["nodes"]:
        nid = node["id"]
        pos = positions.get(nid, {"x": 400.0, "y": 300.0})
        node["x"] = pos["x"]
        node["y"] = pos["y"]
        ov = overrides.get(nid, {})
        if ov.get("label"):
            node["label"] = ov["label"]
        if ov.get("role"):
            node["role"] = ov["role"]
        if ov.get("custom_icon_id"):
            node["custom_icon_id"] = ov["custom_icon_id"]

    for lnk in ospf_data["links"]:
        lnk["description"] = descriptions.get(lnk["id"], "")

    return {
        "ospf": {
            "spf_root": ospf_data["spf_root"],
            "traffic_flows": ospf_data["traffic_flows"],
            "nodes": ospf_data["nodes"],
            "links": ospf_data["links"],
            "lsas": ospf_data["lsas"],
            "last_updated": ospf_data["last_updated"],
            "neighbors": speaker.get_neighbors(),
            "speaker": {
                "router_id": speaker.router_id,
                "listen_port": speaker.listen_port,
                "raw_socket_active": speaker.raw_socket_active,
                "raw_socket_status": speaker.raw_socket_status,
                "simulator_running": simulator.running,
            },
        },
        "ui": state,
    }


def _extract_bearer(authorization: Optional[str]) -> Optional[str]:
    if not authorization:
        return None
    if authorization.lower().startswith("bearer "):
        return authorization[7:].strip()
    return authorization.strip()


def require_user(authorization: Optional[str] = Header(default=None)) -> Dict[str, Any]:
    token = _extract_bearer(authorization)
    user = db.get_user_by_token(token)
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")
    return user


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await speaker.start()
    yield
    await simulator.stop()
    await speaker.stop()


app = FastAPI(title="DinaMap — DummyOSPF Dynamic Topology Map", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class SetupReq(BaseModel):
    username: str
    password: str
    ospf_router_id: str = "10.255.255.254"
    ospf_listen_port: int = 8989
    ospf_area_id: str = "0.0.0.0"
    ospf_enable_simulator: bool = False
    app_port: int = 8090


class LoginReq(BaseModel):
    username: str
    password: str


class LayoutPatch(BaseModel):
    backbone_locked: Optional[bool] = None
    node_positions: Optional[Dict[str, Dict[str, float]]] = None
    node_overrides: Optional[Dict[str, Dict[str, Any]]] = None
    manual_nodes: Optional[List[Dict[str, Any]]] = None
    manual_links: Optional[List[Dict[str, Any]]] = None
    link_descriptions: Optional[Dict[str, str]] = None
    link_curves: Optional[Dict[str, float]] = None
    background_images: Optional[List[Dict[str, Any]]] = None
    background_shapes: Optional[List[Dict[str, Any]]] = None
    custom_icons: Optional[List[Dict[str, Any]]] = None


class SpfRootReq(BaseModel):
    router_id: str


class TrafficFlowsReq(BaseModel):
    flows: List[Dict[str, str]]


class ToggleLinkReq(BaseModel):
    source: str
    target: str
    down: bool


class LinkCostReq(BaseModel):
    source: str
    target: str
    cost_a_to_b: int
    cost_b_to_a: int


@app.get("/api/health")
async def health() -> Dict[str, Any]:
    return {"status": "ok", "neighbors": len(speaker.neighbors), "lsas": len(lsdb.entries)}


@app.get("/api/auth/status")
async def auth_status() -> Dict[str, Any]:
    return {
        "needs_setup": not db.has_users(),
        "settings": db.get_settings(),
    }


@app.post("/api/auth/setup")
async def auth_setup(req: SetupReq) -> Dict[str, Any]:
    if db.has_users():
        raise HTTPException(status_code=400, detail="Initial setup already completed.")
    try:
        user = db.create_user(req.username, req.password, role="admin")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    saved_settings = db.save_settings(
        {
            "OSPF_ROUTER_ID": req.ospf_router_id,
            "OSPF_LISTEN_PORT": str(req.ospf_listen_port),
            "OSPF_AREA_ID": req.ospf_area_id,
            "OSPF_ENABLE_SIMULATOR": "true" if req.ospf_enable_simulator else "false",
            "APP_PORT": str(req.app_port),
        }
    )

    lsdb.collector_router_id = req.ospf_router_id
    speaker.router_id = req.ospf_router_id
    speaker.area_id = req.ospf_area_id

    if req.ospf_enable_simulator and not simulator.running:
        await simulator.start()
    elif not req.ospf_enable_simulator and simulator.running:
        await simulator.stop()

    token = db.create_session(user["id"])
    return {"token": token, "user": user, "settings": saved_settings}


@app.post("/api/auth/login")
async def auth_login(req: LoginReq) -> Dict[str, Any]:
    user = db.authenticate(req.username, req.password)
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")
    token = db.create_session(user["id"])
    return {"token": token, "user": user}


@app.post("/api/auth/logout")
async def auth_logout(authorization: Optional[str] = Header(default=None)) -> Dict[str, Any]:
    token = _extract_bearer(authorization)
    if token:
        db.delete_session(token)
    return {"status": "ok"}


@app.get("/api/auth/me")
async def auth_me(user: Dict[str, Any] = Depends(require_user)) -> Dict[str, Any]:
    return {"user": user, "settings": db.get_settings()}


@app.get("/api/topology")
async def get_topology(_user: Dict[str, Any] = Depends(require_user)) -> Dict[str, Any]:
    return build_full_snapshot()


@app.put("/api/layout")
async def update_layout(
    patch: LayoutPatch, _user: Dict[str, Any] = Depends(require_user)
) -> Dict[str, Any]:
    data = {k: v for k, v in patch.model_dump().items() if v is not None}
    storage.update_state(data)
    snapshot = build_full_snapshot()
    await ws_manager.broadcast({"type": "topology_update", "data": snapshot})
    return snapshot


@app.post("/api/ospf/spf-root")
async def set_spf_root(
    req: SpfRootReq, _user: Dict[str, Any] = Depends(require_user)
) -> Dict[str, Any]:
    lsdb.spf_root = req.router_id
    snapshot = build_full_snapshot()
    await ws_manager.broadcast({"type": "topology_update", "data": snapshot})
    return snapshot


@app.post("/api/ospf/traffic-flows")
async def set_traffic_flows(
    req: TrafficFlowsReq, _user: Dict[str, Any] = Depends(require_user)
) -> Dict[str, Any]:
    lsdb.traffic_flows = [
        (f["source"], f["target"]) for f in req.flows if f.get("source") and f.get("target")
    ]
    snapshot = build_full_snapshot()
    await ws_manager.broadcast({"type": "topology_update", "data": snapshot})
    return snapshot


@app.post("/api/simulator/toggle-link")
async def sim_toggle_link(
    req: ToggleLinkReq, _user: Dict[str, Any] = Depends(require_user)
) -> Dict[str, Any]:
    await simulator.toggle_link(req.source, req.target, req.down)
    await asyncio.sleep(0.05)
    return build_full_snapshot()


@app.post("/api/simulator/link-cost")
async def sim_link_cost(
    req: LinkCostReq, _user: Dict[str, Any] = Depends(require_user)
) -> Dict[str, Any]:
    await simulator.update_link_cost(req.source, req.target, req.cost_a_to_b, req.cost_b_to_a)
    await asyncio.sleep(0.05)
    return build_full_snapshot()


@app.post("/api/simulator/start")
async def sim_start(_user: Dict[str, Any] = Depends(require_user)) -> Dict[str, Any]:
    await simulator.start()
    await asyncio.sleep(0.05)
    return build_full_snapshot()


@app.post("/api/simulator/stop")
async def sim_stop(_user: Dict[str, Any] = Depends(require_user)) -> Dict[str, Any]:
    await simulator.stop()
    return build_full_snapshot()


@app.post("/api/simulator/reset")
async def sim_reset(_user: Dict[str, Any] = Depends(require_user)) -> Dict[str, Any]:
    lsdb.clear()
    simulator.seed_default_backbone()
    await simulator.start()
    await asyncio.sleep(0.05)
    return build_full_snapshot()


@app.post("/api/ospf/clear")
async def ospf_clear(_user: Dict[str, Any] = Depends(require_user)) -> Dict[str, Any]:
    await simulator.stop()
    lsdb.clear()
    speaker.neighbors.clear()
    snapshot = build_full_snapshot()
    await ws_manager.broadcast({"type": "topology_update", "data": snapshot})
    return snapshot


@app.websocket("/ws/topology")
async def websocket_topology(ws: WebSocket, token: Optional[str] = Query(default=None)) -> None:
    if not db.get_user_by_token(token):
        await ws.close(code=1008)
        return
    await ws_manager.connect(ws)
    try:
        await ws.send_json({"type": "topology_update", "data": build_full_snapshot()})
        while True:
            await ws.receive_text()
    except WebSocketDisconnect:
        ws_manager.disconnect(ws)
    except Exception:
        ws_manager.disconnect(ws)


if FRONTEND_DIST.exists():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIST), html=True), name="frontend")
