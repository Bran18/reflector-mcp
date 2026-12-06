import { PulseClient, buildAsset } from "@reflector/contract-client";
import { Networks, rpc } from "@stellar/stellar-sdk";
import feeds from "./feeds.json" with { type: "json" };

export const networks = Object.keys(feeds);
export const sources = [...new Set(Object.values(feeds).flatMap(Object.keys))];

export function listFeeds(network) {
  return Object.entries(feeds).flatMap(([name, entries]) =>
    network && name !== network ? [] : Object.entries(entries).map(([source, feed]) => ({
      network: name, source, ...feed,
    }))
  );
}

export function selectFeed(network, source) {
  const feed = feeds[network]?.[source];
  if (!feed) throw new Error(`No ${source} Pulse feed on ${network}. Use list_pulse_feeds for available combinations.`);
  return { network, source, ...feed };
}

async function rpcRead(network, operation) {
  try {
    return await operation();
  } catch {
    // Some providers include the configured endpoint (and its API key) in errors.
    throw new Error(`Pulse read failed on ${network}. Verify the RPC endpoint for that network and retry.`);
  }
}

export function connectPulse(feed) {
  const mainnet = feed.network === "mainnet";
  const rpcUrl = mainnet
    ? process.env.REFLECTOR_MAINNET_RPC_URL || "https://rpc.lightsail.network"
    : process.env.REFLECTOR_TESTNET_RPC_URL || "https://soroban-rpc.testnet.stellar.gateway.fm";
  // Omitting the source account uses Stellar SDK's anonymous simulation account.
  const client = new PulseClient({
    rpcUrl,
    networkPassphrase: mainnet ? Networks.PUBLIC : Networks.TESTNET,
    contractId: feed.contractId,
  });
  return {
    client: {
      assets: () => rpcRead(feed.network, () => client.assets()),
      base: () => rpcRead(feed.network, () => client.base()),
      decimals: () => rpcRead(feed.network, () => client.decimals()),
      resolution: () => rpcRead(feed.network, () => client.resolution()),
      lastPrice: (asset) => rpcRead(feed.network, () => client.lastPrice(asset)),
    },
    latestLedger: () => rpcRead(feed.network, () => new rpc.Server(rpcUrl).getLatestLedger()),
  };
}

export async function readQuote(feed, asset, maxAgeSeconds, connection) {
  const key = buildAsset(asset);
  if (key.tag !== feed.assetType) {
    throw new Error(`This feed expects a ${feed.assetType === "Stellar" ? "Stellar contract address (C…)" : "ticker symbol"}. Use list_pulse_assets to see its keys.`);
  }
  const { client, latestLedger } = connection;
  const [quote, decimals, base, resolution] = await Promise.all([
    client.lastPrice(key), client.decimals(), client.base(), client.resolution(),
  ]);
  if (!quote) throw new Error("No quote available for this asset. Check list_pulse_assets.");
  if (quote.price <= 0n) throw new Error("The oracle returned a non-positive price.");
  // Read the ledger clock after the simulations, which can land on different ledgers.
  const ledger = await latestLedger();
  const age = BigInt(ledger.closeTime) - quote.timestamp;
  const limit = maxAgeSeconds ?? resolution * 2;
  if (age < 0n || age > BigInt(limit)) {
    throw new Error(`Quote outside the freshness window: age ${age}s, limit ${limit}s, oracle timestamp ${quote.timestamp}.`);
  }
  const digits = quote.price.toString().padStart(decimals + 1, "0");
  const price = decimals ? digits.slice(0, -decimals) + "." + digits.slice(-decimals) : digits;
  return {
    network: feed.network, source: feed.source, contractId: feed.contractId, asset: key, base,
    price, rawPrice: quote.price.toString(), decimals, timestamp: quote.timestamp.toString(),
    resolutionSeconds: resolution, ledgerSequence: ledger.sequence, ledgerCloseTime: ledger.closeTime,
    ageSeconds: Number(age), maxAgeSeconds: limit,
  };
}
