import React, { useEffect, useRef, useState } from 'react';
import { UploadCloud, FileWarning, FileCheck, Loader2 } from 'lucide-react';
import { apiRequest } from '../api/client';
import { DOC_TYPE_OPTIONS } from '../utils/docTypes';

export default function DocumentUploadCard({ verificationId, onUploaded }) {
  const [docType, setDocType] = useState('NID_FRONT');
  const [file, setFile] = useState(null);
  const [autoSubmit, setAutoSubmit] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [samples, setSamples] = useState([]);
  const fileInputRef = useRef(null);

  useEffect(() => {
    apiRequest('/api/public/samples')
      .then((res) => setSamples(res.samples || []))
      .catch(() => {});
  }, []);

  const handleUpload = async (e) => {
    e.preventDefault();
    if (!file) {
      setError('Please choose a JPG, PNG, or PDF file first.');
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
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      if (onUploaded) onUploaded(res.verification);
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-gray-900">Add Document</h3>
          <p className="mt-0.5 text-xs text-gray-500">
            Upload JPG, PNG, or PDF files (max 10 MB). We calculate SHA-256, read text, and update your Risk Score.
          </p>
        </div>
      </div>

      {error && (
        <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      )}

      <form onSubmit={handleUpload} className="mt-4 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-gray-700">Document Type</label>
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
              className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              {DOC_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-gray-700">Choose File</label>
            <input
              ref={fileInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,.webp,.pdf,.txt"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
              className="w-full rounded-lg border border-gray-300 bg-gray-50 px-2.5 py-1.5 text-xs text-gray-700 file:mr-3 file:rounded-md file:border-0 file:bg-blue-600 file:px-3 file:py-1 file:text-xs file:font-medium file:text-white hover:file:bg-blue-700"
            />
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs text-gray-600">
          <input
            type="checkbox"
            checked={autoSubmit}
            onChange={(e) => setAutoSubmit(e.target.checked)}
            className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
          />
          Run verification check and submit for review automatically
        </label>

        <button
          type="submit"
          disabled={uploading}
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60 sm:w-auto"
        >
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <UploadCloud className="h-4 w-4" />}
          {uploading ? 'Checking Document...' : 'Add Document'}
        </button>
      </form>

      {samples.length > 0 && (
        <div className="mt-4 border-t border-gray-100 pt-3">
          <p className="text-xs font-medium text-gray-500">
            Synthetic Test Samples (Demo Only — download and upload to test clean vs. tampered files):
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {samples.map((s) => (
              <a
                key={s.filename}
                href={s.downloadUrl}
                download={s.filename}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium ${
                  s.isTamperTest
                    ? 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                    : 'border-green-200 bg-green-50 text-green-700 hover:bg-green-100'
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
