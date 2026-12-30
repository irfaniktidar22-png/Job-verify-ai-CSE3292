import { apiRequest } from './client';

export function fetchVerificationRequests() {
  return apiRequest('/api/candidate/verifications');
}

export async function saveVerificationRequest(form, editingId = null) {
  const organizationName = String(form.organizationName || '').trim();
  const targetRole = String(form.targetRole || '').trim();
  if (!organizationName || !targetRole) {
    throw new Error('Please enter both an organization name and a target job role.');
  }

  const endpoint = editingId
    ? `/api/candidate/verifications/${editingId}`
    : '/api/candidate/verifications';

  return apiRequest(endpoint, {
    method: editingId ? 'PUT' : 'POST',
    body: { organizationName, targetRole, district: form.district },
  });
}

export async function removeVerificationRequest(verification) {
  const ok = window.confirm(
    `Delete verification request "${verification.organization_name} — ${verification.target_role}"?`
  );
  if (!ok) return false;

  await apiRequest(`/api/candidate/verifications/${verification.id}`, {
    method: 'DELETE',
  });
  return true;
}
