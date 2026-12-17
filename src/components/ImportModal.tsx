import React, { useState } from 'react';
import { Check, Code2, Copy, Download, Terminal, Upload, X } from 'lucide-react';
import type { Blueprint, CityEdge, CityNode } from '../types/city';
import {
  exportBlueprintToTerraform,
  parseInfrastructureToBlueprint,
  SAMPLE_CDK,
  SAMPLE_TERRAFORM,
} from '../engine/importers';

interface ImportModalProps {
  mode: 'import' | 'export';
  activeNodes: CityNode[];
  activeEdges: CityEdge[];
  activeName: string;
  onClose: () => void;
  onImportBlueprint: (bp: Blueprint) => void;
}

export const ImportModal: React.FC<ImportModalProps> = ({
  mode,
  activeNodes,
  activeEdges,
  activeName,
  onClose,
  onImportBlueprint,
}) => {
  const [tab, setTab] = useState<'iac' | 'aws-cli'>('iac');
  const [exportFormat, setExportFormat] = useState<'terraform' | 'json'>('terraform');
  const [code, setCode] = useState(SAMPLE_TERRAFORM);
  const [cityName, setCityName] = useState('My Imported Stack');
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const exportedText =
    exportFormat === 'terraform'
      ? exportBlueprintToTerraform(activeNodes, activeName)
      : JSON.stringify(
          {
            name: activeName,
            tagline: 'Exported from CloudCity',
            baseRps: 25,
            nodes: activeNodes,
            edges: activeEdges,
          },
          null,
          2
        );

  const handleImport = () => {
    try {
      setError(null);
      const bp = parseInfrastructureToBlueprint(code, cityName.trim() || 'Imported Stack');
      onImportBlueprint(bp);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse input');
    }
  };

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-md">
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-700/80 bg-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
          <div className="flex items-center gap-2.5">
            {mode === 'import' ? (
              <Upload className="h-5 w-5 text-sky-400" />
            ) : (
              <Download className="h-5 w-5 text-emerald-400" />
            )}
            <div>
              <h2 className="text-base font-bold text-white">
                {mode === 'import'
                  ? 'Import Real Infrastructure into CloudCity'
                  : 'Export Architecture'}
              </h2>
              <p className="text-xs text-slate-400">
                {mode === 'import'
                  ? 'Turn Terraform, AWS CDK, or a local read-only AWS scan into a playable simulation.'
                  : 'Download your optimized architecture as Terraform HCL or CloudCity JSON.'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {mode === 'import' ? (
          <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-5">
            {/* Tabs */}
            <div className="flex gap-2">
              <button
                onClick={() => setTab('iac')}
                className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  tab === 'iac'
                    ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                    : 'border-slate-700 bg-slate-800/60 text-slate-400 hover:text-white'
                }`}
              >
                <Code2 className="h-3.5 w-3.5" />
                Paste Terraform / CDK / JSON
              </button>
              <button
                onClick={() => setTab('aws-cli')}
                className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  tab === 'aws-cli'
                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                    : 'border-slate-700 bg-slate-800/60 text-slate-400 hover:text-white'
                }`}
              >
                <Terminal className="h-3.5 w-3.5" />
                Scan Real AWS Account (Local CLI)
              </button>
            </div>

            {tab === 'iac' ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <input
                    value={cityName}
                    onChange={(e) => setCityName(e.target.value)}
                    placeholder="Architecture name..."
                    className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white outline-none focus:border-sky-400"
                  />
                  <div className="flex items-center gap-2 text-xs">
                    <span className="text-slate-400">Load sample:</span>
                    <button
                      onClick={() => setCode(SAMPLE_TERRAFORM)}
                      className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-slate-200 hover:border-sky-400"
                    >
                      Terraform (.tf)
                    </button>
                    <button
                      onClick={() => setCode(SAMPLE_CDK)}
                      className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-slate-200 hover:border-sky-400"
                    >
                      AWS CDK (.ts)
                    </button>
                  </div>
                </div>

                <textarea
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  rows={12}
                  spellCheck={false}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 font-mono text-xs text-sky-100 outline-none focus:border-sky-400"
                />

                {error && (
                  <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
                    {error}
                  </div>
                )}

                <div className="flex justify-end gap-2">
                  <button
                    onClick={onClose}
                    className="rounded-xl border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleImport}
                    className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-bold text-slate-950 shadow-lg shadow-sky-500/20 hover:bg-sky-400"
                  >
                    Spawn Live City
                  </button>
                </div>
              </>
            ) : (
              <div className="space-y-4 text-xs text-slate-300">
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-emerald-200">
                  <strong>100% Local &amp; Read-Only:</strong> CloudCity never touches or uploads
                  your AWS credentials. The CLI runs locally using your existing{' '}
                  <code className="rounded bg-slate-950/60 px-1 py-0.5">aws</code> CLI profile and
                  outputs a <code className="rounded bg-slate-950/60 px-1 py-0.5">cloudcity.json</code>{' '}
                  file you can paste right back into the IaC tab.
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <span className="font-semibold text-white">
                      1. Run the local read-only scanner:
                    </span>
                    <button
                      onClick={() => handleCopy('npm run scan -- --region us-east-1')}
                      className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-slate-200 hover:border-sky-400"
                    >
                      {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <pre className="rounded-xl border border-slate-800 bg-slate-950 p-3 font-mono text-emerald-300">
                    npm run scan -- --region us-east-1
                  </pre>
                </div>

                <p className="text-slate-400">
                  Discovers CloudFront, API Gateway, Lambda, ECS, ElastiCache, OpenSearch,
                  DynamoDB, Aurora/RDS, and Bedrock inference profiles, then writes{' '}
                  <code className="text-slate-200">cloudcity.json</code>. Paste its contents in the{' '}
                  <strong>Paste Terraform / CDK / JSON</strong> tab to simulate traffic &amp;
                  What-If cost changes on your real stack!
                </p>
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-5">
            <div className="flex items-center justify-between">
              <div className="flex gap-2">
                <button
                  onClick={() => setExportFormat('terraform')}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                    exportFormat === 'terraform'
                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                      : 'border-slate-700 bg-slate-800 text-slate-400'
                  }`}
                >
                  Terraform (.tf)
                </button>
                <button
                  onClick={() => setExportFormat('json')}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                    exportFormat === 'json'
                      ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                      : 'border-slate-700 bg-slate-800 text-slate-400'
                  }`}
                >
                  CloudCity JSON
                </button>
              </div>
              <button
                onClick={() => handleCopy(exportedText)}
                className="flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-emerald-400"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied!' : 'Copy Code'}
              </button>
            </div>
            <pre className="max-h-96 overflow-auto rounded-xl border border-slate-800 bg-slate-950 p-3.5 font-mono text-xs text-slate-200">
              {exportedText}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
};
