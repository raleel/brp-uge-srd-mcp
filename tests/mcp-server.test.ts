import { createMcpHandler } from "agents/mcp/server";
import { describe, expect, it } from "vitest";
import { createBrpUgeMcpServer } from "../src/mcp/server";

const MCP_HEADERS = {
  host: "localhost",
  "content-type": "application/json",
  accept: "application/json, text/event-stream"
};

async function rpcCall(
  handler: ReturnType<typeof createMcpHandler>,
  method: string,
  params?: Record<string, unknown>,
  id = 1
): Promise<Record<string, unknown>> {
  const req = new Request("http://localhost/mcp", {
    method: "POST",
    headers: MCP_HEADERS,
    body: JSON.stringify({
      jsonrpc: "2.0",
      id,
      method,
      params
    })
  });
  const res = await handler(req, {} as Env, {} as ExecutionContext);
  expect(res.status).toBe(200);
  const contentType = res.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    return (await res.json()) as Record<string, unknown>;
  }
  const text = await res.text();
  const dataLine = text.split(/\r?\n/).find((line) => line.startsWith("data: "));
  if (!dataLine) {
    throw new Error(`No SSE data line in response: ${text}`);
  }
  return JSON.parse(dataLine.slice(6)) as Record<string, unknown>;
}

describe("BRP UGE MCP Server", () => {
  const handler = createMcpHandler(() => createBrpUgeMcpServer(), {
    allowedHostnames: ["localhost"],
    allowedOriginHostnames: "*"
  });

  it("tools/list returns the four read-only SRD tools", async () => {
    const res = await rpcCall(handler, "tools/list");
    const tools = (res.result as { tools: Array<{ name: string }> }).tools.map((t) => t.name);
    expect(tools).toEqual(["list_chapters", "list_sections", "search_rules", "get_section"]);
  });

  it("tools/call executes all four tools and returns isError on unknown IDs", async () => {
    const chaptersRes = await rpcCall(handler, "tools/call", {
      name: "list_chapters",
      arguments: {}
    });
    const chaptersText = (chaptersRes.result as { content: Array<{ text: string }> }).content[0].text;
    expect(chaptersText).toContain("powers");
    expect(chaptersText).toContain("combat");
    expect(chaptersText).toContain("creatures");

    const sectionsRes = await rpcCall(handler, "tools/call", {
      name: "list_sections",
      arguments: { chapter: "combat" }
    });
    expect((sectionsRes.result as { isError?: boolean }).isError).not.toBe(true);

    const badChapterRes = await rpcCall(handler, "tools/call", {
      name: "list_sections",
      arguments: { chapter: "does-not-exist" }
    });
    expect((badChapterRes.result as { isError?: boolean }).isError).toBe(true);

    const searchRes = await rpcCall(handler, "tools/call", {
      name: "search_rules",
      arguments: { query: "resistance table", limit: 3 }
    });
    const searchText = (searchRes.result as { content: Array<{ text: string }> }).content[0].text;
    expect(searchText.toLowerCase()).toContain("resistance");

    const getRes = await rpcCall(handler, "tools/call", {
      name: "get_section",
      arguments: { sectionId: "powers", includeSubsections: false }
    });
    const getText = (getRes.result as { content: Array<{ text: string }> }).content[0].text;
    expect(getText).toContain("https://brpugesrd.xyz/");
    expect(getText).toContain("Jason Durall and Steve Perrin");

    const badSectionRes = await rpcCall(handler, "tools/call", {
      name: "get_section",
      arguments: { sectionId: "combat/does-not-exist" }
    });
    expect((badSectionRes.result as { isError?: boolean }).isError).toBe(true);
  });

  it("resources/list exposes toc, license, and all 12 chapters (14 static resources)", async () => {
    const res = await rpcCall(handler, "resources/list");
    const resources = (res.result as { resources: Array<{ uri: string }> }).resources;
    const uris = resources.map((r) => r.uri);
    expect(uris).toHaveLength(14);
    expect(uris).toContain("srd://brp-uge/toc");
    expect(uris).toContain("srd://brp-uge/license");
    expect(uris).toContain("srd://brp-uge/chapters/powers");
  });

  it("resources/read serves static and case-insensitive section template URIs and errors on missing", async () => {
    const toc = await rpcCall(handler, "resources/read", {
      uri: "srd://brp-uge/toc"
    });
    const tocText = (toc.result as { contents: Array<{ text: string }> }).contents[0].text;
    expect(tocText).toContain("BRP UGE SRD");

    const license = await rpcCall(handler, "resources/read", {
      uri: "srd://brp-uge/license"
    });
    const licenseText = (license.result as { contents: Array<{ text: string }> }).contents[0].text;
    expect(licenseText).toContain("ORC Notice");

    const chapter = await rpcCall(handler, "resources/read", {
      uri: "srd://brp-uge/chapters/combat"
    });
    const chapterText = (chapter.result as { contents: Array<{ text: string }> }).contents[0].text;
    expect(chapterText).toContain("Combat");

    const section = await rpcCall(handler, "resources/read", {
      uri: "srd://brp-uge/sections/COMBAT/PARRY"
    });
    const sectionText = (section.result as { contents: Array<{ text: string }> }).contents[0].text;
    expect(sectionText).toContain("Parry");

    const missing = await rpcCall(handler, "resources/read", {
      uri: "srd://brp-uge/sections/combat/nonexistent-rule"
    });
    expect(missing.error).toBeDefined();
  });

  it("prompts/list and prompts/get expose all three starter prompts", async () => {
    const listRes = await rpcCall(handler, "prompts/list");
    const names = (listRes.result as { prompts: Array<{ name: string }> }).prompts.map((p) => p.name);
    expect(names).toEqual(["explain_rule", "gm_ruling", "lookup_stat_block"]);

    const explain = await rpcCall(handler, "prompts/get", {
      name: "explain_rule",
      arguments: { topic: "Resistance Table" }
    });
    const explainMsg = (explain.result as { messages: Array<{ content: { text: string } }> }).messages[0]
      .content.text;
    expect(explainMsg).toContain("Resistance Table");

    const ruling = await rpcCall(handler, "prompts/get", {
      name: "gm_ruling",
      arguments: { situation: "Zero-gravity combat" }
    });
    const rulingMsg = (ruling.result as { messages: Array<{ content: { text: string } }> }).messages[0]
      .content.text;
    expect(rulingMsg).toContain("Zero-gravity combat");

    const statBlock = await rpcCall(handler, "prompts/get", {
      name: "lookup_stat_block",
      arguments: { name: "Dragon" }
    });
    const statMsg = (statBlock.result as { messages: Array<{ content: { text: string } }> }).messages[0]
      .content.text;
    expect(statMsg).toContain("Dragon");
  });
});
