import React from 'react';
import { CheckCircle2, Circle, AlertTriangle, XCircle, SearchCheck } from 'lucide-react';

function fmtDate(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('en-BD', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export default function StateTimeline({ verification }) {
  if (!verification) return null;

  const { status, submitted_at, reviewed_at, verified_at, flagged_at, rejected_at } = verification;

  const steps = [
    {
      key: 'PENDING',
      label: 'Submitted (PENDING)',
      time: submitted_at,
      done: Boolean(submitted_at),
      active: status === 'PENDING',
      icon: CheckCircle2,
    },
    {
      key: 'UNDER_REVIEW',
      label: 'AI OCR & Review (UNDER_REVIEW)',
      time: reviewed_at,
      done: Boolean(reviewed_at),
      active: status === 'UNDER_REVIEW',
      icon: SearchCheck,
    },
    {
      key: 'OUTCOME',
      label:
        status === 'FLAGGED'
          ? 'Anomaly Flagged (FLAGGED)'
          : status === 'REJECTED'
            ? 'Verification Rejected (REJECTED)'
            : 'Cryptographically Sealed (VERIFIED)',
      time:
        status === 'FLAGGED'
          ? flagged_at
          : status === 'REJECTED'
            ? rejected_at
            : verified_at,
      done: ['VERIFIED', 'FLAGGED', 'REJECTED'].includes(status),
      active: ['VERIFIED', 'FLAGGED', 'REJECTED'].includes(status),
      variant: status,
      icon:
        status === 'FLAGGED'
          ? AlertTriangle
          : status === 'REJECTED'
            ? XCircle
            : status === 'VERIFIED'
              ? CheckCircle2
              : Circle,
    },
  ];

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-bold text-slate-900">Verification State Machine Progress</h3>
        <span className="font-mono text-[11px] text-slate-500">
          FSM: PENDING → UNDER_REVIEW → VERIFIED / FLAGGED / REJECTED
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {steps.map((step, i) => {
          const Icon = step.icon;
          let color = 'border-slate-200 bg-slate-50 text-slate-500';
          if (step.variant === 'FLAGGED') {
            color = 'border-orange-300 bg-orange-50 text-orange-800';
          } else if (step.variant === 'REJECTED') {
            color = 'border-rose-300 bg-rose-50 text-rose-800';
          } else if (step.done) {
            color = 'border-emerald-300 bg-emerald-50 text-emerald-800';
          } else if (step.active) {
            color = 'border-amber-300 bg-amber-50 text-amber-800';
          }

          return (
            <div key={step.key} className={`rounded-lg border p-3 ${color}`}>
              <div className="flex items-center gap-2">
                <Icon className="h-4 w-4 shrink-0" />
                <span className="text-xs font-bold">
                  {i + 1}. {step.label}
                </span>
              </div>
              <p className="mt-1.5 text-[11px] opacity-85">{fmtDate(step.time)}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
