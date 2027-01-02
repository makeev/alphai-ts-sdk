import type { ResolvedConfig } from "./config";
import { AlphaAIConnectionError, AlphaAIError, createAPIError, isRecord } from "./errors";
import type { RateLimit } from "./models/types";

/** A query parameter value. Arrays are serialized as repeated params. */
export type QueryValue = string | number | boolean | Array<string | number> | null | undefined;
export type QueryParams = Record<string, QueryValue>;

export interface RequestConfig {
  query?: QueryParams;
  signal?: AbortSignal;
  /** Overrides the JSON `Accept` header (the CSV export asks for `text/csv`). */
  accept?: string;
}

/**
 * Thin `fetch` wrapper: builds URLs and headers, captures rate-limit headers,
 * retries idempotent GETs on 429/5xx/network errors with exponential backoff,
 * logs every wait before a retry, and maps non-2xx responses to typed errors.
 */
export class HttpClient {
  /** Rate-limit snapshot from the most recent response carrying the headers. */
  lastRateLimit: RateLimit | null = null;

  private readonly cfg: ResolvedConfig;

  constructor(cfg: ResolvedConfig) {
    this.cfg = cfg;
  }

  /** GET `path` and resolve to the parsed JSON body (`null` on a 204). */
  request<T>(path: string, config: RequestConfig = {}): Promise<T> {
    return this.send(path, config, async (response) => {
      // Documented "nothing here yet" (e.g. /earnings/latest/ before a read exists).
      if (response.status === 204) return null as T;
      return (await parseBody(response)) as T;
    });
  }

  /** Keep each attempt alive until the JSON or CSV body has been consumed. */
  async send<T>(
    path: string,
    config: RequestConfig,
    read: (response: Response) => Promise<T>,
  ): Promise<T> {
    const url = buildURL(this.cfg.baseURL, path, config.query);
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.cfg.apiKey}`,
      Accept: config.accept ?? "application/json",
      "User-Agent": this.cfg.userAgent,
    };
    const { fetch: fetchImpl, maxRetries, timeout, backoffFactor, maxRetryAfter } = this.cfg;
    const userSignal = config.signal;

    let attempt = 0;
    while (true) {
      if (userSignal?.aborted) {
        throw new AlphaAIConnectionError("Request aborted", { cause: userSignal.reason });
      }

      const canRetry = attempt < maxRetries;
      const controller = new AbortController();
      const abort = () => controller.abort(userSignal?.reason);
      userSignal?.addEventListener("abort", abort, { once: true });
      const timer = setTimeout(() => controller.abort(), timeout);
      let delay: number;
      try {
        const response = await fetchImpl(url, {
          method: "GET",
          headers,
          signal: controller.signal,
        });
        const rateLimit = parseRateLimit(response.headers);
        if (rateLimit) this.lastRateLimit = rateLimit;

        // Await here so finally cannot clear the deadline at the headers.
        if (response.ok) return await read(response);
        const retryable = response.status === 429 || response.status >= 500;
        if (!retryable || !canRetry) {
          throw await buildError(response, rateLimit, controller.signal);
        }

        // Honor Retry-After on any retryable status (a 503 from a cold cache
        // sends one too), capped by maxRetryAfter; otherwise jittered backoff.
        const retryAfter = parseRetryAfter(response.headers);
        delay =
          retryAfter !== null
            ? Math.min(retryAfter, maxRetryAfter) * 1000
            : backoffDelay(attempt, backoffFactor);
        const notes: string[] = [];
        const rawRetryAfter = response.headers.get("retry-after");
        if (rawRetryAfter !== null) {
          notes.push(`Retry-After: ${rawRetryAfter}${/^\d+$/.test(rawRetryAfter) ? "s" : ""}`);
        }
        if (response.status === 429 && rateLimit?.remaining != null) {
          notes.push(
            rateLimit.limit != null
              ? `daily budget ${rateLimit.remaining}/${rateLimit.limit} left`
              : `daily budget ${rateLimit.remaining} left`,
          );
        }
        const cause =
          response.status === 429
            ? "HTTP 429 (rate limited)"
            : `HTTP ${response.status} (server error)`;
        this.logRetryWait(path, delay, attempt + 1, cause, notes);
        drain(response);
      } catch (err) {
        if (userSignal?.aborted) {
          throw new AlphaAIConnectionError("Request aborted", { cause: userSignal.reason });
        }
        // Typed HTTP and parse errors are final. Only transport failures can retry.
        if (err instanceof AlphaAIError) throw err;
        const reason = controller.signal.aborted
          ? `Request timed out after ${timeout}ms`
          : "Network request failed";
        if (!canRetry) throw new AlphaAIConnectionError(reason, { cause: err });
        delay = backoffDelay(attempt, backoffFactor);
        this.logRetryWait(path, delay, attempt + 1, `connection error (${reason})`, []);
      } finally {
        clearTimeout(timer);
        userSignal?.removeEventListener("abort", abort);
      }
      await sleep(delay, userSignal);
      attempt++;
    }
  }

  /**
   * Report the wait before a retry, so a client sleeping on a 429 never looks
   * hung. `X-RateLimit-*` report the per-day layer only: a 429 with daily
   * budget left is the per-minute burst cap, which no header exposes.
   */
  private logRetryWait(
    path: string,
    delayMs: number,
    retry: number,
    cause: string,
    notes: string[],
  ): void {
    const logger = this.cfg.logger;
    if (!logger) return;
    const suffix = notes.length > 0 ? ` (${notes.join("; ")})` : "";
    try {
      logger.warn(
        `alphai: ${cause} on GET ${path}; waiting ${(delayMs / 1000).toFixed(1)}s before retry ${retry} of ${this.cfg.maxRetries}${suffix}`,
      );
    } catch {
      // A failing logger must never fail the request it reports on.
    }
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function buildURL(baseURL: string, path: string, query?: QueryParams): string {
  const base = baseURL.endsWith("/") ? baseURL : `${baseURL}/`;
  const rel = path.startsWith("/") ? path.slice(1) : path;
  const url = new URL(rel, base);

  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null) continue;
      if (Array.isArray(value)) {
        for (const item of value) {
          if (item === undefined || item === null) continue;
          url.searchParams.append(key, String(item));
        }
      } else {
        url.searchParams.append(key, String(value));
      }
    }
  }

  return url.toString();
}

function toInt(value: string | null): number | null {
  if (value === null) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function parseRateLimit(headers: Headers): RateLimit | null {
  const limit = toInt(headers.get("x-ratelimit-limit"));
  const remaining = toInt(headers.get("x-ratelimit-remaining"));
  const reset = toInt(headers.get("x-ratelimit-reset"));
  if (limit === null && remaining === null && reset === null) return null;
  return { limit, remaining, reset };
}

function parseRetryAfter(headers: Headers): number | null {
  const raw = headers.get("retry-after");
  if (raw === null) return null;
  const seconds = Number(raw);
  if (Number.isFinite(seconds)) return Math.max(0, seconds);
  const date = Date.parse(raw);
  if (!Number.isNaN(date)) return Math.max(0, (date - Date.now()) / 1000);
  return null;
}

async function parseBody(response: Response): Promise<unknown> {
  const text = await response.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch (err) {
    throw new AlphaAIError("Failed to parse response body as JSON", { cause: err });
  }
}

function pickMessage(parsed: unknown, text: string, response: Response): string {
  if (isRecord(parsed)) {
    if (typeof parsed.message === "string" && parsed.message) return parsed.message;
    if (typeof parsed.detail === "string" && parsed.detail) return parsed.detail;
  }
  if (text) return text;
  if (response.statusText) return response.statusText;
  return `HTTP ${response.status}`;
}

async function buildError(response: Response, rateLimit: RateLimit | null, signal: AbortSignal) {
  let text = "";
  let timedOut = false;
  try {
    text = await response.text();
  } catch {
    // Keep the status and headers even when the diagnostic body cannot be read.
    // The caller handles explicit cancellation before surfacing this HTTP error.
    timedOut = signal.aborted;
  }
  let parsed: unknown;
  try {
    parsed = text ? JSON.parse(text) : undefined;
  } catch {
    parsed = undefined;
  }

  return createAPIError({
    status: response.status,
    message: timedOut
      ? `HTTP ${response.status}: reading the error body timed out`
      : pickMessage(parsed, text, response),
    body: parsed ?? (text || undefined),
    extra: isRecord(parsed) ? parsed.extra : undefined,
    retryAfter: parseRetryAfter(response.headers),
    limit: rateLimit?.limit ?? null,
    remaining: rateLimit?.remaining ?? null,
    reset: rateLimit?.reset ?? null,
  });
}

/** Discard an unread response body so the socket can be reused before a retry. */
function drain(response: Response): void {
  const body = response.body;
  if (body) {
    void body.cancel().catch(() => {});
  }
}

/** Exponential backoff with full jitter, in milliseconds. */
function backoffDelay(attempt: number, backoffFactor: number): number {
  const base = backoffFactor * 2 ** attempt; // seconds
  return Math.random() * base * 1000;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", abort);
      resolve();
    }, ms);
    function abort() {
      clearTimeout(timer);
      reject(new AlphaAIConnectionError("Request aborted", { cause: signal?.reason }));
    }
    if (signal?.aborted) abort();
    else signal?.addEventListener("abort", abort, { once: true });
  });
}
