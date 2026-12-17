import type { LLMModelId, NodeType } from '../types/city';

export interface LLMModelSpec {
  id: LLMModelId;
  name: string;
  shortName: string;
  provider: 'Bedrock' | 'Anthropic' | 'OpenAI' | 'Vertex';
  inputPer1M: number; // USD
  outputPer1M: number; // USD
  cachedInputDiscount: number; // e.g. 0.90 = 90% off cached input
  ttftMs: number; // Time to First Token (ms)
  decodeTokPerSec: number;
  defaultTpmLimit: number;
  accentColor: string;
}

export const LLM_MODELS: Record<LLMModelId, LLMModelSpec> = {
  'claude-opus': {
    id: 'claude-opus',
    name: 'Claude Opus 4',
    shortName: 'Claude Opus',
    provider: 'Bedrock',
    inputPer1M: 15.0,
    outputPer1M: 75.0,
    cachedInputDiscount: 0.9,
    ttftMs: 780,
    decodeTokPerSec: 48,
    defaultTpmLimit: 400_000,
    accentColor: '#f59e0b',
  },
  'claude-sonnet': {
    id: 'claude-sonnet',
    name: 'Claude Sonnet 4',
    shortName: 'Claude Sonnet',
    provider: 'Bedrock',
    inputPer1M: 3.0,
    outputPer1M: 15.0,
    cachedInputDiscount: 0.9,
    ttftMs: 420,
    decodeTokPerSec: 82,
    defaultTpmLimit: 800_000,
    accentColor: '#fb923c',
  },
  'claude-haiku': {
    id: 'claude-haiku',
    name: 'Claude Haiku 4',
    shortName: 'Claude Haiku',
    provider: 'Bedrock',
    inputPer1M: 0.8,
    outputPer1M: 4.0,
    cachedInputDiscount: 0.9,
    ttftMs: 180,
    decodeTokPerSec: 155,
    defaultTpmLimit: 2_000_000,
    accentColor: '#fbbf24',
  },
  'gpt-4o': {
    id: 'gpt-4o',
    name: 'GPT-4o',
    shortName: 'GPT-4o',
    provider: 'OpenAI',
    inputPer1M: 2.5,
    outputPer1M: 10.0,
    cachedInputDiscount: 0.5,
    ttftMs: 460,
    decodeTokPerSec: 88,
    defaultTpmLimit: 800_000,
    accentColor: '#10b981',
  },
  'gpt-4o-mini': {
    id: 'gpt-4o-mini',
    name: 'GPT-4o Mini',
    shortName: 'GPT-4o Mini',
    provider: 'OpenAI',
    inputPer1M: 0.15,
    outputPer1M: 0.6,
    cachedInputDiscount: 0.5,
    ttftMs: 210,
    decodeTokPerSec: 140,
    defaultTpmLimit: 2_500_000,
    accentColor: '#34d399',
  },
  'gemini-pro': {
    id: 'gemini-pro',
    name: 'Gemini 2.5 Pro',
    shortName: 'Gemini Pro',
    provider: 'Vertex',
    inputPer1M: 1.25,
    outputPer1M: 10.0,
    cachedInputDiscount: 0.75,
    ttftMs: 520,
    decodeTokPerSec: 95,
    defaultTpmLimit: 1_000_000,
    accentColor: '#3b82f6',
  },
  'gemini-flash': {
    id: 'gemini-flash',
    name: 'Gemini 2.5 Flash',
    shortName: 'Gemini Flash',
    provider: 'Vertex',
    inputPer1M: 0.15,
    outputPer1M: 0.6,
    cachedInputDiscount: 0.75,
    ttftMs: 170,
    decodeTokPerSec: 180,
    defaultTpmLimit: 3_000_000,
    accentColor: '#60a5fa',
  },
};

export interface NodePaletteItem {
  type: NodeType;
  label: string;
  shortDesc: string;
  color: string;
  roofColor: string;
  height: number;
  defaultConfig: {
    maxRps?: number;
    baseLatencyMs?: number;
    baseMonthlyCost?: number;
    model?: LLMModelId;
    tpmLimit?: number;
    avgInputTokens?: number;
    avgOutputTokens?: number;
    cacheHitRate?: number;
    blockRate?: number;
    promptCaching?: boolean;
    isFallback?: boolean;
    smartRouting?: boolean;
  };
}

export const NODE_CATALOG: Record<NodeType, NodePaletteItem> = {
  users: {
    type: 'users',
    label: 'Users / Traffic',
    shortDesc: 'Incoming enterprise or web traffic portal',
    color: '#38bdf8',
    roofColor: '#7dd3fc',
    height: 36,
    defaultConfig: { maxRps: 5000, baseLatencyMs: 12, baseMonthlyCost: 0 },
  },
  cdn: {
    type: 'cdn',
    label: 'Edge CDN',
    shortDesc: 'CloudFront / Cloudflare edge acceleration',
    color: '#0ea5e9',
    roofColor: '#38bdf8',
    height: 54,
    defaultConfig: { maxRps: 3000, baseLatencyMs: 18, baseMonthlyCost: 180, cacheHitRate: 0.25 },
  },
  apigw: {
    type: 'apigw',
    label: 'API Gateway',
    shortDesc: 'Auth, routing, and rate limiting hub',
    color: '#6366f1',
    roofColor: '#818cf8',
    height: 46,
    defaultConfig: { maxRps: 800, baseLatencyMs: 22, baseMonthlyCost: 240 },
  },
  guardrail: {
    type: 'guardrail',
    label: 'AI Guardrail',
    shortDesc: 'Zero-data-retention, PII redaction & prompt firewall',
    color: '#ec4899',
    roofColor: '#f472b6',
    height: 52,
    defaultConfig: { maxRps: 450, baseLatencyMs: 45, baseMonthlyCost: 420, blockRate: 0.04 },
  },
  cache: {
    type: 'cache',
    label: 'Semantic Cache',
    shortDesc: 'Redis / embedding cache — slashes LLM spend & latency',
    color: '#06b6d4',
    roofColor: '#22d3ee',
    height: 42,
    defaultConfig: { maxRps: 1500, baseLatencyMs: 14, baseMonthlyCost: 340, cacheHitRate: 0.42 },
  },
  compute: {
    type: 'compute',
    label: 'Serverless / ECS',
    shortDesc: 'Lambda functions or ECS container cluster',
    color: '#8b5cf6',
    roofColor: '#a78bfa',
    height: 60,
    defaultConfig: { maxRps: 400, baseLatencyMs: 55, baseMonthlyCost: 580 },
  },
  agent: {
    type: 'agent',
    label: 'AI Agent Core',
    shortDesc: 'Multi-step orchestrator & MCP tool router',
    color: '#a855f7',
    roofColor: '#c084fc',
    height: 76,
    defaultConfig: { maxRps: 220, baseLatencyMs: 90, baseMonthlyCost: 650, smartRouting: false },
  },
  llm: {
    type: 'llm',
    label: 'LLM Endpoint',
    shortDesc: 'Frontier model (Bedrock Claude, GPT-4o, Gemini)',
    color: '#f59e0b',
    roofColor: '#fbbf24',
    height: 94,
    defaultConfig: {
      model: 'claude-sonnet',
      tpmLimit: 800_000,
      avgInputTokens: 2800,
      avgOutputTokens: 650,
      promptCaching: false,
      baseMonthlyCost: 0,
    },
  },
  vectordb: {
    type: 'vectordb',
    label: 'Vector DB (RAG)',
    shortDesc: 'OpenSearch / Pinecone semantic retrieval silos',
    color: '#14b8a6',
    roofColor: '#2dd4bf',
    height: 56,
    defaultConfig: { maxRps: 350, baseLatencyMs: 65, baseMonthlyCost: 890 },
  },
  database: {
    type: 'database',
    label: 'Database / Audit',
    shortDesc: 'Aurora PostgreSQL or DynamoDB state & audit logs',
    color: '#3b82f6',
    roofColor: '#60a5fa',
    height: 48,
    defaultConfig: { maxRps: 600, baseLatencyMs: 18, baseMonthlyCost: 720 },
  },
  fallback: {
    type: 'fallback',
    label: 'Failover LLM',
    shortDesc: 'Cross-region / secondary model failover monolith',
    color: '#10b981',
    roofColor: '#34d399',
    height: 82,
    defaultConfig: {
      model: 'claude-haiku',
      tpmLimit: 2_000_000,
      avgInputTokens: 2800,
      avgOutputTokens: 650,
      promptCaching: true,
      isFallback: true,
      baseMonthlyCost: 120,
    },
  },
};
