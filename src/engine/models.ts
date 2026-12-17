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
    name: 'Claude Opus 4',
    shortName: 'Claude Opus 4',
    provider: 'Amazon Bedrock',
    inputPer1M: 15.0,
    outputPer1M: 75.0,
    cachedInputDiscount: 0.9,
    ttftMs: 760,
    decodeTokPerSec: 48,
    defaultTpmLimit: 400_000,
    accentColor: '#d97706',
  },
  'claude-sonnet': {
    id: 'claude-sonnet',
    name: 'Claude Sonnet 4',
    shortName: 'Claude Sonnet 4',
    provider: 'Amazon Bedrock',
    inputPer1M: 3.0,
    outputPer1M: 15.0,
    cachedInputDiscount: 0.9,
    ttftMs: 410,
    decodeTokPerSec: 84,
    defaultTpmLimit: 800_000,
    accentColor: '#ea580c',
  },
  'claude-haiku': {
    id: 'claude-haiku',
    name: 'Claude Haiku 4',
    shortName: 'Claude Haiku 4',
    provider: 'Amazon Bedrock',
    inputPer1M: 0.8,
    outputPer1M: 4.0,
    cachedInputDiscount: 0.9,
    ttftMs: 175,
    decodeTokPerSec: 155,
    defaultTpmLimit: 2_000_000,
    accentColor: '#059669',
  },
  'nova-pro': {
    id: 'nova-pro',
    name: 'Amazon Nova Pro',
    shortName: 'Nova Pro',
    provider: 'Amazon Bedrock',
    inputPer1M: 0.8,
    outputPer1M: 3.2,
    cachedInputDiscount: 0.75,
    ttftMs: 260,
    decodeTokPerSec: 120,
    defaultTpmLimit: 1_600_000,
    accentColor: '#2563eb',
  },
  'nova-lite': {
    id: 'nova-lite',
    name: 'Amazon Nova Lite',
    shortName: 'Nova Lite',
    provider: 'Amazon Bedrock',
    inputPer1M: 0.06,
    outputPer1M: 0.24,
    cachedInputDiscount: 0.75,
    ttftMs: 140,
    decodeTokPerSec: 210,
    defaultTpmLimit: 4_000_000,
    accentColor: '#0284c7',
  },
};

export interface NodePaletteItem {
  type: NodeType;
  label: string;
  shortLabel: string;
  awsService: string;
  category:
    | 'Edge & Security'
    | 'Compute & Containers'
    | 'Messaging & Events'
    | 'GenAI (Bedrock)'
    | 'Data & Storage';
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
    label: 'Route 53 DNS',
    shortLabel: 'Route 53',
    awsService: 'Amazon Route 53',
    category: 'Edge & Security',
    shortDesc: 'Global DNS & traffic ingress',
    color: '#7c3aed',
    defaultConfig: { maxRps: 8000, baseLatencyMs: 8, baseMonthlyCost: 25 },
  },
  cdn: {
    type: 'cdn',
    label: 'CloudFront CDN',
    shortLabel: 'CloudFront',
    awsService: 'Amazon CloudFront',
    category: 'Edge & Security',
    shortDesc: 'Global edge caching & TLS termination',
    color: '#8b5cf6',
    defaultConfig: { maxRps: 4500, baseLatencyMs: 14, baseMonthlyCost: 210, cacheHitRate: 0.3 },
  },
  waf: {
    type: 'waf',
    label: 'AWS WAF + Shield',
    shortLabel: 'AWS WAF',
    awsService: 'AWS WAF & Shield',
    category: 'Edge & Security',
    shortDesc: 'Blocks L7 DDoS floods, bots & SQLi',
    color: '#e11d48',
    defaultConfig: { maxRps: 3000, baseLatencyMs: 10, baseMonthlyCost: 185, blockRate: 0.04 },
  },
  acm: {
    type: 'acm',
    label: 'ACM Certs / KMS',
    shortLabel: 'ACM / KMS',
    awsService: 'AWS Certificate Manager & KMS',
    category: 'Edge & Security',
    shortDesc: 'TLS 1.3 certs & envelope encryption keys',
    color: '#be123c',
    defaultConfig: { maxRps: 4000, baseLatencyMs: 6, baseMonthlyCost: 45 },
  },
  cognito: {
    type: 'cognito',
    label: 'Amazon Cognito',
    shortLabel: 'Cognito',
    awsService: 'Amazon Cognito',
    category: 'Edge & Security',
    shortDesc: 'User pools, OAuth2 & JWT auth',
    color: '#db2777',
    defaultConfig: { maxRps: 1800, baseLatencyMs: 16, baseMonthlyCost: 140 },
  },
  alb: {
    type: 'alb',
    label: 'App Load Balancer',
    shortLabel: 'ALB',
    awsService: 'Elastic Load Balancing (ALB)',
    category: 'Edge & Security',
    shortDesc: 'Multi-AZ Layer 7 HTTP/HTTPS balancer',
    color: '#6d28d9',
    defaultConfig: { maxRps: 1600, baseLatencyMs: 11, baseMonthlyCost: 155 },
  },
  apigw: {
    type: 'apigw',
    label: 'API Gateway',
    shortLabel: 'API GW',
    awsService: 'Amazon API Gateway',
    category: 'Edge & Security',
    shortDesc: 'Managed REST/HTTP API & throttling',
    color: '#a21caf',
    defaultConfig: { maxRps: 750, baseLatencyMs: 20, baseMonthlyCost: 230 },
  },
  ec2: {
    type: 'ec2',
    label: 'EC2 Auto Scaling',
    shortLabel: 'EC2 ASG',
    awsService: 'Amazon EC2 Auto Scaling',
    category: 'Compute & Containers',
    shortDesc: 'Multi-AZ web/app instance fleet',
    color: '#ea580c',
    defaultConfig: { maxRps: 420, baseLatencyMs: 24, baseMonthlyCost: 680 },
  },
  ecs: {
    type: 'ecs',
    label: 'ECS Fargate',
    shortLabel: 'ECS Fargate',
    awsService: 'Amazon ECS Fargate',
    category: 'Compute & Containers',
    shortDesc: 'Serverless container task cluster',
    color: '#f97316',
    defaultConfig: { maxRps: 480, baseLatencyMs: 28, baseMonthlyCost: 620 },
  },
  eks: {
    type: 'eks',
    label: 'Amazon EKS',
    shortLabel: 'EKS Cluster',
    awsService: 'Amazon EKS (Kubernetes)',
    category: 'Compute & Containers',
    shortDesc: 'Managed Kubernetes control plane + nodes',
    color: '#c2410c',
    defaultConfig: { maxRps: 950, baseLatencyMs: 22, baseMonthlyCost: 1120 },
  },
  compute: {
    type: 'compute',
    label: 'AWS Lambda',
    shortLabel: 'Lambda',
    awsService: 'AWS Lambda',
    category: 'Compute & Containers',
    shortDesc: 'Serverless event-driven functions',
    color: '#f59e0b',
    defaultConfig: { maxRps: 360, baseLatencyMs: 45, baseMonthlyCost: 340 },
  },
  sqs: {
    type: 'sqs',
    label: 'Amazon SQS',
    shortLabel: 'SQS Queue',
    awsService: 'Amazon SQS',
    category: 'Messaging & Events',
    shortDesc: 'Decoupled queue absorbing traffic spikes',
    color: '#ec4899',
    defaultConfig: { maxRps: 3500, baseLatencyMs: 12, baseMonthlyCost: 65 },
  },
  sns: {
    type: 'sns',
    label: 'Amazon SNS',
    shortLabel: 'SNS Topic',
    awsService: 'Amazon SNS',
    category: 'Messaging & Events',
    shortDesc: 'Pub/Sub fan-out notifications & events',
    color: '#d946ef',
    defaultConfig: { maxRps: 4000, baseLatencyMs: 10, baseMonthlyCost: 55 },
  },
  eventbridge: {
    type: 'eventbridge',
    label: 'EventBridge',
    shortLabel: 'EventBridge',
    awsService: 'Amazon EventBridge',
    category: 'Messaging & Events',
    shortDesc: 'Serverless event router & schema bus',
    color: '#c026d3',
    defaultConfig: { maxRps: 2800, baseLatencyMs: 14, baseMonthlyCost: 90 },
  },
  stepfunctions: {
    type: 'stepfunctions',
    label: 'Step Functions',
    shortLabel: 'Step Fn',
    awsService: 'AWS Step Functions',
    category: 'Messaging & Events',
    shortDesc: 'Visual distributed workflow state machine',
    color: '#be185d',
    defaultConfig: { maxRps: 1200, baseLatencyMs: 26, baseMonthlyCost: 180 },
  },
  kinesis: {
    type: 'kinesis',
    label: 'Kinesis Streams',
    shortLabel: 'Kinesis',
    awsService: 'Amazon Kinesis Data Streams',
    category: 'Messaging & Events',
    shortDesc: 'Real-time high-throughput data streaming',
    color: '#7e22ce',
    defaultConfig: { maxRps: 4500, baseLatencyMs: 15, baseMonthlyCost: 410 },
  },
  guardrail: {
    type: 'guardrail',
    label: 'Bedrock Guardrails',
    shortLabel: 'Guardrails',
    awsService: 'Amazon Bedrock Guardrails',
    category: 'GenAI (Bedrock)',
    shortDesc: 'PII redaction & prompt injection defense',
    color: '#e11d48',
    defaultConfig: { maxRps: 380, baseLatencyMs: 42, baseMonthlyCost: 420, blockRate: 0.04 },
  },
  bedrock: {
    type: 'bedrock',
    label: 'Amazon Bedrock',
    shortLabel: 'Bedrock',
    awsService: 'Amazon Bedrock',
    category: 'GenAI (Bedrock)',
    shortDesc: 'Managed Claude & Nova foundation models',
    color: '#059669',
    defaultConfig: {
      model: 'claude-sonnet',
      tpmLimit: 650_000,
      avgInputTokens: 3000,
      avgOutputTokens: 650,
      promptCaching: false,
      baseMonthlyCost: 0,
    },
  },
  bedrock_fallback: {
    type: 'bedrock_fallback',
    label: 'Bedrock Cross-Region',
    shortLabel: 'Bedrock West',
    awsService: 'Bedrock Cross-Region Inference',
    category: 'GenAI (Bedrock)',
    shortDesc: 'Multi-region failover profile (us-west-2)',
    color: '#0d9488',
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
    label: 'ElastiCache Redis',
    shortLabel: 'ElastiCache',
    awsService: 'Amazon ElastiCache (Redis)',
    category: 'Data & Storage',
    shortDesc: 'Sub-ms Redis cache absorbing read load',
    color: '#0284c7',
    defaultConfig: { maxRps: 2200, baseLatencyMs: 8, baseMonthlyCost: 360, cacheHitRate: 0.4 },
  },
  opensearch: {
    type: 'opensearch',
    label: 'OpenSearch Vector',
    shortLabel: 'OpenSearch',
    awsService: 'Amazon OpenSearch Serverless',
    category: 'Data & Storage',
    shortDesc: 'Vector search engine for RAG & logs',
    color: '#0891b2',
    defaultConfig: { maxRps: 320, baseLatencyMs: 58, baseMonthlyCost: 880 },
  },
  dynamodb: {
    type: 'dynamodb',
    label: 'DynamoDB',
    shortLabel: 'DynamoDB',
    awsService: 'Amazon DynamoDB',
    category: 'Data & Storage',
    shortDesc: 'Single-digit ms NoSQL serverless DB',
    color: '#2563eb',
    defaultConfig: { maxRps: 1800, baseLatencyMs: 10, baseMonthlyCost: 280 },
  },
  aurora: {
    type: 'aurora',
    label: 'Aurora PostgreSQL',
    shortLabel: 'Aurora PG',
    awsService: 'Amazon Aurora PostgreSQL',
    category: 'Data & Storage',
    shortDesc: 'Multi-AZ Serverless v2 Postgres cluster',
    color: '#1d4ed8',
    defaultConfig: { maxRps: 450, baseLatencyMs: 18, baseMonthlyCost: 790 },
  },
  s3: {
    type: 's3',
    label: 'Amazon S3',
    shortLabel: 'S3 Bucket',
    awsService: 'Amazon S3',
    category: 'Data & Storage',
    shortDesc: 'Durable object storage & data lake',
    color: '#16a34a',
    defaultConfig: { maxRps: 4000, baseLatencyMs: 22, baseMonthlyCost: 110 },
  },
};
