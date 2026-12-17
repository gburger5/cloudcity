import type {
  ChaosState,
  CityEdge,
  CityNode,
  NodeRuntimeState,
  SimMetrics,
} from '../types/city';
import { BEDROCK_MODELS } from './models';

const EFFECTIVE_ACTIVE_SECONDS_PER_MONTH = 900_000;

export function evaluateCitySimulation(
  nodes: CityNode[],
  edges: CityEdge[],
  baseRps: number,
  chaos: ChaosState
): SimMetrics {
  const legitRps = Math.max(1, baseRps * chaos.trafficMultiplier);
  // Real DDoS wave adds +1,200 RPS of hostile L7 attack traffic at ingress!
  const ddosRps = chaos.wafAttackWave ? 1200 : 0;
  const totalIncomingRps = legitRps + ddosRps;

  const incomingLegit = new Map<string, number>();
  const incomingAttack = new Map<string, number>();
  const outgoingEdges = new Map<string, CityEdge[]>();

  for (const e of edges) {
    const list = outgoingEdges.get(e.from) ?? [];
    list.push(e);
    outgoingEdges.set(e.from, list);
  }

  const hasIncoming = new Set(edges.map((e) => e.to));
  const userNodes = nodes.filter((n) => n.type === 'users');
  const roots = userNodes.length > 0 ? userNodes : nodes.filter((n) => !hasIncoming.has(n.id));
  const seedLegit = roots.length > 0 ? legitRps / roots.length : legitRps;
  const seedAttack = roots.length > 0 ? ddosRps / roots.length : ddosRps;

  for (const r of roots) {
    incomingLegit.set(r.id, seedLegit);
    incomingAttack.set(r.id, seedAttack);
  }

  // Pick one primary AZ-1 node to kill when Kill AZ is active
  const primaryKillTargetId =
    nodes.find((n) => n.id.includes('ec2-1') || n.type === 'bedrock' || n.type === 'ecs')?.id ?? null;

  const isNodeOffline = (node: CityNode) =>
    Boolean(node.config.offline) ||
    (chaos.primaryOutage && node.id === primaryKillTargetId && !node.config.isFallback);

  const effectiveHitRateByNode = new Map<string, number>();
  const overflowByNode = new Map<string, number>();
  const blockedByNode = new Map<string, number>();

  for (let pass = 0; pass < 8; pass++) {
    const nextLegit = new Map<string, number>();
    const nextAttack = new Map<string, number>();
    for (const r of roots) {
      nextLegit.set(r.id, seedLegit);
      nextAttack.set(r.id, seedAttack);
    }

    for (const node of nodes) {
      const lRps = incomingLegit.get(node.id) ?? 0;
      const aRps = incomingAttack.get(node.id) ?? 0;
      const totalRps = lRps + aRps;
      if (totalRps <= 0.01) continue;

      const offline = isNodeOffline(node);
      const outs = outgoingEdges.get(node.id) ?? [];
      const primaryOuts = outs.filter((e) => e.kind !== 'fallback' && e.kind !== 'audit');
      const auditOuts = outs.filter((e) => e.kind === 'audit');
      const fallbackOuts = outs.filter((e) => e.kind === 'fallback');

      for (const ae of auditOuts) {
        nextLegit.set(ae.to, (nextLegit.get(ae.to) ?? 0) + lRps * 0.85);
      }

      if (offline) {
        if (fallbackOuts.length > 0) {
          for (const fe of fallbackOuts) {
            nextLegit.set(fe.to, (nextLegit.get(fe.to) ?? 0) + lRps / fallbackOuts.length);
            nextAttack.set(fe.to, (nextAttack.get(fe.to) ?? 0) + aRps / fallbackOuts.length);
          }
          overflowByNode.set(node.id, totalRps);
        }
        continue;
      }

      let passLegit = lRps;
      let passAttack = aRps;

      if (node.type === 'waf' || node.type === 'guardrail') {
        // WAF & Shield block 94% of DDoS flood + baseline bot traffic!
        const blockedAttack = aRps * 0.94;
        const blockedBots = lRps * (node.config.blockRate ?? 0.03);
        blockedByNode.set(node.id, blockedAttack + blockedBots);
        passAttack = aRps - blockedAttack;
        passLegit = lRps - blockedBots;
      } else if (node.type === 'cache' || node.type === 'cdn') {
        const baseHit = node.config.cacheHitRate ?? (node.type === 'cache' ? 0.4 : 0.28);
        const boostedHit =
          node.type === 'cache' && chaos.promptCacheBoost
            ? Math.min(0.82, baseHit + 0.35)
            : baseHit;
        effectiveHitRateByNode.set(node.id, boostedHit);
        passLegit = lRps * (1 - boostedHit);
        // Cache misses on randomized DDoS URLs (only 15% absorbed by CDN)
        passAttack = aRps * (node.type === 'cdn' ? 0.85 : 0.95);
      } else if (node.type === 'sqs' || node.type === 'kinesis') {
        // Queues & Streams smooth bursty traffic into steady consumer throughput
        const maxSmooth = Math.min(lRps + aRps, 320);
        passLegit = Math.min(lRps, maxSmooth);
        passAttack = Math.min(aRps, Math.max(0, maxSmooth - passLegit));
      } else if (node.type === 'bedrock') {
        const model = BEDROCK_MODELS[node.config.model ?? 'claude-sonnet'];
        const avgTok = (node.config.avgInputTokens ?? 2800) + (node.config.avgOutputTokens ?? 650);
        const quotaFactor = chaos.quotaStorm ? 0.25 : 1.0;
        const tpmLimit = (node.config.tpmLimit ?? model.defaultTpmLimit) * quotaFactor;

        let smartOffload = 0;
        if ((chaos.crossRegionRouter || node.config.smartRouting) && fallbackOuts.length > 0) {
          smartOffload = totalRps * 0.65;
        }
        const rem = Math.max(0, totalRps - smartOffload);
        const capRps = tpmLimit / (60 * avgTok);
        const throttledOverflow = rem > capRps ? rem - capRps : 0;
        const toFb = smartOffload + throttledOverflow;
        if (toFb > 0 && fallbackOuts.length > 0) {
          overflowByNode.set(node.id, toFb);
          for (const fe of fallbackOuts) {
            nextLegit.set(fe.to, (nextLegit.get(fe.to) ?? 0) + toFb / fallbackOuts.length);
          }
        }
        passLegit = 0;
        passAttack = 0;
      }

      if (primaryOuts.length > 0 && passLegit + passAttack > 0) {
        const nonRag = primaryOuts.filter((e) => e.kind !== 'rag');
        const rag = primaryOuts.filter((e) => e.kind === 'rag');
        // Healthy routing skips offline siblings (e.g., ALB routes around dead AZ-1 to AZ-2!)
        const liveNonRag = nonRag.filter((e) => {
          const dstNode = nodes.find((n) => n.id === e.to);
          return dstNode ? !isNodeOffline(dstNode) : true;
        });
        const targets = liveNonRag.length > 0 ? liveNonRag : nonRag;
        for (const e of targets) {
          nextLegit.set(e.to, (nextLegit.get(e.to) ?? 0) + passLegit / Math.max(1, targets.length));
          nextAttack.set(e.to, (nextAttack.get(e.to) ?? 0) + passAttack / Math.max(1, targets.length));
        }
        for (const e of rag) {
          nextLegit.set(e.to, (nextLegit.get(e.to) ?? 0) + passLegit * 0.8);
          nextAttack.set(e.to, (nextAttack.get(e.to) ?? 0) + passAttack * 0.35);
        }
      }
    }

    for (const [k, v] of nextLegit) incomingLegit.set(k, v);
    for (const [k, v] of nextAttack) incomingAttack.set(k, v);
  }

  const nodeStates: Record<string, NodeRuntimeState> = {};
  let monthlyCloudCost = 0;
  let monthlyLlmCost = 0;
  let totalTpm = 0;
  let totalLatencyPath = 0;
  let weightedError = 0;
  let weightedThrottle = 0;
  let blockedThreatsPerSec = 0;
  let totalCacheHit = 0;
  let cacheNodeCount = 0;
  const wafProtected = nodes.some((n) => (n.type === 'waf' || n.type === 'guardrail') && !isNodeOffline(n));

  for (const node of nodes) {
    const lRps = incomingLegit.get(node.id) ?? 0;
    const aRps = incomingAttack.get(node.id) ?? 0;
    const rawRps = lRps + aRps;
    const offline = isNodeOffline(node);
    const hasFallback = (outgoingEdges.get(node.id) ?? []).some((e) => e.kind === 'fallback');
    const blockedRps = Math.round(blockedByNode.get(node.id) ?? 0);
    blockedThreatsPerSec += blockedRps;

    let utilization = 0;
    let latencyMs = node.config.baseLatencyMs ?? 18;
    let errorRate = 0;
    let throttledRate = 0;
    let nodeTpm = 0;
    let monthlyCost = node.config.baseMonthlyCost ?? 0;
    const cacheHit = effectiveHitRateByNode.get(node.id) ?? 0;

    if (offline) {
      nodeStates[node.id] = {
        nodeId: node.id,
        rps: 0,
        tpm: 0,
        utilization: 0,
        latencyMs: 0,
        errorRate: hasFallback ? 0.02 : 1,
        throttledRate: 0,
        cacheHitRate: 0,
        monthlyCost: Math.round(monthlyCost * 0.5),
        blockedRps: 0,
        status: 'offline',
      };
      monthlyCloudCost += monthlyCost * 0.5;
      continue;
    }

    if (node.type === 'bedrock' || node.type === 'bedrock_fallback') {
      const model =
        BEDROCK_MODELS[
          node.config.model ?? (node.type === 'bedrock_fallback' ? 'claude-haiku' : 'claude-sonnet')
        ];
      const inTok = node.config.avgInputTokens ?? 2800;
      const outTok = node.config.avgOutputTokens ?? 650;
      const quotaFactor = chaos.quotaStorm && node.type === 'bedrock' ? 0.25 : 1.0;
      const tpmLimit = (node.config.tpmLimit ?? model.defaultTpmLimit) * quotaFactor;

      const effectiveRps =
        node.type === 'bedrock'
          ? Math.max(0, rawRps - (chaos.crossRegionRouter && hasFallback ? rawRps * 0.65 : 0))
          : rawRps;
      const demandedTpm = effectiveRps * 60 * (inTok + outTok);
      utilization = tpmLimit > 0 ? demandedTpm / tpmLimit : 0;

      if (utilization > 1.0) {
        const rawThrottle = Math.min(0.95, (utilization - 1) / utilization);
        throttledRate = hasFallback ? rawThrottle * 0.22 : rawThrottle;
        errorRate = throttledRate;
      }

      const servedRps = effectiveRps * (1 - throttledRate);
      nodeTpm = servedRps * 60 * (inTok + outTok);
      totalTpm += nodeTpm;

      const promptCacheActive = Boolean(node.config.promptCaching) || chaos.promptCacheBoost;
      const ttft = model.ttftMs * (promptCacheActive ? 0.58 : 1);
      const decodeMs = (outTok / model.decodeTokPerSec) * 1000 * 0.35;
      const queuePenalty = utilization > 0.8 ? (utilization - 0.8) * 1800 : 0;
      latencyMs = Math.round(ttft + decodeMs + queuePenalty);

      const monthlyReqs = servedRps * EFFECTIVE_ACTIVE_SECONDS_PER_MONTH;
      const effectiveInPrice = promptCacheActive
        ? model.inputPer1M * (0.35 + 0.65 * (1 - model.cachedInputDiscount))
        : model.inputPer1M;
      const tokenCost =
        ((monthlyReqs * inTok) / 1_000_000) * effectiveInPrice +
        ((monthlyReqs * outTok) / 1_000_000) * model.outputPer1M;

      monthlyCost += tokenCost;
      monthlyLlmCost += tokenCost;
      if (node.config.baseMonthlyCost) monthlyCloudCost += node.config.baseMonthlyCost;

      if (node.type === 'bedrock' && rawRps > 0) {
        totalLatencyPath += latencyMs;
        weightedThrottle = Math.max(weightedThrottle, throttledRate);
        weightedError = Math.max(weightedError, errorRate);
      } else if (node.type === 'bedrock_fallback' && rawRps > 0.3) {
        weightedThrottle = Math.max(weightedThrottle, throttledRate);
      }

      const status: NodeRuntimeState['status'] =
        node.type === 'bedrock_fallback' && rawRps < 0.2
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
        blockedRps: 0,
        status,
      };
    } else {
      const maxRps = node.config.maxRps ?? 500;
      utilization = maxRps > 0 ? rawRps / maxRps : 0;
      if (utilization > 1.0) {
        errorRate = Math.min(0.92, (utilization - 1) / utilization);
      }
      const queuePenalty = utilization > 0.75 ? (utilization - 0.75) * 620 : 0;
      latencyMs = Math.round((node.config.baseLatencyMs ?? 18) + queuePenalty);

      const variableCost =
        node.type === 'users'
          ? 0
          : rawRps * EFFECTIVE_ACTIVE_SECONDS_PER_MONTH * 0.0000018;
      monthlyCost += variableCost;
      monthlyCloudCost += monthlyCost;

      if (node.type === 'cache' || node.type === 'cdn') {
        totalCacheHit += cacheHit;
        cacheNodeCount += 1;
      }

      if (
        node.type !== 'users' &&
        node.type !== 'aurora' &&
        node.type !== 'dynamodb' &&
        node.type !== 's3' &&
        node.type !== 'acm' &&
        rawRps > 0
      ) {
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
        blockedRps,
        status,
      };
    }
  }

  const totalMonthlyCost = Math.round(monthlyCloudCost + monthlyLlmCost);
  const bedrockNodes = nodes.filter((n) => n.type === 'bedrock');
  let baselineLlm = 0;
  for (const ln of bedrockNodes) {
    const model = BEDROCK_MODELS[ln.config.model ?? 'claude-sonnet'];
    const inTok = ln.config.avgInputTokens ?? 2800;
    const outTok = ln.config.avgOutputTokens ?? 650;
    const reqs = legitRps * EFFECTIVE_ACTIVE_SECONDS_PER_MONTH;
    baselineLlm +=
      ((reqs * inTok) / 1_000_000) * model.inputPer1M +
      ((reqs * outTok) / 1_000_000) * model.outputPer1M;
  }
  const baselineMonthlyCost = Math.max(totalMonthlyCost, Math.round(monthlyCloudCost + baselineLlm));
  const monthlySavings = Math.max(0, baselineMonthlyCost - totalMonthlyCost);

  const p50LatencyMs = Math.max(35, Math.round(totalLatencyPath * 0.8));
  const p95LatencyMs = Math.max(
    75,
    Math.round(totalLatencyPath * (1.35 + weightedThrottle * 1.4 + weightedError * 1.2))
  );
  const avgCacheHit = cacheNodeCount > 0 ? totalCacheHit / cacheNodeCount : 0;

  const healthScore = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        100 -
          weightedError * 78 -
          weightedThrottle * 58 -
          Math.max(0, p95LatencyMs - 1600) / 70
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
    blockedThreatsPerSec,
    ddosActive: chaos.wafAttackWave,
    wafProtected,
    healthScore,
    nodeStates,
  };
}
