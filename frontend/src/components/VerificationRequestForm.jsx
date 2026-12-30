import React from 'react';
import { PlusCircle, Save, X } from 'lucide-react';
import DistrictSelector from './DistrictSelector';

export default function VerificationRequestForm({
  form,
  onChange,
  onSubmit,
  editingCase,
  onCancelEdit,
  submitting = false,
}) {
  const isEditing = Boolean(editingCase);
  const lockOrg = isEditing && editingCase.request_source === 'RECRUITER_REQUEST';

  return (
    <div className="crud-card">
      <div className="request-row border-b border-gray-100 pb-3">
        <div>
          <h2 className="text-sm font-semibold text-gray-900">
            {isEditing ? 'Edit Verification Request (UPDATE)' : 'New Verification Request (CREATE)'}
          </h2>
          <p className="text-xs text-gray-500">
            {isEditing
              ? `Updating request ${editingCase.id.slice(0, 8)} via PUT /api/candidate/verifications/${editingCase.id.slice(0, 8)}...`
              : 'Create a verification case saved in SQLite (verifications table) via POST /api/candidate/verifications.'}
          </p>
        </div>
        {isEditing && (
          <button
            type="button"
            onClick={onCancelEdit}
            className="inline-flex items-center gap-1 rounded-lg border border-gray-300 px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50"
          >
            <X className="h-3.5 w-3.5" />
            Cancel Edit
          </button>
        )}
      </div>

      <form onSubmit={onSubmit} className="form-grid mt-4">
        <div>
          <label htmlFor="organizationName" className="form-label">Organization / Employer Name</label>
          <input id="organizationName" name="organizationName" type="text" required disabled={lockOrg}
            value={form.organizationName} placeholder="e.g., BRAC Bank PLC" className="form-input"
            onChange={(e) => onChange({ ...form, organizationName: e.target.value })} />
        </div>
        <div>
          <label htmlFor="targetRole" className="form-label">Target Job Role</label>
          <input id="targetRole" name="targetRole" type="text" required
            value={form.targetRole} placeholder="e.g., Software Engineer" className="form-input"
            onChange={(e) => onChange({ ...form, targetRole: e.target.value })} />
        </div>
        <DistrictSelector id="requestDistrict" name="district" label="District (64 Districts)"
          value={form.district} onChange={(district) => onChange({ ...form, district })} />
        <button id="submitRequestBtn" name="submitRequestBtn" type="submit" disabled={submitting}
          className="btn-primary hover:bg-blue-700 disabled:opacity-60">
          {isEditing ? <Save className="h-3.5 w-3.5" /> : <PlusCircle className="h-3.5 w-3.5" />}
          {submitting ? 'Saving...' : isEditing ? 'Update Request (PUT)' : 'Create Request (POST)'}
        </button>
      </form>
    </div>
  );
}
