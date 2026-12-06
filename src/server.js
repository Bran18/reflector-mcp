import { readFile } from "node:fs/promises";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { connectPulse, listFeeds, networks, readQuote, selectFeed, sources } from "./pulse.js";
import pkg from "../package.json" with { type: "json" };

const topics = {
  architecture: "Architecture, price units, retention and freshness",
  deployments: "Network-specific contract IDs and asset encodings",
  "rust-consumer": "Soroban consumer contracts, Pulse sponsorship and Beam access",
  "js-client": "JavaScript and TypeScript integration",
  "flare-dao": "Flare webhook verification and DAO governance",
  examples: "Liquidation, peg maintenance and portfolio examples",
  operators: "Reflector node operator references",
};
const guideUri = (topic) => `reflector://guides/${topic}`;
const readGuide = (topic) => readFile(new URL(`../guides/${topic}.md`, import.meta.url), "utf8");
const textResult = (text) => ({ content: [{ type: "text", text }] });
const jsonResult = (value) => ({ ...textResult(JSON.stringify(value, null, 2)), structuredContent: value });

export function createServer(connect = connectPulse) {
  const server = new McpServer({ name: "reflector-mcp", version: pkg.version });
  const offline = { readOnlyHint: true, openWorldHint: false };
  const online = { readOnlyHint: true, openWorldHint: true };
  const network = z.enum(networks);
  const feedSelection = { network, source: z.enum(sources) };

  for (const [topic, description] of Object.entries(topics)) {
    server.registerResource(topic, guideUri(topic), { description, mimeType: "text/markdown" },
      async (uri) => ({ contents: [{ uri: uri.href, mimeType: "text/markdown", text: await readGuide(topic) }] }));
  }

  server.registerTool("get_integration_guide", {
    description: "Read a bundled Reflector developer guide with examples and source links.",
    inputSchema: { topic: z.enum(Object.keys(topics)) }, annotations: offline,
  }, async ({ topic }) => textResult(await readGuide(topic)));

  server.registerTool("list_pulse_feeds", {
    description: "Find documented Pulse deployments, their contract IDs, asset types and example asset keys.",
    inputSchema: { network: network.optional() }, annotations: offline,
  }, async ({ network }) => jsonResult({ sourceUrl: "https://reflector.network/docs/interface", feeds: listFeeds(network) }));

  server.registerTool("list_pulse_assets", {
    description: "Read the selected Pulse contract's current asset keys and base currency from Stellar RPC.",
    inputSchema: feedSelection, annotations: online,
  }, async ({ network, source }) => {
    const feed = selectFeed(network, source);
    const { client } = connect(feed);
    const [assets, base] = await Promise.all([client.assets(), client.base()]);
    return jsonResult({ network, source, contractId: feed.contractId, base, assets });
  });

  server.registerTool("get_pulse_price", {
    description: "Read a Pulse quote, scaled exactly as a decimal string. Reject missing, non-positive, future or stale quotes.",
    inputSchema: {
      ...feedSelection,
      asset: z.string().min(1).max(56).describe("Exact contract address or ticker returned by list_pulse_assets"),
      maxAgeSeconds: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional()
        .describe("Maximum age relative to Stellar ledger time, defaults to two oracle intervals"),
    }, annotations: online,
  }, async ({ network, source, asset, maxAgeSeconds }) => {
    const feed = selectFeed(network, source);
    return jsonResult(await readQuote(feed, asset, maxAgeSeconds, connect(feed)));
  });
  return server;
}
