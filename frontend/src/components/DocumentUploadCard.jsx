import React, { useEffect, useState } from 'react';
import { UploadCloud, FileWarning, FileCheck, Loader2 } from 'lucide-react';
import { apiRequest } from '../api/client';

const DOC_TYPE_OPTIONS = [
  { value: 'NID_FRONT', label: 'Bangladesh NID (Front / Smart Card)' },
  { value: 'NID_BACK', label: 'Bangladesh NID (Back)' },
  { value: 'SSC_HSC_CERTIFICATE', label: 'SSC / HSC Board Certificate' },
  { value: 'UNIVERSITY_DEGREE', label: 'University Degree / Transcript' },
  { value: 'EXPERIENCE_LETTER', label: 'Employment Experience Letter' },
  { value: 'OTHER', label: 'Trade / Professional License' },
];

export default function DocumentUploadCard({ verificationId, onUploaded }) {
  const [docType, setDocType] = useState('NID_FRONT');
  const [file, setFile] = useState(null);
  const [autoSubmit, setAutoSubmit] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [samples, setSamples] = useState([]);

  useEffect(() => {
    apiRequest('/api/public/samples')
      .then((res) => setSamples(res.samples || []))
      .catch(() => {});
  }, []);

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!file) {
      setError('Select an image (JPG/PNG) or PDF document first.');
      return;
    }
    setUploading(true);
    setError('');
    try {
      const formData = new FormData();
      formData.append('document', file);
      formData.append('docType', docType);
      formData.append('autoSubmit', String(autoSubmit));

      const res = await apiRequest(`/api/candidate/verifications/${verificationId}/documents`, {
        method: 'POST',
        body: formData,
      });
      setFile(null);
      if (onUploaded) onUploaded(res.verification);
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="text-sm font-bold text-slate-900">Upload Credential Document for AI OCR</h3>
      <p className="mt-0.5 text-xs text-slate-500">
        Supports JPG, PNG, WEBP, or PDF (max 10 MB). Runs binary tamper inspection & field extraction.
      </p>

      {error && (
        <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
          {error}
        </div>
      )}

      <form onSubmit={handleUpload} className="mt-4 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Document Type</label>
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-900 focus:border-emerald-600 focus:outline-none"
            >
              {DOC_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Choose File</label>
            <input
              type="file"
              accept=".jpg,.jpeg,.png,.webp,.pdf,.txt"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-emerald-700 file:px-3 file:py-1 file:text-xs file:font-semibold file:text-white"
            />
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-600">
          <input
            type="checkbox"
            checked={autoSubmit}
            onChange={(e) => setAutoSubmit(e.target.checked)}
            className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
          />
          Automatically advance status to AI Review / Auto-Flag after upload
        </label>

        <button
          type="submit"
          disabled={uploading}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60 sm:w-auto"
        >
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <UploadCloud className="h-4 w-4" />}
          {uploading ? 'Extracting OCR & Inspecting Metadata...' : 'Upload & Run AI OCR'}
        </button>
      </form>

      {samples.length > 0 && (
        <div className="mt-4 border-t border-slate-100 pt-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Defense Demo Test Kit (Download & Re-upload to Test Pipeline)
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {samples.map((s) => (
              <a
                key={s.filename}
                href={s.downloadUrl}
                download={s.filename}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                  s.isTamperTest
                    ? 'border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                }`}
              >
                {s.isTamperTest ? (
                  <FileWarning className="h-3.5 w-3.5" />
                ) : (
                  <FileCheck className="h-3.5 w-3.5" />
                )}
                {s.filename}
              </a>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
