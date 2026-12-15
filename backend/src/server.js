const env = require('./config/env');
const { getDb, closeDb } = require('./db/database');
const { seedDatabase } = require('./db/seed');
const { createApp } = require('./app');

async function startServer() {
  const db = getDb();
  const seedResult = await seedDatabase(db, { forceReset: false });
  if (seedResult.seeded) {
    console.log(
      `Loaded ${seedResult.candidatesCount} sample candidates and ${seedResult.recruitersCount} recruiters.`
    );
  }

  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(`Job Verify AI backend running at http://localhost:${env.port}`);
    console.log(`OCR mode: ${env.ocrProvider} | File storage: ${env.storageDriver}`);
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
  console.error('Failed to start Job Verify AI server:', err);
  process.exit(1);
});
