const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const { getDb } = require('../db/database');
const env = require('../config/env');
const { authenticateMediaOrStream } = require('../middleware/auth');
const { hasActiveRecruiterConsent } = require('../services/consentService');
const { appendSqliteAuditLog } = require('../services/auditService');

const router = express.Router();

const MIME_BY_EXT = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8',
};

router.get('/:docId/content', authenticateMediaOrStream, (req, res) => {
  const db = getDb();
  const doc = db.prepare('SELECT * FROM documents WHERE id = ?').get(req.params.docId);
  if (!doc) {
    return res.status(404).json({ error: 'Document not found' });
  }

  let authorized = false;
  if (req.user.role === 'admin') {
    authorized = true;
  } else if (req.user.role === 'candidate' && doc.candidate_user_id === req.user.id) {
    authorized = true;
  } else if (
    req.user.role === 'recruiter' &&
    hasActiveRecruiterConsent(db, {
      recruiterUserId: req.user.id,
      verificationId: doc.verification_id,
    })
  ) {
    authorized = true;
  }

  if (!authorized) {
    return res.status(403).json({
      error: 'Access denied: candidate consent or ownership is required to view this document.',
    });
  }

  const baseDir = path.resolve(env.uploadDir);
  const targetPath = path.resolve(doc.storage_path || path.join(baseDir, doc.stored_filename));
  if (targetPath !== baseDir && !targetPath.startsWith(`${baseDir}${path.sep}`)) {
    return res.status(403).json({ error: 'Invalid storage path' });
  }
  if (!fs.existsSync(targetPath) || !fs.statSync(targetPath).isFile()) {
    return res.status(404).json({ error: 'Document file is missing from storage' });
  }

  appendSqliteAuditLog(db, {
    verificationId: doc.verification_id,
    actorId: req.user.id,
    actorRole: req.user.role,
    actorName: req.user.organization_name || req.user.full_name,
    actionType: 'PII_DOCUMENT_ACCESSED',
    targetType: 'document',
    targetId: doc.id,
    reason: `Accessed ${doc.doc_type} (${doc.original_filename})`,
  });

  const ext = path.extname(targetPath).toLowerCase();
  const contentType = MIME_BY_EXT[ext] || doc.mime_type || 'application/octet-stream';
  const safeName = String(doc.original_filename || path.basename(targetPath)).replace(/"/g, '');
  const disposition = req.query.download === '1' ? 'attachment' : 'inline';

  res.setHeader('Content-Type', contentType);
  res.setHeader('Content-Disposition', `${disposition}; filename="${safeName}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');

  return res.sendFile(targetPath);
});

module.exports = router;
