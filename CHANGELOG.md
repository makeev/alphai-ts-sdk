# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.14.0] - 2027-01-02

### Changed
- Page responses must include both `results` and `next_cursor`. Use
  `next_cursor: null` on the last published page in mocks. Malformed pages
  and multi-cursor cycles raise `AlphaAIError`.
- Iteration limits must be non-negative integers. Validation happens when
  iteration begins. A zero limit skips the first request. The constructor
  rejects invalid `maxRetries` values with a `RangeError`.
- Each attempt's timeout includes reading the response body. An interrupted
  successful GET can retry within the configured budget.

### Fixed
- News, insider trades, clusters, stories and story materials stop before
  fetching a repeated cursor.
- HTTP 400 field errors keep lists of complete messages, including messages
  without a field name.
- Slow error bodies retain the HTTP status and rate limit information.
  Cancellation interrupts retry waits and releases the caller's abort listeners.
- Document delta scan continuation on HTTP 409 and the Pro archive limit.

## [0.13.0] - 2026-12-30

### Added
- `main_tickers` on `StoryCard` and `Story`: the tickers the story's summary
  covers (API 1.73.0). `tickers` starts with them and also lists every other
  ticker the articles are tagged with.

## [0.12.0] - 2026-12-21

### Added
- Exported `ListingMatch` and typed optional `listing_matches` on
  `RichNewsArticle` and `BriefEvent`. Use it to see which listing matched a
  request for `SAP.DE` or `ASML.AS` in the feed or brief.

## [0.11.0] - 2026-11-13

### Added
- `RichNewsArticle.event` (`CorporateEvent`): the typed corporate event an SEC
  8-K, a 6-K earnings release or a PR Newswire release reports, on rows of
  `news.list`, `news.search` and `news.get` (OpenAPI 1.61.0). It carries `type`
  (one of the 17 `CorporateEventType` values), `role`, `stage`, `counterparty`,
  `facts`, `also` (`CorporateSecondaryEvent`: other events announced in the same
  document) and `verified`. `null` on press and Form 4 rows and until the
  document has been read.
- `CorporateEventFact`: `name`, the quoted `value`, and the parsed `number`,
  `number_high`, `unit` and `scale`. `number` and `number_high` are JSON numbers,
  as the API sends them; the exact figure is the quote in `value`.
- `news.list` / `news.iterate` take `eventType`: one type, an array or a CSV
  string, OR-matched and serialized like `category` (sends `event_type`). It
  also matches the events in `event.also`. The API answers `400` for an unknown
  type and for `eventType` next to `sort: "ingested"`; both raise
  `BadRequestError`.
- `CORPORATE_EVENT_TYPES`: the runtime list of the 17 event types.
- `InsiderEvent.decision` and `InsiderEvent.decision_reason`: the Form 4 sale
  label on the `insider` block of a news row (OpenAPI 1.61.0). `decision` is
  `discretionary` (the insider chose to sell), `plan_like` (the sale follows
  from a 10b5-1 plan or from paperwork, such as a tax sale on vesting or an
  option exercise cover) or `unknown`; `decision_reason` is one of 12 values
  that name what decided it. Both are `null` when the event holds no sale: only
  `transaction_code` `S` is labelled, so purchases, `D` and other codes carry
  `null`. Types `InsiderDecision` and `InsiderDecisionReason`; on the response
  both fields also accept a string the union does not list, since the API can
  add reasons.
- `news.insider` / `news.iterateInsider` / `news.insiderCsv` take `decision`
  (`"discretionary"`, `"plan_like"` or `"unknown"`; sends `decision`). It
  combines with `is10b5_1`, `sort: "ingested"`, the date window and the other
  filters. The API answers `400` for any other value, raised as
  `BadRequestError`. The filter exists on the insider feed only, not on
  `news.list`.
- `INSIDER_DECISIONS` and `INSIDER_DECISION_REASONS`: the runtime lists of the
  three labels and the 12 reasons.

### Changed
- `BadRequestError.fields`: a validation entry that names no parameter (a rule
  about a combination, such as `eventType` next to `sort: "ingested"`) is now
  filed under the key `_`. It used to land under an empty-string key.

### Documentation
- README: corporate events (`eventType`, the `event` block, the two 400s) and a
  note on parsed numbers next to quoted figures.
- README: insider sales by intent (`decision`, `decision_reason`, the table of
  reasons, the 400) and the two columns the CSV export now ends with,
  `decision` and `decision_reason`. `news.insiderCsv()` returns the file as
  sent, so it needed no change.
- `is10b5_1: false` is described as "not under a 10b5-1 plan", no longer as
  "discretionary trades only": a sale outside a plan can still be a tax sale or
  an exercise cover. For the sales an insider chose to make, use
  `decision: "discretionary"`.

## [0.10.0] - 2026-11-02

### Added
- `client.news.insiderClusters()` / `iterateInsiderClusters()`: insider cluster
  buys — episodes in which several different insiders of one issuer bought on
  the open market together (`GET /api/news/insider/clusters/`, API 1.38.0).
  Options `days` (1–90, measured on `known_at`), `minBuyers`, `minUsd`,
  `pattern` (`open_market` by default; `plan_or_offering`, `holders_only`,
  `all`), `symbol`, `sort` (`recent`, `buyers`, `value`), `cursor`, `pageSize`;
  ranges are checked locally. Types `InsiderClustersPage`, `InsiderCluster`,
  `ClusterBuyer` (with `role` and `reason`), `ClusterFiling`,
  `InsiderClustersMeta`; money as decimal strings.

## [0.9.0] - 2026-10-25

### Removed
- `Story.model`: the API no longer returns the name of the language model
  behind a story summary (`GET /api/stories/{story_id}/`, OpenAPI 1.53.0).
  The type drops the field; every other story field is unchanged.

## [0.8.0] - 2026-10-09

### Added
- `client.stories`: `top()` (the last 48 hours ranked, up to 50), `list()` /
  `iter()` (every story newest-first, cursor-paginated, `pageSize` 1-50),
  `get(storyId)` (a `StoryLookup`: `found` with the `Story`, `merged` with
  `redirect_to`, `not_a_story` with the `article`), `getStory()` (follows
  merges, `null` for a single-publisher id), `materials()` / `iterMaterials()`
  (the articles behind a story, oldest first). Types: `TopStories`,
  `StoriesPage`, `StoryCard`, `Story`, `StoryKeyFact`, `StoryTickerTake`,
  `StoryLookup`, `StoryArticleRef`, `StoryMaterial`, `StoryMaterialsPage`.

### Changed
- `RichNewsArticle.story_id` is now filled on every row of the feed, search,
  trending and `news.get` (API 1.49.0), not only with `collapseStories`, and it
  no longer changes when the story's root moves or two stories merge.
  `sources_count` / `sources` stay collapse-only.

## [0.7.2] - 2026-10-09

### Added
- `news.list` / `news.iterate` take `sourceType` (`gdelt`, `sec_form4`,
  `sec_form8k`, `sec_form6k`) and `item` (an 8-K item code such as `"5.02"`,
  implies 8-Ks), the feed filters `news.search` already had.
- `RichNewsArticle.filing` (`EightKFiling`): the structured 8-K block on 8-K
  rows, with every item code, the primary item, accession number, `filed_at`,
  `event_date` and the press-release `exhibit_url`.
- `news.insiderCsv()`: the insider feed as one CSV file (`format=csv`) with the
  feed's filters, resolved as `InsiderCsvExport` with `rows`, `row_cap`,
  `truncated` and `next_cursor` from the response headers.
- `client.coverage()`: the coverage passport, typed as `Coverage` /
  `CoverageSource` / `CoverageChannel` / `CoverageArchiveDays`.
- `news.insider` / `news.iterateInsider` take `is10b5_1` (`false` keeps
  discretionary trades only).
- `logger` option: receives one line before every retry wait. Defaults to
  `console`; `null` silences it.
- Typed fields the API already sent: `RichNewsArticle.earnings` (the earnings
  read on `news.get`, `null` on most articles), `InsiderEvent.filed_at` /
  `.late_filing`, `OriginalArticle.ownership_form` and `NewsPage.symbol_note`.
  `InsiderEvent` and `NewsSourceType` are now exported.

### Changed
- Every wait before a retry (429, 5xx, network error) is logged with the
  seconds to wait, `Retry-After` and, on a 429, the daily budget left, so a
  client waiting out a rate limit no longer looks hung.
- `Retry-After` is honored on a retryable 5xx too (a cold coverage cache
  answers 503 with one), not only on a 429; still capped by `maxRetryAfter`.

### Documentation
- README: filings, the CSV export, the coverage passport, a `null` guard on
  `article.earnings`, and a note that the per-minute limit is not in any
  response header.

## [0.7.1] - 2026-10-01

### Added
- `Segment.numeric` / `.unit` / `.scale`: the companions the API attaches to
  every earnings segment from spec 1.46.0, next to the unchanged printed
  `revenue`. `scale` is `null` when nothing in the filing named the unit.
- `EarningsReport.table_scale`: the unit the filing's table headers name, which
  is the unit of any table figure the notes and `analysis` quote without one.

## [0.7.0] - 2026-09-23

### Added
- `news.search({ query })`: text search with quoted phrases, exclusions,
  ticker/category/source/8-K-item filters, date windows and AbortSignal support.
- Exported `NewsSearchOptions`, `NewsSearchPage`, `NewsSearchQueryInfo` and
  `SearchMatch` types for interpretation, match context and cursor pagination.
- Runnable search example and guidance for partial matches, empty results and
  continuing a search with the same query and filters.

## [0.6.0] - 2026-09-21

### Added
- `news.brief`: grouped news, SEC filings and confirmed earnings dates for up to
  100 explicit tickers, with unknown-symbol and truncation information.
- `radar.snapshot` and `radar.iterate`: typed market or saved-watchlist activity
  snapshots, all filters, evidence, freshness and cursor pagination. Iteration
  preserves the snapshot and stops with an error if its context changes.
- `ConflictError` for HTTP 409. Start a new Radar scan without a cursor when the
  pinned snapshot expires; scans never silently restart and mix snapshots.

### Documentation
- Runnable watchlist overview and Radar examples, including the distinction
  between a ranked Brief and complete delta ingestion.

## [0.5.2] - 2026-09-12

### Added
- `KeyMetric.numeric` / `.unit` / `.scale` — the machine-readable companions
  the API attaches to every earnings metric from spec 1.34.0 (the printed
  `value` is unchanged). `scale` is `null` when the filing did not name one.

## [0.5.1] - 2026-09-12

### Fixed
- `symbols.earningsLatest(ticker)` resolves to `null` when the API answers
  **204** (no read published yet) instead of an untyped `undefined` that made
  `latest.uid` throw. Any 204 now resolves to `null` from the transport.
- `Retry-After` is capped by a new `maxRetryAfter` option (default `60` s, the
  API's own ceiling for a burst block) so a per-day 429 advertising up to 3600 s
  cannot park a retry for an hour.

### Added
- `symbols.list({ search })` — the name / brand / ticker-prefix lookup the API
  points you to on a 404 `unknown_symbol` (`"bitcoin"` → `BTC-USD`).
- Typed `Symbol` fields the API already sent: `status`, `delisted_at`,
  `renamed_to`, `brand_aliases`, `crypto_counterpart`, `crypto_counterpart_name`.

### Docs
- README: guard `read.analysis` and an empty `key_metrics`; `.allowedParams` on
  `BadRequestError`; the insider feed is Form 4 only; honest endpoint count
  (11 of 17). JSDoc: the server-side relevance floor is 4, not 6.

## [0.5.0] - 2026-08-15

### Added
- `fromDate` / `toDate` on `news.list`, `news.iterate`, `news.insider` and
  `news.iterateInsider` — the publication window the REST API gained today,
  same names as the MCP tools (sent as `from_date` / `to_date`). Bounds are
  inclusive. A bare `"YYYY-MM-DD"` string means the whole day (the server
  reads a bare `to_date` as that day's end, so equal bounds return the day);
  a `Date` is serialized with `toISOString()` as the exact instant. Exported
  `DateBound` type. The SDK passes through; the server enforces the rest
  (window past the plan's archive horizon = 403 on the first page, window
  with `sort: "ingested"` = 400).
- `symbols.earnings(ticker)` and `symbols.earningsLatest(ticker)`, mirroring
  `GET /api/symbols/{ticker}/earnings/` and `…/earnings/latest/`. Typed via
  `TickerEarningsHistory` (reads newest first, capped at 20, plus
  `next_report_date`), `EarningsRead`, `EarningsReport`, and
  `LatestEarningsPointer`; an empty `reports` array is a normal answer, not an
  error. `Symbol.next_report_date` — the company-confirmed next earnings date
  (`string | null` in the `YYYY-MM-DD` form, never an estimate; detail
  responses only).

## [0.4.2] - 2026-08-04

### Fixed
- `news.iterate({ sort: "ingested" })` and `news.iterateInsider(...)` could run
  without bound. The paginator stopped when `next_cursor` repeated, on the
  assumption that a caught-up delta poll returns the same cursor it was given.
  It does not: a caught-up poll parks the position at the **global** feed head,
  which advances whenever any row is ingested — not just one matching the
  caller's filter. A filtered drain (`symbol: "RARE"`) therefore kept fetching
  empty pages for as long as rows kept landing, burning rate-limit budget. Both
  now stop on the first empty page, which is the mode's real "caught up"
  signal. Published mode is unchanged: an empty page there can still have more
  behind it, so stopping on it would truncate the feed.

### Added
- `sort` on `news.insider()` / `news.iterateInsider()`. The insider feed has
  supported delta polling all along; the SDK simply could not ask for it.
- `PaginateOptions.stopOnEmptyPage` for callers driving `paginate()` directly.

### Changed
- `pageSize` documentation was wrong in the types and the README: it said "10
  (default) or 50 (Pro keys only)". The API accepts any size in 1–20 on any key
  and 21–50 on Pro. The wrong text hid the setting that keeps a poller current.
- README: a delta-polling section on falling behind — why a slow poller sees
  hours-old timestamps, and which dials fix it.

## [0.4.1] - 2026-07-28

### Added
- `BadRequestError.allowedParams` — the endpoint's full query-parameter
  vocabulary, which the API now returns on a 400 caused by an unknown
  parameter. Left `undefined` for 400s from anywhere else, so it never guesses.

### Fixed
- `BadRequestError.fields` was `undefined` for the most common validation
  error. The API sends `extra.fields` as an **array** of validator entries when
  a query parameter is unknown or ill-typed, and as a **record** when a field is
  rejected inside a view (a malformed `cursor`); only the record was
  understood. Both shapes now normalise to `Record<string, string[]>`.
- `BadRequestError` docs no longer suggest a cursor can expire — the tokens
  carry no expiry. An unreadable cursor was constructed or truncated rather
  than taken from a previous response's `next_cursor`.

## [0.4.0] - 2026-07-25

### Added
- `sort` on `news.list` / `news.iterate` (`NewsSort = "published" | "ingested"`).
  `"ingested"` is delta polling: the feed ordered by arrival rather than publish
  time, so a poller cannot miss an article that reached the feed late (most do -
  general news lands a median of ~33 minutes after publication). In that mode
  `next_cursor` is always set and an empty `results` means "caught up": store the
  cursor and call again later. `article.original.created_at` carries the moment
  AlphaAI received the article.

### Fixed
- `iterate()` now stops when `next_cursor` stops advancing, not only when it is
  `null`. Delta mode never returns a null cursor, so without this a
  `sort: "ingested"` iteration would have spun against the API until the rate
  limit stopped it.
- `VERSION` was still `0.1.0`, so every request sent
  `User-Agent: alphai-sdk-js/0.1.0` regardless of the installed release. Now
  bumped with the package and pinned to `package.json` by a test.

### Notes
- Cursors are mode-specific. Send the same `sort` on every call of a run -
  replaying a cursor into the other mode returns `400` (`BadRequestError`), as
  does a corrupted cursor, rather than silently restarting at the head.
- On Free and Basic the news-archive horizon applies to where a poll resumes, so
  a cursor left unused for longer than your window returns `403`
  (`extra.reason === "archive_horizon"`). Pro has no window.

## [0.3.0] - 2026-07-11

### Added

- Structured `insider` block on insider-feed items (`news.insider` /
  `news.iterateInsider`): `InsiderEvent` with `side` (`buy`/`sell`/`other`),
  raw `transaction_code`, group-summed `shares` and `total_value_usd`
  (decimal strings), value-weighted `avg_price_usd`, `is_10b5_1`, the
  reporting owner and `transaction_date`. Absent outside the insider feed -
  no more deriving the trade side from the headline.
- `minRelevance` (1-10) on `news.insider` / `news.iterateInsider`, same
  semantics as the main feed's option. Insider rows score deterministically
  from the event's summed dollar value, so this acts as an "only large
  trades" filter. Sends `min_relevance`.

## [0.2.0] - 2026-07-09

### Added

- `pageSize` option on `news.list`, `news.iterate`, `news.insider`, and
  `news.iterateInsider` (sends `page_size`). The API accepts 10 (the default)
  or 50; 50 requires a Pro key. Previously the SDK had no way to request the
  larger page, so Pro callers paid 5x the requests for deep pagination.

## [0.1.2] - 2026-06-17

### Added

- `Symbol` now includes the multi-market fields `country`, `currency`,
  `supports_insider`, and `tv_symbol`, mirroring the API's crypto + foreign
  equity support. `country` (ISO alpha-2) and `currency` are populated for
  foreign/crypto listings (empty for US); `supports_insider` is `true` only for
  US SEC names with Form 4 data. Crypto tickers use a `-USD` quote suffix
  (e.g. `BTC-USD`); foreign listings use the Yahoo-suffix form (e.g. `VOD.L`).

### Documentation

- Corrected the documented `minRelevance` server default to 4 (was 6).

## [0.1.1] - 2026-06-14

### Changed

- Package `homepage` now points to <https://alphai.io/developers> (was the GitHub
  README), so the npm page links to the product documentation.

### Documentation

- README links the standalone [alphai-sdk-ts-examples](https://github.com/makeev/alphai-sdk-ts-examples)
  repo.

No runtime code changed in this release.

## [0.1.0] - 2026-06-14

### Added

- Initial release of `alphai-sdk`, a typed TypeScript client for the AlphaAI REST API.
- `AlphaAI` client with `news` and `symbols` resource namespaces wrapping all 9
  public REST endpoints 1:1.
- `news.list`, `news.iterate`, `news.trending`, `news.insider`,
  `news.iterateInsider`, `news.get`, `news.related`.
- `symbols.list`, `symbols.get`, `symbols.sentimentSummary`, `symbols.insiderSummary`.
- Async-iterator pagination (`for await … of`) with `maxItems` / `maxPages` caps.
- Automatic retries with exponential backoff and full jitter on `429` and `5xx`
  responses and network errors, honoring the `Retry-After` header.
- Rate-limit header capture exposed via `client.lastRateLimit`.
- Typed error hierarchy (`AuthenticationError`, `RateLimitError`,
  `BadRequestError`, …) mapped from HTTP status codes.
- Monetary fields preserved as decimal `string`s; timestamps as ISO 8601 `string`s.
- Zero runtime dependencies (native `fetch`); dual ESM + CJS build with `.d.ts`.

[Unreleased]: https://github.com/makeev/alphai-ts-sdk/compare/v0.14.0...HEAD
[0.14.0]: https://github.com/makeev/alphai-ts-sdk/compare/v0.13.0...v0.14.0
[0.1.0]: https://github.com/makeev/alphai-ts-sdk/releases/tag/v0.1.0
