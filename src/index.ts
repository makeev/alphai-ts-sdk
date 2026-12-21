/**
 * `alphai-sdk` — a typed TypeScript client for the AlphAI REST API.
 *
 * @packageDocumentation
 */

export { AlphaAI } from "./client";
export type { AlphaAILogger, AlphaAIOptions, FetchLike, ResolvedConfig } from "./config";
export { DEFAULT_BASE_URL } from "./config";

export {
  AlphaAIAPIError,
  AlphaAIConnectionError,
  AlphaAIError,
  type APIErrorArgs,
  AuthenticationError,
  BadRequestError,
  ConflictError,
  MissingAPIKeyError,
  NotFoundError,
  PermissionDeniedError,
  RateLimitError,
  ServerError,
} from "./errors";

export {
  CORPORATE_EVENT_TYPES,
  INSIDER_DECISIONS,
  INSIDER_DECISION_REASONS,
  NEWS_CATEGORIES,
  type Actionability,
  type Confidence,
  type CorporateEventType,
  type InsiderDecision,
  type InsiderDecisionReason,
  type NewsCategory,
  type Sentiment,
} from "./models/enums";

export type {
  AITradingInsights,
  AlternativePerspectives,
  CategoryFilter,
  CorporateEvent,
  CorporateEventFact,
  CorporateSecondaryEvent,
  Coverage,
  CoverageArchiveDays,
  CoverageChannel,
  CoverageSource,
  CoverageSourceName,
  DailySentimentBucket,
  EarningsRead,
  EarningsReport,
  EarningsSourceType,
  EarningsVerdict,
  EightKFiling,
  EnrichedArticle,
  Guidance,
  ImpactAnalysis,
  IndirectMarketEffects,
  DateBound,
  InsiderCsvExport,
  InsiderCsvOptions,
  InsiderEvent,
  InsiderIterateOptions,
  InsiderListOptions,
  KeyEntity,
  KeyMetric,
  LatestEarningsPointer,
  ListingMatch,
  NewsContextEnhancement,
  NewsIterateOptions,
  NewsListOptions,
  NewsPage,
  NewsSort,
  NewsSourceType,
  NewsTradingValue,
  OriginalArticle,
  Quote,
  RateLimit,
  RequestOptions,
  RichNewsArticle,
  Segment,
  Symbol,
  SymbolsListOptions,
  TickerAnalysis,
  TickerEarningsHistory,
  TickerInsiderSummary,
  TickerSentimentSummary,
  Topic,
  TopInsider,
  VsPriorGuidance,
} from "./models/types";

export { VERSION } from "./version";

export type {
  SearchMatch,
  NewsSearchQueryInfo,
  NewsSearchPage,
  NewsSearchOptions,
} from "./models/search";

export type {
  BriefSignal,
  BriefEvent,
  BriefEarningsDate,
  NewsBrief,
} from "./models/brief";

export type {
  RadarWindow,
  RadarScope,
  RadarTier,
  RadarMarket,
  RadarSort,
  RadarOrder,
  RadarSentimentFilter,
  RadarCollection,
  RadarSentiment,
  RadarCalculationParams,
  RadarAccess,
  RadarEvidence,
  RadarReading,
  RadarSummary,
  RadarFreshness,
  RadarWatchlistCoverage,
  RadarSnapshot,
} from "./models/radar";

export type { NewsBriefOptions } from "./models/brief";
export type { RadarSnapshotOptions, RadarIterateOptions } from "./models/radar";
export { RadarResource } from "./resources/radar";
export type {
  GetStoryOptions,
  StoriesIterOptions,
  StoriesPage,
  StoriesPageOptions,
  Story,
  StoryArticleRef,
  StoryCard,
  StoryKeyFact,
  StoryLookup,
  StoryLookupStatus,
  StoryMaterial,
  StoryMaterialsPage,
  StorySummaryState,
  StoryTickerImpact,
  StoryTickerTake,
  TopStories,
} from "./models/stories";
export { StoriesResource } from "./resources/stories";
export type {
  ClusterBuyer,
  ClusterBuyerReason,
  ClusterBuyerRole,
  ClusterFiling,
  ClusterPattern,
  ClusterPatternFilter,
  ClusterSort,
  InsiderCluster,
  InsiderClustersIterateOptions,
  InsiderClustersMeta,
  InsiderClustersOptions,
  InsiderClustersPage,
} from "./models/clusters";
