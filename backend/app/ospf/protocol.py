"""RFC 2328 OSPFv2 binary packet & LSA parser/serializer."""

from __future__ import annotations

import ipaddress
import socket
import struct
from dataclasses import dataclass, field
from enum import IntEnum
from typing import List, Optional, Tuple


class OSPFPacketType(IntEnum):
    HELLO = 1
    DBD = 2
    LSR = 3
    LSU = 4
    LSACK = 5


class LSAType(IntEnum):
    ROUTER = 1
    NETWORK = 2
    SUMMARY_NET = 3
    SUMMARY_ASBR = 4
    AS_EXTERNAL = 5


class RouterLinkType(IntEnum):
    P2P = 1
    TRANSIT = 2
    STUB = 3
    VIRTUAL = 4


def ip_to_bytes(ip: str) -> bytes:
    return socket.inet_aton(ip)


def bytes_to_ip(raw: bytes) -> str:
    return socket.inet_ntoa(raw)


def ospf_checksum(data: bytes) -> int:
    """Compute standard 16-bit one's complement checksum (excluding auth field)."""
    if len(data) % 2 == 1:
        data += b"\x00"
    total = 0
    for i in range(0, len(data), 2):
        word = (data[i] << 8) + data[i + 1]
        total += word
        total = (total & 0xFFFF) + (total >> 16)
    return (~total) & 0xFFFF


def fletcher16_lsa_checksum(lsa_without_age: bytes, checksum_offset: int = 14) -> int:
    """Compute OSPFv2 RFC 2328 Fletcher-16 checksum over LSA (starting after LS Age)."""
    buf = bytearray(lsa_without_age)
    buf[checksum_offset] = 0
    buf[checksum_offset + 1] = 0
    c0 = 0
    c1 = 0
    for byte in buf:
        c0 = (c0 + byte) % 255
        c1 = (c1 + c0) % 255
    x = ((len(buf) - checksum_offset - 1) * c0 - c1) % 255
    if x <= 0:
        x += 255
    y = 510 - c0 - x
    if y > 255:
        y -= 255
    return (x << 8) | y


@dataclass
class RouterLink:
    link_id: str
    link_data: str
    link_type: int
    metric: int
    num_tos: int = 0

    def pack(self) -> bytes:
        return struct.pack(
            "!4s4sBBH",
            ip_to_bytes(self.link_id),
            ip_to_bytes(self.link_data),
            self.link_type,
            self.num_tos,
            self.metric,
        )

    @classmethod
    def unpack(cls, data: bytes, offset: int = 0) -> Tuple["RouterLink", int]:
        link_id_b, link_data_b, link_type, num_tos, metric = struct.unpack_from(
            "!4s4sBBH", data, offset
        )
        next_offset = offset + 12 + num_tos * 4
        return (
            cls(
                link_id=bytes_to_ip(link_id_b),
                link_data=bytes_to_ip(link_data_b),
                link_type=link_type,
                metric=metric,
                num_tos=num_tos,
            ),
            next_offset,
        )


@dataclass
class LSAHeader:
    ls_age: int
    options: int
    ls_type: int
    link_state_id: str
    advertising_router: str
    ls_sequence_number: int
    ls_checksum: int = 0
    length: int = 20

    def key(self) -> Tuple[int, str, str]:
        return (self.ls_type, self.link_state_id, self.advertising_router)

    def pack(self) -> bytes:
        return struct.pack(
            "!HBB4s4sIHH",
            self.ls_age,
            self.options,
            self.ls_type,
            ip_to_bytes(self.link_state_id),
            ip_to_bytes(self.advertising_router),
            self.ls_sequence_number & 0xFFFFFFFF,
            self.ls_checksum,
            self.length,
        )

    @classmethod
    def unpack(cls, data: bytes, offset: int = 0) -> "LSAHeader":
        (
            ls_age,
            options,
            ls_type,
            ls_id_b,
            adv_b,
            seq,
            cksum,
            length,
        ) = struct.unpack_from("!HBB4s4sIHH", data, offset)
        return cls(
            ls_age=ls_age,
            options=options,
            ls_type=ls_type,
            link_state_id=bytes_to_ip(ls_id_b),
            advertising_router=bytes_to_ip(adv_b),
            ls_sequence_number=seq,
            ls_checksum=cksum,
            length=length,
        )


@dataclass
class LSA:
    header: LSAHeader
    # Type 1 (Router LSA)
    flags: int = 0
    links: List[RouterLink] = field(default_factory=list)
    # Type 2 (Network LSA)
    network_mask: str = "255.255.255.0"
    attached_routers: List[str] = field(default_factory=list)
    # Type 3/4/5
    metric: int = 10
    external_bit: bool = False
    forwarding_address: str = "0.0.0.0"
    external_tag: int = 0
    raw_body: bytes = b""

    def pack(self) -> bytes:
        if self.header.ls_type == LSAType.ROUTER:
            body = struct.pack("!BBH", self.flags, 0, len(self.links)) + b"".join(
                lnk.pack() for lnk in self.links
            )
        elif self.header.ls_type == LSAType.NETWORK:
            body = ip_to_bytes(self.network_mask) + b"".join(
                ip_to_bytes(r) for r in self.attached_routers
            )
        elif self.header.ls_type in (LSAType.SUMMARY_NET, LSAType.SUMMARY_ASBR):
            body = ip_to_bytes(self.network_mask) + struct.pack("!I", self.metric & 0x00FFFFFF)
        elif self.header.ls_type == LSAType.AS_EXTERNAL:
            e_metric = ((1 << 31) if self.external_bit else 0) | (self.metric & 0x00FFFFFF)
            body = (
                ip_to_bytes(self.network_mask)
                + struct.pack("!I", e_metric)
                + ip_to_bytes(self.forwarding_address)
                + struct.pack("!I", self.external_tag)
            )
        else:
            body = self.raw_body

        self.header.length = 20 + len(body)
        hdr_bytes = bytearray(self.header.pack())
        full_wo_age = hdr_bytes[2:] + body
        cksum = fletcher16_lsa_checksum(bytes(full_wo_age))
        self.header.ls_checksum = cksum
        struct.pack_into("!H", hdr_bytes, 16, cksum)
        return bytes(hdr_bytes) + body

    @classmethod
    def unpack(cls, data: bytes, offset: int = 0) -> Tuple["LSA", int]:
        header = LSAHeader.unpack(data, offset)
        body_start = offset + 20
        body_end = offset + header.length
        body = data[body_start:body_end]

        if header.ls_type == LSAType.ROUTER and len(body) >= 4:
            flags, _, num_links = struct.unpack_from("!BBH", body, 0)
            links: List[RouterLink] = []
            pos = 4
            for _ in range(num_links):
                if pos + 12 > len(body):
                    break
                lnk, pos = RouterLink.unpack(body, pos)
                links.append(lnk)
            return cls(header=header, flags=flags, links=links), body_end

        if header.ls_type == LSAType.NETWORK and len(body) >= 4:
            mask = bytes_to_ip(body[0:4])
            routers = [
                bytes_to_ip(body[i : i + 4]) for i in range(4, len(body), 4) if i + 4 <= len(body)
            ]
            return cls(header=header, network_mask=mask, attached_routers=routers), body_end

        if header.ls_type in (LSAType.SUMMARY_NET, LSAType.SUMMARY_ASBR) and len(body) >= 8:
            mask = bytes_to_ip(body[0:4])
            (metric_raw,) = struct.unpack_from("!I", body, 4)
            return cls(header=header, network_mask=mask, metric=metric_raw & 0x00FFFFFF), body_end

        if header.ls_type == LSAType.AS_EXTERNAL and len(body) >= 16:
            mask = bytes_to_ip(body[0:4])
            (e_metric,) = struct.unpack_from("!I", body, 4)
            fwd = bytes_to_ip(body[8:12])
            (tag,) = struct.unpack_from("!I", body, 12)
            return (
                cls(
                    header=header,
                    network_mask=mask,
                    external_bit=bool(e_metric & (1 << 31)),
                    metric=e_metric & 0x00FFFFFF,
                    forwarding_address=fwd,
                    external_tag=tag,
                ),
                body_end,
            )

        return cls(header=header, raw_body=body), body_end


@dataclass
class OSPFPacket:
    version: int = 2
    pkt_type: int = OSPFPacketType.HELLO
    router_id: str = "0.0.0.0"
    area_id: str = "0.0.0.0"
    auth_type: int = 0
    # Hello fields
    network_mask: str = "255.255.255.0"
    hello_interval: int = 10
    options: int = 0x02
    router_priority: int = 1
    dead_interval: int = 40
    designated_router: str = "0.0.0.0"
    backup_dr: str = "0.0.0.0"
    neighbors: List[str] = field(default_factory=list)
    # DBD fields
    interface_mtu: int = 1500
    dbd_flags: int = 0
    dd_sequence: int = 0
    lsa_headers: List[LSAHeader] = field(default_factory=list)
    # LSR fields
    lsr_requests: List[Tuple[int, str, str]] = field(default_factory=list)
    # LSU fields
    lsas: List[LSA] = field(default_factory=list)

    def pack(self) -> bytes:
        if self.pkt_type == OSPFPacketType.HELLO:
            body = (
                struct.pack(
                    "!4sHBB I 4s 4s",
                    ip_to_bytes(self.network_mask),
                    self.hello_interval,
                    self.options,
                    self.router_priority,
                    self.dead_interval,
                    ip_to_bytes(self.designated_router),
                    ip_to_bytes(self.backup_dr),
                )
                + b"".join(ip_to_bytes(n) for n in self.neighbors)
            )
        elif self.pkt_type == OSPFPacketType.DBD:
            body = struct.pack(
                "!HBBI",
                self.interface_mtu,
                self.options,
                self.dbd_flags,
                self.dd_sequence,
            ) + b"".join(h.pack() for h in self.lsa_headers)
        elif self.pkt_type == OSPFPacketType.LSR:
            body = b"".join(
                struct.pack("!I4s4s", t, ip_to_bytes(ls_id), ip_to_bytes(adv))
                for t, ls_id, adv in self.lsr_requests
            )
        elif self.pkt_type == OSPFPacketType.LSU:
            body = struct.pack("!I", len(self.lsas)) + b"".join(lsa.pack() for lsa in self.lsas)
        elif self.pkt_type == OSPFPacketType.LSACK:
            body = b"".join(h.pack() for h in self.lsa_headers)
        else:
            body = b""

        pkt_len = 24 + len(body)
        hdr = bytearray(
            struct.pack(
                "!BBH4s4sHH8s",
                self.version,
                self.pkt_type,
                pkt_len,
                ip_to_bytes(self.router_id),
                ip_to_bytes(self.area_id),
                0,
                self.auth_type,
                b"\x00" * 8,
            )
        )
        # Checksum covers header (minus auth 8 bytes) + body
        cksum = ospf_checksum(bytes(hdr[:16]) + body)
        struct.pack_into("!H", hdr, 12, cksum)
        return bytes(hdr) + body

    @classmethod
    def unpack(cls, data: bytes) -> Optional["OSPFPacket"]:
        if len(data) < 24:
            return None
        version, pkt_type, pkt_len, rid_b, area_b, _cksum, auth_type, _auth = struct.unpack_from(
            "!BBH4s4sHH8s", data, 0
        )
        if version != 2 or len(data) < pkt_len:
            return None

        pkt = cls(
            version=version,
            pkt_type=pkt_type,
            router_id=bytes_to_ip(rid_b),
            area_id=bytes_to_ip(area_b),
            auth_type=auth_type,
        )
        body = data[24:pkt_len]

        if pkt_type == OSPFPacketType.HELLO and len(body) >= 20:
            (
                mask_b,
                hello_int,
                opts,
                prio,
                dead_int,
                dr_b,
                bdr_b,
            ) = struct.unpack_from("!4sHBB I 4s 4s", body, 0)
            pkt.network_mask = bytes_to_ip(mask_b)
            pkt.hello_interval = hello_int
            pkt.options = opts
            pkt.router_priority = prio
            pkt.dead_interval = dead_int
            pkt.designated_router = bytes_to_ip(dr_b)
            pkt.backup_dr = bytes_to_ip(bdr_b)
            pkt.neighbors = [
                bytes_to_ip(body[i : i + 4]) for i in range(20, len(body), 4) if i + 4 <= len(body)
            ]
        elif pkt_type == OSPFPacketType.DBD and len(body) >= 8:
            mtu, opts, dbd_flags, dd_seq = struct.unpack_from("!HBBI", body, 0)
            pkt.interface_mtu = mtu
            pkt.options = opts
            pkt.dbd_flags = dbd_flags
            pkt.dd_sequence = dd_seq
            for i in range(8, len(body), 20):
                if i + 20 <= len(body):
                    pkt.lsa_headers.append(LSAHeader.unpack(body, i))
        elif pkt_type == OSPFPacketType.LSR:
            for i in range(0, len(body), 12):
                if i + 12 <= len(body):
                    t, ls_id_b, adv_b = struct.unpack_from("!I4s4s", body, i)
                    pkt.lsr_requests.append((t, bytes_to_ip(ls_id_b), bytes_to_ip(adv_b)))
        elif pkt_type == OSPFPacketType.LSU and len(body) >= 4:
            (num_lsas,) = struct.unpack_from("!I", body, 0)
            pos = 4
            for _ in range(num_lsas):
                if pos + 20 > len(body):
                    break
                lsa, pos = LSA.unpack(body, pos)
                pkt.lsas.append(lsa)
        elif pkt_type == OSPFPacketType.LSACK:
            for i in range(0, len(body), 20):
                if i + 20 <= len(body):
                    pkt.lsa_headers.append(LSAHeader.unpack(body, i))

        return pkt


def is_valid_ipv4(value: str) -> bool:
    try:
        ipaddress.IPv4Address(value)
        return True
    except ValueError:
        return False
