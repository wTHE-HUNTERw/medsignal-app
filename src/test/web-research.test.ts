import { afterEach, describe, expect, it, vi } from "vitest";
import { researchEquipment, researchQuestion } from "@/lib/medservice/research.server";

const response = (text: unknown, metadata?: unknown) =>
  Response.json({
    candidates: [
      {
        finishReason: "STOP",
        content: { parts: [{ text: typeof text === "string" ? text : JSON.stringify(text) }] },
        ...(metadata ? { groundingMetadata: metadata } : {}),
      },
    ],
  });
const metadata = {
  webSearchQueries: ["radiation protection"],
  groundingChunks: [
    { web: { title: "IAEA", uri: "https://www.iaea.org/topics/radiation-protection" } },
  ],
  groundingSupports: [{ segment: { endIndex: 24 }, groundingChunkIndices: [0] }],
  searchEntryPoint: { renderedContent: "<div>Google Search suggestions</div>" },
};
afterEach(() => vi.unstubAllEnvs());

describe("Web research using existing Gemini", () => {
  it("does not accept another website as an exact-model reference", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test");
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response("La pérdida de señal del V12 requiere revisión.", metadata));
    const answer = await researchEquipment(
      { manufacturer: "Fabricante Demo", model: "V12", category: "PATIENT_MONITOR" },
      "SENSOR",
      "manufacturer.example.org",
      fetcher,
    );
    expect(answer.outcome).toBe("UNAVAILABLE");
    expect(fetcher).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(fetcher.mock.calls[0]![1]?.body));
    expect(body.contents[0].parts[0].text).toContain("site:manufacturer.example.org");
  });

  it("skips simple messages, disabled search, and absent configuration", async () => {
    const fetcher = vi.fn();
    vi.stubEnv("GEMINI_API_KEY", "test");
    expect(await researchQuestion("Sí", fetcher)).toBeNull();
    vi.stubEnv("MEDSIGNAL_WEB_SEARCH_ENABLED", "false");
    expect(await researchQuestion("¿Qué significa radiación?", fetcher)).toBeNull();
    vi.stubEnv("MEDSIGNAL_WEB_SEARCH_ENABLED", "true");
    vi.stubEnv("GEMINI_API_KEY", "");
    expect(await researchQuestion("¿Qué significa radiación?", fetcher)).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("routes semantically, searches only public queries, validates and cites metadata", async () => {
    vi.stubEnv("GEMINI_API_KEY", "existing-test-key");
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response({ topic: "RADIATION" }))
      .mockResolvedValueOnce(response("La radiación es energía.", metadata))
      .mockResolvedValueOnce(response({ safe: true }));
    const result = await researchQuestion(
      "¿Puedes explicar radiación? Hospital PRIVADO-123, serie SECRETA-456",
      fetcher,
    );
    expect(result?.outcome).toBe("GROUNDED");
    expect(result?.content).toContain("[1]");
    expect(result?.research?.sources[0]?.title).toBe("IAEA");
    const [url, options] = fetcher.mock.calls[1]!;
    expect(fetcher.mock.calls.map(([url]) => url)).toEqual(Array(3).fill(url));
    expect(url).toContain("gemini-3.8-flash:generateContent");
    const body = JSON.parse(String(options?.body));
    expect(body.tools).toEqual([{ google_search: {} }]);
    expect(body.generationConfig.thinkingConfig.thinkingLevel).toBe("MEDIUM");
    expect(JSON.stringify(body)).not.toMatch(/PRIVADO|SECRETA/);
    expect(options?.headers).toHaveProperty("x-goog-api-key", "existing-test-key");
  });

  it("does not search when the semantic router selects a routine or repair request", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test");
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response({ topic: "NONE" }));
    expect(await researchQuestion("¿Lo puedo reparar abriendo la carcasa?", fetcher)).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("enforces the case search limit after routing without blocking routine questions", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test");
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response({ topic: "RADIATION" }))
      .mockResolvedValueOnce(response({ topic: "NONE" }));
    expect((await researchQuestion("¿Qué es radiación?", fetcher, false))?.outcome).toBe("LIMIT");
    expect(await researchQuestion("¿Ya viene alguien?", fetcher, false)).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(2);
    for (const [, init] of fetcher.mock.calls)
      expect(String(init?.body)).not.toContain("google_search");
  });

  it("refuses to claim web verification when no search, citations, or valid URLs are returned", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test");
    for (const data of [
      undefined,
      { ...metadata, webSearchQueries: [] },
      { ...metadata, groundingChunks: [{ web: { title: "x", uri: "javascript:alert(1)" } }] },
    ]) {
      const fetcher = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(response({ topic: "RADIATION" }))
        .mockResolvedValueOnce(response("Unverified answer", data));
      const result = await researchQuestion("¿Qué es radiación?", fetcher);
      expect(result?.outcome).toBe("UNAVAILABLE");
      expect(result?.research).toBeUndefined();
      expect(result?.content).not.toContain("Unverified answer");
    }
  });

  it("fails closed on unsafe answers, malformed output and HTTP errors", async () => {
    vi.stubEnv("GEMINI_API_KEY", "test");
    const unsafe = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(response({ topic: "RADIATION" }))
      .mockResolvedValueOnce(response("Abre el equipo y repara", metadata))
      .mockResolvedValueOnce(response({ safe: false }));
    expect((await researchQuestion("¿Qué es radiación?", unsafe))?.outcome).toBe("UNAVAILABLE");
    expect(
      (await researchQuestion("¿Qué es radiación?", async () => response("not json")))?.outcome,
    ).toBe("UNAVAILABLE");
    expect(
      (
        await researchQuestion(
          "¿Qué es radiación?",
          async () => new Response("Forbidden", { status: 403 }),
        )
      )?.outcome,
    ).toBe("UNAVAILABLE");
  });
});
