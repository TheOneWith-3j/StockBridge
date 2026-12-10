# StockBridge

StockBridge is a service-discovery platform for independent stock-analysis
microservices. Instead of hard-coding service URLs into the consumer client,
the application discovers available services at runtime through a registry.
The platform demonstrates dynamic discovery, live catalog updates, and
registry failover.

The project was developed for the CS4471/CS9549 Software Architectures course
project. It uses Option A of the assignment: historical stock data sourced
ahead of time from Alpha Vantage.

## Project links

- **Live client:** https://stockbridge-client.vercel.app
- **Source code:** https://github.com/TheOneWith-3j/StockBridge
- **Architecture walkthrough and live demo:** [Watch the StockBridge demo](https://www.youtube.com/watch?v=VIDEO_ID)

> Replace `VIDEO_ID` with the final YouTube video ID after publishing.

## At a glance

- **7 independent analysis services (S1–S7)** communicate over HTTP/JSON and
  do not call one another at runtime.
- **Primary and backup registries** maintain a soft-state service catalog.
- **Heartbeat-based health tracking** detects unhealthy services and removes
  stale registrations.
- **Server-Sent Events (SSE)** push catalog changes to the client without
  requiring a page refresh.
- **Registry peer synchronization** allows a restarted registry to recover its
  catalog from its peer.
- **Runtime client failover** switches to the backup registry when the primary
  becomes unavailable, and returns to the primary when it recovers.
- **PostgreSQL role separation** gives analysis services read-only access and
  reserves writes for the data-loader.
- **Docker Compose** runs the complete local platform.

## Architecture

```text
                  +----------------------------+
                  |       React Client         |
                  |   TypeScript / Vite        |
                  |   Vercel deployment        |
                  +-------------+--------------+
                                |
                  runtime service discovery
                   SSE catalog subscription
                                |
                +---------------+---------------+
                |                               |
      +---------v----------+          +---------v----------+
      |  Primary Registry  |<-------->|  Backup Registry   |
      |  Service catalog   |  peer    |  Service catalog   |
      |  Heartbeats / SSE  |  sync    |  Heartbeats / SSE  |
      +---------+----------+          +---------+----------+
                |                               |
                +---------------+---------------+
                                |
                    service registration /
                       heartbeat leases
                                |
      +------------+------------+------------+------------+
      |            |            |            |            |
   +--v--+      +--v--+      +--v--+      +--v--+      +--v--+
   | S1  |      | S2  |      | S3  |      | S4  | ...  | S7  |
   +--+--+      +--+--+      +--+--+      +--+--+      +--+--+
      |            |            |            |            |
      +------------+------------+------------+------------+
                                |
                         read-only access
                                |
                     +----------v-----------+
                     |      PostgreSQL      |
                     |  stock_reader role   |
                     +----------^-----------+
                                |
                         write / seed data
                                |
                     +----------+-----------+
                     |      Data Loader     |
                     |   stock_writer role  |
                     +----------------------+
```

The diagram is a logical view of the system. The client is deployed to Vercel.
The repository includes the registry and service implementation, and the
complete 13-container platform can be run locally with Docker Compose.
**Cloud deployment status differs by component:** the README's current
implementation status identifies IBM Cloud deployment of S3–S7 as pending.
The local Compose stack integrates all seven services.

## Architecture highlights

### Dynamic service discovery

The client queries the registry for available services rather than relying on
service URLs embedded in the application. The registry supports searching the
catalog and retrieving an individual service.

### Heartbeats and service health

Each service registers with both registries and renews its registration with
a heartbeat every 5 seconds. If a heartbeat is not received for 15 seconds,
the service is marked unhealthy. After 30 seconds, its registration is
evicted.

### Live catalog updates with SSE

The registries expose an SSE event stream at `/api/events`. The client
subscribes to the stream and receives catalog changes such as registration,
deregistration, health changes, and eviction. This lets the service catalog
update without a manual page refresh.

### Registry redundancy and failover

The primary and backup registries synchronize their catalogs. They exchange
updates and reconcile snapshots every 4 seconds, using the newest heartbeat
when resolving service records. If the primary registry becomes unavailable,
the client switches to the backup. When the primary returns, it can recover
the catalog from its peer and the client can switch back.

### Database access separation

PostgreSQL uses separate database roles for the data-loader and analysis
services:

- `stock_writer` is used by the data-loader and has the required
  `SELECT`, `INSERT`, and `UPDATE` permissions.
- `stock_reader` is used by S1–S7 and has read-only `SELECT` access.
  The role is configured with a 3-second statement timeout.

This separates ingestion responsibilities from analytical query access.

## Microservices

| Service | Capability | Endpoint |
| --- | --- | --- |
| S1 | Historical stock lookup | `/api/historical` |
| S2 | Stock ROI calculator | `/api/roi` |
| S3 | Company comparison | `/api/compare` |
| S4 | Stock price alert | `/api/price-alert` |
| S5 | Portfolio performance | `/api/portfolio` |
| S6 | Top movers search | `/api/top-movers` |
| S7 | Moving average | `/api/moving-average` |

Services communicate through HTTP/JSON. They do not make inter-service calls
at runtime.

## Technology stack

- **Frontend:** React, TypeScript, Vite, TanStack Query
- **Backend:** Node.js services and HTTP/JSON APIs
- **Service discovery:** Primary/backup in-memory registries, heartbeat leases,
  SSE event streaming, and peer synchronization
- **Database:** PostgreSQL 16
- **Containers:** Docker and Docker Compose
- **Cloud / deployment:** IBM Cloud Code Engine architecture and Vercel client
  deployment
- **Data source:** Historical stock data from Alpha Vantage, with CSV seeding
  for local reproducibility

## Run locally

### Requirements

Hardware tested/recommended for the full Docker stack:

- 4+ CPU cores with virtualization enabled
- 8 GB RAM
- Approximately 5 GB of free disk space
- Windows 10/11, macOS, or Linux

Software:

- Docker Desktop 4.x, or Docker Engine 24+ with the Compose plugin
- Node.js 22+ and npm (needed for tests or running services outside Docker)
- Chrome, Edge, or Firefox

### Quick start

```bash
git clone https://github.com/TheOneWith-3j/StockBridge.git
cd StockBridge
docker compose up --build -d
```

Once `docker compose ps` shows the containers as healthy, open
http://localhost:5173. No API key or root `.env` file is required for the
local seeded dataset. The database is seeded from
`database/seed/daily_stock_prices.csv`.

`docker compose down` stops the stack. Use `docker compose down -v` only
when you also intend to remove the database volume.

### Local endpoints

| Component | URL |
| --- | --- |
| Client | http://localhost:5173 |
| Primary registry health | http://localhost:4001/api/health |
| Backup registry health | http://localhost:4002/api/health |
| S1–S7 | http://localhost:5001 through http://localhost:5007 |
| PostgreSQL | localhost:5433 (inside Compose: `postgres:5432`) |

## Demo walkthrough

1. Open the service catalog. Confirm that all seven services appear and that
   the client shows its live-update and primary-registry status.
2. Search for a service, open it, and run it. The client uses the URL returned
   by the registry.
3. Stop S6 with `docker compose stop s6-top-movers`. Its deregistration is
   reflected in the catalog without refreshing the page. Start it again with
   `docker compose start s6-top-movers`.
4. Stop the primary registry with `docker compose stop registry-primary`.
   The client should switch to the backup registry.
5. Start the primary again with `docker compose start registry-primary`.
   It recovers the catalog from the backup, after which the client can return
   to the primary.

To inspect registry logs:

```bash
docker compose logs -f registry-primary registry-backup
```

To watch the primary registry's event stream:

```bash
curl -N http://localhost:4001/api/events
```

## Registry API

The primary and backup registries run the same API implementation. Routes are
under `/api`; root paths are also supported.

| Route | Purpose |
| --- | --- |
| `GET /services?q=` | List healthy services; optional search across ID, name, and description |
| `GET /services/:serviceId` | Retrieve one service |
| `GET /events` | SSE stream: initial snapshot followed by service lifecycle events |
| `POST /register` | Register or update a service |
| `POST /heartbeat/:serviceId` | Renew a service registration lease |
| `POST /deregister` | Remove a service registration |
| `POST /sync` | Internal peer-registry synchronization |
| `GET /health` | Registry role, active service count, peer status, and event subscribers |

## Tests

Run the repository test suite with Node.js installed:

```bash
npm install
npm test
```

Client-specific checks:

```bash
npm --workspace @stockbridge/client test
npm --workspace @stockbridge/client run build
```

## Further development and deployment notes

The repository includes additional local-development and deployment workflows,
including the platform command runner, native service startup, data-loader
configuration, and optional production loader controls. See the source
configuration and deployment workflow for details.

The local Compose configuration runs PostgreSQL, both registries, the
one-shot data seeder, loader controls, S1–S7, and the client. The loader
seeds the bundled CSV data without requiring an Alpha Vantage key. Live
refresh requires a configured Alpha Vantage key and remains subject to
provider pacing and quota limits.

## Scope and limitations

StockBridge is an architecture course project, not a trading or real-time
market-data product. User accounts, live quotes, trading, notifications, and
production-grade consensus or database replication are outside the current
scope.
