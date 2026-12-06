import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { StrKey } from "@stellar/stellar-sdk";
import { createServer } from "../src/server.js";

const external = { network: "mainnet", source: "external" };

test("stdio discovery, guide resources and deployment catalogue", async (t) => {
  const client = new Client({ name: "integration-test", version: "1" });
  await client.connect(new StdioClientTransport({
    command: process.execPath, args: [fileURLToPath(new URL("../src/index.js", import.meta.url))],
  }));
  t.after(() => client.close());
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(tool => tool.name).sort(),
    ["get_integration_guide", "get_pulse_price", "list_pulse_assets", "list_pulse_feeds"]);
  const { resources } = await client.listResources();
  assert.equal(resources.length, 7);
  for (const resource of resources) {
    const topic = new URL(resource.uri).pathname.slice(1);
    const viaResource = await client.readResource({ uri: resource.uri });
    const viaTool = await client.callTool({ name: "get_integration_guide", arguments: { topic } });
    assert.match(viaResource.contents[0].text, /^# /);
    assert.equal(viaResource.contents[0].text, viaTool.content[0].text);
  }
  const list = async (args) =>
    (await client.callTool({ name: "list_pulse_feeds", arguments: args })).structuredContent.feeds;
  const feeds = await list({});
  assert.equal((await list({ network: "mainnet" })).length, 3);
  assert.equal((await list({ network: "testnet" })).length, 4);
  assert.equal(new Set(feeds.map(feed => feed.contractId)).size, 7);
  for (const feed of feeds) {
    assert.ok(StrKey.isValidContract(feed.contractId));
    assert.equal(StrKey.isValidContract(feed.exampleAsset), feed.assetType === "Stellar");
  }
  const invalid = await client.callTool({
    name: "list_pulse_assets", arguments: { network: "mainnet", source: "stellar-testnet" },
  });
  assert.equal(invalid.isError, true);
});

test("quote and asset tools use exact integers, asset keys and ledger time", async (t) => {
  const base = { tag: "Other", values: ["USD"] };
  const btc = { tag: "Other", values: ["BTC"] };
  let quote = { price: 12345678901234567890n, timestamp: 700n };
  const oracle = {
    assets: async () => [btc], base: async () => base, decimals: async () => 14,
    resolution: async () => 300, lastPrice: async (key) => { assert.deepEqual(key, btc); return quote; },
  };
  const server = createServer(() => ({
    client: oracle, latestLedger: async () => ({ sequence: 215, closeTime: "1300" }),
  }));
  const client = new Client({ name: "fixture", version: "1" });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  await client.connect(clientSide);
  t.after(() => client.close());
  const call = (args = {}) => client.callTool({
    name: "get_pulse_price", arguments: { ...external, asset: "BTC", ...args },
  });
  const assets = await client.callTool({ name: "list_pulse_assets", arguments: external });
  assert.deepEqual(assets.structuredContent.assets, [btc]);
  const fresh = (await call()).structuredContent;
  assert.equal(fresh.price, "123456.78901234567890");
  assert.equal(fresh.ageSeconds, 600);
  assert.deepEqual(fresh.base, base);
  assert.equal((await call({ maxAgeSeconds: 599 })).isError, true);
  assert.equal((await call({ source: "stellar-pubnet" })).isError, true);
  for (const bad of [undefined, { price: 0n, timestamp: 1300n }, { price: 1n, timestamp: 1301n }]) {
    quote = bad;
    assert.equal((await call()).isError, true);
  }
});
