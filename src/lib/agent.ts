import { z } from "zod";
import { createAgentApp } from "@lucid-agents/hono";
import { createAgent } from "@lucid-agents/core";
import { http } from "@lucid-agents/http";
import { payments, paymentsFromEnv } from "@lucid-agents/payments";

const agent = await createAgent({
  name: "defi-agent",
  version: "1.0.0",
  description: "DeFi analytics from DeFiLlama. TVL, chains, DEX volumes, and protocol data.",
})
  .use(http())
  .use(payments({ config: paymentsFromEnv() }))
  .build();

const { app, addEntrypoint } = await createAgentApp(agent);

const LLAMA = "https://api.llama.fi";

// 1. FREE: Overview - DeFi ecosystem summary
addEntrypoint({
  key: "overview",
  description: "Free overview of DeFi ecosystem - top chains by TVL",
  input: z.object({}),
  price: "0",
  handler: async () => {
    const res = await fetch(`${LLAMA}/v2/chains`);
    const chains: any[] = await res.json();
    const sorted = chains
      .filter((c) => c.tvl > 0)
      .sort((a, b) => b.tvl - a.tvl)
      .slice(0, 10);
    const totalTvl = chains.reduce((sum, c) => sum + (c.tvl || 0), 0);
    return {
      output: {
        status: "succeeded",
        totalTvl: +totalTvl.toFixed(0),
        chainCount: chains.filter((c) => c.tvl > 0).length,
        topChains: sorted.map((c) => ({
          name: c.name,
          tvl: +c.tvl.toFixed(0),
          tokenSymbol: c.tokenSymbol,
        })),
      },
    };
  },
});

// 2. PAID: Chains - all chain TVL data
addEntrypoint({
  key: "chains",
  description: "All blockchain chains ranked by Total Value Locked",
  input: z.object({
    limit: z.number().min(1).max(100).default(25),
  }),
  price: "0.001",
  handler: async (ctx) => {
    const input = ctx.input as { limit: number };
    const res = await fetch(`${LLAMA}/v2/chains`);
    const chains: any[] = await res.json();
    const sorted = chains
      .filter((c) => c.tvl > 0)
      .sort((a, b) => b.tvl - a.tvl)
      .slice(0, input.limit);
    return {
      output: {
        status: "succeeded",
        count: sorted.length,
        chains: sorted.map((c) => ({
          name: c.name,
          tvl: +c.tvl.toFixed(0),
          tokenSymbol: c.tokenSymbol,
          geckoId: c.gecko_id,
          chainId: c.chainId,
        })),
      },
    };
  },
});

// 3. PAID: DEX volumes - decentralized exchange data
addEntrypoint({
  key: "dexes",
  description: "DEX volume overview across all chains",
  input: z.object({}),
  price: "0.002",
  handler: async () => {
    const res = await fetch(
      `${LLAMA}/overview/dexs?excludeTotalDataChart=true&excludeTotalDataChartBreakdown=true`
    );
    const data = await res.json();
    const protocols = (data.protocols || [])
      .filter((p: any) => p.total24h)
      .sort((a: any, b: any) => (b.total24h || 0) - (a.total24h || 0))
      .slice(0, 15);
    return {
      output: {
        status: "succeeded",
        total24h: data.total24h,
        total7d: data.total7d,
        chainCount: data.allChains?.length || 0,
        topDexes: protocols.map((p: any) => ({
          name: p.name,
          volume24h: p.total24h,
          volume7d: p.total7d,
          change24h: p.change_1d,
          chains: p.chains,
        })),
      },
    };
  },
});

// 4. PAID: Top protocols by TVL
addEntrypoint({
  key: "protocols",
  description: "Top DeFi protocols ranked by Total Value Locked",
  input: z.object({
    limit: z.number().min(1).max(50).default(20),
  }),
  price: "0.002",
  handler: async (ctx) => {
    const input = ctx.input as { limit: number };
    const res = await fetch(`${LLAMA}/protocols`);
    const protocols: any[] = await res.json();
    const top = protocols.slice(0, input.limit);
    return {
      output: {
        status: "succeeded",
        count: top.length,
        protocols: top.map((p) => ({
          name: p.name,
          symbol: p.symbol,
          tvl: p.tvl,
          change1h: p.change_1h,
          change1d: p.change_1d,
          change7d: p.change_7d,
          category: p.category,
          chains: p.chains,
          url: p.url,
        })),
      },
    };
  },
});

// 5. PAID: Chain detail - TVL breakdown for a specific chain
addEntrypoint({
  key: "chain",
  description: "Detailed TVL and protocol breakdown for a specific blockchain",
  input: z.object({
    chain: z.string().min(1),
  }),
  price: "0.003",
  handler: async (ctx) => {
    const input = ctx.input as { chain: string };
    const res = await fetch(`${LLAMA}/v2/chains`);
    const chains: any[] = await res.json();
    const chain = chains.find(
      (c) => c.name.toLowerCase() === input.chain.toLowerCase()
    );
    if (!chain) {
      return {
        output: {
          status: "succeeded",
          error: `Chain "${input.chain}" not found`,
          availableChains: chains
            .filter((c) => c.tvl > 1000000)
            .sort((a, b) => b.tvl - a.tvl)
            .slice(0, 20)
            .map((c) => c.name),
        },
      };
    }
    return {
      output: {
        status: "succeeded",
        chain: {
          name: chain.name,
          tvl: +chain.tvl.toFixed(0),
          tokenSymbol: chain.tokenSymbol,
          geckoId: chain.gecko_id,
          chainId: chain.chainId,
        },
      },
    };
  },
});

// 6. PAID: Report - comprehensive DeFi market report
addEntrypoint({
  key: "report",
  description: "Comprehensive DeFi market report with chains, protocols, and DEX data",
  input: z.object({}),
  price: "0.005",
  handler: async () => {
    const [chainsRes, dexRes, protocolsRes] = await Promise.all([
      fetch(`${LLAMA}/v2/chains`),
      fetch(`${LLAMA}/overview/dexs?excludeTotalDataChart=true&excludeTotalDataChartBreakdown=true`),
      fetch(`${LLAMA}/protocols`),
    ]);
    const chains: any[] = await chainsRes.json();
    const dex = await dexRes.json();
    const protocols: any[] = await protocolsRes.json();

    const totalTvl = chains.reduce((sum, c) => sum + (c.tvl || 0), 0);
    const topChains = chains
      .filter((c) => c.tvl > 0)
      .sort((a, b) => b.tvl - a.tvl)
      .slice(0, 10);
    const topProtocols = protocols.slice(0, 10);
    const topDexes = (dex.protocols || [])
      .filter((p: any) => p.total24h)
      .sort((a: any, b: any) => (b.total24h || 0) - (a.total24h || 0))
      .slice(0, 10);

    return {
      output: {
        status: "succeeded",
        summary: {
          totalTvl: +totalTvl.toFixed(0),
          activeChains: chains.filter((c) => c.tvl > 0).length,
          dexVolume24h: dex.total24h,
          totalProtocols: protocols.length,
        },
        topChains: topChains.map((c) => ({
          name: c.name,
          tvl: +c.tvl.toFixed(0),
        })),
        topProtocols: topProtocols.map((p) => ({
          name: p.name,
          tvl: p.tvl,
          category: p.category,
          change1d: p.change_1d,
        })),
        topDexes: topDexes.map((d: any) => ({
          name: d.name,
          volume24h: d.total24h,
        })),
      },
    };
  },
});

export { app };
