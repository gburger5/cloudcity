import type {
  ChaosState,
  CityEdge,
  CityNode,
  NodeRuntimeState,
  SimMetrics,
} from '../types/city';
import { LLM_MODELS } from './models';

const EFFECTIVE_ACTIVE_SECONDS_PER_MONTH = 900_000; // Realistic business-hours active load (~10h/day)

/**
 * Computes real-time Cloud + LLM Inference physics and monthly unit economics
 * across the architecture graph.
 */
export function evaluateCitySimulation(
  nodes: CityNode[],
  edges: CityEdge[],
  baseRps: number,
  chaos: ChaosState
): SimMetrics {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const totalIncomingRps = Math.max(1, baseRps * chaos.trafficMultiplier);

  // Track incoming RPS per node
  const incomingRps = new Map<string, number>();
  const outgoingEdges = new Map<string, CityEdge[]>();

  for (const e of edges) {
    const list = outgoingEdges.get(e.from) ?? [];
    list.push(e);
    outgoingEdges.set(e.from, list);
  }

  // Seed traffic at 'users' nodes (or root nodes with no incoming edges)
  const hasIncoming = new Set(edges.map((e) => e.to));
  const userNodes = nodes.filter((n) => n.type === 'users');
  const roots = userNodes.length > 0 ? userNodes : nodes.filter((n) => !hasIncoming.has(n.id));
  const seedRps = roots.length > 0 ? totalIncomingRps / roots.length : totalIncomingRps;
  for (const r of roots) {
    incomingRps.set(r.id, seedRps);
  }

  // Topological propagation (8 passes handles deep multi-hop AI chains cleanly)
  const effectiveHitRateByNode = new Map<string, number>();
  const overflowByNode = new Map<string, number>();

  for (let pass = 0; pass < 8; pass++) {
    const nextIncoming = new Map<string, number>();
    for (const r of roots) {
      nextIncoming.set(r.id, seedRps);
    }

    for (const node of nodes) {
      const rps = incomingRps.get(node.id) ?? 0;
      if (rps <= 0.01) continue;

      const isOffline =
        Boolean(node.config.offline) ||
        (chaos.primaryOutage && (node.type === 'llm' || node.type === 'compute') && !node.config.isFallback);

      const outs = outgoingEdges.get(node.id) ?? [];
      const primaryOuts = outs.filter((e) => e.kind !== 'fallback' && e.kind !== 'audit');
      const auditOuts = outs.filter((e) => e.kind === 'audit');
      const fallbackOuts = outs.filter((e) => e.kind === 'fallback');

      // Audit edges mirror traffic asynchronously without reducing main flow
      for (const ae of auditOuts) {
        nextIncoming.set(ae.to, (nextIncoming.get(ae.to) ?? 0) + rps * 0.9);
      }

      if (isOffline) {
        // Reroute to fallback if connected
        if (fallbackOuts.length > 0) {
          for (const fe of fallbackOuts) {
            nextIncoming.set(fe.to, (nextIncoming.get(fe.to) ?? 0) + rps / fallbackOuts.length);
          }
          overflowByNode.set(node.id, rps);
        }
        continue;
      }

      // Compute pass-through factor
      let passThrough = rps;

      if (node.type === 'guardrail') {
        const block = Math.min(
          0.35,
          (node.config.blockRate ?? 0.04) * (chaos.promptInjectionWave ? 4.5 : 1)
        );
        passThrough = rps * (1 - block);
      } else if (node.type === 'cache' || node.type === 'cdn') {
        const baseHit = node.config.cacheHitRate ?? (node.type === 'cache' ? 0.35 : 0.2);
        const boostedHit =
          node.type === 'cache' && chaos.semanticCacheBoost
            ? Math.min(0.82, baseHit + 0.38)
            : baseHit;
        effectiveHitRateByNode.set(node.id, boostedHit);
        passThrough = rps * (1 - boostedHit);
      } else if (node.type === 'llm') {
        const model = LLM_MODELS[node.config.model ?? 'claude-sonnet'];
        const avgTok = (node.config.avgInputTokens ?? 2600) + (node.config.avgOutputTokens ?? 600);
        const quotaFactor = chaos.quotaStorm ? 0.28 : 1.0;
        const tpmLimit = (node.config.tpmLimit ?? model.defaultTpmLimit) * quotaFactor;
        const demandedTpm = rps * 60 * avgTok;

        // If smart routing is on, 65% of simple requests get offloaded to fallback fast tier
        let smartOffloadRps = 0;
        if ((chaos.smartRouterBoost || node.config.smartRouting) && fallbackOuts.length > 0) {
          smartOffloadRps = rps * 0.65;
        }

        const remainingRps = Math.max(0, rps - smartOffloadRps);
        const remainingTpm = remainingRps * 60 * avgTok;
        const capacityRps = tpmLimit / (60 * avgTok);
        const throttledOverflowRps = remainingTpm > tpmLimit ? Math.max(0, remainingRps - capacityRps) : 0;

        const totalToFallback = smartOffloadRps + throttledOverflowRps;
        if (totalToFallback > 0 && fallbackOuts.length > 0) {
          overflowByNode.set(node.id, totalToFallback);
          for (const fe of fallbackOuts) {
            nextIncoming.set(
              fe.to,
              (nextIncoming.get(fe.to) ?? 0) + totalToFallback / fallbackOuts.length
            );
          }
        }
        passThrough = 0;
      }

      if (primaryOuts.length > 0 && passThrough > 0) {
        // RAG edges and primary edges can both fire in parallel (agent calls RAG + LLM)
        const nonRag = primaryOuts.filter((e) => e.kind !== 'rag');
        const rag = primaryOuts.filter((e) => e.kind === 'rag');
        for (const e of nonRag) {
          nextIncoming.set(e.to, (nextIncoming.get(e.to) ?? 0) + passThrough / Math.max(1, nonRag.length));
        }
        for (const e of rag) {
          // RAG runs alongside primary call
          nextIncoming.set(e.to, (nextIncoming.get(e.to) ?? 0) + passThrough * 0.85);
        }
      }
    }

    for (const [k, v] of nextIncoming) {
      incomingRps.set(k, v);
    }
  }

  // Evaluate per-node runtime metrics & costs
  const nodeStates: Record<string, NodeRuntimeState> = {};
  let monthlyCloudCost = 0;
  let monthlyLlmCost = 0;
  let totalTpm = 0;
  let totalLatencyPath = 0;
  let weightedError = 0;
  let weightedThrottle = 0;
  let blockedThreatsPerMin = 0;
  let totalCacheHit = 0;
  let cacheNodeCount = 0;

  for (const node of nodes) {
    const rawRps = incomingRps.get(node.id) ?? 0;
    const isOffline =
      Boolean(node.config.offline) ||
      (chaos.primaryOutage && (node.type === 'llm' || node.type === 'compute') && !node.config.isFallback);

    const hasFallback = (outgoingEdges.get(node.id) ?? []).some((e) => e.kind === 'fallback');

    let utilization = 0;
    let latencyMs = node.config.baseLatencyMs ?? 20;
    let errorRate = 0;
    let throttledRate = 0;
    let nodeTpm = 0;
    let monthlyCost = node.config.baseMonthlyCost ?? 0;
    let cacheHit = effectiveHitRateByNode.get(node.id) ?? 0;

    if (isOffline) {
      nodeStates[node.id] = {
        nodeId: node.id,
        rps: 0,
        tpm: 0,
        utilization: 0,
        latencyMs: 0,
        errorRate: hasFallback ? 0.02 : 1,
        throttledRate: 0,
        cacheHitRate: 0,
        monthlyCost: monthlyCost * 0.5,
        status: 'offline',
      };
      if (!hasFallback && rawRps > 0) {
        weightedError = Math.max(weightedError, 0.85);
      }
      monthlyCloudCost += monthlyCost * 0.5;
      continue;
    }

    if (node.type === 'llm' || node.type === 'fallback') {
      const model = LLM_MODELS[node.config.model ?? (node.type === 'fallback' ? 'claude-haiku' : 'claude-sonnet')];
      const inTok = node.config.avgInputTokens ?? 2800;
      const outTok = node.config.avgOutputTokens ?? 650;
      const quotaFactor = chaos.quotaStorm && node.type === 'llm' ? 0.28 : 1.0;
      const tpmLimit = (node.config.tpmLimit ?? model.defaultTpmLimit) * quotaFactor;

      // Subtract smart-routed traffic from primary LLM if it was offloaded
      const offloaded = overflowByNode.get(node.id) ?? 0;
      const effectiveRps = node.type === 'llm' ? Math.max(0, rawRps - (chaos.smartRouterBoost && hasFallback ? rawRps * 0.65 : 0)) : rawRps;
      const demandedTpm = effectiveRps * 60 * (inTok + outTok);
      utilization = tpmLimit > 0 ? demandedTpm / tpmLimit : 0;

      if (utilization > 1.0) {
        const rawThrottle = Math.min(0.95, (utilization - 1) / utilization);
        throttledRate = hasFallback ? rawThrottle * 0.15 : rawThrottle;
        errorRate = throttledRate;
      }

      const servedRps = effectiveRps * (1 - throttledRate);
      nodeTpm = servedRps * 60 * (inTok + outTok);
      totalTpm += nodeTpm;

      // Prefill + Decode latency (prompt caching cuts TTFT by ~45%)
      const promptCacheActive = Boolean(node.config.promptCaching) || chaos.semanticCacheBoost;
      const ttft = model.ttftMs * (promptCacheActive ? 0.58 : 1);
      const decodeMs = (outTok / model.decodeTokPerSec) * 1000 * 0.35; // streaming perceived latency
      const queuePenalty = utilization > 0.8 ? (utilization - 0.8) * 1800 : 0;
      latencyMs = Math.round(ttft + decodeMs + queuePenalty);

      // Monthly token cost
      const monthlyReqs = servedRps * EFFECTIVE_ACTIVE_SECONDS_PER_MONTH;
      const effectiveInPrice = promptCacheActive
        ? model.inputPer1M * (0.35 + 0.65 * (1 - model.cachedInputDiscount))
        : model.inputPer1M;
      const inCost = ((monthlyReqs * inTok) / 1_000_000) * effectiveInPrice;
      const outCost = ((monthlyReqs * outTok) / 1_000_000) * model.outputPer1M;
      const tokenCost = inCost + outCost;

      monthlyCost += tokenCost;
      monthlyLlmCost += tokenCost;
      if (node.config.baseMonthlyCost) {
        monthlyCloudCost += node.config.baseMonthlyCost;
      }

      if (node.type === 'llm' && rawRps > 0) {
        totalLatencyPath += latencyMs;
        weightedThrottle = Math.max(weightedThrottle, throttledRate);
        weightedError = Math.max(weightedError, errorRate);
      } else if (node.type === 'fallback' && rawRps > 0.5) {
        // Fallback actively carrying load
        if (offloaded === 0) {
          totalLatencyPath += latencyMs * 0.35;
        }
        weightedThrottle = Math.max(weightedThrottle, throttledRate);
      }

      const status: NodeRuntimeState['status'] =
        node.type === 'fallback' && rawRps < 0.2
          ? 'standby'
          : utilization > 0.98 || throttledRate > 0.1
            ? 'critical'
            : utilization > 0.72
              ? 'warning'
              : 'healthy';

      nodeStates[node.id] = {
        nodeId: node.id,
        rps: Number(servedRps.toFixed(1)),
        tpm: Math.round(nodeTpm),
        utilization,
        latencyMs,
        errorRate,
        throttledRate,
        cacheHitRate: promptCacheActive ? 0.65 : 0,
        monthlyCost: Math.round(monthlyCost),
        status,
      };
    } else {
      const maxRps = node.config.maxRps ?? 500;
      utilization = maxRps > 0 ? rawRps / maxRps : 0;
      if (utilization > 1.0) {
        errorRate = Math.min(0.85, (utilization - 1) / utilization);
      }
      const queuePenalty = utilization > 0.75 ? (utilization - 0.75) * 450 : 0;
      latencyMs = Math.round((node.config.baseLatencyMs ?? 20) + queuePenalty);

      // Variable usage cost on top of base infra cost
      const variableCost =
        node.type === 'users'
          ? 0
          : (rawRps * EFFECTIVE_ACTIVE_SECONDS_PER_MONTH * 0.0000018);
      monthlyCost += variableCost;
      monthlyCloudCost += monthlyCost;

      if (node.type === 'guardrail') {
        const block = Math.min(
          0.35,
          (node.config.blockRate ?? 0.04) * (chaos.promptInjectionWave ? 4.5 : 1)
        );
        blockedThreatsPerMin += Math.round(rawRps * 60 * block);
      }

      if (node.type === 'cache' || node.type === 'cdn') {
        totalCacheHit += cacheHit;
        cacheNodeCount += 1;
      }

      if (node.type !== 'users' && node.type !== 'database' && rawRps > 0) {
        totalLatencyPath += latencyMs;
      }
      weightedError = Math.max(weightedError, errorRate);

      const status: NodeRuntimeState['status'] =
        utilization > 0.98 || errorRate > 0.1
          ? 'critical'
          : utilization > 0.75
            ? 'warning'
            : 'healthy';

      nodeStates[node.id] = {
        nodeId: node.id,
        rps: Number(rawRps.toFixed(1)),
        tpm: 0,
        utilization,
        latencyMs,
        errorRate,
        throttledRate: 0,
        cacheHitRate: cacheHit,
        monthlyCost: Math.round(monthlyCost),
        status,
      };
    }
  }

  const totalMonthlyCost = Math.round(monthlyCloudCost + monthlyLlmCost);

  // Estimate unoptimized baseline (no semantic cache boost, no smart routing, no prompt caching)
  const llmNodes = nodes.filter((n) => n.type === 'llm');
  let baselineLlm = 0;
  for (const ln of llmNodes) {
    const model = LLM_MODELS[ln.config.model ?? 'claude-sonnet'];
    const inTok = ln.config.avgInputTokens ?? 2800;
    const outTok = ln.config.avgOutputTokens ?? 650;
    const reqs = totalIncomingRps * EFFECTIVE_ACTIVE_SECONDS_PER_MONTH;
    baselineLlm +=
      ((reqs * inTok) / 1_000_000) * model.inputPer1M +
      ((reqs * outTok) / 1_000_000) * model.outputPer1M;
  }
  const baselineMonthlyCost = Math.max(totalMonthlyCost, Math.round(monthlyCloudCost + baselineLlm));
  const monthlySavings = Math.max(0, baselineMonthlyCost - totalMonthlyCost);

  const p50LatencyMs = Math.max(45, Math.round(totalLatencyPath * 0.82));
  const p95LatencyMs = Math.max(
    80,
    Math.round(totalLatencyPath * (1.35 + weightedThrottle * 1.4 + weightedError * 0.9))
  );

  const avgCacheHit = cacheNodeCount > 0 ? totalCacheHit / cacheNodeCount : 0;

  // Health score 0..100
  const healthScore = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        100 -
          weightedError * 75 -
          weightedThrottle * 55 -
          Math.max(0, p95LatencyMs - 2200) / 80
      )
    )
  );

  return {
    totalRps: Number(totalIncomingRps.toFixed(1)),
    p50LatencyMs,
    p95LatencyMs,
    errorRate: weightedError,
    throttleRate: weightedThrottle,
    cacheHitRate: avgCacheHit,
    totalTpm: Math.round(totalTpm),
    monthlyCloudCost: Math.round(monthlyCloudCost),
    monthlyLlmCost: Math.round(monthlyLlmCost),
    totalMonthlyCost,
    baselineMonthlyCost,
    monthlySavings,
    blockedThreatsPerMin,
    healthScore,
    nodeStates,
  };
}
