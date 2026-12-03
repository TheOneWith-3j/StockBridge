import { loadConfig } from './config.js';
import { createLogger } from './logger.js';
import * as store from './db.js';
import { runLoad } from './pipeline.js';
import { exportCsv, seedFromCsv } from './csv.js';

const COMMANDS = ['load', 'export', 'seed'];

async function main() {
  const command = process.argv[2] ?? 'load';
  if (!COMMANDS.includes(command)) {
    console.error(`Unknown command "${command}". Use one of: ${COMMANDS.join(', ')}`);
    return 1;
  }

  let config;
  let forceRefresh = false;
  try {
    const runArguments = process.argv.slice(3);
    forceRefresh = runArguments.includes('--force');
    if (forceRefresh && command !== 'load') {
      throw new Error('--force can only be used with the load command');
    }
    const tickerArguments = runArguments.filter((argument) => argument !== '--force');
    if (tickerArguments.length > 1) {
      throw new Error('Provide at most one comma-separated ticker argument');
    }
    const selectedTickers = tickerArguments[0]?.split(',');
    config = loadConfig({
      requireApiKey: command === 'load',
      selectedTickers,
    });
  } catch (err) {
    console.error(`Configuration error: ${err.message}`);
    return 1;
  }

  const log = createLogger(config.logLevel);
  let client;
  try {
    client = await store.connect(config.db);
  } catch (err) {
    log.error('db_connect_failed', { host: config.db.host, database: config.db.database, error: err.message });
    return 1;
  }

  try {
    if (command === 'load') {
      const result = await runLoad({ client, config, log, store, forceRefresh });
      if (result.status !== 'failed' && (result.inserted > 0 || result.updated > 0)) {
        try {
          await exportCsv({ client, file: config.seedFile, log, store });
        } catch (err) {
          log.warn('export_skipped', { error: err.message });
        }
      }
      return result.status === 'failed' ? 1 : 0;
    }

    if (command === 'export') {
      await exportCsv({ client, file: config.seedFile, log, store });
      return 0;
    }

    const result = await seedFromCsv({ client, config, file: config.seedFile, log, store });
    return result.status === 'failed' ? 1 : 0;
  } catch (err) {
    log.error('command_failed', { command, error: err.message });
    return 1;
  } finally {
    await client.end().catch(() => {});
  }
}

process.exitCode = await main();
