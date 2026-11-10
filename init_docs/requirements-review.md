# PR1 requirements review

## Covered well enough to start the GUI

- Seven service concepts and their broad user value.
- Registry discovery, runtime registration, heartbeats, and deregistration.
- GUI-to-registry discovery instead of hard-coded service URLs.
- Two registry instances and client failover.
- PostgreSQL as the shared read store, with the loader as the only writer.
- Alpha Vantage isolated to the loader.
- IBM Code Engine containers as the proposed deployment target.
- Initial performance targets of roughly three seconds for bounded requests.

## Corrections made in the initialization documents

- Registry ports are consistently `4000` (primary) and `4001` (backup).
- The backup registry is independently updated by services; it is not a
  replica and does not synchronize with the primary.
- The repository uses `gui`, not `client`, and does not assume a shared
  `packages/service-client` runtime library.
- Example credentials are placeholders, not credentials that look usable.
- The GUI is the first vertical slice; backend folders are created only when
  implementation starts.

## Vague or missing requirements

1. The stock universe, loader schedule, data freshness, retention, and Alpha
   Vantage failure/rate-limit behavior are unspecified.
2. Trading-day behavior is inconsistent or absent across services. A single
   endpoint-date policy is required.
3. ROI and portfolio semantics do not define dividends, splits, fees, fractional
   shares, cash flows, or the meaning of an investment amount.
4. S4 does not clearly define whether target detection uses high, low, close,
   or an intraday ordering when both thresholds could be crossed.
5. “Valid ticker” and “insufficient data” need observable definitions.
6. Performance statements lack request concurrency, dataset size, percentile,
   and measurement environment. “Normal conditions” is not a test plan.
7. Availability and recovery targets lack uptime, health-check, and deployment
   assumptions. The 30-second S6 recovery target needs to be a platform-level
   acceptance test.
8. The spreadsheet says the backup “mirrors” the primary, which conflicts with
   the simpler independent-registration design. The initialization documents
   resolve this in favor of independent soft state.
9. The OpenAPI draft currently specifies registry operations but not the
   seven service APIs. Those contracts should be added only after the open
   domain decisions are approved.

## Deliberate non-goals

- Real-time market data or trading.
- User accounts, saved portfolios, notifications, and background alerts.
- Cross-service runtime calls.
- A production-grade replicated database or registry consensus protocol.
