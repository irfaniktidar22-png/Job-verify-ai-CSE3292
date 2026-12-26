import React from 'react';
import { ShieldAlert, ShieldCheck, AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { RiskBadge } from './StatusBadge';

export default function FraudFindingsPanel({ verification }) {
  if (!verification) return null;
  const findings = verification.fraudFindings || [];
  const summary = verification.ocrSummary || {};
  const breakdown = summary.checkBreakdown || [];
  const score = Number(verification.risk_score ?? 0);
  const riskLevel = verification.risk_level || 'LOW';

  const barColor =
    riskLevel === 'HIGH'
      ? 'bg-red-500'
      : riskLevel === 'MEDIUM'
        ? 'bg-amber-500'
        : 'bg-green-500';

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-3">
        <div>
          <h3 className="text-sm font-semibold text-gray-900">
            AI Screening &amp; Consistency Check (Advisory Only, 0–100)
          </h3>
          <p className="text-xs text-gray-500">
            Checks passed: {summary.checksPassed ?? '—'} of {summary.totalChecks ?? 8}
          </p>
        </div>
        <RiskBadge riskLevel={riskLevel} riskScore={score} />
      </div>

      {/* Visual Score Bar */}
      <div className="mt-3">
        <div className="flex items-center justify-between text-[11px] text-gray-500">
          <span>0 (Low Risk)</span>
          <span>25 (Medium)</span>
          <span>55+ (High / Auto-Flag)</span>
        </div>
        <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-gray-100">
          <div
            className={`h-full rounded-full transition-all ${barColor}`}
            style={{ width: `${Math.max(4, Math.min(100, score))}%` }}
          />
        </div>
      </div>

      {/* Findings Summary / Alerts */}
      {findings.length === 0 ? (
        <div className="mt-4 flex items-center gap-2.5 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800">
          <ShieldCheck className="h-5 w-5 shrink-0 text-green-700" />
          <div>
            <p className="font-medium">No integrity issues found</p>
            <p className="text-xs text-green-700">
              All automated file, metadata, NID, and timeline checks passed cleanly.
            </p>
          </div>
        </div>
      ) : (
        <div className="mt-4 space-y-2.5">
          {findings.map((f, idx) => {
            const isHigh = f.severity === 'HIGH';
            return (
              <div
                key={`${f.code}-${idx}`}
                className={`rounded-lg border p-3 ${
                  isHigh
                    ? 'border-red-200 bg-red-50 text-red-900'
                    : 'border-amber-200 bg-amber-50 text-amber-900'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {isHigh ? (
                      <ShieldAlert className="h-4 w-4 shrink-0 text-red-600" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                    )}
                    <span className="text-xs font-semibold">{f.title}</span>
                  </div>
                  <span className="rounded bg-white px-2 py-0.5 text-[11px] font-medium">
                    +{f.points} points
                  </span>
                </div>
                <p className="mt-1 text-xs opacity-90">{f.description}</p>
                {(f.expectedValue || f.detectedValue) && (
                  <div className="mt-2 grid gap-2 rounded bg-white p-2 text-xs sm:grid-cols-2">
                    <div>
                      <span className="text-gray-500">Expected: </span>
                      <span className="font-medium text-gray-900">{f.expectedValue || '—'}</span>
                    </div>
                    <div>
                      <span className="text-gray-500">Found: </span>
                      <span className="font-medium text-red-700">{f.detectedValue || '—'}</span>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* 8-Point Transparent Breakdown */}
      {breakdown.length > 0 && (
        <div className="mt-4 border-t border-gray-100 pt-3">
          <p className="mb-2 text-xs font-medium text-gray-600">Score Breakdown (8 Checks)</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {breakdown.map((item) => {
              const passed = item.status === 'PASS';
              return (
                <div
                  key={item.id}
                  className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-xs ${
                    passed
                      ? 'border-gray-200 bg-gray-50 text-gray-700'
                      : 'border-red-200 bg-red-50/70 text-red-900'
                  }`}
                >
                  {passed ? (
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-green-600" />
                  ) : (
                    <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-gray-900">{item.label}</span>
                      <span
                        className={`shrink-0 text-[11px] font-medium ${
                          passed ? 'text-green-700' : 'text-red-700'
                        }`}
                      >
                        {passed ? 'Pass' : `+${item.pointsAdded}`}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] opacity-80">{item.detail}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
