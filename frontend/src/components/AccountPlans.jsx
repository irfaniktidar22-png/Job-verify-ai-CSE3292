import React, { useState } from 'react';
import { Check } from 'lucide-react';
import { apiRequest } from '../api/client';

export default function AccountPlans({ plans = [], currentUser, onPlanUpdated }) {
  const [updating, setUpdating] = useState('');
  const [message, setMessage] = useState('');

  const handleSelectPlan = async (planId) => {
    if (!currentUser || currentUser.role !== 'recruiter' || planId === 'FREE_CANDIDATE') return;
    setUpdating(planId);
    setMessage('');
    try {
      const res = await apiRequest('/api/recruiter/plan', {
        method: 'POST',
        body: { planTier: planId },
      });
      setMessage(`Changed active plan to ${res.currentPlan.name}.`);
      if (onPlanUpdated) onPlanUpdated(res.user);
    } catch (err) {
      setMessage(err.message);
    } finally {
      setUpdating('');
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-lg border border-gray-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-gray-900">Service Plans</h2>
            <p className="mt-1 text-xs text-gray-600">
              Candidates always use Job Verify AI for free. Recruiters can pick a verification quota plan below.
            </p>
          </div>
          {currentUser?.role === 'recruiter' && (
            <div className="rounded-md border border-blue-200 bg-blue-50 px-4 py-2 text-right">
              <p className="text-xs text-blue-700">Checks Used</p>
              <p className="font-mono text-sm font-bold text-blue-900">
                {currentUser.verification_credits_used} / {currentUser.verification_quota}
              </p>
            </div>
          )}
        </div>
      </div>

      {message && (
        <div className="rounded-md border border-green-200 bg-green-50 px-4 py-2.5 text-xs font-medium text-green-800">
          {message}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {plans.map((plan) => {
          const isCurrent = currentUser?.plan_tier === plan.id;
          const isCandidatePlan = plan.id === 'FREE_CANDIDATE';

          return (
            <div
              key={plan.id}
              className={`flex flex-col justify-between rounded-lg border bg-white p-5 ${
                isCurrent ? 'border-blue-600 ring-1 ring-blue-600' : 'border-gray-200'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-700">
                    {plan.audience}
                  </span>
                  {isCurrent && (
                    <span className="rounded bg-blue-600 px-2 py-0.5 text-xs font-medium text-white">
                      Active
                    </span>
                  )}
                </div>

                <h3 className="mt-3 text-base font-bold text-gray-900">{plan.name}</h3>
                <div className="mt-1 flex items-baseline gap-1.5">
                  <span className="text-xl font-bold text-blue-700">{plan.priceBdt}</span>
                  <span className="text-xs text-gray-500">{plan.billingCycle}</span>
                </div>
                <p className="mt-2 text-xs text-gray-600">{plan.highlight}</p>

                <ul className="mt-4 space-y-2 border-t border-gray-100 pt-3">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2 text-xs text-gray-700">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-600" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-5">
                {isCandidatePlan ? (
                  <div className="rounded-md bg-gray-100 px-3 py-2 text-center text-xs font-medium text-gray-700">
                    Always Free for Candidates
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={isCurrent || updating === plan.id}
                    onClick={() => handleSelectPlan(plan.id)}
                    className={`w-full rounded-md px-3 py-2 text-xs font-medium transition ${
                      isCurrent
                        ? 'cursor-default bg-blue-600 text-white'
                        : 'border border-blue-600 text-blue-700 hover:bg-blue-50'
                    }`}
                  >
                    {isCurrent
                      ? 'Selected Plan'
                      : updating === plan.id
                        ? 'Updating...'
                        : 'Select Plan'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
