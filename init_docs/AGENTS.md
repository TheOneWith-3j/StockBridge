# StockBridge: working agreement

Read this file fully before changing anything. If an instruction here conflicts with a
request in chat, stop and ask which one wins.

## 1. What this project is

StockBridge is a stock-data microservices platform for CS4471 (Software Architecture).
Users search a **Service Registry** through a **React GUI**, pick a stock-analysis
service (S1-S7), and use it. Services read historical prices from PostgreSQL. Only a
separate **data loader** writes to the database. The architecture is graded, so
decisions must be deliberate and documented.

Components: `gui`, `registry` (deployed twice: primary + backup), `services/s1..s7`,
`data-loader`, `db`. Target platform: IBM Cloud Code Engine, one container per component.

## 2. Architecture rules (non-negotiable)

1. **Loose coupling.** Services never call each other. No shared in-memory state.
   Communication is HTTP/REST + JSON only.
2. **No hard-coded service URLs anywhere in the GUI.** The GUI learns about services
   only from registry responses. Only the registry URL list comes from config.
3. **Registry is soft state.** Services register, send heartbeats, and are dropped
   when heartbeats stop. Services register with BOTH registries independently, so
   registries never need to sync with each other.
4. **Database access:** only `data-loader` has write credentials. Services use a
   read-only role.
5. **Alpha Vantage is called only by the data loader**, never during a user request.
6. **No shared runtime code packages between components.** Components share
   contracts (OpenAPI / JSON Schema in `contracts/`), not libraries. Small helpers may
   be duplicated deliberately.
7. **Config and secrets come from environment variables.** Nothing secret is committed.
   Every component ships a `.env.example`.
8. **Every component is independently buildable, testable and deployable** with its own
   `package.json`, `Dockerfile` and CI workflow.

If a task seems to require breaking one of these, stop and raise it. Do not work
around it.

## 3. Repository layout

```
.github/            workflows/, CODEOWNERS, PR + issue templates
contracts/          OpenAPI + JSON Schema (single source of truth for APIs)
docs/               architecture/, adr/, api/
gui/                React consumer GUI
registry/           service registry (one codebase, deployed as primary and backup)
services/s1-historical-lookup/ ... s7-moving-average/
data-loader/        Alpha Vantage / dataset -> PostgreSQL
db/                 migrations/, seed/
deploy/             Code Engine notes and scripts
docker-compose.yml  local full-stack run (added as components appear)
```

Create folders only when work starts in them. Do not add empty placeholder trees.

## 4. Git workflow

- `main` is always deployable. Never push directly to it; open a pull request.
- Branches: `feat/<scope>-<short-desc>`, `fix/<scope>-<short-desc>`, `docs/<desc>`, `chore/<desc>`.
- Commits follow Conventional Commits with these scopes:
  `gui, registry, s1..s7, loader, db, contracts, deploy, ci, docs`.
  Example: `feat(gui): add service search with debounced input`.
- Small, focused commits. Every commit builds and passes lint and tests.
- Pull requests use `.github/pull_request_template.md`, are squash-merged, and need one
  review from a teammate other than the author.
- Do not commit generated output, `node_modules`, `.env`, or build artifacts.

## 5. Code standards

- Node.js LTS (pin in `.nvmrc`). TypeScript everywhere. `strict` on.
- ESLint + Prettier per component, same config style across components.
- Meaningful names, small modules, comments only where the *why* isn't obvious.
- Errors follow the shared shape in `contracts/registry.openapi.yaml`
  (`{ error: { code, message, hint } }`). The `hint` says how to fix the problem.
- Add tests with the code. Unit tests for logic, a few integration tests per component.
- Never leave `TODO` without an issue number. Never leave dead code or commented-out code.

## 6. Documentation duties

- Any architecture-relevant choice gets an ADR in `docs/adr/NNNN-title.md`
  (context, decision, consequences, alternatives). Keep them short.
- Keep `README.md` accurate: how to run, test, build each component.
- Do not change a contract in `contracts/` without updating its consumers and
  noting it in the PR description.

## 7. Current phase: GUI first, against mocks

Backend does not exist yet. Build `gui/` fully against mocked APIs, such that
going live means **changing configuration only, not code**.

Rules for the mock layer:

- Components never call `fetch` directly. All network access goes through `gui/src/api/`.
- Mocks live only in `gui/src/mocks/` and use **Mock Service Worker (MSW)**, so the real
  HTTP client code path runs in both mock and live mode.
- Mock mode is switched by runtime config (`apiMode: "mock" | "live"`), never by
  editing code or deleting files.
- Fixtures must validate against `contracts/registry.openapi.yaml`. Types in the GUI
  are generated from that contract, not hand-written.
- Mock scenarios selectable at runtime (query param `?scenario=`):
  `normal`, `slow`, `empty`, `error`, `primary-down` (primary registry times out,
  backup answers), `all-down`. These are also used for the PR2 demo.

GUI feature scope (see `gui/` section of the kickoff prompt for detail):
search box, result cards (name, description, link), loading / empty / error states,
visible indicator of which registry (primary/backup) answered, and a page that opens a
selected service. Services are discovered only through the registry.

Failover behaviour in the client (defaults, record as ADR, make configurable):
request timeout 2000 ms, 1 retry on the same registry, then switch to the next
registry in the list. Remember the last working registry for the session.

Runtime config: the GUI image must be deployable to any environment without rebuilding.
Serve `/config.js` (generated from env vars at container start) that sets
`window.__CONFIG__ = { registryUrls: [...], apiMode: "..." }`. Do not bake URLs into
the bundle.

## 8. GUI stack (decided)

React + TypeScript + Vite, React Router, TanStack Query, MSW, Vitest + Testing
Library, ESLint + Prettier, CSS Modules. Production image: multi-stage Docker build
served by nginx. Do not add UI libraries or state managers without asking.

## 9. Open decisions (do not decide silently, ask or follow the stated default)

| Question | Default for now |
|---|---|
| How does the GUI "open a service"? | Link/iframe to the `url` the registry returns; each service serves its own page |
| Registry heartbeat interval / TTL | 10 s interval, 30 s TTL (mock data should reflect this) |
| Registry search semantics | case-insensitive substring over name, description, tags |
| Which tickers / how much history | Not decided. Do not assume anything in the GUI |

## 10. Definition of done (for any pull request)

- Builds, lint clean, typecheck clean, tests pass, CI green.
- Works in both `mock` mode and (when available) `live` mode.
- No secrets, no hard-coded URLs, no stray files.
- README / ADR / contract updated where affected.
- Another team member can run it from the README in under 10 minutes.

## 11. How to work

1. Before a large task, post a short plan and wait for approval.
2. Work in small steps. After each step, summarize what changed and what is next.
3. If requirements are vague or contradictory, list the options and ask. Do not invent
   requirements.
4. Prefer the simplest design that satisfies the rules above.
