import type { LLMModelId, NodeType } from '../types/city';

export interface LLMModelSpec {
  id: LLMModelId;
  name: string;
  shortName: string;
  provider: string;
  inputPer1M: number;
  outputPer1M: number;
  cachedInputDiscount: number;
  ttftMs: number;
  decodeTokPerSec: number;
  defaultTpmLimit: number;
  accentColor: string;
}

export const BEDROCK_MODELS: Record<LLMModelId, LLMModelSpec> = {
  'claude-opus': {
    id: 'claude-opus',
    name: 'Claude Opus 4 (Bedrock)',
    shortName: 'Claude Opus 4',
    provider: 'Amazon Bedrock',
    inputPer1M: 15.0,
    outputPer1M: 75.0,
    cachedInputDiscount: 0.9,
    ttftMs: 760,
    decodeTokPerSec: 48,
    defaultTpmLimit: 400_000,
    accentColor: '#f59e0b',
  },
  'claude-sonnet': {
    id: 'claude-sonnet',
    name: 'Claude Sonnet 4 (Bedrock)',
    shortName: 'Claude Sonnet 4',
    provider: 'Amazon Bedrock',
    inputPer1M: 3.0,
    outputPer1M: 15.0,
    cachedInputDiscount: 0.9,
    ttftMs: 410,
    decodeTokPerSec: 84,
    defaultTpmLimit: 800_000,
    accentColor: '#fb923c',
  },
  'claude-haiku': {
    id: 'claude-haiku',
    name: 'Claude Haiku 4 (Bedrock)',
    shortName: 'Claude Haiku 4',
    provider: 'Amazon Bedrock',
    inputPer1M: 0.8,
    outputPer1M: 4.0,
    cachedInputDiscount: 0.9,
    ttftMs: 175,
    decodeTokPerSec: 155,
    defaultTpmLimit: 2_000_000,
    accentColor: '#34d399',
  },
  'nova-pro': {
    id: 'nova-pro',
    name: 'Amazon Nova Pro (Bedrock)',
    shortName: 'Nova Pro',
    provider: 'Amazon Bedrock',
    inputPer1M: 0.8,
    outputPer1M: 3.2,
    cachedInputDiscount: 0.75,
    ttftMs: 260,
    decodeTokPerSec: 120,
    defaultTpmLimit: 1_600_000,
    accentColor: '#38bdf8',
  },
  'nova-lite': {
    id: 'nova-lite',
    name: 'Amazon Nova Lite (Bedrock)',
    shortName: 'Nova Lite',
    provider: 'Amazon Bedrock',
    inputPer1M: 0.06,
    outputPer1M: 0.24,
    cachedInputDiscount: 0.75,
    ttftMs: 140,
    decodeTokPerSec: 210,
    defaultTpmLimit: 4_000_000,
    accentColor: '#60a5fa',
  },
};

export interface NodePaletteItem {
  type: NodeType;
  label: string;
  awsService: string;
  category: 'Edge & Network' | 'Compute & Integration' | 'GenAI (Bedrock)' | 'Data & Storage';
  shortDesc: string;
  color: string;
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

export const AWS_SERVICE_CATALOG: Record<NodeType, NodePaletteItem> = {
  users: {
    type: 'users',
    label: 'Route 53 / Clients',
    awsService: 'Amazon Route 53',
    category: 'Edge & Network',
    shortDesc: 'Incoming DNS & user traffic ingress',
    color: '#38bdf8',
    defaultConfig: { maxRps: 5000, baseLatencyMs: 8, baseMonthlyCost: 25 },
  },
  cdn: {
    type: 'cdn',
    label: 'Amazon CloudFront',
    awsService: 'Amazon CloudFront',
    category: 'Edge & Network',
    shortDesc: 'Global edge CDN distribution & caching',
    color: '#818cf8',
    defaultConfig: { maxRps: 3500, baseLatencyMs: 16, baseMonthlyCost: 190, cacheHitRate: 0.28 },
  },
  waf: {
    type: 'waf',
    label: 'AWS WAF',
    awsService: 'AWS WAF',
    category: 'Edge & Network',
    shortDesc: 'L7 web firewall, DDoS & bot mitigation',
    color: '#f43f5e',
    defaultConfig: { maxRps: 1800, baseLatencyMs: 12, baseMonthlyCost: 160, blockRate: 0.03 },
  },
  alb: {
    type: 'alb',
    label: 'Application Load Balancer',
    awsService: 'Elastic Load Balancing (ALB)',
    category: 'Edge & Network',
    shortDesc: 'Multi-AZ Layer 7 HTTP/HTTPS load balancer',
    color: '#a855f7',
    defaultConfig: { maxRps: 2400, baseLatencyMs: 11, baseMonthlyCost: 145 },
  },
  apigw: {
    type: 'apigw',
    label: 'Amazon API Gateway',
    awsService: 'Amazon API Gateway',
    category: 'Edge & Network',
    shortDesc: 'Managed REST / HTTP API routing & throttling',
    color: '#e879f9',
    defaultConfig: { maxRps: 850, baseLatencyMs: 22, baseMonthlyCost: 240 },
  },
  compute: {
    type: 'compute',
    label: 'AWS Lambda',
    awsService: 'AWS Lambda',
    category: 'Compute & Integration',
    shortDesc: 'Serverless event-driven compute functions',
    color: '#f97316',
    defaultConfig: { maxRps: 500, baseLatencyMs: 48, baseMonthlyCost: 380 },
  },
  ec2: {
    type: 'ec2',
    label: 'EC2 Auto Scaling',
    awsService: 'Amazon EC2 Auto Scaling',
    category: 'Compute & Integration',
    shortDesc: 'Multi-AZ web/app fleet behind ALB',
    color: '#ea580c',
    defaultConfig: { maxRps: 900, baseLatencyMs: 26, baseMonthlyCost: 780 },
  },
  ecs: {
    type: 'ecs',
    label: 'Amazon ECS Fargate',
    awsService: 'Amazon ECS',
    category: 'Compute & Integration',
    shortDesc: 'Serverless container cluster for APIs & gateways',
    color: '#fb923c',
    defaultConfig: { maxRps: 650, baseLatencyMs: 32, baseMonthlyCost: 620 },
  },
  sqs: {
    type: 'sqs',
    label: 'Amazon SQS',
    awsService: 'Amazon SQS',
    category: 'Compute & Integration',
    shortDesc: 'Decoupled message queue & burst buffering',
    color: '#ec4899',
    defaultConfig: { maxRps: 2400, baseLatencyMs: 14, baseMonthlyCost: 65 },
  },
  guardrail: {
    type: 'guardrail',
    label: 'Bedrock Guardrails',
    awsService: 'Amazon Bedrock Guardrails',
    category: 'GenAI (Bedrock)',
    shortDesc: 'PII redaction, denied topics & prompt attack filters',
    color: '#e11d48',
    defaultConfig: { maxRps: 450, baseLatencyMs: 42, baseMonthlyCost: 420, blockRate: 0.04 },
  },
  bedrock: {
    type: 'bedrock',
    label: 'Amazon Bedrock',
    awsService: 'Amazon Bedrock',
    category: 'GenAI (Bedrock)',
    shortDesc: 'Managed foundation models (Claude, Nova)',
    color: '#10b981',
    defaultConfig: {
      model: 'claude-sonnet',
      tpmLimit: 750_000,
      avgInputTokens: 3000,
      avgOutputTokens: 650,
      promptCaching: false,
      baseMonthlyCost: 0,
    },
  },
  bedrock_fallback: {
    type: 'bedrock_fallback',
    label: 'Bedrock Cross-Region',
    awsService: 'Bedrock Cross-Region Inference',
    category: 'GenAI (Bedrock)',
    shortDesc: 'Multi-region inference profile failover (us-west-2)',
    color: '#14b8a6',
    defaultConfig: {
      model: 'claude-haiku',
      tpmLimit: 2_200_000,
      avgInputTokens: 3000,
      avgOutputTokens: 650,
      promptCaching: true,
      isFallback: true,
      baseMonthlyCost: 0,
    },
  },
  cache: {
    type: 'cache',
    label: 'Amazon ElastiCache',
    awsService: 'Amazon ElastiCache (Redis)',
    category: 'Data & Storage',
    shortDesc: 'Sub-millisecond Redis response & session cache',
    color: '#06b6d4',
    defaultConfig: { maxRps: 1800, baseLatencyMs: 9, baseMonthlyCost: 360, cacheHitRate: 0.35 },
  },
  opensearch: {
    type: 'opensearch',
    label: 'OpenSearch Serverless',
    awsService: 'Amazon OpenSearch Serverless',
    category: 'Data & Storage',
    shortDesc: 'Vector engine for Bedrock Knowledge Bases (RAG)',
    color: '#2dd4bf',
    defaultConfig: { maxRps: 320, baseLatencyMs: 62, baseMonthlyCost: 880 },
  },
  dynamodb: {
    type: 'dynamodb',
    label: 'Amazon DynamoDB',
    awsService: 'Amazon DynamoDB',
    category: 'Data & Storage',
    shortDesc: 'Single-digit ms NoSQL state & session store',
    color: '#3b82f6',
    defaultConfig: { maxRps: 1400, baseLatencyMs: 11, baseMonthlyCost: 290 },
  },
  aurora: {
    type: 'aurora',
    label: 'Amazon Aurora',
    awsService: 'Amazon Aurora PostgreSQL',
    category: 'Data & Storage',
    shortDesc: 'Serverless v2 Postgres relational & audit ledger',
    color: '#2563eb',
    defaultConfig: { maxRps: 700, baseLatencyMs: 18, baseMonthlyCost: 740 },
  },
  s3: {
    type: 's3',
    label: 'Amazon S3',
    awsService: 'Amazon S3',
    category: 'Data & Storage',
    shortDesc: 'Durable object storage & RAG document corpus',
    color: '#22c55e',
    defaultConfig: { maxRps: 3000, baseLatencyMs: 24, baseMonthlyCost: 110 },
  },
};
