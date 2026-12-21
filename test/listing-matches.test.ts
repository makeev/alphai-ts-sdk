import { describe, expect, it } from "vitest";
import type { BriefEvent, ListingMatch, NewsBrief, RichNewsArticle } from "../src";
import brief from "./fixtures/brief.json";
import article from "./fixtures/rich-article.json";
import { jsonResponse, makeClient, mockFetch } from "./helpers";

const match: ListingMatch = {
  requested_ticker: "SAP.DE",
  matched_ticker: "SAP",
  exchange: "NYSE",
  instrument: "ADR",
};

describe("listing matches", () => {
  it("keeps the requested feed symbol separate from the article tags", async () => {
    const row: RichNewsArticle = {
      ...article,
      enrichment: { ...article.enrichment, tickers: ["NVDA", "SAP"] },
      listing_matches: [match],
    };
    const note = "SAP.DE includes company news tagged SAP on NYSE (ADR).";
    const fetch = mockFetch(() =>
      jsonResponse({ results: [row], next_cursor: null, symbol_note: note }),
    );
    const page = await makeClient(fetch).news.list({ symbol: "SAP.DE" });
    expect(new URL(fetch.calls[0].url).searchParams.get("symbol")).toBe("SAP.DE");
    expect(page.symbol_note).toBe(note);
    expect(page.results[0].listing_matches).toEqual([match]);
    expect(page.results[0].enrichment.tickers).toEqual(["NVDA", "SAP"]);
  });

  it("keeps both reasons on one brief event when both listings were requested", async () => {
    const event: BriefEvent = {
      ...brief.events[0],
      matched_tickers: ["SAP"],
      signals: [{ ticker: "SAP", sentiment: "positive" }],
      listing_matches: [match, { ...match, requested_ticker: "SAP" }],
    };
    const body: NewsBrief = {
      ...brief,
      tickers: ["SAP.DE", "SAP"],
      unknown_tickers: [],
      events: [event],
      filings: [],
      upcoming_earnings: [],
    };
    const fetch = mockFetch(() => jsonResponse(body));
    const result = await makeClient(fetch).news.brief({ tickers: body.tickers });
    expect(new URL(fetch.calls[0].url).searchParams.get("tickers")).toBe("SAP.DE,SAP");
    expect(result.events).toEqual([event]);
    expect(result.events[0].listing_matches?.map((m) => m.requested_ticker)).toEqual([
      "SAP.DE",
      "SAP",
    ]);
  });

  it("accepts articles, events and filings without the optional field", async () => {
    const row: RichNewsArticle = article;
    const body: NewsBrief = brief;
    const fetch = mockFetch((_url, _init, call) =>
      jsonResponse(call === 1 ? { results: [row], next_cursor: null } : body),
    );
    const client = makeClient(fetch);
    const page = await client.news.list({ symbol: "NVDA" });
    const result = await client.news.brief({ tickers: body.tickers });
    expect(page.results[0].listing_matches).toBeUndefined();
    expect(result.events[0].listing_matches).toBeUndefined();
    expect(result.filings[0].listing_matches).toBeUndefined();
  });
});
