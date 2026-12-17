import type { Blueprint, CityEdge, CityNode, NodeType } from '../types/city';
import { AWS_SERVICE_CATALOG } from './models';

export const SAMPLE_TERRAFORM = `# Paste any Terraform (.tf) file to launch a 3D AWS CloudCity
resource "aws_cloudfront_distribution" "edge" {
  enabled = true
}

resource "aws_wafv2_web_acl" "edge_waf" {
  name  = "prod-edge-waf"
  scope = "CLOUDFRONT"
}

resource "aws_apigatewayv2_api" "bedrock_api" {
  name          = "enterprise-bedrock-api"
  protocol_type = "HTTP"
}

resource "aws_ecs_service" "gateway_fargate" {
  name        = "bedrock-gateway-fargate"
  launch_type = "FARGATE"
}

resource "aws_bedrock_guardrail" "prod_guardrail" {
  name = "bedrock-pii-guardrail"
}

resource "aws_elasticache_cluster" "redis_cache" {
  cluster_id = "bedrock-redis-cache"
  engine     = "redis"
}

resource "aws_opensearchserverless_collection" "kb_vectors" {
  name = "bedrock-knowledge-base"
  type = "VECTORSEARCH"
}

resource "aws_bedrock_inference_profile" "claude_sonnet" {
  name = "us.anthropic.claude-sonnet-4"
}

resource "aws_rds_cluster" "aurora_audit" {
  cluster_identifier = "aurora-audit-ledger"
  engine             = "aurora-postgresql"
}`;

export const SAMPLE_CDK = `// Paste any AWS CDK TypeScript or Python stack
const cdn = new cloudfront.Distribution(this, 'GlobalCloudFront');
const api = new apigateway.RestApi(this, 'EnterpriseBedrockAPI');
const fargate = new ecs.FargateService(this, 'GatewayFargateService');
const redis = new elasticache.CfnCacheCluster(this, 'ElastiCacheRedis');
const vectors = new opensearch.Domain(this, 'OpenSearchKnowledgeBase');
const model = new bedrock.FoundationModel(this, 'AmazonBedrockClaude');
const db = new rds.DatabaseCluster(this, 'AuroraPostgreSQL');`;

interface RawParsedResource {
  type: NodeType;
  label: string;
  sublabel: string;
}

function mapTerraformResource(tfType: string, name: string): RawParsedResource | null {
  const t = tfType.toLowerCase();
  const cleanName = name.replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

  if (t.includes('cloudfront')) return { type: 'cdn', label: cleanName, sublabel: 'Amazon CloudFront' };
  if (t.includes('waf')) return { type: 'waf', label: cleanName, sublabel: 'AWS WAF' };
  if (t.includes('alb') || t.includes('aws_lb'))
    return { type: 'alb', label: cleanName, sublabel: 'Application Load Balancer' };
  if (t.includes('apigateway') || t.includes('api_gateway'))
    return { type: 'apigw', label: cleanName, sublabel: 'Amazon API Gateway' };
  if (t.includes('guardrail')) return { type: 'guardrail', label: cleanName, sublabel: 'Bedrock Guardrails' };
  if (t.includes('elasticache') || t.includes('redis'))
    return { type: 'cache', label: cleanName, sublabel: 'Amazon ElastiCache' };
  if (t.includes('acm') || t.includes('kms'))
    return { type: 'acm', label: cleanName, sublabel: 'ACM / KMS' };
  if (t.includes('cognito'))
    return { type: 'cognito', label: cleanName, sublabel: 'Amazon Cognito' };
  if (t.includes('eks'))
    return { type: 'eks', label: cleanName, sublabel: 'Amazon EKS' };
  if (t.includes('sns'))
    return { type: 'sns', label: cleanName, sublabel: 'Amazon SNS' };
  if (t.includes('eventbridge') || t.includes('cloudwatch_event'))
    return { type: 'eventbridge', label: cleanName, sublabel: 'EventBridge' };
  if (t.includes('sfn') || t.includes('step'))
    return { type: 'stepfunctions', label: cleanName, sublabel: 'Step Functions' };
  if (t.includes('kinesis'))
    return { type: 'kinesis', label: cleanName, sublabel: 'Kinesis Streams' };
  if (t.includes('ecs') || t.includes('fargate'))
    return { type: 'ecs', label: cleanName, sublabel: 'Amazon ECS Fargate' };
  if (t.includes('sqs')) return { type: 'sqs', label: cleanName, sublabel: 'Amazon SQS' };
  if (t.includes('bedrock') || t.includes('sagemaker'))
    return { type: 'bedrock', label: cleanName, sublabel: 'Amazon Bedrock' };
  if (t.includes('autoscaling') || t.includes('aws_instance'))
    return { type: 'ec2', label: cleanName, sublabel: 'EC2 Auto Scaling' };
  if (t.includes('lambda')) return { type: 'compute', label: cleanName, sublabel: 'AWS Lambda' };
  if (t.includes('opensearch')) return { type: 'opensearch', label: cleanName, sublabel: 'OpenSearch Serverless' };
  if (t.includes('dynamodb')) return { type: 'dynamodb', label: cleanName, sublabel: 'Amazon DynamoDB' };
  if (t.includes('rds') || t.includes('aurora') || t.includes('db_instance'))
    return { type: 'aurora', label: cleanName, sublabel: 'Amazon Aurora' };
  if (t.includes('s3_bucket')) return { type: 's3', label: cleanName, sublabel: 'Amazon S3' };
  return null;
}

function mapCdkConstruct(construct: string, name: string): RawParsedResource | null {
  const c = construct.toLowerCase();
  if (c.includes('cloudfront') || c.includes('distribution'))
    return { type: 'cdn', label: name, sublabel: 'Amazon CloudFront' };
  if (c.includes('waf')) return { type: 'waf', label: name, sublabel: 'AWS WAF' };
  if (c.includes('apigateway') || c.includes('restapi') || c.includes('httpapi'))
    return { type: 'apigw', label: name, sublabel: 'Amazon API Gateway' };
  if (c.includes('guardrail')) return { type: 'guardrail', label: name, sublabel: 'Bedrock Guardrails' };
  if (c.includes('elasticache') || c.includes('redis'))
    return { type: 'cache', label: name, sublabel: 'Amazon ElastiCache' };
  if (c.includes('ecs') || c.includes('fargate'))
    return { type: 'ecs', label: name, sublabel: 'Amazon ECS Fargate' };
  if (c.includes('sqs') || c.includes('queue'))
    return { type: 'sqs', label: name, sublabel: 'Amazon SQS' };
  if (c.includes('bedrock') || c.includes('foundationmodel'))
    return { type: 'bedrock', label: name, sublabel: 'Amazon Bedrock' };
  if (c.includes('lambda') || c.includes('function'))
    return { type: 'compute', label: name, sublabel: 'AWS Lambda' };
  if (c.includes('opensearch')) return { type: 'opensearch', label: name, sublabel: 'OpenSearch Serverless' };
  if (c.includes('dynamodb') || c.includes('table'))
    return { type: 'dynamodb', label: name, sublabel: 'Amazon DynamoDB' };
  if (c.includes('rds') || c.includes('database'))
    return { type: 'aurora', label: name, sublabel: 'Amazon Aurora' };
  if (c.includes('s3') || c.includes('bucket'))
    return { type: 's3', label: name, sublabel: 'Amazon S3' };
  return null;
}

const TIER_COLUMN: Record<NodeType, number> = {
  users: 1,
  acm: 2,
  cognito: 2,
  cdn: 2,
  waf: 3,
  alb: 4,
  apigw: 4,
  kinesis: 4,
  stepfunctions: 5,
  ecs: 5,
  eks: 5,
  ec2: 5,
  compute: 5,
  guardrail: 6,
  cache: 6,
  sns: 6,
  eventbridge: 6,
  sqs: 7,
  opensearch: 8,
  dynamodb: 8,
  aurora: 8,
  s3: 8,
  bedrock: 9,
  bedrock_fallback: 11,
};

export function parseInfrastructureToBlueprint(input: string, title = 'Imported AWS Stack'): Blueprint {
  const trimmed = input.trim();

  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed.nodes) && Array.isArray(parsed.edges)) {
        return {
          id: `imported-${Date.now()}`,
          name: parsed.name || title,
          tagline: parsed.tagline || 'Imported from CloudCity JSON / Local AWS Scanner',
          badge: parsed.badge || 'AWS Import',
          region: parsed.region || 'us-east-1',
          baseRps: parsed.baseRps || 8,
          nodes: parsed.nodes,
          edges: parsed.edges,
        };
      }
    } catch {
      // fall through
    }
  }

  const found: RawParsedResource[] = [];

  const tfRegex = /resource\s+"([^"]+)"\s+"([^"]+)"/g;
  let match: RegExpExecArray | null;
  while ((match = tfRegex.exec(trimmed)) !== null) {
    const mapped = mapTerraformResource(match[1], match[2]);
    if (mapped) found.push(mapped);
  }

  if (found.length === 0) {
    const cdkRegex = /(?:new\s+)?([a-zA-Z0-9_]+\.[a-zA-Z0-9_]+)\s*\(\s*(?:this|self)\s*,\s*['"]([^'"]+)['"]/g;
    while ((match = cdkRegex.exec(trimmed)) !== null) {
      const mapped = mapCdkConstruct(match[1], match[2]);
      if (mapped) found.push(mapped);
    }
  }

  if (found.length === 0) {
    throw new Error(
      'No recognized AWS Terraform resources, CDK constructs, or CloudCity JSON found. Try one of the sample templates!'
    );
  }

  const nodes: CityNode[] = [
    {
      id: 'imp-r53',
      type: 'users',
      label: 'Route 53 Ingress',
      sublabel: 'Simulated Load',
      gx: 1,
      gy: 4,
      config: { ...AWS_SERVICE_CATALOG.users.defaultConfig },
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
      config: { ...AWS_SERVICE_CATALOG[res.type].defaultConfig },
    });
  });

  const bedrockNode = nodes.find((n) => n.type === 'bedrock');
  if (bedrockNode && !nodes.some((n) => n.type === 'bedrock_fallback')) {
    nodes.push({
      id: 'imp-fallback',
      type: 'bedrock_fallback',
      label: 'Bedrock Cross-Region',
      sublabel: 'us-west-2 Failover',
      gx: 11,
      gy: Math.max(1, bedrockNode.gy - 1),
      config: { ...AWS_SERVICE_CATALOG.bedrock_fallback.defaultConfig },
    });
  }

  const edges: CityEdge[] = [];
  const byTier = [...nodes].sort((a, b) => a.gx - b.gx);
  const tiers = Array.from(new Set(byTier.map((n) => n.gx))).sort((a, b) => a - b);

  let edgeIdx = 1;
  for (let i = 0; i < tiers.length - 1; i++) {
    const currTier = byTier.filter((n) => n.gx === tiers[i] && n.type !== 'bedrock_fallback');
    const nextTier = byTier.filter((n) => n.gx === tiers[i + 1] && n.type !== 'bedrock_fallback');
    for (const src of currTier) {
      for (const dst of nextTier) {
        if (src.type === 'aurora' || src.type === 'dynamodb' || src.type === 's3') continue;
        edges.push({
          id: `ie-${edgeIdx++}`,
          from: src.id,
          to: dst.id,
          kind:
            dst.type === 'opensearch' || dst.type === 's3'
              ? 'rag'
              : dst.type === 'aurora' || dst.type === 'dynamodb'
                ? 'audit'
                : 'primary',
        });
      }
    }
  }

  const fbNode = nodes.find((n) => n.type === 'bedrock_fallback');
  if (bedrockNode && fbNode) {
    edges.push({
      id: `ie-${edgeIdx++}`,
      from: bedrockNode.id,
      to: fbNode.id,
      kind: 'fallback',
    });
  }

  return {
    id: `imported-${Date.now()}`,
    name: title,
    tagline: `Parsed ${found.length} AWS resources into a live 3D simulation`,
    badge: 'IaC Import',
    region: 'us-east-1',
    baseRps: 6,
    nodes,
    edges,
  };
}

export function exportBlueprintToTerraform(nodes: CityNode[], name: string): string {
  const lines: string[] = [
    `# Generated locally by CloudCity — ${name}`,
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
      case 'waf':
        lines.push(`resource "aws_wafv2_web_acl" "${slug}" {\n  name  = "${slug}"\n  scope = "REGIONAL"\n}\n`);
        break;
      case 'alb':
        lines.push(`resource "aws_lb" "${slug}" {\n  name               = "${slug}"\n  load_balancer_type = "application"\n}\n`);
        break;
      case 'ec2':
        lines.push(`resource "aws_autoscaling_group" "${slug}" {\n  name             = "${slug}"\n  desired_capacity = 4\n  max_size         = 12\n  min_size         = 2\n}\n`);
        break;
      case 'apigw':
        lines.push(`resource "aws_apigatewayv2_api" "${slug}" {\n  name          = "${slug}"\n  protocol_type = "HTTP"\n}\n`);
        break;
      case 'guardrail':
        lines.push(`resource "aws_bedrock_guardrail" "${slug}" {\n  name                      = "${slug}"\n  blocked_input_messaging   = "Blocked by Bedrock Guardrail"\n  blocked_outputs_messaging = "Redacted"\n}\n`);
        break;
      case 'cache':
        lines.push(`resource "aws_elasticache_cluster" "${slug}" {\n  cluster_id = "${slug}"\n  engine     = "redis"\n  node_type  = "cache.r7g.large"\n}\n`);
        break;
      case 'compute':
        lines.push(`resource "aws_lambda_function" "${slug}" {\n  function_name = "${slug}"\n  runtime       = "nodejs22.x"\n  handler       = "index.handler"\n}\n`);
        break;
      case 'ecs':
        lines.push(`resource "aws_ecs_service" "${slug}" {\n  name        = "${slug}"\n  launch_type = "FARGATE"\n}\n`);
        break;
      case 'sqs':
        lines.push(`resource "aws_sqs_queue" "${slug}" {\n  name = "${slug}"\n}\n`);
        break;
      case 'opensearch':
        lines.push(`resource "aws_opensearchserverless_collection" "${slug}" {\n  name = "${slug}"\n  type = "VECTORSEARCH"\n}\n`);
        break;
      case 'dynamodb':
        lines.push(`resource "aws_dynamodb_table" "${slug}" {\n  name         = "${slug}"\n  billing_mode = "PAY_PER_REQUEST"\n}\n`);
        break;
      case 'aurora':
        lines.push(`resource "aws_rds_cluster" "${slug}" {\n  cluster_identifier = "${slug}"\n  engine             = "aurora-postgresql"\n}\n`);
        break;
      case 's3':
        lines.push(`resource "aws_s3_bucket" "${slug}" {\n  bucket = "${slug}"\n}\n`);
        break;
      case 'bedrock':
      case 'bedrock_fallback':
        lines.push(`# Amazon Bedrock (${n.config.model ?? 'claude-sonnet'} · TPM Limit: ${(n.config.tpmLimit ?? 750000).toLocaleString()})\nresource "aws_bedrock_inference_profile" "${slug}" {\n  name = "${slug}"\n}\n`);
        break;
    }
  }

  return lines.join('\n');
}
