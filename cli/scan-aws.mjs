#!/usr/bin/env node
/**
 * CloudCity Local Read-Only AWS Scanner CLI
 *
 * 100% local & read-only. Uses your existing `aws` CLI credentials (`~/.aws`)
 * to discover core Cloud & AI resources and writes `cloudcity.json` which you
 * can paste directly into CloudCity to simulate traffic, failures & costs.
 *
 * Usage:
 *   node cli/scan-aws.mjs --region us-east-1 --out cloudcity.json
 */

import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const regionIdx = args.indexOf('--region');
const outIdx = args.indexOf('--out');
const region = regionIdx !== -1 ? args[regionIdx + 1] : process.env.AWS_REGION || 'us-east-1';
const outFile = outIdx !== -1 ? args[outIdx + 1] : 'cloudcity.json';

function awsJson(cmd) {
  try {
    const raw = execSync(`aws ${cmd} --region ${region} --output json`, {
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 15000,
    }).toString();
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

console.log(`\n🏙️  CloudCity Read-Only AWS Scanner (region: ${region})`);
console.log(`   Running strictly local read-only Describe/List calls...\n`);

const discovered = [];

const cf = awsJson('cloudfront list-distributions');
for (const d of (cf?.DistributionList?.Items || []).slice(0, 2)) {
  discovered.push({ type: 'cdn', label: d.DomainName?.split('.')[0] || 'CloudFront', sublabel: 'CloudFront' });
}

const apis = awsJson('apigatewayv2 get-apis');
for (const a of (apis?.Items || []).slice(0, 2)) {
  discovered.push({ type: 'apigw', label: a.Name || 'HTTP API', sublabel: 'API Gateway v2' });
}

const lambdas = awsJson('lambda list-functions');
for (const fn of (lambdas?.Functions || []).slice(0, 3)) {
  const isAgent = /agent|orchestrat|ai|bedrock|claude/i.test(fn.FunctionName || '');
  discovered.push({
    type: isAgent ? 'agent' : 'compute',
    label: fn.FunctionName,
    sublabel: `Lambda (${fn.Runtime || 'custom'})`,
  });
}

const caches = awsJson('elasticache describe-cache-clusters');
for (const c of (caches?.CacheClusters || []).slice(0, 2)) {
  discovered.push({ type: 'cache', label: c.CacheClusterId, sublabel: `ElastiCache ${c.Engine}` });
}

const osDomains = awsJson('opensearch list-domain-names');
for (const d of (osDomains?.DomainNames || []).slice(0, 2)) {
  discovered.push({ type: 'vectordb', label: d.DomainName, sublabel: 'OpenSearch' });
}

const dbs = awsJson('rds describe-db-clusters');
for (const db of (dbs?.DBClusters || []).slice(0, 2)) {
  discovered.push({ type: 'database', label: db.DBClusterIdentifier, sublabel: db.Engine || 'Aurora' });
}

const tables = awsJson('dynamodb list-tables');
for (const t of (tables?.TableNames || []).slice(0, 2)) {
  discovered.push({ type: 'database', label: t, sublabel: 'DynamoDB' });
}

const bedrockProfiles = awsJson('bedrock list-inference-profiles');
for (const p of (bedrockProfiles?.inferenceProfileSummaries || []).slice(0, 2)) {
  discovered.push({ type: 'llm', label: p.inferenceProfileName || 'Bedrock Model', sublabel: 'Amazon Bedrock' });
}

if (discovered.length === 0) {
  console.log('⚠️  No AWS resources discovered (check `aws sts get-caller-identity` or `--region`).');
  console.log('   Tip: You can also paste any Terraform (.tf) or AWS CDK file directly in the CloudCity web UI.\n');
  process.exit(0);
}

const TIER = {
  cdn: 2,
  apigw: 3,
  guardrail: 5,
  cache: 5,
  compute: 6,
  agent: 6,
  vectordb: 8,
  database: 8,
  llm: 9,
};

const nodes = [
  {
    id: 'aws-users',
    type: 'users',
    label: 'Live Traffic',
    sublabel: `AWS ${region}`,
    gx: 1,
    gy: 4,
    config: { maxRps: 5000, baseLatencyMs: 10, baseMonthlyCost: 0 },
  },
];

const colCounts = new Map();
discovered.forEach((r, i) => {
  const col = TIER[r.type] || 6;
  const count = colCounts.get(col) || 0;
  colCounts.set(col, count + 1);
  nodes.push({
    id: `aws-${i + 1}`,
    type: r.type,
    label: r.label,
    sublabel: r.sublabel,
    gx: col,
    gy: Math.min(7, Math.max(1, 2 + count * 2)),
    config:
      r.type === 'llm'
        ? { model: 'claude-sonnet', tpmLimit: 800000, avgInputTokens: 2800, avgOutputTokens: 650 }
        : { maxRps: 500, baseLatencyMs: 30, baseMonthlyCost: 350 },
  });
});

// Wire edges by tier
const edges = [];
const sorted = [...nodes].sort((a, b) => a.gx - b.gx);
const tiers = Array.from(new Set(sorted.map((n) => n.gx))).sort((a, b) => a - b);
let eId = 1;
for (let i = 0; i < tiers.length - 1; i++) {
  const froms = sorted.filter((n) => n.gx === tiers[i]);
  const tos = sorted.filter((n) => n.gx === tiers[i + 1]);
  for (const f of froms) {
    for (const t of tos) {
      if (f.type === 'database' || f.type === 'vectordb') continue;
      edges.push({ id: `ae-${eId++}`, from: f.id, to: t.id, kind: t.type === 'vectordb' ? 'rag' : 'primary' });
    }
  }
}

const blueprint = {
  name: `AWS Account (${region})`,
  tagline: `Scanned ${discovered.length} live resources from AWS ${region}`,
  badge: 'AWS Scan',
  baseRps: 30,
  nodes,
  edges,
};

writeFileSync(outFile, JSON.stringify(blueprint, null, 2));
console.log(`✅ Discovered ${discovered.length} resources and wrote ${outFile}`);
console.log(`   Open CloudCity → "Import TF / CDK / AWS" → paste ${outFile} to simulate your live stack!\n`);
