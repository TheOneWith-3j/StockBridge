You are working in the `StockBridge` repository for a CS4471 Software
Architecture course project.

Read `init_docs/AGENTS.md`, `init_docs/SETUP.md`, and
`init_docs/registry.openapi.yaml` before editing. Do not write application code
until you return a short implementation plan and list unresolved requirements.
Wait for approval before proceeding.

## Approved scope for the first implementation

Build a React/TypeScript GUI against Mock Service Worker. The GUI must search
the registry, show service cards, handle loading/empty/error states, display
which registry responded, and open a selected service URL. Runtime configuration
must switch between mock and live mode without rebuilding the image.

Implement registry failover as: 2-second request timeout, one retry on the same
registry, then try the next configured registry. Remember the successful
registry for the session. Use the scenarios `normal`, `slow`, `empty`, `error`,
`primary-down`, and `all-down`.

Use the existing stack decisions: Vite, React Router, TanStack Query, MSW,
Vitest, Testing Library, CSS Modules, nginx, and TypeScript strict mode. Do
not add another UI library, state manager, or shared runtime package.

## Later scope

Implement the registry, data loader, database migrations, and S1-S7 as
independently deployable components. Services read PostgreSQL and never call
each other or Alpha Vantage during a user request. The loader is the only
database writer. Each service registers and heartbeats with both registries.

## Required questions before backend work

- What exact stock universe and historical date range will be loaded?
- Does a date range use the nearest trading day, or fail when an endpoint is a
  weekend/holiday? Apply one rule to every service.
- For ROI and portfolio calculations, are dividends, splits, fees, fractional
  shares, and cash contributions out of scope?
- For S4, does “price reached target” use daily high/low, close, or both?
- For S5, are investment amounts dollar values at the start date or share
  quantities?
- What does “valid ticker” mean: membership in the loaded dataset or an
  external symbol validation service?
- What load, concurrency, and availability targets will be used to verify the
  quality attributes?

Do not silently choose answers. Record approved answers in the contract or an
ADR before implementing the affected service.
