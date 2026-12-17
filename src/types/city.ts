export type NodeType =
  | 'users'
  | 'cdn'
  | 'waf'
  | 'acm'
  | 'cognito'
  | 'alb'
  | 'apigw'
  | 'cache'
  | 'compute'
  | 'ec2'
  | 'ecs'
  | 'eks'
  | 'sqs'
  | 'sns'
  | 'eventbridge'
  | 'stepfunctions'
  | 'kinesis'
  | 'guardrail'
  | 'bedrock'
  | 'bedrock_fallback'
  | 'opensearch'
  | 'dynamodb'
  | 'aurora'
  | 's3';

export type LLMModelId =
  | 'claude-opus'
  | 'claude-sonnet'
  | 'claude-haiku'
  | 'nova-pro'
  | 'nova-lite';

export interface CityNode {
  id: string;
  type: NodeType;
  label: string;
  sublabel?: string;
  gx: number;
  gy: number;
  config: {
    model?: LLMModelId;
    maxRps?: number;
    tpmLimit?: number;
    avgInputTokens?: number;
    avgOutputTokens?: number;
    cacheHitRate?: number;
    promptCaching?: boolean;
    blockRate?: number;
    baseLatencyMs?: number;
    baseMonthlyCost?: number;
    offline?: boolean;
    isFallback?: boolean;
    smartRouting?: boolean;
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
  region: string;
  baseRps: number;
  nodes: CityNode[];
  edges: CityEdge[];
}

export interface NodeRuntimeState {
  nodeId: string;
  rps: number;
  tpm: number;
  utilization: number;
  latencyMs: number;
  errorRate: number;
  throttledRate: number;
  cacheHitRate: number;
  monthlyCost: number;
  blockedRps: number;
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
  blockedThreatsPerSec: number;
  ddosActive: boolean;
  wafProtected: boolean;
  healthScore: number;
  nodeStates: Record<string, NodeRuntimeState>;
}

export interface SimEvent {
  id: string;
  timestamp: string;
  severity: 'info' | 'warn' | 'critical' | 'success';
  message: string;
}

export interface ChaosState {
  trafficMultiplier: number;
  quotaStorm: boolean;
  primaryOutage: boolean;
  promptCacheBoost: boolean;
  crossRegionRouter: boolean;
  wafAttackWave: boolean;
}
