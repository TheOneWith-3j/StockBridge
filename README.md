# StockBridge

StockBridge is a cloud-based service discovery platform for independent stock
data microservices. A consumer client discovers available services through a
service registry instead of depending on hard-coded service URLs.

The project is being developed for the CS4471/CS9549 Software Architectures
course project. The implementation uses Option A of the assignment: historical
stock data sourced ahead of time from Alpha Vantage.

Checkout the project here -> [StockBridge](https://stockbridge-client.vercel.app) 

## Current implementation

The first implemented component is the consumer client in [`client/`](./client):

- React, TypeScript, and Vite application.
- Registry-backed service discovery with search.
- Mock Service Worker scenarios for local development.
- Registry failover with a primary and backup registry URL.
- Runtime/build-time configuration for mock or live registry access.
- Loading, empty, error, and render-failure states.
- Responsive service cards with links to discovered services.
- Vercel deployment packaging.

The registry, data loader, database, and analysis services are planned
independently and are not represented as completed components yet.

## Local development

Requirements: Node.js 22 or newer and npm.

```bash
npm install
npm --workspace @stockbridge/client run dev
```

Open `http://localhost:5173`. The client runs in mock mode by default.
Scenarios can be selected with `?scenario=normal`, `slow`, `empty`, `error`,
`primary-down`, or `all-down`.

Run the client checks with:

```bash
npm --workspace @stockbridge/client test
npm --workspace @stockbridge/client run build
```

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
