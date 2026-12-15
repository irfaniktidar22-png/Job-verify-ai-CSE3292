import React, { useState } from 'react';
import { FileText, AlertCircle, ChevronDown, ChevronUp, Eye, Trash2 } from 'lucide-react';
import { formatDocType } from '../utils/docTypes';
import DocumentPreviewModal from './DocumentPreviewModal';

export default function OcrExtractionCard({ doc, onDelete, deleting = false }) {
  const [showText, setShowText] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const fields = doc.extractedFields || {};
  const flags = doc.metadataFlags || [];

  const displayFields = [
    ['Full Name', fields.fullName],
    ['NID Number', fields.nidNumber],
    ['Date of Birth', fields.dateOfBirth],
    ['Issued By', fields.issuingAuthority],
    ['Degree / Role', fields.degreeOrRole],
    ['GPA / CGPA', fields.gpaOrGrade],
    ['Passing Year', fields.graduationYear],
    ['Company', fields.employerName],
    ['Document No', fields.documentNumber],
    ['District', fields.district],
  ].filter(([, val]) => val !== null && val !== undefined && val !== '');

  return (
    <>
      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-gray-100 pb-3">
          <div className="flex items-start gap-3">
            <div className="rounded-lg bg-blue-50 p-2 text-blue-600">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-800">
                  {formatDocType(doc.doc_type)}
                </span>
                <span className="text-sm font-semibold text-gray-900">{doc.original_filename}</span>
              </div>
              <p className="mt-1 font-mono text-xs text-gray-500">
                SHA-256: {doc.file_sha256.slice(0, 20)}... • {(doc.file_size / 1024).toFixed(1)} KB
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-gray-100 px-2 py-1 text-xs text-gray-700">
              Text Read: {Math.round((doc.ocr_confidence || 0) * 100)}%
            </span>
            {doc.url && (
              <button
                type="button"
                onClick={() => setShowPreview(true)}
                className="inline-flex items-center gap-1 rounded-md border border-gray-300 bg-white px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50"
              >
                <Eye className="h-3.5 w-3.5" />
                View File
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                disabled={deleting}
                onClick={() => onDelete(doc.id)}
                className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
              >
                <Trash2 className="h-3 w-3" />
                {deleting ? 'Removing...' : 'Remove'}
              </button>
            )}
          </div>
        </div>

        {flags.length > 0 && (
          <div className="mt-3 space-y-1.5">
            {flags.map((flag, i) => (
              <div
                key={i}
                className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
              >
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
                <span>{flag.message}</span>
              </div>
            ))}
          </div>
        )}

        {displayFields.length > 0 && (
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {displayFields.map(([label, val]) => (
              <div key={label} className="rounded-lg bg-gray-50 px-3 py-2">
                <span className="block text-[11px] text-gray-500">{label}</span>
                <span className="mt-0.5 block truncate text-xs font-medium text-gray-900">
                  {String(val)}
                </span>
              </div>
            ))}
          </div>
        )}

        <div className="mt-3">
          <button
            type="button"
            onClick={() => setShowText((prev) => !prev)}
            className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-800"
          >
            {showText ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
            {showText ? 'Hide Extracted Text' : 'Show Extracted Text'}
          </button>
          {showText && (
            <pre className="mt-2 max-h-40 overflow-auto rounded-lg border border-gray-200 bg-gray-50 p-3 font-mono text-xs text-gray-800">
              {doc.extracted_text || 'No text extracted from this file.'}
            </pre>
          )}
        </div>
      </div>

      <DocumentPreviewModal doc={showPreview ? doc : null} onClose={() => setShowPreview(false)} />
    </>
  );
}
