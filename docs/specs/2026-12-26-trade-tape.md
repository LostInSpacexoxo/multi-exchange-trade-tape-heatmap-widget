# Cross-venue trade tape v0.1.0

## Goal
Expose aggressive buy and sell flow from ten public SDK feeds in a typed ESM package, terminal, and embeddable browser heatmap. No authentication, order entry, telemetry or persistent user data.

## Decisions
- Use recent-trade SDK methods with bounded requests and independent venue failures. Map a base asset to the venue's USD or USDT market, disclosing instrument and quote differences.
- Use epoch-aligned half-open windows and quote notional. CVD starts at zero at the left edge. Merge overlapping polls by venue and trade identity in a bounded rolling history. Snapshots can have partial coverage.
- Share cached polls between JSON and SSE consumers. Serve a local, rate-limited, public-only proxy and a standalone custom element with a mount helper and iframe. Validate options and expose no client credential settings.
- Ship strict TypeScript declarations and compiled browser assets. Keep live checks explicitly opt-in.

## Acceptance criteria
All ten adapters normalize aggressor, price, size, notional and time. Rows and aggregate report buys, sells, delta, imbalance, CVD and signed intensity. Failed venues remain identifiable. Both themes, a sparkline and embedding modes work. The CLI supports snapshot, watch, serve and embed.

## Test plan
Use synthetic trades and loopback HTTP fixtures with the actual SDKs. Exercise math, overlap, failures, CLI formats, streaming, caching, limits, assets and browser rendering. Run typecheck, build, lint, offline tests and isolated tarball verification. Check the live suite fails closed without opt-in. Do not contact live venues during development.
