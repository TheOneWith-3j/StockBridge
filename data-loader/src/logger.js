const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };

export function createLogger(level = 'info', write = (line) => console.log(line)) {
  const threshold = LEVELS[level] ?? LEVELS.info;

  function log(lvl, event, fields = {}) {
    if (LEVELS[lvl] < threshold) return;
    write(JSON.stringify({ time: new Date().toISOString(), level: lvl, event, ...fields }));
  }

  return {
    debug: (event, fields) => log('debug', event, fields),
    info: (event, fields) => log('info', event, fields),
    warn: (event, fields) => log('warn', event, fields),
    error: (event, fields) => log('error', event, fields),
  };
}

export function redact(text) {
  return String(text).replace(/apikey=[^&\s"']+/gi, 'apikey=REDACTED');
}
