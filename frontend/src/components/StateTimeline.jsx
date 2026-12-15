import React from 'react';
import { CheckCircle2, Circle, AlertTriangle, XCircle, SearchCheck } from 'lucide-react';

function formatDate(iso) {
  if (!iso) return 'Not yet';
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
      label: 'Submitted',
      time: submitted_at,
      done: Boolean(submitted_at),
      active: status === 'PENDING',
      icon: CheckCircle2,
    },
    {
      key: 'UNDER_REVIEW',
      label: 'Under Review',
      time: reviewed_at,
      done: Boolean(reviewed_at),
      active: status === 'UNDER_REVIEW',
      icon: SearchCheck,
    },
    {
      key: 'OUTCOME',
      label:
        status === 'FLAGGED'
          ? 'Flagged for Review'
          : status === 'REJECTED'
            ? 'Rejected'
            : 'Verified',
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
    <div className="rounded-lg border border-gray-200 bg-white p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-gray-900">Document Verification Status</h3>
        <span className="text-xs text-gray-500">
          Pending → Under Review → Verified / Flagged / Rejected
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {steps.map((step, i) => {
          const Icon = step.icon;
          let boxStyle = 'border-gray-200 bg-gray-50 text-gray-500';
          if (step.variant === 'FLAGGED') {
            boxStyle = 'border-orange-200 bg-orange-50 text-orange-800';
          } else if (step.variant === 'REJECTED') {
            boxStyle = 'border-red-200 bg-red-50 text-red-800';
          } else if (step.done) {
            boxStyle = 'border-green-200 bg-green-50 text-green-800';
          } else if (step.active) {
            boxStyle = 'border-amber-200 bg-amber-50 text-amber-800';
          }

          return (
            <div key={step.key} className={`rounded-md border p-3 ${boxStyle}`}>
              <div className="flex items-center gap-2">
                <Icon className="h-4 w-4 shrink-0" />
                <span className="text-xs font-semibold">
                  {i + 1}. {step.label}
                </span>
              </div>
              <p className="mt-1 text-xs opacity-85">{formatDate(step.time)}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
