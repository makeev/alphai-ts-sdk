import { describe, expect, it } from "vitest";
import { type AlphaAI, AlphaAIError, BadRequestError, ConflictError } from "../src";
import clusters from "./fixtures/insider-clusters.json";
import article from "./fixtures/rich-article.json";
import stories from "./fixtures/stories-page.json";
import materials from "./fixtures/story-materials.json";
import { jsonResponse, makeClient, mockFetch } from "./helpers";

async function collect(stream: AsyncIterable<unknown>) {
  const rows = [];
  for await (const row of stream) rows.push(row);
  return rows;
}

type Caps = { maxPages?: number; maxItems?: number };
const methods = [
  {
    name: "news",
    page: { results: [article] },
    walk: (c: AlphaAI, caps?: Caps) => c.news.iterate(caps),
  },
  {
    name: "insider",
    page: { results: [article] },
    walk: (c: AlphaAI, caps?: Caps) => c.news.iterateInsider(caps),
  },
  {
    name: "clusters",
    page: clusters,
    walk: (c: AlphaAI, caps?: Caps) => c.news.iterateInsiderClusters(caps),
  },
  { name: "stories", page: stories, walk: (c: AlphaAI, caps?: Caps) => c.stories.iter(caps) },
  {
    name: "materials",
    page: materials,
    walk: (c: AlphaAI, caps?: Caps) => c.stories.iterMaterials(materials.story_id, caps),
  },
];

describe.each(methods)("$name pagination", ({ page, walk }) => {
  function sequence(tokens: (string | null)[]) {
    // The fallback ends a broken implementation rather than hanging the test.
    return mockFetch((_url, _init, n) =>
      jsonResponse({ ...page, next_cursor: tokens[n - 1] ?? null }),
    );
  }
  it.each([
    ["A", "B", "A"],
    ["X", "A", "B", "C", "A"],
  ])("reports a cycle starting at %s before refetching", async (...cycle) => {
    const fetch = sequence(cycle);
    await expect(collect(walk(makeClient(fetch)))).rejects.toThrow(/cursor/i);
    expect(fetch.calls.map((call) => new URL(call.url).searchParams.get("cursor"))).toEqual([
      null,
      ...cycle.slice(0, -1),
    ]);
  });
  it.each([{ maxPages: 0 }, { maxItems: 0 }])("avoids all requests with %j", async (caps) => {
    const fetch = sequence([null]);
    expect(await collect(walk(makeClient(fetch), caps))).toEqual([]);
    expect(fetch.calls).toHaveLength(0);
  });
  it("keeps the last page when the server repeats its current cursor", async () => {
    const fetch = sequence(["A", "A"]);
    expect(await collect(walk(makeClient(fetch)))).toHaveLength(2 * page.results.length);
    expect(fetch.calls).toHaveLength(2);
  });
  it("stops at a page limit even if the last cursor would cycle", async () => {
    const fetch = sequence(["A", "B", "A"]);
    expect(await collect(walk(makeClient(fetch), { maxPages: 3 }))).toHaveLength(
      3 * page.results.length,
    );
    expect(fetch.calls).toHaveLength(3);
  });
  it("treats a blank next cursor as terminal in published mode", async () => {
    const fetch = sequence([""]);
    expect(await collect(walk(makeClient(fetch)))).toEqual(page.results);
    expect(fetch.calls).toHaveLength(1);
  });
  it.each(["next_cursor", "results"])("rejects a page missing %s", async (key) => {
    const body: Record<string, unknown> = { ...page, next_cursor: null };
    delete body[key];
    await expect(
      collect(walk(makeClient(mockFetch(() => jsonResponse(body))))),
    ).rejects.toBeInstanceOf(AlphaAIError);
  });
  it("rejects rows without an identity before yielding any part of the page", async () => {
    const body = { ...page, results: [page.results[0], {}], next_cursor: null };
    const stream = walk(makeClient(mockFetch(() => jsonResponse(body))));
    await expect(stream.next()).rejects.toBeInstanceOf(AlphaAIError);
  });
});

it("requires cluster metadata", async () => {
  const client = makeClient(mockFetch(() => jsonResponse({ results: [], next_cursor: null })));
  await expect(client.news.insiderClusters()).rejects.toBeInstanceOf(AlphaAIError);
});

it("requires the story ID on materials pages", async () => {
  const client = makeClient(mockFetch(() => jsonResponse({ results: [], next_cursor: null })));
  await expect(client.stories.materials(materials.story_id)).rejects.toBeInstanceOf(AlphaAIError);
});

it("includes the resume cursor in cycle detection", async () => {
  const fetch = mockFetch((_u, _i, n) =>
    jsonResponse({ results: [article], next_cursor: ["B", "A", null][n - 1] }),
  );
  await expect(collect(makeClient(fetch).news.iterate({ cursor: "A" }))).rejects.toThrow(/cursor/i);
  expect(fetch.calls).toHaveLength(2);
});

it("detects cycles even when empty published pages never reach maxItems", async () => {
  const fetch = mockFetch((_u, _i, n) =>
    jsonResponse({ results: [], next_cursor: ["A", "B", "A", null][n - 1] }),
  );
  await expect(collect(makeClient(fetch).news.iterate({ maxItems: 1 }))).rejects.toThrow(/cursor/i);
  expect(fetch.calls).toHaveLength(3);
});

it.each([{ maxPages: Number.NaN }, { maxItems: -1 }, { maxPages: 1.2 }])(
  "rejects invalid limits before requesting data %j",
  async (caps) => {
    const fetch = mockFetch(() => jsonResponse({ results: [], next_cursor: null }));
    await expect(collect(makeClient(fetch).news.iterate(caps))).rejects.toBeInstanceOf(RangeError);
    expect(fetch.calls).toHaveLength(0);
  },
);

it.each([
  { message: "error" },
  { results: [{}], next_cursor: null },
  { results: [{ original: "bad", enrichment: [] }], next_cursor: null },
  { results: [{ original: {}, enrichment: {} }], next_cursor: null },
  { results: null, next_cursor: null },
  { results: [], next_cursor: 123 },
])("rejects malformed feed pages %j", async (body) => {
  const client = makeClient(mockFetch(() => jsonResponse(body)));
  await expect(client.news.list()).rejects.toBeInstanceOf(AlphaAIError);
  await expect(client.news.insider()).rejects.toBeInstanceOf(AlphaAIError);
});

it.each([null, ""])(
  "requires an ingested position even on an empty page (%j)",
  async (next_cursor) => {
    const client = makeClient(mockFetch(() => jsonResponse({ results: [], next_cursor })));
    await expect(client.news.list({ sort: "ingested" })).rejects.toBeInstanceOf(AlphaAIError);
    await expect(client.news.insider({ sort: "ingested" })).rejects.toBeInstanceOf(AlphaAIError);
  },
);

it.each(["list", "insider"] as const)(
  "validates %s against the sort actually sent",
  async (method) => {
    const client = makeClient(mockFetch(() => jsonResponse({ results: [], next_cursor: null })));
    const options: { sort: "ingested" | "published" } = { sort: "ingested" };
    const request = client.news[method](options);
    options.sort = "published";
    await expect(request).rejects.toBeInstanceOf(AlphaAIError);
  },
);

it.each(["iterate", "iterateInsider"] as const)(
  "stops %s at the first empty delta page",
  async (method) => {
    const fetch = mockFetch((_u, _i, n) =>
      jsonResponse({ results: n === 2 ? [] : [article], next_cursor: ["A", "B", "C"][n - 1] }),
    );
    const rows = await collect(makeClient(fetch).news[method]({ sort: "ingested" }));
    expect(rows).toEqual([article]);
    expect(fetch.calls).toHaveLength(2);
  },
);

it("preserves the continuation for incomplete delta scans", async () => {
  const extra = { reason: "delta_scan_incomplete", next_cursor: "C" };
  const fetch = mockFetch(() => jsonResponse({ extra }, { status: 409 }));
  const request = collect(makeClient(fetch).news.iterate({ sort: "ingested", cursor: "A" }));
  await expect(request).rejects.toBeInstanceOf(ConflictError);
  await expect(request).rejects.toMatchObject({ extra });
  expect(fetch.calls).toHaveLength(1);
});

it.each([
  { fields: { cursor: "Cursor is opaque" }, expected: { cursor: ["Cursor is opaque"] } },
  { fields: ["Invalid cursor", "Keep sort"], expected: { _: ["Invalid cursor", "Keep sort"] } },
  {
    fields: [{ loc: [], msg: "a" }, "b", { loc: ["q"], msg: "c" }],
    expected: { _: ["a", "b"], q: ["c"] },
  },
])("keeps whole validation messages for $fields", async ({ fields, expected }) => {
  const client = makeClient(mockFetch(() => jsonResponse({ extra: { fields } }, { status: 400 })));
  const request = client.news.list();
  await expect(request).rejects.toBeInstanceOf(BadRequestError);
  await expect(request).rejects.toMatchObject({ fields: expected, extra: { fields } });
});
