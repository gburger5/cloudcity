import type { Blueprint, CityEdge, CityNode, NodeType } from '../types/city';
import { NODE_CATALOG } from './models';

export const SAMPLE_TERRAFORM = `# Paste any Terraform (.tf) file to turn it into a playable CloudCity
resource "aws_cloudfront_distribution" "edge" {
  enabled = true
}

resource "aws_apigatewayv2_api" "claude_gateway" {
  name          = "enterprise-ai-gateway"
  protocol_type = "HTTP"
}

resource "aws_bedrock_guardrail" "zdr_firewall" {
  name = "hipaa-pii-guardrail"
}

resource "aws_elasticache_cluster" "semantic_cache" {
  cluster_id = "prompt-semantic-cache"
  engine     = "redis"
}

resource "aws_lambda_function" "agent_orchestrator" {
  function_name = "strands-agent-core"
  runtime       = "nodejs22.x"
}

resource "aws_opensearch_domain" "rag_vectors" {
  domain_name = "legal-rag-knowledge"
}

resource "aws_bedrock_provisioned_model_throughput" "claude_sonnet" {
  model_arn = "anthropic.claude-sonnet-4"
}

resource "aws_rds_cluster" "audit_aurora" {
  cluster_identifier = "compliance-audit-aurora"
  engine             = "aurora-postgresql"
}`;

export const SAMPLE_CDK = `// Paste any AWS CDK TypeScript/Python stack
const api = new apigateway.RestApi(this, 'EnterpriseAIGateway');
const cache = new elasticache.CfnCacheCluster(this, 'SemanticRedisCache');
const orchestrator = new lambda.Function(this, 'AgentOrchestratorFn', {
  runtime: lambda.Runtime.NODEJS_22_X,
});
const knowledgeBase = new opensearch.Domain(this, 'RagKnowledgeBase');
const bedrockModel = new bedrock.FoundationModel(this, 'ClaudeSonnetEndpoint');
const auditDb = new rds.DatabaseCluster(this, 'AuditLedgerAurora');`;

interface RawParsedResource {
  type: NodeType;
  label: string;
  sublabel: string;
  rawKind: string;
}

function mapTerraformResource(tfType: string, name: string): RawParsedResource | null {
  const t = tfType.toLowerCase();
  const cleanName = name.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

  if (t.includes('cloudfront')) return { type: 'cdn', label: cleanName, sublabel: tfType, rawKind: tfType };
  if (t.includes('apigateway') || t.includes('api_gateway') || t.includes('lb') || t.includes('alb'))
    return { type: 'apigw', label: cleanName, sublabel: tfType, rawKind: tfType };
  if (t.includes('guardrail') || t.includes('waf'))
    return { type: 'guardrail', label: cleanName, sublabel: tfType, rawKind: tfType };
  if (t.includes('elasticache') || t.includes('redis') || t.includes('dax'))
    return { type: 'cache', label: cleanName, sublabel: tfType, rawKind: tfType };
  if (t.includes('bedrock_agent') || (t.includes('lambda') && name.toLowerCase().includes('agent')))
    return { type: 'agent', label: cleanName, sublabel: tfType, rawKind: tfType };
  if (t.includes('bedrock') || t.includes('sagemaker'))
    return { type: 'llm', label: cleanName, sublabel: 'Amazon Bedrock', rawKind: tfType };
  if (t.includes('lambda') || t.includes('ecs') || t.includes('eks') || t.includes('instance'))
    return { type: 'compute', label: cleanName, sublabel: tfType, rawKind: tfType };
  if (t.includes('opensearch') || t.includes('pinecone') || t.includes('qdrant'))
    return { type: 'vectordb', label: cleanName, sublabel: tfType, rawKind: tfType };
  if (t.includes('rds') || t.includes('aurora') || t.includes('dynamodb') || t.includes('db_instance'))
    return { type: 'database', label: cleanName, sublabel: tfType, rawKind: tfType };
  return null;
}

function mapCdkConstruct(construct: string, name: string): RawParsedResource | null {
  const c = construct.toLowerCase();
  if (c.includes('cloudfront') || c.includes('distribution'))
    return { type: 'cdn', label: name, sublabel: construct, rawKind: construct };
  if (c.includes('apigateway') || c.includes('restapi') || c.includes('httpapi'))
    return { type: 'apigw', label: name, sublabel: construct, rawKind: construct };
  if (c.includes('guardrail') || c.includes('waf'))
    return { type: 'guardrail', label: name, sublabel: construct, rawKind: construct };
  if (c.includes('elasticache') || c.includes('redis'))
    return { type: 'cache', label: name, sublabel: construct, rawKind: construct };
  if (c.includes('agent') || (c.includes('lambda') && name.toLowerCase().includes('agent')))
    return { type: 'agent', label: name, sublabel: construct, rawKind: construct };
  if (c.includes('bedrock') || c.includes('foundationmodel'))
    return { type: 'llm', label: name, sublabel: 'Amazon Bedrock', rawKind: construct };
  if (c.includes('lambda') || c.includes('function') || c.includes('ecs') || c.includes('fargate'))
    return { type: 'compute', label: name, sublabel: construct, rawKind: construct };
  if (c.includes('opensearch') || c.includes('vector'))
    return { type: 'vectordb', label: name, sublabel: construct, rawKind: construct };
  if (c.includes('rds') || c.includes('database') || c.includes('dynamodb') || c.includes('table'))
    return { type: 'database', label: name, sublabel: construct, rawKind: construct };
  return null;
}

const TIER_COLUMN: Record<NodeType, number> = {
  users: 1,
  cdn: 2,
  apigw: 3,
  guardrail: 5,
  cache: 5,
  compute: 6,
  agent: 6,
  vectordb: 8,
  database: 8,
  llm: 9,
  fallback: 11,
};

/**
 * Parses Terraform (.tf), AWS CDK (.ts/.py), or CloudCity JSON into a playable Blueprint.
 */
export function parseInfrastructureToBlueprint(input: string, title = 'Imported Architecture'): Blueprint {
  const trimmed = input.trim();

  // 1. Direct CloudCity JSON import (from CLI scanner or export)
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed.nodes) && Array.isArray(parsed.edges)) {
        return {
          id: `imported-${Date.now()}`,
          name: parsed.name || title,
          tagline: parsed.tagline || 'Imported from CloudCity JSON / AWS Scanner',
          badge: parsed.badge || 'Imported',
          baseRps: parsed.baseRps || 30,
          nodes: parsed.nodes,
          edges: parsed.edges,
        };
      }
    } catch {
      // fall through to IaC parsers
    }
  }

  const found: RawParsedResource[] = [];

  // 2. Terraform resource blocks
  const tfRegex = /resource\s+"([^"]+)"\s+"([^"]+)"/g;
  let match: RegExpExecArray | null;
  while ((match = tfRegex.exec(trimmed)) !== null) {
    const mapped = mapTerraformResource(match[1], match[2]);
    if (mapped) found.push(mapped);
  }

  // 3. AWS CDK constructs (TS: new foo.Bar(this, 'Name') or Python: foo.Bar(self, "Name"))
  if (found.length === 0) {
    const cdkRegex = /(?:new\s+)?([a-zA-Z0-9_]+\.[a-zA-Z0-9_]+)\s*\(\s*(?:this|self)\s*,\s*['"]([^'"]+)['"]/g;
    while ((match = cdkRegex.exec(trimmed)) !== null) {
      const mapped = mapCdkConstruct(match[1], match[2]);
      if (mapped) found.push(mapped);
    }
  }

  if (found.length === 0) {
    throw new Error(
      'No recognized Terraform resources, CDK constructs, or CloudCity JSON found. Try one of the sample templates!'
    );
  }

  // Build nodes with automatic isometric tier layout
  const nodes: CityNode[] = [
    {
      id: 'imp-users',
      type: 'users',
      label: 'Incoming Traffic',
      sublabel: 'Simulated Load',
      gx: 1,
      gy: 4,
      config: { ...NODE_CATALOG.users.defaultConfig },
    },
  ];

  const colCounts = new Map<number, number>();
  found.forEach((res, idx) => {
    const col = TIER_COLUMN[res.type] ?? 6;
    const count = colCounts.get(col) ?? 0;
    colCounts.set(col, count + 1);
    const gy = Math.min(7, Math.max(1, 2 + count * 2 + (idx % 2 === 0 ? 0 : 1)));

    nodes.push({
      id: `imp-${idx + 1}`,
      type: res.type,
      label: res.label,
      sublabel: res.sublabel,
      gx: col,
      gy,
      config: { ...NODE_CATALOG[res.type].defaultConfig },
    });
  });

  // Auto-add failover LLM if an LLM exists but no fallback exists
  const llmNode = nodes.find((n) => n.type === 'llm');
  if (llmNode && !nodes.some((n) => n.type === 'fallback')) {
    nodes.push({
      id: 'imp-fallback',
      type: 'fallback',
      label: 'Cross-Region Failover',
      sublabel: 'Auto-Added Resilience',
      gx: 11,
      gy: Math.min(7, llmNode.gy + 1),
      config: { ...NODE_CATALOG.fallback.defaultConfig },
    });
  }

  // Infer directed edges across tiers
  const edges: CityEdge[] = [];
  const byTier = [...nodes].sort((a, b) => a.gx - b.gx);
  const tiers = Array.from(new Set(byTier.map((n) => n.gx))).sort((a, b) => a - b);

  let edgeIdx = 1;
  for (let i = 0; i < tiers.length - 1; i++) {
    const currTier = byTier.filter((n) => n.gx === tiers[i] && n.type !== 'fallback');
    const nextTier = byTier.filter((n) => n.gx === tiers[i + 1] && n.type !== 'fallback');
    for (const src of currTier) {
      for (const dst of nextTier) {
        if (src.type === 'database' || src.type === 'vectordb') continue;
        edges.push({
          id: `ie-${edgeIdx++}`,
          from: src.id,
          to: dst.id,
          kind: dst.type === 'vectordb' ? 'rag' : dst.type === 'database' ? 'audit' : 'primary',
        });
      }
    }
  }

  // Connect LLM to fallback
  const fbNode = nodes.find((n) => n.type === 'fallback');
  if (llmNode && fbNode) {
    edges.push({
      id: `ie-${edgeIdx++}`,
      from: llmNode.id,
      to: fbNode.id,
      kind: 'fallback',
      label: 'Failover',
    });
  }

  return {
    id: `imported-${Date.now()}`,
    name: title,
    tagline: `Parsed ${found.length} infrastructure resources into a live simulation`,
    badge: 'IaC Import',
    baseRps: 28,
    nodes,
    edges,
  };
}

/**
 * Generates clean starter Terraform HCL from the current CloudCity architecture.
 */
export function exportBlueprintToTerraform(nodes: CityNode[], name: string): string {
  const lines: string[] = [
    `# Generated by CloudCity — ${name}`,
    `# https://github.com/gabeburger/cloudcity`,
    ``,
    `terraform {`,
    `  required_providers {`,
    `    aws = { source = "hashicorp/aws", version = "~> 5.0" }`,
    `  }`,
    `}`,
    ``,
  ];

  for (const n of nodes) {
    if (n.type === 'users') continue;
    const slug = n.label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || n.id;

    switch (n.type) {
      case 'cdn':
        lines.push(`resource "aws_cloudfront_distribution" "${slug}" {\n  enabled = true\n  comment = "${n.label}"\n}\n`);
        break;
      case 'apigw':
        lines.push(`resource "aws_apigatewayv2_api" "${slug}" {\n  name          = "${slug}"\n  protocol_type = "HTTP"\n}\n`);
        break;
      case 'guardrail':
        lines.push(`resource "aws_bedrock_guardrail" "${slug}" {\n  name                      = "${slug}"\n  blocked_input_messaging   = "Blocked by CloudCity ZDR Policy"\n  blocked_outputs_messaging = "Redacted"\n}\n`);
        break;
      case 'cache':
        lines.push(`resource "aws_elasticache_cluster" "${slug}" {\n  cluster_id = "${slug}"\n  engine     = "redis"\n  node_type  = "cache.r7g.large"\n}\n`);
        break;
      case 'compute':
      case 'agent':
        lines.push(`resource "aws_lambda_function" "${slug}" {\n  function_name = "${slug}"\n  runtime       = "nodejs22.x"\n  handler       = "index.handler"\n}\n`);
        break;
      case 'vectordb':
        lines.push(`resource "aws_opensearchserverless_collection" "${slug}" {\n  name = "${slug}"\n  type = "VECTORSEARCH"\n}\n`);
        break;
      case 'database':
        lines.push(`resource "aws_rds_cluster" "${slug}" {\n  cluster_identifier = "${slug}"\n  engine             = "aurora-postgresql"\n}\n`);
        break;
      case 'llm':
      case 'fallback':
        lines.push(`# LLM Endpoint: ${n.label} (${n.config.model ?? 'claude-sonnet'} · TPM Limit: ${(n.config.tpmLimit ?? 800000).toLocaleString()})\nresource "aws_bedrock_inference_profile" "${slug}" {\n  name = "${slug}"\n}\n`);
        break;
    }
  }

  return lines.join('\n');
}
