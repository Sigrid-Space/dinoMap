# DinaMap — Mapa Dinâmico DummyOSPF em Tempo Real

**Idiomas:** [English](./README.md) | **Português (PT-BR)** | [Español](./README.es.md)

DinaMap é uma aplicação containerizada em Python + React que executa um speaker passivo **DummyOSPF** (`RFC 2328`) para capturar a LSDB dos roteadores em tempo real (sem poller) e montar um mapa de topologia interativo.

## Funcionalidades Principais
- **Coletor DummyOSPF Passivo**: Escuta em UDP/TCP `:8989` (e opcionalmente Raw IP protocolo `89`) com prioridade `0`, garantindo que os roteadores nunca enviem tráfego de trânsito pelo coletor.
- **SPF em Tempo Real & Animação de Tráfego**: Calcula o SPF (Dijkstra) a partir da LSDB capturada, destaca links em uso com **background verde** + pacotes animados e exibe links sem conexão em **preto**.
- **Custos Bidirecionais e nos Nodes**: Mostra o custo `A → B` e `B → A` em cada lado do link e o custo SPF acumulado nos nodes.
- **Backbone Fixo + Nodes Manuais**: Permite travar o backbone e adicionar nodes de **Cliente** ou **Uplink**, descrições nos links, ícones personalizados (**Roteador**, **Switch**, **Endpoint**), imagens de fundo e formas simples (quadrado, triângulo, círculo e texto com tamanho de fonte e negrito).
- **Login & Banco SQLite Local**: Tela inicial direta de instalação/login (sem landing page) com persistência local em SQLite.

## Início Rápido (Docker)

1. Copie o arquivo de variáveis de ambiente:
   ```bash
   cp .env.example .env
   ```
2. Suba o container:
   ```bash
   docker compose up -d --build
   ```
3. Acesse **http://localhost:8090** no navegador.
4. No primeiro acesso, preencha o **Guia de Instalação na UI** para criar o primeiro usuário administrador, senha e variáveis do DummyOSPF.

## Variáveis de Ambiente (`.env`)

| Variável | Padrão | Descrição |
| --- | --- | --- |
| `APP_PORT` | `8090` | Porta da interface web e API |
| `DINAMAP_DATA_DIR` | `/app/backend/data` | Diretório persistente do SQLite (`dinamap.db`) e layout |
| `OSPF_ROUTER_ID` | `10.255.255.254` | Router ID do coletor passivo DummyOSPF |
| `OSPF_LISTEN_PORT` | `8989` | Porta UDP/TCP para pacotes OSPF |
| `OSPF_AREA_ID` | `0.0.0.0` | Area ID OSPF padrão |
| `OSPF_ENABLE_SIMULATOR` | `true` | Ativa roteadores OSPF virtuais na inicialização |
