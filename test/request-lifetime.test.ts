import { getEventListeners } from "node:events";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  AlphaAIConnectionError,
  AlphaAIError,
  BadRequestError,
  ConflictError,
  RateLimitError,
  ServerError,
} from "../src";
import { jsonResponse, makeClient, mockFetch } from "./helpers";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// Headers arrive immediately. The body settles later, unless fetch's signal aborts it.
function delayedBody(signal: AbortSignal, kind: string, status = 200) {
  const body = new ReadableStream({
    start(controller) {
      const timer = setTimeout(() => {
        controller.enqueue(new TextEncoder().encode(kind === "csv" ? "symbol\n" : "[]"));
        controller.close();
      }, 1000);
      signal.addEventListener(
        "abort",
        () => {
          clearTimeout(timer);
          controller.error(signal.reason);
        },
        { once: true },
      );
    },
  });
  return new Response(body, {
    status,
    headers: {
      "content-type": kind === "csv" ? "text/csv" : "application/json",
      ...(status === 429
        ? {
            "retry-after": "13",
            "x-ratelimit-remaining": "0",
            "x-ratelimit-limit": "100",
            "x-ratelimit-reset": "1234",
          }
        : {}),
    },
  });
}

describe("request lifetime", () => {
  it.each([Number.NaN, Number.POSITIVE_INFINITY, -1, 0.5, Number.MAX_SAFE_INTEGER + 1, "3"])(
    "rejects an invalid retry budget %s before the first request",
    (maxRetries) => {
      const fetch = mockFetch(() => jsonResponse({}));
      expect(() => makeClient(fetch, { maxRetries: maxRetries as number })).toThrow(/maxRetries/);
      expect(fetch.calls).toHaveLength(0);
    },
  );

  it.each(["json", "csv"])("times out during the %s body", async (kind) => {
    vi.useFakeTimers();
    const fetch = mockFetch((_url, init) => delayedBody(init?.signal as AbortSignal, kind));
    const client = makeClient(fetch, { timeout: 10 });
    const result = (kind === "csv" ? client.news.insiderCsv() : client.news.trending()).catch(
      (e) => e,
    );
    await vi.advanceTimersByTimeAsync(1000);
    const error = await result;
    expect(error).toBeInstanceOf(AlphaAIConnectionError);
    expect(error.message).toMatch(/timed out/);
    expect(fetch.calls).toHaveLength(1);
  });

  it.each([
    [400, BadRequestError],
    [409, ConflictError],
    [429, RateLimitError],
    [503, ServerError],
  ] as const)("retains status %s when its error body times out", async (status, errorType) => {
    vi.useFakeTimers();
    const fetch = mockFetch((_url, init, n) =>
      n === 1 ? delayedBody(init?.signal as AbortSignal, "error", status) : jsonResponse([]),
    );
    const result = makeClient(fetch, {
      timeout: 10,
      maxRetries: status === 429 || status >= 500 ? 0 : 1,
    })
      .news.trending()
      .catch((e) => e);
    await vi.advanceTimersByTimeAsync(11);
    expect(fetch.calls).toHaveLength(1);
    const error = await result;
    expect(error).toBeInstanceOf(errorType);
    expect(error.status).toBe(status);
    expect(error.message).toMatch(/timed out/);
    if (status === 429) {
      expect(error).toMatchObject({ retryAfter: 13, limit: 100, remaining: 0, reset: 1234 });
    }
  });

  it("retries a disconnected body before returning any result", async () => {
    const fetch = mockFetch((_url, _init, n) =>
      n === 1
        ? new Response(
            new ReadableStream({
              start(c) {
                c.error(new TypeError("disconnected"));
              },
            }),
          )
        : jsonResponse([]),
    );
    await expect(makeClient(fetch, { maxRetries: 1 }).news.trending()).resolves.toEqual([]);
    expect(fetch.calls).toHaveLength(2);
  });

  it("does not retry JSON parsing failures", async () => {
    const fetch = mockFetch(() => new Response("invalid"));
    const request = makeClient(fetch, { maxRetries: 1 }).news.trending();
    await expect(request).rejects.toBeInstanceOf(AlphaAIError);
    await expect(request).rejects.not.toBeInstanceOf(AlphaAIConnectionError);
    expect(fetch.calls).toHaveLength(1);
  });

  it.each([200, 409])("wraps an abort after %s headers and never retries it", async (status) => {
    vi.useFakeTimers();
    const user = new AbortController();
    const fetch = mockFetch((_url, init) =>
      delayedBody(init?.signal as AbortSignal, "json", status),
    );
    const result = makeClient(fetch, { maxRetries: 1 })
      .news.trending({ signal: user.signal })
      .catch((e) => e);
    await vi.advanceTimersByTimeAsync(1);
    user.abort();
    await vi.advanceTimersByTimeAsync(1000);
    const error = await result;
    expect(error).toBeInstanceOf(AlphaAIConnectionError);
    expect(error.cause).toBe(user.signal.reason);
    expect(fetch.calls).toHaveLength(1);
  });

  it("releases the caller's listener on every page, including retries", async () => {
    const user = new AbortController();
    const fetch = mockFetch((_url, _init, n) =>
      n === 1
        ? jsonResponse({}, { status: 503 })
        : jsonResponse({ results: [], next_cursor: n < 8 ? String(n) : null }),
    );
    const client = makeClient(fetch, { maxRetries: 1 });
    for await (const _ of client.news.iterate({ signal: user.signal })) {
      throw new Error("empty pages");
    }
    expect(fetch.calls).toHaveLength(8);
    expect(getEventListeners(user.signal, "abort")).toHaveLength(0);
  });

  it.each(["rate limit", "network error"])("interrupts a retry wait on %s", async (kind) => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const user = new AbortController();
    const fetch = mockFetch(() => {
      if (kind === "network error") throw new TypeError("reset");
      return jsonResponse({}, { status: 429, headers: { "retry-after": "1" } });
    });
    const result = makeClient(fetch, { maxRetries: 1, backoffFactor: 2 })
      .news.trending({ signal: user.signal })
      .catch((e) => e);
    await vi.advanceTimersByTimeAsync(5);
    user.abort();
    await vi.advanceTimersByTimeAsync(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(await result).toBeInstanceOf(AlphaAIConnectionError);
    expect(fetch.calls).toHaveLength(1);
  });
});
