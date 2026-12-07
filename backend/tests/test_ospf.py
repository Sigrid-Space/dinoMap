"""Tests for OSPFv2 protocol, LSDB/SPF engine, DummyOSPFSpeaker, and FastAPI endpoints."""

import asyncio
from fastapi.testclient import TestClient

from app.main import app
from app.ospf.lsdb import LSDB
from app.ospf.protocol import (
    LSA,
    LSAHeader,
    LSAType,
    OSPFPacket,
    OSPFPacketType,
    RouterLink,
    RouterLinkType,
)
from app.ospf.speaker import DummyOSPFSpeaker


def test_ospf_packet_roundtrip():
    lsa = LSA(
        header=LSAHeader(
            ls_age=5,
            options=0x02,
            ls_type=LSAType.ROUTER,
            link_state_id="10.0.0.1",
            advertising_router="10.0.0.1",
            ls_sequence_number=0x80000002,
        ),
        flags=0,
        links=[
            RouterLink(
                link_id="10.0.0.2",
                link_data="172.16.12.1",
                link_type=RouterLinkType.P2P,
                metric=15,
            )
        ],
    )
    pkt = OSPFPacket(
        pkt_type=OSPFPacketType.LSU,
        router_id="10.0.0.1",
        area_id="0.0.0.0",
        lsas=[lsa],
    )
    raw = pkt.pack()
    decoded = OSPFPacket.unpack(raw)
    assert decoded is not None
    assert decoded.pkt_type == OSPFPacketType.LSU
    assert decoded.router_id == "10.0.0.1"
    assert len(decoded.lsas) == 1
    assert decoded.lsas[0].links[0].link_id == "10.0.0.2"
    assert decoded.lsas[0].links[0].metric == 15


def test_lsdb_spf_asymmetric_costs_and_down_link():
    lsdb = LSDB()
    lsa1 = LSA(
        header=LSAHeader(1, 2, LSAType.ROUTER, "10.0.0.1", "10.0.0.1", 0x80000001),
        links=[
            RouterLink("10.0.0.2", "172.16.12.1", RouterLinkType.P2P, 10),
            RouterLink("10.0.0.3", "172.16.13.1", RouterLinkType.P2P, 50),
        ],
    )
    lsa2 = LSA(
        header=LSAHeader(1, 2, LSAType.ROUTER, "10.0.0.2", "10.0.0.2", 0x80000001),
        links=[
            RouterLink("10.0.0.1", "172.16.12.2", RouterLinkType.P2P, 20),
            RouterLink("10.0.0.3", "172.16.23.2", RouterLinkType.P2P, 10),
        ],
    )
    lsa3 = LSA(
        header=LSAHeader(1, 2, LSAType.ROUTER, "10.0.0.3", "10.0.0.3", 0x80000001),
        links=[
            RouterLink("10.0.0.2", "172.16.23.3", RouterLinkType.P2P, 10),
            # Notice 10.0.0.3 does NOT advertise 10.0.0.1 -> one-way link -> down (black)
        ],
    )
    lsdb.install_lsa(lsa1)
    lsdb.install_lsa(lsa2)
    lsdb.install_lsa(lsa3)
    lsdb.spf_root = "10.0.0.1"
    lsdb.traffic_flows = [("10.0.0.1", "10.0.0.3")]

    topo = lsdb.build_topology()
    node_map = {n["id"]: n for n in topo["nodes"]}
    assert node_map["10.0.0.1"]["spf_cost"] == 0
    assert node_map["10.0.0.2"]["spf_cost"] == 10
    assert node_map["10.0.0.3"]["spf_cost"] == 20

    link_map = {l["id"]: l for l in topo["links"]}
    l12 = link_map["ospf:10.0.0.1<->10.0.0.2"]
    assert l12["cost_a_to_b"] == 10
    assert l12["cost_b_to_a"] == 20
    assert l12["status"] == "up"
    assert l12["in_use"] is True
    assert l12["traffic_direction"] == "a_to_b"

    l13 = link_map["ospf:10.0.0.1<->10.0.0.3"]
    assert l13["status"] == "down"
    assert l13["in_use"] is False


def test_dummy_speaker_handles_hello_and_lsu():
    async def _run():
        lsdb = LSDB()
        speaker = DummyOSPFSpeaker(lsdb=lsdb, enable_raw_socket=False)
        hello = OSPFPacket(
            pkt_type=OSPFPacketType.HELLO,
            router_id="10.0.0.9",
            neighbors=["10.255.255.254"],
        ).pack()
        reply = await speaker.handle_raw_packet(hello, ("127.0.0.1", 50000), "udp", send_udp=False)
        assert reply is not None
        decoded_reply = OSPFPacket.unpack(reply)
        assert decoded_reply is not None
        assert decoded_reply.pkt_type == OSPFPacketType.HELLO
        assert decoded_reply.router_priority == 0

        lsa = LSA(
            header=LSAHeader(1, 2, LSAType.ROUTER, "10.0.0.9", "10.0.0.9", 0x80000001),
            links=[RouterLink("10.0.0.10", "172.16.99.1", RouterLinkType.P2P, 10)],
        )
        lsu = OSPFPacket(pkt_type=OSPFPacketType.LSU, router_id="10.0.0.9", lsas=[lsa]).pack()
        ack_bytes = await speaker.handle_raw_packet(lsu, ("127.0.0.1", 50000), "udp", send_udp=False)
        assert ack_bytes is not None
        ack_pkt = OSPFPacket.unpack(ack_bytes)
        assert ack_pkt is not None
        assert ack_pkt.pkt_type == OSPFPacketType.LSACK
        assert len(lsdb.entries) == 1

    asyncio.run(_run())


def test_api_health_and_topology(tmp_path, monkeypatch):
    from app import main as main_mod
    from app.db import LocalDB

    test_db = LocalDB(tmp_path / "test_dinamap.db")
    monkeypatch.setattr(main_mod, "db", test_db)

    with TestClient(app) as client:
        res = client.get("/api/health")
        assert res.status_code == 200
        assert res.json()["status"] == "ok"

        # Unauthenticated topology should be 401
        unauth = client.get("/api/topology")
        assert unauth.status_code == 401

        # First-time setup creates admin user and returns token
        status_res = client.get("/api/auth/status")
        assert status_res.status_code == 200
        assert status_res.json()["needs_setup"] is True

        setup_res = client.post(
            "/api/auth/setup",
            json={"username": "admin", "password": "secret123"},
        )
        assert setup_res.status_code == 200
        token = setup_res.json()["token"]

        topo_res = client.get("/api/topology", headers={"Authorization": f"Bearer {token}"})
        assert topo_res.status_code == 200
        data = topo_res.json()
        assert data["ospf"]["nodes"] == []
        assert data["ospf"]["links"] == []
        assert data["ospf"]["neighbors"] == []

        layout_res = client.put(
            "/api/layout",
            headers={"Authorization": f"Bearer {token}"},
            json={"link_curves": {"manual-1": 45}},
        )
        assert layout_res.status_code == 200
        assert layout_res.json()["ui"]["link_curves"]["manual-1"] == 45
