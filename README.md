# Reflector MCP

A community Model Context Protocol server for developers integrating [Reflector](https://reflector.network/docs) price oracles on Stellar. Use it from an MCP client to choose a feed, inspect its actual asset keys, read a price, or get a Rust or JavaScript integration example.

## Connect a client

Install Node.js 22.12 or later, then clone the repository and install its locked dependencies.

```sh
git clone https://github.com/Bran18/reflector-mcp.git
cd reflector-mcp
npm ci
```

For Codex, run this from the cloned directory.

```sh
codex mcp add reflector -- node "$PWD/src/index.js"
```

For a client that accepts JSON stdio configuration, replace the path below with the absolute path to your clone. The client launches the Node process when it connects.

```json
{
  "mcpServers": {
    "reflector": {
      "command": "node",
      "args": ["/absolute/path/to/reflector-mcp/src/index.js"]
    }
  }
}
```

Try asking your client: “I'm testing a Soroban contract that needs pubnet AQUA prices. Find the right testnet feed and asset key, then show me how to validate the quote in Rust.”

## Tools

| Tool | What it returns |
| --- | --- |
| `list_pulse_feeds` | Documented deployments, asset encoding, and an example asset key. Filter by `mainnet` or `testnet`. Works offline. |
| `get_integration_guide` | A bundled guide for Pulse, Beam, Flare, DAO, Rust, JavaScript, DeFi examples, or operators. Works offline. |
| `list_pulse_assets` | The selected Pulse contract's current asset keys and base currency, read via Stellar RPC. |
| `get_pulse_price` | A live Pulse quote with its contract ID, base currency, raw integer, decimal string, timestamp, and age relative to the latest ledger. |

For example, call `get_pulse_price` with `{"network":"mainnet","source":"external","asset":"BTC","maxAgeSeconds":600}`. For a Stellar DEX feed, use the asset's SAC contract address from `list_pulse_assets`. The catalogue distinguishes the Stellar pubnet and testnet DEX data sources even when both oracle contracts are deployed on testnet.

The quote tool defaults to two oracle intervals when you omit `maxAgeSeconds`. It returns a tool error for missing, non-positive, future-dated, or stale quotes. Price and timestamp strings preserve the on-chain integer precision. Applications making on-chain decisions should validate prices again at execution time.

## Guides and live data

The server exposes the seven guides as MCP resources at `reflector://guides/<topic>`. Clients can list the resources or call `get_integration_guide` with `architecture`, `deployments`, `rust-consumer`, `js-client`, `flare-dao`, `examples`, or `operators`. The bundled text and feed IDs come from this [version of the Reflector skill](https://github.com/Bran18/reflector-skill/tree/025c9a8ad0439ea4977ace731719bd396ff16d87/skills/reflector). Check the [official feed interface](https://reflector.network/docs/interface) before selecting a deployment for production.

Live calls use the official Reflector client to simulate read-only contract invocations. They require network access and work without a wallet or API key. The defaults use Lightsail for mainnet and Gateway for testnet. To use your own HTTPS providers, set `REFLECTOR_MAINNET_RPC_URL` or `REFLECTOR_TESTNET_RPC_URL` in the MCP server process environment. [Stellar RPC providers](https://developers.stellar.org/docs/data/apis/rpc/providers)

## Development

```sh
npm test                      # offline protocol and quote tests
npm run smoke:live -- mainnet # real asset list and BTC quote over MCP stdio
npm run smoke:live -- testnet
```

To refresh the bundled data, compare the seven files in `guides/` and the catalogue in `src/feeds.json` with the source skill and official feed interface. Update the snapshot link and run the tests for both networks.
