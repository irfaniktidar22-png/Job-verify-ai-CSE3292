import React, { useState } from 'react';
import { FileText, Cpu, AlertCircle, ChevronDown, ChevronUp, ExternalLink } from 'lucide-react';

export default function OcrExtractionCard({ doc }) {
  const [showRaw, setShowRaw] = useState(false);
  const fields = doc.extractedFields || {};
  const flags = doc.metadataFlags || [];

  const displayFields = [
    ['Full Name', fields.fullName],
    ['NID Number', fields.nidNumber],
    ['Date of Birth', fields.dateOfBirth],
    ['Issuing Authority', fields.issuingAuthority],
    ['Degree / Role', fields.degreeOrRole],
    ['CGPA / GPA', fields.gpaOrGrade],
    ['Graduation Year', fields.graduationYear],
    ['Employer', fields.employerName],
    ['Document No', fields.documentNumber],
    ['District', fields.district],
  ].filter(([, val]) => val !== null && val !== undefined && val !== '');

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-start gap-3">
          <div className="rounded-lg bg-emerald-50 p-2 text-emerald-700">
            <FileText className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-[11px] font-bold text-white">
                {doc.doc_type}
              </span>
              <span className="text-sm font-bold text-slate-900">{doc.original_filename}</span>
            </div>
            <p className="mt-1 font-mono text-[11px] text-slate-500">
              SHA-256: {doc.file_sha256.slice(0, 24)}... • {(doc.file_size / 1024).toFixed(1)} KB
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-1 font-mono text-[11px] font-medium text-slate-700">
            <Cpu className="h-3 w-3 text-emerald-700" />
            {doc.ocr_provider} ({Math.round((doc.ocr_confidence || 0) * 100)}%)
          </span>
          {doc.url && (
            <a
              href={doc.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              View File
              <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      </div>

      {flags.length > 0 && (
        <div className="mt-3 space-y-1.5">
          {flags.map((flag, i) => (
            <div
              key={i}
              className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
              <span>{flag.message}</span>
            </div>
          ))}
        </div>
      )}

      <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {displayFields.map(([label, val]) => (
          <div key={label} className="rounded-lg bg-slate-50 px-3 py-2">
            <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              {label}
            </span>
            <span className="mt-0.5 block truncate text-xs font-bold text-slate-900">{String(val)}</span>
          </div>
        ))}
      </div>

      <div className="mt-3">
        <button
          type="button"
          onClick={() => setShowRaw((v) => !v)}
          className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-900"
        >
          {showRaw ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          {showRaw ? 'Hide Raw OCR Text' : 'Inspect Raw OCR Text'}
        </button>
        {showRaw && (
          <pre className="mt-2 max-h-40 overflow-auto rounded-lg bg-slate-900 p-3 font-mono text-[11px] text-emerald-200">
            {doc.extracted_text || 'No raw text extracted'}
          </pre>
        )}
      </div>
    </div>
  );
}
