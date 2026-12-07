"""Real-time OSPF Link State Database (LSDB) & SPF (Dijkstra) topology engine."""

from __future__ import annotations

import heapq
import time
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Set, Tuple

from .protocol import LSA, LSAType, RouterLinkType


@dataclass
class LSDBEntry:
    lsa: LSA
    received_at: float = field(default_factory=time.time)
    source_peer: str = ""

    @property
    def is_max_age(self) -> bool:
        return self.lsa.header.ls_age >= 3600


@dataclass
class DerivedLink:
    id: str
    source: str
    target: str
    cost_a_to_b: Optional[int]
    cost_b_to_a: Optional[int]
    source_iface: str = ""
    target_iface: str = ""
    status: str = "up"  # "up" | "down"
    in_use: bool = False
    traffic_direction: str = "none"  # "none" | "a_to_b" | "b_to_a" | "both"
    area_id: str = "0.0.0.0"


class LSDB:
    """Thread-safe / async-friendly OSPF LSDB store and SPF calculator."""

    def __init__(self, collector_router_id: str = "10.255.255.254") -> None:
        self.collector_router_id = collector_router_id
        self.entries: Dict[Tuple[int, str, str], LSDBEntry] = {}
        self.router_names: Dict[str, str] = {}
        self.router_roles: Dict[str, str] = {}  # router_id -> "router" | "switch" | "endpoint"
        self.down_links: Set[Tuple[str, str]] = set()
        self.spf_root: Optional[str] = None
        self.traffic_flows: List[Tuple[str, str]] = []  # [(src_rid, dst_rid), ...]
        self.last_updated: float = time.time()

    def clear(self) -> None:
        self.entries.clear()
        self.router_names.clear()
        self.router_roles.clear()
        self.down_links.clear()
        self.traffic_flows.clear()
        self.spf_root = None
        self.last_updated = time.time()

    def install_lsa(self, lsa: LSA, source_peer: str = "") -> bool:
        """Install or update an LSA if newer. Returns True if LSDB changed."""
        key = lsa.header.key()
        existing = self.entries.get(key)
        if existing is not None:
            if (
                existing.lsa.header.ls_sequence_number == lsa.header.ls_sequence_number
                and existing.lsa.header.ls_checksum == lsa.header.ls_checksum
                and existing.lsa.header.ls_age == lsa.header.ls_age
            ):
                return False
            if lsa.header.ls_sequence_number < existing.lsa.header.ls_sequence_number:
                return False

        if lsa.header.ls_age >= 3600:
            if key in self.entries:
                del self.entries[key]
                self.last_updated = time.time()
                return True
            return False

        self.entries[key] = LSDBEntry(lsa=lsa, received_at=time.time(), source_peer=source_peer)
        self.last_updated = time.time()
        return True

    def set_router_metadata(self, router_id: str, name: Optional[str] = None, role: Optional[str] = None) -> None:
        if name:
            self.router_names[router_id] = name
        if role:
            self.router_roles[router_id] = role

    def mark_link_down(self, node_a: str, node_b: str, is_down: bool) -> None:
        pair = tuple(sorted((node_a, node_b)))
        if is_down:
            self.down_links.add(pair)  # type: ignore[arg-type]
        else:
            self.down_links.discard(pair)  # type: ignore[arg-type]
        self.last_updated = time.time()

    def _extract_graph(self) -> Tuple[Set[str], Dict[Tuple[str, str], dict]]:
        """Extract routers and directed adjacency edges from Type-1 and Type-2 LSAs."""
        routers: Set[str] = set()
        directed: Dict[Tuple[str, str], dict] = {}
        network_lsas: Dict[str, LSA] = {}

        for (ls_type, ls_id, _adv), entry in self.entries.items():
            if ls_type == LSAType.NETWORK and not entry.is_max_age:
                network_lsas[ls_id] = entry.lsa

        for (ls_type, _ls_id, adv_router), entry in self.entries.items():
            if ls_type != LSAType.ROUTER or entry.is_max_age:
                continue
            if adv_router == self.collector_router_id:
                continue
            routers.add(adv_router)

            for lnk in entry.lsa.links:
                if lnk.link_type == RouterLinkType.P2P:
                    nbr = lnk.link_id
                    if nbr == self.collector_router_id:
                        continue
                    routers.add(nbr)
                    directed[(adv_router, nbr)] = {
                        "cost": lnk.metric,
                        "iface": lnk.link_data,
                    }
                elif lnk.link_type == RouterLinkType.TRANSIT:
                    net_lsa = network_lsas.get(lnk.link_id)
                    if net_lsa:
                        for nbr in net_lsa.attached_routers:
                            if nbr == adv_router or nbr == self.collector_router_id:
                                continue
                            routers.add(nbr)
                            directed[(adv_router, nbr)] = {
                                "cost": lnk.metric,
                                "iface": lnk.link_data,
                            }

        return routers, directed

    def compute_spf(
        self, root: str, up_directed: Dict[Tuple[str, str], int]
    ) -> Tuple[Dict[str, int], Dict[str, Optional[str]]]:
        """Run Dijkstra from `root` over active directed edges."""
        dist: Dict[str, int] = {root: 0}
        prev: Dict[str, Optional[str]] = {root: None}
        adj: Dict[str, List[Tuple[str, int]]] = {}
        for (u, v), cost in up_directed.items():
            adj.setdefault(u, []).append((v, cost))

        pq: List[Tuple[int, str]] = [(0, root)]
        while pq:
            d, u = heapq.heappop(pq)
            if d > dist.get(u, 10**12):
                continue
            for v, w in adj.get(u, []):
                nd = d + w
                if nd < dist.get(v, 10**12):
                    dist[v] = nd
                    prev[v] = u
                    heapq.heappush(pq, (nd, v))
        return dist, prev

    def _trace_path(self, prev: Dict[str, Optional[str]], target: str) -> List[Tuple[str, str]]:
        edges: List[Tuple[str, str]] = []
        curr: Optional[str] = target
        while curr is not None and prev.get(curr) is not None:
            p = prev[curr]
            assert p is not None
            edges.append((p, curr))
            curr = p
        edges.reverse()
        return edges

    def build_topology(self) -> dict:
        """Build full topology snapshot with nodes, links, bidirectional costs, and SPF traffic paths."""
        routers, directed = self._extract_graph()

        # Also include routers from down_links so disconnected links remain visible as black lines
        for a, b in self.down_links:
            routers.add(a)
            routers.add(b)

        sorted_routers = sorted(routers)
        root = self.spf_root if self.spf_root in routers else (sorted_routers[0] if sorted_routers else None)

        # Pair directed edges into undirected links
        pairs: Set[Tuple[str, str]] = set()
        for u, v in directed.keys():
            pairs.add(tuple(sorted((u, v))))  # type: ignore[arg-type]
        for a, b in self.down_links:
            pairs.add(tuple(sorted((a, b))))  # type: ignore[arg-type]

        up_directed: Dict[Tuple[str, str], int] = {}
        raw_links: List[DerivedLink] = []

        for a, b in sorted(pairs):
            fwd = directed.get((a, b))
            rev = directed.get((b, a))
            is_forced_down = (a, b) in self.down_links
            is_connected = (fwd is not None) and (rev is not None) and not is_forced_down
            status = "up" if is_connected else "down"

            cost_ab = fwd["cost"] if fwd else None
            cost_ba = rev["cost"] if rev else None

            if is_connected and cost_ab is not None and cost_ba is not None:
                up_directed[(a, b)] = cost_ab
                up_directed[(b, a)] = cost_ba

            raw_links.append(
                DerivedLink(
                    id=f"ospf:{a}<->{b}",
                    source=a,
                    target=b,
                    cost_a_to_b=cost_ab,
                    cost_b_to_a=cost_ba,
                    source_iface=fwd["iface"] if fwd else "",
                    target_iface=rev["iface"] if rev else "",
                    status=status,
                )
            )

        # Compute SPF costs from root
        node_costs: Dict[str, Optional[int]] = {r: None for r in sorted_routers}
        active_directed_edges: Set[Tuple[str, str]] = set()

        if root is not None:
            dist, prev = self.compute_spf(root, up_directed)
            for r in sorted_routers:
                node_costs[r] = dist.get(r)

            # Determine active traffic paths:
            # If explicit traffic_flows are configured, trace those flows;
            # otherwise trace SPF tree from root to all reachable routers.
            flows = [
                (s, t) for s, t in self.traffic_flows if s in routers and t in routers and s != t
            ]
            if flows:
                spf_cache: Dict[str, Dict[str, Optional[str]]] = {root: prev}
                for src, dst in flows:
                    if src not in spf_cache:
                        _, p_map = self.compute_spf(src, up_directed)
                        spf_cache[src] = p_map
                    for edge in self._trace_path(spf_cache[src], dst):
                        active_directed_edges.add(edge)
            else:
                for dst in sorted_routers:
                    if dst != root and dst in dist:
                        for edge in self._trace_path(prev, dst):
                            active_directed_edges.add(edge)

        # Annotate links with in_use and traffic_direction
        links_out = []
        for lnk in raw_links:
            ab_active = (lnk.source, lnk.target) in active_directed_edges
            ba_active = (lnk.target, lnk.source) in active_directed_edges
            if lnk.status == "up" and (ab_active or ba_active):
                lnk.in_use = True
                if ab_active and ba_active:
                    lnk.traffic_direction = "both"
                elif ab_active:
                    lnk.traffic_direction = "a_to_b"
                else:
                    lnk.traffic_direction = "b_to_a"
            links_out.append(
                {
                    "id": lnk.id,
                    "source": lnk.source,
                    "target": lnk.target,
                    "cost_a_to_b": lnk.cost_a_to_b,
                    "cost_b_to_a": lnk.cost_b_to_a,
                    "source_iface": lnk.source_iface,
                    "target_iface": lnk.target_iface,
                    "status": lnk.status,
                    "in_use": lnk.in_use,
                    "traffic_direction": lnk.traffic_direction,
                    "kind": "ospf",
                }
            )

        nodes_out = [
            {
                "id": r,
                "label": self.router_names.get(r, r),
                "router_id": r,
                "role": self.router_roles.get(r, "router"),
                "kind": "backbone",
                "spf_cost": node_costs.get(r),
                "is_spf_root": r == root,
            }
            for r in sorted_routers
        ]

        lsas_out = []
        for (ls_type, ls_id, adv), entry in sorted(self.entries.items()):
            lsa = entry.lsa
            lsas_out.append(
                {
                    "ls_type": ls_type,
                    "link_state_id": ls_id,
                    "advertising_router": adv,
                    "sequence_number": hex(lsa.header.ls_sequence_number),
                    "age": lsa.header.ls_age,
                    "checksum": hex(lsa.header.ls_checksum),
                    "links": [
                        {
                            "link_id": l.link_id,
                            "link_data": l.link_data,
                            "link_type": l.link_type,
                            "metric": l.metric,
                        }
                        for l in lsa.links
                    ],
                }
            )

        return {
            "spf_root": root,
            "traffic_flows": [{"source": s, "target": t} for s, t in self.traffic_flows],
            "nodes": nodes_out,
            "links": links_out,
            "lsas": lsas_out,
            "last_updated": self.last_updated,
        }
