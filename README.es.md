# DinaMap — Mapa Dinámico DummyOSPF en Tiempo Real

**Idiomas:** [English](./README.md) | [Português (PT-BR)](./README.pt-BR.md) | **Español**

DinaMap es una aplicación en contenedor (Python + React) que ejecuta un speaker pasivo **DummyOSPF** (`RFC 2328`) para capturar la LSDB de los enrutadores en tiempo real (sin polling) y generar un mapa dinámico de topología.

## Características Principales
- **Colector DummyOSPF Pasivo**: Escucha en UDP/TCP `:8989` (y opcionalmente Raw IP protocolo `89`) con prioridad `0` para que los enrutadores no envíen tráfico de tránsito por el colector.
- **SPF en Tiempo Real y Animación de Paquetes**: Calcula el camino más corto (Dijkstra) desde la LSDB, resalta los enlaces en uso con **fondo verde** + paquetes animados y muestra los enlaces caídos en **negro**.
- **Costos Bidireccionales y en Nodos**: Muestra el costo `A → B` y `B → A` a cada lado del enlace y el costo SPF en cada nodo.
- **Backbone Fijo + Nodos Personalizados**: Permite fijar el backbone y agregar nodos de **Cliente** o **Uplink**, descripciones en enlaces, íconos personalizados (**Router**, **Switch**, **Endpoint**), imágenes de fondo y formas simples (cuadrado, triángulo, círculo y texto con tamaño de fuente y negrita).
- **Login y Base de Datos Local SQLite**: Pantalla inicial directa de instalación/login (sin landing page) con persistencia local en SQLite.

## Inicio Rápido (Docker)

1. Copia el archivo de variables de entorno:
   ```bash
   cp .env.example .env
   ```
2. Construye y levanta el contenedor:
   ```bash
   docker compose up -d --build
   ```
3. Abre **http://localhost:8090** en tu navegador.
4. En el primer acceso, completa la **Guía de Instalación en la UI** para crear el primer usuario administrador, contraseña y variables del DummyOSPF.

## Variables de Entorno (`.env`)

| Variable | Por defecto | Descripción |
| --- | --- | --- |
| `APP_PORT` | `8090` | Puerto de la interfaz web y API |
| `DINAMAP_DATA_DIR` | `/app/backend/data` | Directorio persistente para SQLite (`dinamap.db`) y mapa |
| `OSPF_ROUTER_ID` | `10.255.255.254` | Router ID del colector pasivo DummyOSPF |
| `OSPF_LISTEN_PORT` | `8989` | Puerto UDP/TCP para paquetes OSPF |
| `OSPF_AREA_ID` | `0.0.0.0` | Area ID OSPF por defecto |
| `OSPF_ENABLE_SIMULATOR` | `true` | Activa enrutadores OSPF virtuales al iniciar |
