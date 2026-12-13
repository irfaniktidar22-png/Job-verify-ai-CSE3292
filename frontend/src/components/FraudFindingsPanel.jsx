import React from 'react';
import { ShieldAlert, ShieldCheck, AlertTriangle } from 'lucide-react';
import { RiskBadge } from './StatusBadge';

export default function FraudFindingsPanel({ verification }) {
  if (!verification) return null;
  const findings = verification.fraudFindings || [];
  const summary = verification.ocrSummary || {};

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            AI Fraud & Tampering Forensics
          </h3>
          <p className="text-xs text-slate-500">
            Checks Passed: {summary.checksPassed ?? '—'} / {summary.totalChecks ?? 8} • Recommendation:{' '}
            <span className="font-mono font-semibold text-slate-700">
              {summary.recommendation || 'PENDING_SCAN'}
            </span>
          </p>
        </div>
        <RiskBadge riskLevel={verification.risk_level} riskScore={verification.risk_score} />
      </div>

      {findings.length === 0 ? (
        <div className="mt-3 flex items-center gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-700" />
          <div>
            <p className="font-semibold">No Tampering or Cross-Document Discrepancies Found</p>
            <p className="text-xs text-emerald-700">
              NID format, metadata signatures, DOB timelines, and OCR fields align consistently.
            </p>
          </div>
        </div>
      ) : (
        <div className="mt-3 space-y-2.5">
          {findings.map((f, idx) => {
            const isHigh = f.severity === 'HIGH';
            return (
              <div
                key={`${f.code}-${idx}`}
                className={`rounded-lg border p-3 ${
                  isHigh
                    ? 'border-rose-200 bg-rose-50/70 text-rose-900'
                    : 'border-amber-200 bg-amber-50/70 text-amber-900'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {isHigh ? (
                      <ShieldAlert className="h-4 w-4 shrink-0 text-rose-600" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                    )}
                    <span className="text-xs font-bold">{f.title}</span>
                  </div>
                  <span className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[10px] font-bold">
                    +{f.points} RISK ({f.severity})
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed opacity-90">{f.description}</p>
                {(f.expectedValue || f.detectedValue) && (
                  <div className="mt-2 grid gap-2 rounded bg-white/70 p-2 font-mono text-[11px] sm:grid-cols-2">
                    <div>
                      <span className="text-slate-500">Expected: </span>
                      <span className="font-semibold text-slate-800">{f.expectedValue || '—'}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Detected: </span>
                      <span className="font-semibold text-rose-700">{f.detectedValue || '—'}</span>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
