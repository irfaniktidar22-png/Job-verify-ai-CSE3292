import React from 'react';
import { Clock, SearchCheck, ShieldCheck, AlertTriangle, XCircle } from 'lucide-react';

const STATUS_STYLES = {
  PENDING: {
    label: 'Pending',
    bg: 'bg-slate-100 text-slate-700 border-slate-300',
    icon: Clock,
  },
  UNDER_REVIEW: {
    label: 'Under Review',
    bg: 'bg-amber-50 text-amber-800 border-amber-300',
    icon: SearchCheck,
  },
  VERIFIED: {
    label: 'Verified',
    bg: 'bg-emerald-50 text-emerald-800 border-emerald-300',
    icon: ShieldCheck,
  },
  FLAGGED: {
    label: 'Flagged',
    bg: 'bg-orange-50 text-orange-800 border-orange-300',
    icon: AlertTriangle,
  },
  REJECTED: {
    label: 'Rejected',
    bg: 'bg-rose-50 text-rose-800 border-rose-300',
    icon: XCircle,
  },
};

export function StatusBadge({ status, size = 'md' }) {
  const cfg = STATUS_STYLES[status] || STATUS_STYLES.PENDING;
  const Icon = cfg.icon;
  const pad = size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-semibold ${cfg.bg} ${pad}`}
    >
      <Icon className={size === 'sm' ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
      {cfg.label}
    </span>
  );
}

export function RiskBadge({ riskLevel, riskScore }) {
  const styles = {
    LOW: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    MEDIUM: 'bg-amber-50 text-amber-700 border-amber-200',
    HIGH: 'bg-rose-50 text-rose-700 border-rose-200',
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-xs font-semibold ${
        styles[riskLevel] || styles.LOW
      }`}
    >
      {riskScore ?? 0}/100 • {riskLevel || 'LOW'}
    </span>
  );
}
