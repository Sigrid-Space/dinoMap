"""DummyOSPF passive speaker (UDP/TCP transport + optional Raw IP proto 89) and live OSPF router simulator."""

from __future__ import annotations

import asyncio
import logging
import socket
import struct
import time
from dataclasses import dataclass, field
from typing import Awaitable, Callable, Dict, List, Optional, Tuple

from .lsdb import LSDB
from .protocol import (
    LSA,
    LSAHeader,
    LSAType,
    OSPFPacket,
    OSPFPacketType,
    RouterLink,
    RouterLinkType,
)

logger = logging.getLogger("dummy_ospf")


@dataclass
class OSPFNeighbor:
    router_id: str
    peer_addr: Tuple[str, int]
    transport: str  # "udp" | "tcp" | "raw"
    state: str = "Down"  # Down, Init, 2-Way, ExStart, Exchange, Loading, Full
    area_id: str = "0.0.0.0"
    last_seen: float = field(default_factory=time.time)
    dd_sequence: int = 1000
    lsas_received: int = 0


class _UDPOSPFProtocol(asyncio.DatagramProtocol):
    def __init__(self, speaker: "DummyOSPFSpeaker") -> None:
        self.speaker = speaker
        self.transport: Optional[asyncio.DatagramTransport] = None

    def connection_made(self, transport: asyncio.BaseTransport) -> None:
        self.transport = transport  # type: ignore[assignment]

    def datagram_received(self, data: bytes, addr: Tuple[str, int]) -> None:
        asyncio.create_task(self.speaker.handle_raw_packet(data, addr, "udp"))


class DummyOSPFSpeaker:
    """Passive OSPF speaker that captures router LSDBs in real time without transit forwarding."""

    def __init__(
        self,
        lsdb: LSDB,
        router_id: str = "10.255.255.254",
        area_id: str = "0.0.0.0",
        listen_host: str = "0.0.0.0",
        listen_port: int = 8989,
        enable_raw_socket: bool = True,
        on_change: Optional[Callable[[], Awaitable[None]]] = None,
    ) -> None:
        self.lsdb = lsdb
        self.router_id = router_id
        self.area_id = area_id
        self.listen_host = listen_host
        self.listen_port = listen_port
        self.enable_raw_socket = enable_raw_socket
        self.on_change = on_change

        self.neighbors: Dict[str, OSPFNeighbor] = {}
        self._udp_transport: Optional[asyncio.DatagramTransport] = None
        self._tcp_server: Optional[asyncio.AbstractServer] = None
        self._raw_sock: Optional[socket.socket] = None
        self._raw_task: Optional[asyncio.Task] = None
        self.raw_socket_active: bool = False
        self.raw_socket_status: str = "not started"
        self.running: bool = False

    async def start(self) -> None:
        if self.running:
            return
        self.running = True
        loop = asyncio.get_running_loop()

        try:
            self._udp_transport, _ = await loop.create_datagram_endpoint(
                lambda: _UDPOSPFProtocol(self),
                local_addr=(self.listen_host, self.listen_port),
            )
            logger.info("DummyOSPF UDP listener active on %s:%s", self.listen_host, self.listen_port)
        except OSError as exc:
            logger.warning("Failed to bind UDP %s:%s: %s", self.listen_host, self.listen_port, exc)

        try:
            self._tcp_server = await asyncio.start_server(
                self._handle_tcp_client, self.listen_host, self.listen_port
            )
            logger.info("DummyOSPF TCP listener active on %s:%s", self.listen_host, self.listen_port)
        except OSError as exc:
            logger.warning("Failed to bind TCP %s:%s: %s", self.listen_host, self.listen_port, exc)

        if self.enable_raw_socket:
            try:
                raw_sock = socket.socket(socket.AF_INET, socket.SOCK_RAW, 89)
                raw_sock.setblocking(False)
                raw_sock.bind((self.listen_host, 0))
                self._raw_sock = raw_sock
                self.raw_socket_active = True
                self.raw_socket_status = "active (IP proto 89)"
                self._raw_task = asyncio.create_task(self._raw_recv_loop())
                logger.info("DummyOSPF Raw IP proto 89 listener active")
            except OSError as exc:
                self.raw_socket_active = False
                self.raw_socket_status = (
                    f"unavailable ({exc.strerror or exc}); using UDP/TCP :{self.listen_port}"
                )
                logger.info("Raw OSPF socket unavailable (%s); UDP/TCP transport ready", exc)

    async def stop(self) -> None:
        self.running = False
        if self._udp_transport:
            self._udp_transport.close()
            self._udp_transport = None
        if self._tcp_server:
            self._tcp_server.close()
            await self._tcp_server.wait_closed()
            self._tcp_server = None
        if self._raw_task:
            self._raw_task.cancel()
            self._raw_task = None
        if self._raw_sock:
            self._raw_sock.close()
            self._raw_sock = None

    async def _raw_recv_loop(self) -> None:
        loop = asyncio.get_running_loop()
        while self.running and self._raw_sock is not None:
            try:
                raw_data, addr = await loop.sock_recvfrom(self._raw_sock, 65535)
                if len(raw_data) >= 20 and (raw_data[0] >> 4) == 4:
                    ihl = (raw_data[0] & 0x0F) * 4
                    payload = raw_data[ihl:]
                else:
                    payload = raw_data
                await self.handle_raw_packet(payload, (addr[0], 89), "raw")
            except asyncio.CancelledError:
                break
            except Exception as exc:
                logger.debug("Raw socket recv error: %s", exc)
                await asyncio.sleep(0.2)

    async def _handle_tcp_client(
        self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter
    ) -> None:
        peer = writer.get_extra_info("peername") or ("0.0.0.0", 0)
        try:
            while self.running:
                len_bytes = await reader.readexactly(2)
                (pkt_len,) = struct.unpack("!H", len_bytes)
                if pkt_len < 24 or pkt_len > 65535:
                    break
                payload = await reader.readexactly(pkt_len)
                reply = await self.handle_raw_packet(
                    payload, (peer[0], peer[1]), "tcp", send_udp=False
                )
                if reply is not None:
                    writer.write(struct.pack("!H", len(reply)) + reply)
                    await writer.drain()
        except (asyncio.IncompleteReadError, ConnectionResetError, OSError):
            pass
        finally:
            writer.close()

    async def handle_raw_packet(
        self,
        data: bytes,
        addr: Tuple[str, int],
        transport: str,
        send_udp: bool = True,
    ) -> Optional[bytes]:
        pkt = OSPFPacket.unpack(data)
        if pkt is None or pkt.router_id == self.router_id:
            return None

        nbr = self.neighbors.get(pkt.router_id)
        if nbr is None:
            nbr = OSPFNeighbor(
                router_id=pkt.router_id,
                peer_addr=addr,
                transport=transport,
                state="Init",
                area_id=pkt.area_id,
            )
            self.neighbors[pkt.router_id] = nbr
        nbr.last_seen = time.time()
        nbr.peer_addr = addr
        nbr.area_id = pkt.area_id

        reply_pkt: Optional[OSPFPacket] = None
        lsdb_changed = False

        if pkt.pkt_type == OSPFPacketType.HELLO:
            if self.router_id in pkt.neighbors:
                if nbr.state in ("Down", "Init"):
                    nbr.state = "ExStart"
            else:
                nbr.state = "2-Way"
            reply_pkt = OSPFPacket(
                pkt_type=OSPFPacketType.HELLO,
                router_id=self.router_id,
                area_id=pkt.area_id,
                network_mask=pkt.network_mask,
                hello_interval=pkt.hello_interval,
                router_priority=0,
                dead_interval=pkt.dead_interval,
                neighbors=[pkt.router_id],
            )

        elif pkt.pkt_type == OSPFPacketType.DBD:
            nbr.state = "Exchange" if pkt.lsa_headers else "Full"
            missing = []
            for hdr in pkt.lsa_headers:
                existing = self.lsdb.entries.get(hdr.key())
                if existing is None or hdr.ls_sequence_number > existing.lsa.header.ls_sequence_number:
                    missing.append((hdr.ls_type, hdr.link_state_id, hdr.advertising_router))
            if missing:
                nbr.state = "Loading"
                reply_pkt = OSPFPacket(
                    pkt_type=OSPFPacketType.LSR,
                    router_id=self.router_id,
                    area_id=pkt.area_id,
                    lsr_requests=missing,
                )
            else:
                reply_pkt = OSPFPacket(
                    pkt_type=OSPFPacketType.DBD,
                    router_id=self.router_id,
                    area_id=pkt.area_id,
                    dbd_flags=0x00,
                    dd_sequence=pkt.dd_sequence,
                )

        elif pkt.pkt_type == OSPFPacketType.LSU:
            ack_headers: List[LSAHeader] = []
            for lsa in pkt.lsas:
                changed = self.lsdb.install_lsa(lsa, source_peer=pkt.router_id)
                if changed:
                    lsdb_changed = True
                nbr.lsas_received += 1
                ack_headers.append(lsa.header)
            nbr.state = "Full"
            if ack_headers:
                reply_pkt = OSPFPacket(
                    pkt_type=OSPFPacketType.LSACK,
                    router_id=self.router_id,
                    area_id=pkt.area_id,
                    lsa_headers=ack_headers,
                )

        reply_bytes = reply_pkt.pack() if reply_pkt else None
        if send_udp and reply_bytes and transport == "udp" and self._udp_transport:
            self._udp_transport.sendto(reply_bytes, addr)

        if lsdb_changed and self.on_change:
            await self.on_change()

        return reply_bytes

    def get_neighbors(self) -> List[dict]:
        now = time.time()
        return [
            {
                "router_id": n.router_id,
                "peer_addr": f"{n.peer_addr[0]}:{n.peer_addr[1]}",
                "transport": n.transport,
                "state": n.state,
                "area_id": n.area_id,
                "lsas_received": n.lsas_received,
                "last_seen_sec_ago": round(now - n.last_seen, 1),
            }
            for n in sorted(self.neighbors.values(), key=lambda x: x.router_id)
        ]


class OSPFNetworkSimulator:
    """Simulates real virtual OSPF routers sending binary OSPFv2 packets to DummyOSPFSpeaker."""

    def __init__(self, speaker: DummyOSPFSpeaker) -> None:
        self.speaker = speaker
        self.running = False
        self._task: Optional[asyncio.Task] = None
        self.seq_numbers: Dict[str, int] = {}
        self.router_links: Dict[str, Dict[str, Tuple[int, str]]] = {}
        self.router_meta: Dict[str, Tuple[str, str]] = {}
        self.disabled_links: set[Tuple[str, str]] = set()

    def seed_default_backbone(self) -> None:
        """Create a 6-router backbone with symmetric & asymmetric costs."""
        self.router_meta = {
            "10.0.0.1": ("CORE-R1", "router"),
            "10.0.0.2": ("CORE-R2", "router"),
            "10.0.0.3": ("DIST-R3", "router"),
            "10.0.0.4": ("DIST-R4", "router"),
            "10.0.0.5": ("EDGE-SW5", "switch"),
            "10.0.0.6": ("EDGE-R6", "router"),
        }
        self.router_links = {
            "10.0.0.1": {
                "10.0.0.2": (10, "172.16.12.1"),
                "10.0.0.3": (20, "172.16.13.1"),
                "10.0.0.4": (50, "172.16.14.1"),
            },
            "10.0.0.2": {
                "10.0.0.1": (10, "172.16.12.2"),
                "10.0.0.4": (15, "172.16.24.2"),
                "10.0.0.3": (40, "172.16.23.2"),
            },
            "10.0.0.3": {
                "10.0.0.1": (25, "172.16.13.3"),
                "10.0.0.2": (40, "172.16.23.3"),
                "10.0.0.5": (10, "172.16.35.3"),
            },
            "10.0.0.4": {
                "10.0.0.1": (50, "172.16.14.4"),
                "10.0.0.2": (15, "172.16.24.4"),
                "10.0.0.5": (30, "172.16.45.4"),
                "10.0.0.6": (10, "172.16.46.4"),
            },
            "10.0.0.5": {
                "10.0.0.3": (10, "172.16.35.5"),
                "10.0.0.4": (30, "172.16.45.5"),
                "10.0.0.6": (20, "172.16.56.5"),
            },
            "10.0.0.6": {
                "10.0.0.4": (10, "172.16.46.6"),
                "10.0.0.5": (20, "172.16.56.6"),
            },
        }
        self.disabled_links = {("10.0.0.2", "10.0.0.3")}
        for rid, (name, role) in self.router_meta.items():
            self.speaker.lsdb.set_router_metadata(rid, name=name, role=role)
            self.seq_numbers.setdefault(rid, 0x80000001)
        self.speaker.lsdb.spf_root = "10.0.0.1"
        self.speaker.lsdb.traffic_flows = [("10.0.0.1", "10.0.0.5"), ("10.0.0.1", "10.0.0.6")]
        self.speaker.lsdb.mark_link_down("10.0.0.2", "10.0.0.3", True)

    async def start(self) -> None:
        if not self.router_links:
            self.seed_default_backbone()
        self.running = True
        await self.send_all_updates()
        if self._task is None or self._task.done():
            self._task = asyncio.create_task(self._hello_loop())

    async def stop(self) -> None:
        self.running = False
        if self._task:
            self._task.cancel()
            self._task = None

    async def _hello_loop(self) -> None:
        while self.running:
            try:
                await self._send_hellos()
                await asyncio.sleep(5)
            except asyncio.CancelledError:
                break
            except Exception as exc:
                logger.debug("Simulator hello loop error: %s", exc)
                await asyncio.sleep(2)

    async def _send_hellos(self) -> None:
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            for rid in self.router_links:
                pkt = OSPFPacket(
                    pkt_type=OSPFPacketType.HELLO,
                    router_id=rid,
                    area_id="0.0.0.0",
                    neighbors=[self.speaker.router_id],
                ).pack()
                sock.sendto(pkt, ("127.0.0.1", self.speaker.listen_port))
        finally:
            sock.close()

    async def send_all_updates(self, routers: Optional[List[str]] = None) -> None:
        """Emit real binary OSPFv2 Hello + LSU packets over UDP to DummyOSPFSpeaker."""
        targets = routers or list(self.router_links.keys())
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            for rid in targets:
                hello = OSPFPacket(
                    pkt_type=OSPFPacketType.HELLO,
                    router_id=rid,
                    area_id="0.0.0.0",
                    neighbors=[self.speaker.router_id],
                ).pack()
                sock.sendto(hello, ("127.0.0.1", self.speaker.listen_port))

                self.seq_numbers[rid] = self.seq_numbers.get(rid, 0x80000001) + 1
                links: List[RouterLink] = []
                for nbr_id, (cost, iface_ip) in self.router_links.get(rid, {}).items():
                    pair = tuple(sorted((rid, nbr_id)))
                    if pair in self.disabled_links:
                        continue
                    links.append(
                        RouterLink(
                            link_id=nbr_id,
                            link_data=iface_ip,
                            link_type=RouterLinkType.P2P,
                            metric=cost,
                        )
                    )
                lsa = LSA(
                    header=LSAHeader(
                        ls_age=1,
                        options=0x02,
                        ls_type=LSAType.ROUTER,
                        link_state_id=rid,
                        advertising_router=rid,
                        ls_sequence_number=self.seq_numbers[rid],
                    ),
                    flags=0,
                    links=links,
                )
                lsu = OSPFPacket(
                    pkt_type=OSPFPacketType.LSU,
                    router_id=rid,
                    area_id="0.0.0.0",
                    lsas=[lsa],
                ).pack()
                sock.sendto(lsu, ("127.0.0.1", self.speaker.listen_port))
        finally:
            sock.close()

    async def toggle_link(self, node_a: str, node_b: str, down: bool) -> None:
        pair = tuple(sorted((node_a, node_b)))
        if down:
            self.disabled_links.add(pair)  # type: ignore[arg-type]
        else:
            self.disabled_links.discard(pair)  # type: ignore[arg-type]
        self.speaker.lsdb.mark_link_down(node_a, node_b, down)
        await self.send_all_updates([node_a, node_b])

    async def update_link_cost(
        self, node_a: str, node_b: str, cost_a_to_b: int, cost_b_to_a: int
    ) -> None:
        if node_a in self.router_links and node_b in self.router_links[node_a]:
            _, iface_a = self.router_links[node_a][node_b]
            self.router_links[node_a][node_b] = (cost_a_to_b, iface_a)
        if node_b in self.router_links and node_a in self.router_links[node_b]:
            _, iface_b = self.router_links[node_b][node_a]
            self.router_links[node_b][node_a] = (cost_b_to_a, iface_b)
        await self.send_all_updates([node_a, node_b])
