import React, { useState } from 'react';
import { Check, KeyRound, Webhook, Sparkles, Building2 } from 'lucide-react';
import { apiRequest } from '../api/client';

export default function MonetizationPlans({ plans = [], currentUser, onPlanUpdated }) {
  const [updating, setUpdating] = useState('');
  const [toast, setToast] = useState('');

  const handleSelectPlan = async (planId) => {
    if (!currentUser || currentUser.role !== 'recruiter' || planId === 'FREE_CANDIDATE') return;
    setUpdating(planId);
    setToast('');
    try {
      const res = await apiRequest('/api/recruiter/plan', {
        method: 'POST',
        body: { planTier: planId },
      });
      setToast(`Switched organization plan to ${res.currentPlan.name}`);
      if (onPlanUpdated) onPlanUpdated(res.user);
    } catch (err) {
      setToast(err.message);
    } finally {
      setUpdating('');
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-900 to-teal-800 p-6 text-white">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
              <Sparkles className="h-3.5 w-3.5" />
              Transparent Bangladesh Market Pricing Model
            </span>
            <h2 className="mt-2 text-xl font-extrabold">
              100% Free for Job Seekers • Scalable B2B Trust Plans for Employers
            </h2>
            <p className="mt-1 text-sm text-emerald-100">
              Candidates build reusable Verified Profiles at zero cost. Banks, RMG factories, NGOs &
              recruiters pay per verification, via monthly/annual B2B plans, or Enterprise API.
            </p>
          </div>

          {currentUser?.role === 'recruiter' && (
            <div className="rounded-xl bg-white/10 p-4 text-right backdrop-blur-sm">
              <p className="text-xs text-emerald-100">Active Plan Quota Usage</p>
              <p className="mt-1 font-mono text-lg font-extrabold">
                {currentUser.verification_credits_used} / {currentUser.verification_quota} checks
              </p>
              <p className="text-xs font-semibold text-emerald-200">{currentUser.plan_tier}</p>
            </div>
          )}
        </div>
      </div>

      {toast && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-800">
          {toast}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {plans.map((plan) => {
          const isCurrent = currentUser?.plan_tier === plan.id;
          const isCandidatePlan = plan.id === 'FREE_CANDIDATE';

          return (
            <div
              key={plan.id}
              className={`flex flex-col justify-between rounded-2xl border p-5 transition-shadow ${
                isCurrent
                  ? 'border-emerald-600 bg-emerald-50/40 shadow-md ring-1 ring-emerald-600'
                  : 'border-slate-200 bg-white hover:shadow-sm'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-700">
                    {plan.audience}
                  </span>
                  {isCurrent && (
                    <span className="rounded-full bg-emerald-700 px-2.5 py-0.5 text-[11px] font-bold text-white">
                      Active Tier
                    </span>
                  )}
                </div>

                <h3 className="mt-3 text-lg font-extrabold text-slate-900">{plan.name}</h3>
                <div className="mt-2 flex items-baseline gap-1.5">
                  <span className="text-2xl font-extrabold text-emerald-800">{plan.priceBdt}</span>
                  <span className="text-xs text-slate-500">{plan.billingCycle}</span>
                </div>
                <p className="mt-2 text-xs font-medium text-slate-600">{plan.highlight}</p>

                <ul className="mt-4 space-y-2 border-t border-slate-100 pt-4">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2 text-xs text-slate-700">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-5 pt-2">
                {isCandidatePlan ? (
                  <div className="rounded-lg bg-emerald-100 px-3 py-2 text-center text-xs font-bold text-emerald-900">
                    Always ৳0 Free for Bangladeshi Candidates
                  </div>
                ) : (
                  <button
                    disabled={isCurrent || updating === plan.id}
                    onClick={() => handleSelectPlan(plan.id)}
                    className={`w-full rounded-lg px-3 py-2 text-xs font-bold transition ${
                      isCurrent
                        ? 'cursor-default bg-emerald-700 text-white'
                        : 'border border-emerald-700 text-emerald-800 hover:bg-emerald-50'
                    }`}
                  >
                    {isCurrent
                      ? 'Current Active Plan'
                      : updating === plan.id
                        ? 'Switching Plan...'
                        : 'Preview / Activate Plan'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Enterprise API & Partnership Preview */}
      <div className="rounded-2xl border border-slate-200 bg-slate-900 p-6 text-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="rounded-lg bg-emerald-500/20 p-2 text-emerald-400">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold">
                Enterprise API & National Partnership Preview
              </h3>
              <p className="text-xs text-slate-400">
                Ready for Banks, BGMEA Factories, BRAC/NGOs & Bdjobs/HRMS integrations
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 font-mono text-xs">
            <KeyRound className="h-3.5 w-3.5 text-emerald-400" />
            <span>API Key: {currentUser?.api_key_preview || 'jv_live_enterprise_demo'}</span>
          </div>
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div className="rounded-xl bg-slate-950 p-4 font-mono text-xs text-emerald-300">
            <p className="mb-2 text-[11px] uppercase tracking-wider text-slate-400">
              REST Verification Endpoint Preview
            </p>
            <pre className="overflow-x-auto leading-relaxed">
{`curl -X POST https://api.jobverify.bd/v1/verify \\
  -H "Authorization: Bearer ${currentUser?.api_key_preview || 'jv_live_...'}" \\
  -d '{"nid":"5510928374","district":"Dhaka","checkEducation":true}'`}
            </pre>
          </div>
          <div className="rounded-xl bg-slate-950 p-4 font-mono text-xs text-slate-300">
            <p className="mb-2 flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-slate-400">
              <Webhook className="h-3.5 w-3.5 text-emerald-400" />
              Webhook Event Payload (`verification.verified`)
            </p>
            <pre className="overflow-x-auto leading-relaxed">
{`{
  "event": "verification.verified",
  "token": "JV-BD-2026-104821",
  "district": "Dhaka",
  "riskScore": 6,
  "sha256": "8f3c92b...e941a"
}`}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
