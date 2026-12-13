const env = require('./config/env');
const { getDb } = require('./db/database');
const { seedDatabase } = require('./db/seed');
const { createApp } = require('./app');

async function startServer() {
  const db = getDb();
  const seedResult = await seedDatabase(db, { forceReset: false });
  if (seedResult.seeded) {
    console.log(
      `Seeded ${seedResult.candidatesCount} Bangladeshi candidate cases and ${seedResult.recruitersCount} recruiter organizations.`
    );
  }

  const app = createApp();
  app.listen(env.port, () => {
    console.log(`Job Verify AI Backend listening on http://localhost:${env.port}`);
    console.log(`OCR Mode: ${env.ocrProvider} | Storage Driver: ${env.storageDriver}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Job Verify AI server:', err);
  process.exit(1);
});
