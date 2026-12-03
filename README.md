# StockBridge

StockBridge is a cloud-based service discovery platform for independent stock
data microservices. A consumer client discovers available services through a
service registry instead of depending on hard-coded service URLs.

The project is being developed for the CS4471/CS9549 Software Architectures
course project. The implementation uses Option A of the assignment: historical
stock data sourced ahead of time from Alpha Vantage.

Checkout the project here -> [StockBridge](https://stockbridge-client.vercel.app) 

## Requirements

Hardware we tested on / recommend for the full Docker stack (13 containers):

- 4+ CPU cores with virtualization enabled
- 8 GB RAM (the stack uses roughly 1 GB, the rest is for Docker Desktop)
- about 5 GB of free disk for the images and the database volume
- Windows 10/11, macOS or Linux

Software:

- Docker Desktop 4.x, or Docker Engine 24+ with the compose plugin
- Node.js 22+ and npm, only needed to run the tests or run services outside Docker
- Chrome, Edge or Firefox

## Quick start

```bash
git clone <repository-url> StockBridge
cd StockBridge
docker compose up --build -d
```

The first build takes a few minutes. Once `docker compose ps` shows the
containers as healthy (around 30 seconds) open http://localhost:5173.
You don't need an API key or a `.env` file, the database gets seeded from
`database/seed/daily_stock_prices.csv` (20 companies, Jun 22 to Nov 30 2026).

`docker compose down` stops everything (`-v` also removes the database volume).

| Component | URL |
| --- | --- |
| Client | http://localhost:5173 |
| Primary registry | http://localhost:4001/api/health |
| Backup registry | http://localhost:4002/api/health |
| S1 - S7 | http://localhost:5001 - http://localhost:5007 |
| PostgreSQL | localhost:5433 (postgres:5432 inside compose) |

Tests (needs Node.js):

```bash
npm install
npm test
```

## Demo steps

1. Open the service catalog. All 7 services should be listed, with the
   "Live updates" and "Primary Registry" badges. Searching `roi` or
   `stock lookup` goes to the registry.
2. Open a service and run it. The client calls the URL the registry gave it.
3. `docker compose stop s6-top-movers` - S6 deregisters from both registries
   on shutdown and its card disappears without refreshing the page. Opening
   its page now shows that it is not registered. `docker compose start s6-top-movers`
   brings it back.
4. `docker compose stop registry-primary` - the client switches to the backup
   registry (badge changes to "Failover: Backup Registry") and still lists all
   services.
5. `docker compose start registry-primary` - the primary copies the catalog
   back from the backup when it starts, and the client moves back to it within
   about 15 seconds.

To see what the registries are doing: `docker compose logs -f registry-primary registry-backup`,
or watch the event stream directly with `curl -N http://localhost:4001/api/events`.

## Registry API

Primary and backup run the same code. Routes are under `/api` (the root paths
also work).

| Route | What it does |
| --- | --- |
| `GET /services?q=` | healthy services, `q` filters on id, name and description (all words must match) |
| `GET /services/:serviceId` | a single service |
| `GET /events` | SSE stream: `snapshot` first, then `service.registered`, `service.deregistered`, `service.unhealthy`, `service.healthy`, `service.evicted` |
| `POST /register` | register/update a service (`serviceId`, `name`, `url`, `description`, `endpoints`, `version`) |
| `POST /heartbeat/:serviceId` | renew the lease, a `404` means register again |
| `POST /deregister` | remove a service (`serviceId`) |
| `POST /sync` | internal, used by the peer registry |
| `GET /health` | role, number of active services, peer status, event subscribers |

Each service registers with both registries and sends both a heartbeat every
5 seconds. After 15 seconds without one the record is marked unhealthy, after
30 it is removed. The registries push changes to each other and also pull each
other's catalog every 4 seconds (newest heartbeat wins), which is how a
restarted registry gets its catalog back.

## Current implementation

The current implementation includes:

- React, TypeScript, and Vite application.
- Registry-backed service discovery with search.
- Mock Service Worker scenarios for local development.
- Registry failover with a primary and backup registry URL.
- Runtime/build-time configuration for mock or live registry access.
- Loading, empty, error, and render-failure states.
- Responsive service cards with links to discovered services.
- Vercel deployment packaging.
- Primary and backup in-memory registries with heartbeat expiry and two-way
  sync, so a restarted registry gets its catalog back from the other one.
- Registry event stream (SSE) that the client subscribes to, so services show
  up or disappear without waiting for the next poll.
- Client failover to the backup registry and switching back to the primary.
- PostgreSQL schema with separate loader-writer and service-reader roles.
- Seed/API data loader with run tracking and validation.
- S1 historical stock lookup service.
- S2 stock ROI calculator service.
- S3-S7 independent analysis services integrated into the local Compose stack.
- Architecture-first client overview with discovery/failover walkthrough and
  the data-ingestion and database access paths.

S1-S7 are implemented in the repository and local Compose stack. IBM Cloud
deployment of S3-S7 remains pending; the architecture view distinguishes local
integration from cloud deployment status.

## Local development

Requirements: Node.js 22 or newer, npm, and PostgreSQL for S1/data-loader.
Docker Desktop (or a running Podman machine) is required for the full Compose
stack.

The project command runner makes the common workflows available from a
terminal:

```bash
npm run platform -- up
npm run platform -- dev
npm run platform -- --prod
npm run platform -- --dev
npm run platform -- status
npm run platform -- logs
npm run platform -- db
npm run platform -- down
```

The local Compose configuration does not require a root `.env` file. Docker
Compose passes the database credentials and service settings declared directly
in [`docker-compose.yml`](docker-compose.yml), while the `${S1_PUBLIC_URL}`
and `${S2_PUBLIC_URL}` values use localhost defaults when no `.env` file
exists. The Node services also have defaults in their configuration modules.
The checked-in [`.env.example`](.env.example) is a template for native runs;
it is not loaded automatically and does not provide secrets by itself.

Use `npm run platform -- --dev` for Docker development with Vite HMR, or
`npm run platform -- --prod` to serve the built production client locally.
Both run the complete local stack. Open `http://localhost:5173`; source changes
under `client/src` update the dev browser without rebuilding the image.
Both modes use the same backend services, database, and loader controls; only
the client runtime changes between Vite and the production image. The Docker
dev client proxies loader controls to `loader-control:5008`; native Vite runs
use `127.0.0.1:5008` by default.

```bash
npm install
npm --workspace @stockbridge/client run dev
```

Open `http://localhost:5173`. The checked-in local configuration uses the live
registries at ports 4001 and 4002. To use the mock catalog instead, set
`apiMode` to `mock` in `client/public/config.js`; mock scenarios can then be
selected with `?scenario=normal`, `slow`, `empty`, `error`, `primary-down`, or
`all-down`.

To run the backend natively, use separate terminals:

```bash
npm --workspace @stockbridge/registry run start:primary
npm --workspace @stockbridge/registry run start:backup

DB_USER_RW=stock_writer DB_PASSWORD_RW=writer_secure_pass_2026 \
  npm --workspace @stockbridge/data-loader run seed

DB_USER_RO=stock_reader DB_PASSWORD_RO=reader_secure_pass_2026 \
PRIMARY_REGISTRY_URL=http://localhost:4001 \
BACKUP_REGISTRY_URL=http://localhost:4002 \
  npm --workspace @stockbridge/s1-historical-lookup start
```

The loader requires a PostgreSQL database initialized from
`database/init.sql`. The S1 service exposes
`http://localhost:5001/api/historical?ticker=AAPL&startDate=2026-10-01&endDate=2026-10-31`.

To inspect the Compose database:

```bash
docker compose exec postgres psql -U postgres -d stockbridge_db
```

From a host database client, use host `localhost`, port `5433`, database
`stockbridge_db`, user `postgres`, and password
`postgres_admin_password_2026`. Containers also use `postgres:5432`
internally.

The loader-control API runs in the local Compose stack and is bound to
`127.0.0.1:5008`. It runs the CSV seed locally without an Alpha Vantage key.
Live refresh is enabled only when `ALPHA_VANTAGE_API_KEY` is present in the
repository `.env`; the key is passed to the server-side loader and never to
the browser.

For IBM Code Engine, deploy the same loader-control image as a service with
`LOADER_CONTROL_MODE=code-engine`. Configure `IBMCLOUD_API_KEY`,
`CODE_ENGINE_REGION`, `CODE_ENGINE_PROJECT_ID`,
`CODE_ENGINE_LOADER_JOB_NAME`, and a 32-character-or-longer
`STOCKBRIDGE_OPERATOR_TOKEN` as service secrets/settings. Configure
`ALPHA_VANTAGE_API_KEY` as a secret on the loader job and set
`LOADER_LIVE_ENABLED=true` on the control service only when that job secret is
present. The IBM identity should have only the permissions needed to create
and read Code Engine job runs. The client proxies `/api/loader/run` to this
service; secrets are never delivered to the browser.

The UI selects an ingestion operation, not a separate active database: CSV
seed rows and Alpha Vantage results are written to the same PostgreSQL dataset.
Selecting an operation does not run it; an explicit action and confirmation
are required.

Run the client checks with:

```bash
npm --workspace @stockbridge/client test
npm --workspace @stockbridge/client run build
```

To start the local platform stack with Docker Compose:

```bash
npm run docker:up
```

This starts PostgreSQL, both registries, the seed loader, the loader controls,
S1 to S7, and the client.
The loader is a one-shot container; subsequent `docker compose up` runs reuse
the database volume and rerun the seed command.

If `docker compose` reports that Docker is unavailable, install/start Docker
Desktop or start a Podman machine before running this command. The native
commands above can still be used to inspect the client and registries without
containers.

## Architecture direction

The target system consists of:

1. A consumer client that searches the registry and opens a selected service.
2. Two independently running registry instances that maintain soft-state
   registrations and receive heartbeats from services.
3. At least five independently deployable stock analysis services.
4. A data loader that obtains historical data and is the only database writer.
5. PostgreSQL, read by analysis services through a read-only database role.

Services communicate through HTTP/JSON and do not call each other at runtime.
The deployment target is IBM Cloud Code Engine. The client is also deployable
to the free Vercel Hobby plan.

## Branch and deployment flow

The repository uses this promotion path:

```text
feature branch -> develop -> prod -> Vercel production
```

Pull requests targeting `prod` run the client test and build checks. A push to
`prod` runs those checks first and deploys the prebuilt client to Vercel only
when they pass. Pull requests targeting `develop` do not invoke this production
workflow.

The deployment workflow requires these GitHub Actions secrets:

- `VERCEL_TOKEN`
- `VERCEL_ORG_ID`
- `VERCEL_PROJECT_ID`

The Vercel project uses `client` as its root directory, `npm run build` as its
build command, and `dist` as its output directory.

### Production data-loader controls

The client includes optional controls for the existing one-shot Code Engine
loader job. The controls remain disabled unless `VERCEL_ENV` is `production`
and the Vercel production environment has `STOCKBRIDGE_OPERATOR_TOKEN` (at
least 32 characters),
`IBMCLOUD_API_KEY`, `CODE_ENGINE_REGION`, `CODE_ENGINE_PROJECT_ID`, and
`CODE_ENGINE_LOADER_JOB_NAME` configured. Live loads are disabled unless
`LOADER_LIVE_ENABLED=true`; the server enforces this flag for both availability
and job creation. The IBM IAM key and operator token
are read only by the server-side Vercel function in `client/api`; neither is
embedded in the browser bundle. Configure the Code Engine job with its
database credentials and Alpha Vantage key as Code Engine secrets.

The API starts only the configured loader job, with a single instance, no job
retries, and an allowlisted `seed` or `load` command. The UI lets an operator
run against the full ticker list, the first N configured tickers, or a manual
selection; it applies the selection to either operation. The UI requires an
operator access code and a separate confirmation for each action. CSV seeding
does not call Alpha Vantage. A live load uses the selected tickers and the
loader's existing database lock, recent-load skip, pacing, quota, and
validation behavior. The optional “Refresh even if recently loaded” control
bypasses the 12-hour skip for that run; provider quotas still apply. Status
refresh is manual; no background polling is used.
The IBM IAM identity should have only the Code Engine permissions needed to
create and read job runs. Do not configure production trigger credentials in
preview environments or treat an unshared URL as access control.

If these settings or the deployed job are absent, the UI leaves the controls
disabled and surfaces the unavailable/configuration state.

## Scope and limitations

This is an architecture course project, not a trading or real-time market
data product. User accounts, live quotes, trading, notifications, and
production-grade consensus or database replication are outside the current
scope.
