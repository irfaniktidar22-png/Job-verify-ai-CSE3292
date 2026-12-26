import React, { useEffect, useState } from 'react';
import { X, ExternalLink, Download, FileText, Image as ImageIcon } from 'lucide-react';
import { formatDocType } from '../utils/docTypes';
import {
  downloadAuthenticatedFile,
  fetchAuthenticatedBlobUrl,
  resolveApiUrl,
} from '../api/client';

export default function DocumentPreviewModal({ doc, onClose }) {
  const isImage =
    String(doc?.mime_type || '').startsWith('image/') ||
    /\.(png|jpe?g|webp|gif)$/i.test(doc?.original_filename || '');
  const isPdf =
    doc?.mime_type === 'application/pdf' || /\.pdf$/i.test(doc?.original_filename || '');

  const rawText = String(doc?.extracted_text || '').trim();
  const hasReadableLines =
    rawText.length > 0 && !rawText.startsWith('Checked ') && !rawText.startsWith('[Deterministic');

  const [viewMode, setViewMode] = useState(hasReadableLines || !isPdf ? 'content' : 'pdf');
  const [imgError, setImgError] = useState(false);
  const [blobMediaUrl, setBlobMediaUrl] = useState('');
  const [mediaError, setMediaError] = useState('');

  useEffect(() => {
    setImgError(false);
    setMediaError('');
    setViewMode(hasReadableLines || !isPdf ? 'content' : 'pdf');
  }, [doc?.id, hasReadableLines, isPdf]);

  useEffect(() => {
    if (!doc?.url) {
      setBlobMediaUrl('');
      return undefined;
    }
    let active = true;
    let createdObjectUrl = '';

    if (!doc.url.startsWith('/api/')) {
      setBlobMediaUrl(resolveApiUrl(doc.url));
      return undefined;
    }

    fetchAuthenticatedBlobUrl(doc.url)
      .then((objectUrl) => {
        if (!active) {
          if (objectUrl.startsWith('blob:')) URL.revokeObjectURL(objectUrl);
          return;
        }
        createdObjectUrl = objectUrl;
        setBlobMediaUrl(objectUrl);
      })
      .catch((err) => {
        if (active) setMediaError(err.message);
      });

    return () => {
      active = false;
      if (createdObjectUrl.startsWith('blob:')) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [doc?.id, doc?.url]);

  if (!doc) return null;

  const handleDownload = async () => {
    if (!doc.url) return;
    try {
      await downloadAuthenticatedFile(
        `${doc.url}${doc.url.includes('?') ? '&' : '?'}download=1`,
        doc.original_filename || 'document'
      );
    } catch (err) {
      setMediaError(err.message);
    }
  };

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const titleLine = lines[0] || doc.original_filename;
  const bodyLines = lines.slice(1);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="rounded-lg bg-blue-50 p-2 text-blue-600">
              {isImage ? <ImageIcon className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-gray-100 px-2 py-0.5 text-[11px] font-medium text-gray-700">
                  {formatDocType(doc.doc_type)}
                </span>
                <h2 className="truncate text-sm font-semibold text-gray-900">
                  {doc.original_filename}
                </h2>
              </div>
              <p className="mt-0.5 font-mono text-[11px] text-gray-500">
                {(doc.file_size / 1024).toFixed(1)} KB • SHA-256: {doc.file_sha256?.slice(0, 18)}...
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {blobMediaUrl && (
              <a
                href={blobMediaUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
              >
                Open Raw
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
            {doc.url && (
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1 rounded-md bg-blue-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
              >
                <Download className="h-3 w-3" />
                Download
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1.5 text-gray-500 hover:bg-gray-100"
              aria-label="Close document viewer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {isPdf && (
          <div className="flex items-center justify-between border-b border-gray-200 bg-gray-50 px-5 py-2">
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={() => setViewMode('content')}
                className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                  viewMode === 'content'
                    ? 'bg-blue-600 text-white'
                    : 'bg-white text-gray-700 hover:bg-gray-100'
                }`}
              >
                Document Preview
              </button>
              <button
                type="button"
                onClick={() => setViewMode('pdf')}
                className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                  viewMode === 'pdf'
                    ? 'bg-blue-600 text-white'
                    : 'bg-white text-gray-700 hover:bg-gray-100'
                }`}
              >
                PDF Viewer
              </button>
            </div>
            <span className="hidden text-[11px] text-gray-500 sm:inline">
              Use Download or Open Raw if your browser blocks inline PDFs
            </span>
          </div>
        )}

        {mediaError && (
          <div className="border-b border-red-200 bg-red-50 px-5 py-2 text-xs text-red-700">
            {mediaError}
          </div>
        )}

        <div className="flex-1 overflow-auto bg-gray-100 p-5">
          {isImage && !imgError && blobMediaUrl ? (
            <div className="flex flex-col items-center justify-center gap-4">
              <img
                src={blobMediaUrl}
                alt={doc.original_filename}
                onError={() => setImgError(true)}
                className="max-h-[60vh] max-w-full rounded-lg border border-gray-300 bg-white object-contain shadow-sm"
              />
              {hasReadableLines && (
                <div className="w-full max-w-xl rounded-lg border border-gray-200 bg-white p-4 text-xs text-gray-700">
                  <p className="mb-1.5 font-semibold text-gray-900">OCR Extracted Text</p>
                  <pre className="whitespace-pre-wrap font-sans leading-relaxed">{rawText}</pre>
                </div>
              )}
            </div>
          ) : isPdf && viewMode === 'pdf' && blobMediaUrl ? (
            <div className="space-y-3">
              <iframe
                src={blobMediaUrl}
                title={doc.original_filename}
                className="h-[62vh] w-full rounded-lg border border-gray-300 bg-white"
              />
              {hasReadableLines && (
                <p className="text-center text-xs text-gray-500">
                  Blank preview? Switch to{' '}
                  <button
                    type="button"
                    onClick={() => setViewMode('content')}
                    className="font-medium text-blue-600 underline"
                  >
                    Document Preview
                  </button>{' '}
                  or click <strong>Download</strong> above.
                </p>
              )}
            </div>
          ) : (
            <div className="mx-auto max-w-xl overflow-hidden rounded-lg border border-gray-300 bg-white shadow-sm">
              <div className="bg-blue-600 px-6 py-4 text-white">
                <p className="text-xs uppercase tracking-wider text-blue-100">
                  {formatDocType(doc.doc_type)}
                </p>
                <h3 className="mt-1 text-base font-bold">{titleLine}</h3>
              </div>
              <div className="space-y-2.5 p-6 text-sm text-gray-800">
                {bodyLines.length > 0 ? (
                  bodyLines.map((line, i) => (
                    <p key={i} className="border-b border-gray-100 pb-2 last:border-0">
                      {line}
                    </p>
                  ))
                ) : (
                  <p className="text-xs text-gray-500">
                    {rawText || 'Preview text is not embedded in this file. Click Download to view the file.'}
                  </p>
                )}
              </div>
              <div className="border-t border-gray-200 bg-gray-50 px-6 py-3 font-mono text-[11px] text-gray-500">
                File: {doc.original_filename} • SHA-256: {doc.file_sha256}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
