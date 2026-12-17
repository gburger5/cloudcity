export type NodeType =
  | 'users'
  | 'cdn'
  | 'apigw'
  | 'guardrail'
  | 'cache'
  | 'compute'
  | 'agent'
  | 'llm'
  | 'vectordb'
  | 'database'
  | 'fallback';

export type LLMModelId =
  | 'claude-opus'
  | 'claude-sonnet'
  | 'claude-haiku'
  | 'gpt-4o'
  | 'gpt-4o-mini'
  | 'gemini-pro'
  | 'gemini-flash';

export interface CityNode {
  id: string;
  type: NodeType;
  label: string;
  sublabel?: string;
  /** Grid coordinates in isometric space (0..11) */
  gx: number;
  gy: number;
  /** Node-specific configuration */
  config: {
    model?: LLMModelId;
    provider?: 'Bedrock' | 'Anthropic' | 'OpenAI' | 'Vertex' | 'AWS' | 'Multi-Cloud';
    /** Max Requests Per Second before saturation (for infra) */
    maxRps?: number;
    /** Tokens Per Minute limit (for LLM nodes) */
    tpmLimit?: number;
    /** Average input tokens per request */
    avgInputTokens?: number;
    /** Average output tokens per request */
    avgOutputTokens?: number;
    /** Cache hit ratio (0..0.95) for cache nodes or prompt caching */
    cacheHitRate?: number;
    /** Prompt caching enabled on LLM node */
    promptCaching?: boolean;
    /** Block rate (0..0.2) for guardrails (PII / prompt injection) */
    blockRate?: number;
    /** Base latency in ms */
    baseLatencyMs?: number;
    /** Base fixed monthly infra cost ($) */
    baseMonthlyCost?: number;
    /** Whether node is manually killed/offline */
    offline?: boolean;
    /** Whether node is a failover target */
    isFallback?: boolean;
    /** Smart routing enabled (routes 70% to fast/cheap tier) */
    smartRouting?: boolean;
    /** Region tag */
    region?: string;
  };
}

export interface CityEdge {
  id: string;
  from: string;
  to: string;
  kind?: 'primary' | 'fallback' | 'rag' | 'audit';
  label?: string;
}

export interface Blueprint {
  id: string;
  name: string;
  tagline: string;
  badge: string;
  baseRps: number;
  nodes: CityNode[];
  edges: CityEdge[];
}

export interface NodeRuntimeState {
  nodeId: string;
  rps: number;
  tpm: number;
  utilization: number; // 0..1.5+
  latencyMs: number;
  errorRate: number; // 0..1
  throttledRate: number; // 0..1 (429s)
  cacheHitRate: number; // 0..1
  monthlyCost: number;
  status: 'healthy' | 'warning' | 'critical' | 'offline' | 'standby';
}

export interface SimMetrics {
  totalRps: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  errorRate: number;
  throttleRate: number;
  cacheHitRate: number;
  totalTpm: number;
  monthlyCloudCost: number;
  monthlyLlmCost: number;
  totalMonthlyCost: number;
  baselineMonthlyCost: number;
  monthlySavings: number;
  blockedThreatsPerMin: number;
  healthScore: number; // 0..100
  nodeStates: Record<string, NodeRuntimeState>;
}

export type PacketKind = 'normal' | 'token' | 'cache-hit' | 'error' | 'blocked' | 'failover';

export interface Packet {
  id: number;
  edgeId: string;
  fromId: string;
  toId: string;
  progress: number; // 0..1
  speed: number;
  kind: PacketKind;
}

export interface SimEvent {
  id: string;
  timestamp: string;
  severity: 'info' | 'warn' | 'critical' | 'success';
  message: string;
}

export interface ChaosState {
  trafficMultiplier: number; // 0.5 .. 20
  quotaStorm: boolean;
  primaryOutage: boolean;
  semanticCacheBoost: boolean;
  smartRouterBoost: boolean;
  promptInjectionWave: boolean;
}
