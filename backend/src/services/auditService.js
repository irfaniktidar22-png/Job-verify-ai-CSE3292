const crypto = require('node:crypto');

const GENESIS_PREV_HASH = '0'.repeat(64);

function sortDeep(value) {
  if (Array.isArray(value)) {
    return value.map(sortDeep);
  }
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    return Object.keys(value)
      .sort()
      .reduce((acc, key) => {
        acc[key] = sortDeep(value[key]);
        return acc;
      }, {});
  }
  return value instanceof Date ? value.toISOString() : value;
}

/**
 * Compute deterministic SHA-256 link hash for an audit_logs entry.
 */
function computeAuditEntryHash({
  verificationId = null,
  actorId = null,
  actorRole,
  actorName,
  actionType,
  targetType = 'verification',
  targetId = null,
  fromStatus = null,
  toStatus = null,
  reason = '',
  metadata = {},
  createdAt,
  prevEntryHash = GENESIS_PREV_HASH,
}) {
  const canonical = JSON.stringify(
    sortDeep({
      verificationId: verificationId || null,
      actorId: actorId || null,
      actorRole: String(actorRole || 'system'),
      actorName: String(actorName || 'Job Verify AI'),
      actionType: String(actionType || ''),
      targetType: String(targetType || 'verification'),
      targetId: targetId ? String(targetId) : null,
      fromStatus: fromStatus || null,
      toStatus: toStatus || null,
      reason: String(reason || ''),
      metadata: metadata || {},
      createdAt: createdAt instanceof Date ? createdAt.toISOString() : String(createdAt),
      prevEntryHash: String(prevEntryHash || GENESIS_PREV_HASH),
    })
  );

  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

/**
 * Append a hash-chained audit record into SQLite audit_logs.
 */
function appendSqliteAuditLog(db, {
  verificationId = null,
  fromStatus = null,
  toStatus = null,
  actorId = null,
  actorRole = 'system',
  actorName = 'Job Verify AI',
  actionType = 'STATUS_UPDATED',
  targetType = 'verification',
  targetId = null,
  reason = '',
  metadata = {},
  createdAt = new Date().toISOString(),
}) {
  const id = crypto.randomUUID();
  const lastRow = db
    .prepare('SELECT entry_hash FROM audit_logs ORDER BY seq_no DESC LIMIT 1')
    .get();
  const prevEntryHash = lastRow?.entry_hash || GENESIS_PREV_HASH;
  const resolvedTargetId = targetId || verificationId || null;

  const entryHash = computeAuditEntryHash({
    verificationId,
    actorId,
    actorRole,
    actorName,
    actionType,
    targetType,
    targetId: resolvedTargetId,
    fromStatus,
    toStatus,
    reason,
    metadata,
    createdAt,
    prevEntryHash,
  });

  db.prepare(`
    INSERT INTO audit_logs (
      id, verification_id, from_status, to_status,
      actor_id, actor_role, actor_name, action_type,
      target_type, target_id, reason, metadata_json,
      prev_entry_hash, entry_hash, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    verificationId,
    fromStatus,
    toStatus,
    actorId,
    actorRole,
    actorName,
    actionType,
    targetType,
    resolvedTargetId,
    reason,
    JSON.stringify(metadata || {}),
    prevEntryHash,
    entryHash,
    createdAt
  );

  return id;
}

/**
 * Verify cryptographic integrity of ordered SQLite audit_logs rows.
 */
function verifyAuditChain(entries = []) {
  let expectedPrev = GENESIS_PREV_HASH;
  let checked = 0;

  for (let i = 0; i < entries.length; i += 1) {
    const row = entries[i];
    const seqNo = row.seq_no ?? i + 1;
    if (!row.prev_entry_hash && row.entry_hash === row.id) {
      expectedPrev = row.entry_hash;
      checked += 1;
      continue;
    }

    if (row.prev_entry_hash !== expectedPrev) {
      return {
        valid: false,
        totalChecked: checked,
        brokenAtSeqNo: seqNo,
        reason: `Broken prev_entry_hash link at seq_no=${seqNo}`,
      };
    }

    const metadata =
      typeof row.metadata_json === 'string'
        ? JSON.parse(row.metadata_json || '{}')
        : row.metadata_json || {};

    const recomputed = computeAuditEntryHash({
      verificationId: row.verification_id || null,
      actorId: row.actor_id || null,
      actorRole: row.actor_role,
      actorName: row.actor_name,
      actionType: row.action_type,
      targetType: row.target_type || 'verification',
      targetId: row.target_id || null,
      fromStatus: row.from_status || null,
      toStatus: row.to_status || null,
      reason: row.reason || '',
      metadata,
      createdAt: row.created_at,
      prevEntryHash: row.prev_entry_hash,
    });

    const storedBuf = Buffer.from(String(row.entry_hash || ''), 'utf8');
    const recomputedBuf = Buffer.from(recomputed, 'utf8');
    const matches =
      storedBuf.length === recomputedBuf.length && crypto.timingSafeEqual(storedBuf, recomputedBuf);

    if (!matches) {
      return {
        valid: false,
        totalChecked: checked,
        brokenAtSeqNo: seqNo,
        reason: `Entry hash mismatch at seq_no=${seqNo}`,
      };
    }

    expectedPrev = row.entry_hash;
    checked += 1;
  }

  return {
    valid: true,
    totalChecked: checked,
    brokenAtSeqNo: null,
    reason: null,
  };
}

module.exports = {
  GENESIS_PREV_HASH,
  computeAuditEntryHash,
  appendSqliteAuditLog,
  verifyAuditChain,
};
