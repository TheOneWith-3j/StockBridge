# StockBridge setup and delivery baseline

StockBridge is a course project, not a production trading system. The first
implementation should optimize for demonstrable architectural decisions,
independent components, and testable behavior.

## Architecture baseline

- One monorepo with independently buildable folders: `gui`, `registry`,
  `services/s1` through `services/s7`, `data-loader`, and `db`.
- React/TypeScript GUI discovers services from the registry; it contains no
  service URLs.
- Two registry instances use the same registry code and each maintain their own
  soft-state service list. Services register and heartbeat with both instances.
  The GUI tries the configured registry URLs in order and fails over on timeout
  or network failure. Registries do not synchronize with each other.
- Services communicate with the GUI through HTTP/JSON and read PostgreSQL using
  a read-only role. Only `data-loader` has write credentials and calls Alpha
  Vantage.
- IBM Code Engine is the deployment target. Local development may use mock
  data and, later, Docker Compose.

This is the minimum architecture needed to demonstrate discovery, failover,
loose coupling, data ownership, and independently deployable components.

## Repository baseline

Create these before implementing business features:

1. `AGENTS.md` with the working agreement.
2. `contracts/registry.openapi.yaml` as the registry API source of truth.
3. `docs/architecture/README.md` with a component diagram, deployment view,
   quality attributes, and known limitations.
4. `docs/adr/0001-monorepo.md`, `0002-registry-failover.md`,
   `0003-gui-runtime-config.md`, and `0004-database-write-ownership.md`.
5. GitHub pull-request/issue templates, CODEOWNERS, `.editorconfig`,
   `.nvmrc`, and `.gitattributes`.

Do not create empty component folders. Add each component when its work starts.
Each component must have its own `package.json`, Dockerfile, environment
example, tests, and CI workflow when implemented.

## Delivery order

1. Baseline documents and registry contract.
2. GUI in mock mode, including registry failover and the PR2 scenarios.
3. Registry implementation and database/data-loader foundation.
4. Services S1-S7, implemented and tested independently.
5. Code Engine deployment, integration tests, architecture views, and final
   demonstration.

Every change must preserve the contract, document architecture decisions, and
leave `main` deployable.
