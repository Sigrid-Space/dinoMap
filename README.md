# DinaMap — DummyOSPF Real-Time Topology Map

**Languages:** **English** | [Português (PT-BR)](./README.pt-BR.md) | [Español](./README.es.md)

DinaMap is a containerized Python + React application that runs a passive **DummyOSPF** speaker (`RFC 2328`) to capture router LSDBs in real time (without polling) and render an interactive network topology map.

## Key Features
- **Passive DummyOSPF Collector**: Listens on UDP/TCP `:8989` (and optional Raw IP protocol `89`) with priority `0` so routers never forward transit traffic through the collector.
- **Real-Time SPF & Traffic Animations**: Computes Dijkstra SPF from the captured LSDB, highlights active links with a **green background** + animated packets, and renders disconnected links in **black**.
- **Bidirectional Link & Node Costs**: Displays `A → B` and `B → A` OSPF costs on each side of every link, plus SPF cost badges on nodes.
- **Stable Backbone + Custom Nodes**: Backbone positions can be locked while allowing you to add **Client** and **Uplink** nodes, link descriptions, custom **Router/Switch/Endpoint** icons, background images, and simple shapes (square, triangle, circle, text with font size and bold).
- **Local SQLite Auth & In-App Install Guide**: Starts directly at the first-time setup / login screen (no landing page) with local SQLite persistence.

## Quick Start (Docker)

1. Copy the example environment file:
   ```bash
   cp .env.example .env
   ```
2. Build and start the container:
   ```bash
   docker compose up -d --build
   ```
3. Open **http://localhost:8090** in your browser.
4. On the first visit, complete the **In-App Install Guide** to create the first admin user, password, and DummyOSPF settings.

## Environment Variables (`.env`)

| Variable | Default | Description |
| --- | --- | --- |
| `APP_PORT` | `8090` | Web UI & API port |
| `DINAMAP_DATA_DIR` | `/app/backend/data` | Persistent directory for SQLite (`dinamap.db`) and layout state |
| `OSPF_ROUTER_ID` | `10.255.255.254` | DummyOSPF passive collector Router ID |
| `OSPF_LISTEN_PORT` | `8989` | UDP/TCP port for OSPF packets |
| `OSPF_AREA_ID` | `0.0.0.0` | Default OSPF Area ID |
| `OSPF_ENABLE_SIMULATOR` | `true` | Enables built-in virtual OSPF routers on startup |
