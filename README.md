# StockBridge

StockBridge is a cloud-based service discovery platform for independent stock
data microservices. A consumer client discovers available services through a
service registry instead of depending on hard-coded service URLs.

The project is being developed for the CS4471/CS9549 Software Architectures
course project. The implementation uses Option A of the assignment: historical
stock data sourced ahead of time from Alpha Vantage.

Checkout the project here -> [StockBridge](https://stockbridge-client.vercel.app) 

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
- Primary and backup in-memory registries with heartbeat expiry and snapshot
  reconciliation.
- PostgreSQL schema with separate loader-writer and service-reader roles.
- Seed/API data loader with run tracking and validation.
- S1 historical stock lookup service.
- S2 stock ROI calculator service.

S3-S7 remain planned course services; the current PR2 scope implements S1 and
S2.

## Local development

Requirements: Node.js 22 or newer, npm, and PostgreSQL for S1/data-loader.
Docker Desktop (or a running Podman machine) is required for the full Compose
stack.

The project command runner makes the common workflows available from a
terminal:

```bash
npm run platform -- up
npm run platform -- dev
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

Use `npm run platform -- dev` for Docker development with Vite HMR. Open
`http://localhost:5173`; source changes under `client/src` update the browser
without rebuilding the image. Use `npm run platform -- up` for the production
Nginx client image.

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
`http://localhost:5001/api/historical?ticker=AAPL&startDate=2024-01-01&endDate=2024-01-31`.

To inspect the Compose database:

```bash
docker compose exec postgres psql -U postgres -d stockbridge_db
```

From a host database client, use host `localhost`, port `5432`, database
`stockbridge_db`, user `postgres`, and password
`postgres_admin_password_2026`. Containers also use `postgres:5432`
internally.

If port 5432 is already in use locally, map PostgreSQL to another host port
while keeping the container port at `5432`, and set `DB_PORT` to that host
port when running host-side verification scripts.

Run the client checks with:

```bash
npm --workspace @stockbridge/client test
npm --workspace @stockbridge/client run build
```

To start the local platform stack with Docker Compose:

```bash
npm run docker:up
```

This starts PostgreSQL, both registries, the seed loader, S1, and the client.
The loader is a one-shot container; subsequent `docker compose up` runs reuse
the database volume and rerun the seed command.

The IBM Cloud deployment plan for the current two-service scope is documented
in [`docs/ibm-cloud-deployment.md`](docs/ibm-cloud-deployment.md).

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

## Scope and limitations

This is an architecture course project, not a trading or real-time market
data product. User accounts, live quotes, trading, notifications, and
production-grade consensus or database replication are outside the current
scope.
