const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const env = require('./config/env');
const { getDb, closeDb } = require('./db/database');
const { seedDatabase } = require('./db/seed');
const { createApp } = require('./app');
const { appendSqliteAuditLog } = require('./services/auditService');

function ensureProductionAdmin(db) {
  if (!env.adminBootstrapEmail || !env.adminBootstrapPassword) return;
  const existingAdmin = db
    .prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1")
    .get();
  if (existingAdmin) return;

  if (String(env.adminBootstrapPassword).length < 10) {
    throw new Error('ADMIN_BOOTSTRAP_PASSWORD must be at least 10 characters.');
  }

  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const passwordHash = bcrypt.hashSync(String(env.adminBootstrapPassword), 12);

  db.prepare(`
    INSERT INTO users (
      id, email, password_hash, full_name, role, account_status,
      organization_name, organization_type, plan_tier,
      verification_credits_used, verification_quota, is_test_data, created_at, updated_at
    ) VALUES (?, ?, ?, ?, 'admin', 'ACTIVE', 'JobVerify AI Compliance', 'Platform Governance', 'ENTERPRISE_API', 0, 10000, 0, ?, ?)
  `).run(id, env.adminBootstrapEmail, passwordHash, env.adminBootstrapName, now, now);

  appendSqliteAuditLog(db, {
    actorId: id,
    actorRole: 'admin',
    actorName: env.adminBootstrapName,
    actionType: 'ADMIN_BOOTSTRAPPED',
    targetType: 'user',
    targetId: id,
    reason: `Initialized production admin account (${env.adminBootstrapEmail})`,
    createdAt: now,
  });
  console.log(`Initialized production admin account: ${env.adminBootstrapEmail}`);
}

async function startServer() {
  env.validateSecurityConfig();

  const db = getDb();
  if (env.enableDemoAccounts) {
    const seedResult = await seedDatabase(db, { forceReset: false });
    if (seedResult.seeded) {
      console.log(
        `Loaded ${seedResult.candidatesCount} synthetic demo candidates and ${seedResult.recruitersCount} recruiters.`
      );
    }
  } else {
    ensureProductionAdmin(db);
    console.log('Production/non-demo mode active: synthetic demo accounts and seeding are disabled.');
  }

  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(`JobVerify AI server running on port ${env.port} (${env.nodeEnv})`);
    console.log(`Base URL: ${env.appBaseUrl} | OCR mode: ${env.ocrProvider}`);
  });

  const gracefulShutdown = () => {
    server.close(() => {
      closeDb();
      process.exit(0);
    });
  };

  process.on('SIGINT', gracefulShutdown);
  process.on('SIGTERM', gracefulShutdown);
}

startServer().catch((err) => {
  console.error('Failed to start JobVerify AI server:', err.message || err);
  process.exit(1);
});
