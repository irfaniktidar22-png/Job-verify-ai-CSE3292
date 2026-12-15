import React from 'react';
import { Clock, SearchCheck, CheckCircle2, AlertTriangle, XCircle } from 'lucide-react';

const STATUS_CONFIG = {
  PENDING: {
    label: 'Pending',
    style: 'bg-gray-100 text-gray-700 border-gray-300',
    icon: Clock,
  },
  UNDER_REVIEW: {
    label: 'Under Review',
    style: 'bg-amber-50 text-amber-800 border-amber-300',
    icon: SearchCheck,
  },
  VERIFIED: {
    label: 'Verified',
    style: 'bg-green-50 text-green-800 border-green-300',
    icon: CheckCircle2,
  },
  FLAGGED: {
    label: 'Flagged',
    style: 'bg-orange-50 text-orange-800 border-orange-300',
    icon: AlertTriangle,
  },
  REJECTED: {
    label: 'Rejected',
    style: 'bg-red-50 text-red-800 border-red-300',
    icon: XCircle,
  },
};

export function StatusBadge({ status, size = 'md' }) {
  const item = STATUS_CONFIG[status] || STATUS_CONFIG.PENDING;
  const Icon = item.icon;
  const padding = size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-xs';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-medium ${item.style} ${padding}`}
    >
      <Icon className="h-3.5 w-3.5" />
      {item.label}
    </span>
  );
}

export function RiskBadge({ riskLevel, riskScore }) {
  const styles = {
    LOW: 'bg-green-50 text-green-700 border-green-200',
    MEDIUM: 'bg-amber-50 text-amber-700 border-amber-200',
    HIGH: 'bg-red-50 text-red-700 border-red-200',
  };
  const labelMap = {
    LOW: 'Low Risk',
    MEDIUM: 'Medium Risk',
    HIGH: 'High Risk',
  };

  const level = riskLevel || 'LOW';
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${
        styles[level] || styles.LOW
      }`}
    >
      {labelMap[level] || level} ({riskScore ?? 0}/100)
    </span>
  );
}
