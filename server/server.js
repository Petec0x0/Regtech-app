'use strict';

// Loads and validates configuration first. If the environment is wrong this exits
// here with a readable message, instead of failing later inside a request handler
// the way an undefined JWT_SECRET used to.
const { config } = require('./config/env');

const mongoose = require('mongoose');
const app = require('./app');

let server;

async function start() {
  try {
    // useNewUrlParser / useUnifiedTopology were removed in Mongoose 7 and were
    // deprecated long before; the old connection options are simply gone.
    await mongoose.connect(config.DB_HOST, { serverSelectionTimeoutMS: 10000 });
    console.log('Database connection established');
  } catch (err) {
    console.error('Database connection failed:', err.message);
    console.error('Check DB_HOST in server/.env and that the database is reachable.');
    process.exit(1);
  }

  server = app.listen(config.PORT, () => {
    console.log(`Server is running on port ${config.PORT} (${config.NODE_ENV})`);
  });
}

async function shutdown(signal) {
  console.log(`${signal} received, shutting down`);
  const timer = setTimeout(() => process.exit(1), 10000);
  timer.unref();
  try {
    if (server) await new Promise((resolve) => server.close(resolve));
    await mongoose.connection.close();
    clearTimeout(timer);
    process.exit(0);
  } catch (err) {
    console.error('Shutdown error:', err.message);
    process.exit(1);
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

// An unawaited rejection used to be the normal failure mode here: the original
// called mongoose.connect() and never awaited or caught it, so a bad DB_HOST
// produced a silent unhandled rejection while the HTTP server started anyway.
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled rejection:', reason);
  process.exit(1);
});
process.on('uncaughtException', (err) => {
  console.error('Uncaught exception:', err);
  process.exit(1);
});

if (require.main === module) start();

module.exports = { start, shutdown };
