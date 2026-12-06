import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const network = process.argv[2] || "mainnet";
const client = new Client({ name: "reflector-live-smoke", version: "1" });
const env = {};
for (const name of ["REFLECTOR_MAINNET_RPC_URL", "REFLECTOR_TESTNET_RPC_URL"]) {
  if (process.env[name]) env[name] = process.env[name];
}
await client.connect(new StdioClientTransport({
  command: process.execPath, args: [fileURLToPath(new URL("../src/index.js", import.meta.url))], env,
}));
try {
  const args = { network, source: "external" };
  for (const [name, input] of [["list_pulse_assets", args], ["get_pulse_price", { ...args, asset: "BTC" }]]) {
    const result = await client.callTool({ name, arguments: input });
    if (result.isError) throw new Error(result.content[0].text);
    const data = result.structuredContent;
    console.log(name, name === "list_pulse_assets" ? `${data.assets.length} assets on ${data.contractId}` : data);
  }
} finally {
  await client.close();
}
