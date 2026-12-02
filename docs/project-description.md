# StockBridge project description

## 1. Purpose

StockBridge demonstrates an infrastructure for dynamically registering,
discovering, and removing independently deployable microservices on a cloud
platform. The system uses historical stock data to provide a small set of
independent analysis services.

The platform is designed to demonstrate the course requirements rather than
to implement a production trading system. Service implementations remain
deliberately small so the architecture, deployment, discovery, and failure
handling can be evaluated clearly.

## 2. Course alignment

The project addresses the required architecture elements:

- **Service registry/discovery:** maintains an inventory of live services and
  answers search requests with service metadata and URLs.
- **Service consumer:** provides a GUI with search and clickable results.
- **Independent services:** expose stock analysis capabilities over HTTP/JSON.
- **Dynamic operation:** services register at runtime, refresh their leases, and
  are removed when they stop sending heartbeats.
- **Cloud deployment:** components are intended to run as independent
  containers on IBM Cloud Code Engine.
- **Registry availability:** the consumer can fail over from a primary
  registry to a backup registry.

The assignment requires a minimum of five services. StockBridge currently
specifies seven candidate services:

| ID | Service | Purpose |
|---|---|---|
| S1 | Historical Stock Lookup | Return daily historical prices for a ticker and date range. |
| S2 | Stock ROI Calculator | Calculate percentage gain or loss between two dates. |
| S3 | Company Comparison | Compare historical performance for multiple companies. |
| S4 | Stock Price Alert | Identify when a historical target price was reached. |
| S5 | Portfolio Performance | Calculate historical performance for a group of holdings. |
| S6 | Top Movers Search | Return the largest gainers and losers for a date range. |
| S7 | Moving Average | Return 20-day and 50-day averages with a trend label. |

## 3. Architecture

```text
                         +----------------------+
                         |  Consumer client      |
                         |  React/Vite          |
                         +----------+-----------+
                                    |
                         search / failover
                                    |
               +--------------------+--------------------+
               |                                         |
      +--------v---------+                       +-------v---------+
      | Primary registry |                       | Backup registry |
      | soft-state list  |                       | soft-state list |
      +--------+---------+                       +-------+---------+
               ^                                         ^
               | registration + heartbeat                |
               +--------------------+--------------------+
                                    |
                 +------------------v------------------+
                 | Independent stock services S1-S7   |
                 | HTTP/JSON, stateless, read-only DB |
                 +------------------+------------------+
                                    |
                              +-----v-----+
                              | PostgreSQL |
                              +-----^-----+
                                    |
                              +-----+-----+
                              | Data loader|
                              | Alpha     |
                              | Vantage   |
                              +-----------+
```

The registries use in-memory soft state. Services register with both registries
independently, and the backup periodically reconciles its catalog from the
primary when both are available. This keeps the registry implementation simple
while allowing the consumer to continue discovery when one registry is
unavailable.

Only the data loader has database write credentials. Analysis services use a
read-only role and never call Alpha Vantage during a user request. Services do
not call one another.

## 4. Quality objectives

- **Availability:** registry failure should be mitigated by client failover;
  one service should not require another service to be available.
- **Performance:** bounded analysis requests should target approximately three
  seconds under the defined normal test conditions.
- **Interoperability:** components communicate through documented HTTP/JSON
  contracts.
- **Data integrity:** only the loader writes historical prices.
- **Deployability:** components can be built, tested, and deployed
  independently.
- **Usability:** the client exposes search, loading, empty, error, and service
  selection states.

The performance and availability targets still require a concrete test
dataset, concurrency level, percentile, and deployment assumptions before
they become acceptance tests.

## 5. Current status

The consumer client supports both mock and live registry responses. It includes
the discovery UI, mock scenarios, registry failover client, runtime
configuration, a render error boundary, tests, and a Vite production build.

The primary and backup registries, PostgreSQL schema, data loader, shared
database/service clients, and S1-S7 analysis services are implemented in the
repository and local Compose stack. Analysis services register with both
registries and read historical data through the read-only database role.
Services S1-S7 do not call one another. The client includes an
architecture-first overview, live service discovery status, a safe simulated
registry failover walkthrough, and a compact summary generated from the
checked-in seed CSV.

The IBM Cloud deployment currently includes the earlier backend scope; S3-S7
cloud deployment is pending. The client UI labels this distinction explicitly.
Optional production loader controls start the existing Code Engine one-shot job
only when server-side operator authorization and job configuration are
available. They distinguish API-free CSV seeding from an explicitly confirmed
Alpha Vantage load.

The free Vercel Hobby project is configured for the client. The intended
promotion path is:

```text
feature branch -> develop -> prod -> Vercel deployment
```

The production workflow runs checks only for pull requests targeting `prod`
and for pushes to `prod`. It does not create Vercel deployment activity for
pull requests targeting `develop`. A new Vercel version is deployed only after
the tested change has been merged into `prod`.

Remaining work is to deploy and verify S3-S7 on IBM Cloud and to finalize
measurable performance and availability tests.

## 6. Decisions still required

Before implementing the analysis services, the team must agree on:

- stock universe, date range, refresh schedule, and data retention;
- treatment of weekends and market holidays;
- ROI and portfolio treatment of dividends, splits, fees, fractional shares,
  and cash flows;
- whether the price alert uses daily high, low, close, or a defined combination;
- the definition of a valid ticker and insufficient data;
- measurable load, concurrency, recovery, and availability acceptance targets.

These decisions should be recorded in the project’s local architecture and
requirements materials before the affected service contracts are finalized.

## 7. Deliberate non-goals

- Real-time market data or trade execution.
- User accounts or saved portfolios.
- Notifications and persistent alert subscriptions.
- Runtime calls between stock services.
- Production-grade registry consensus.
- Production-grade replicated database infrastructure.
