// Capture stdout/stderr writes for assertion. We mock at the process-stream
// level because that's exactly what the logger writes to.
const captured = { stdout: [], stderr: [] };
const origStdout = process.stdout.write.bind(process.stdout);
const origStderr = process.stderr.write.bind(process.stderr);

beforeEach(() => {
  captured.stdout = [];
  captured.stderr = [];
  process.stdout.write = (chunk, ...rest) => {
    captured.stdout.push(String(chunk));
    return true;
  };
  process.stderr.write = (chunk, ...rest) => {
    captured.stderr.push(String(chunk));
    return true;
  };
});

afterEach(() => {
  process.stdout.write = origStdout;
  process.stderr.write = origStderr;
  jest.resetModules();
});

function load() {
  // Reload module each test so LOG_LEVEL env changes take effect.
  return require('../logger');
}

describe('logger — JSON line output', () => {
  it('emits info to stdout as JSON with timestamp and message', () => {
    const { logger } = load();
    logger.info('hello', { route: '/x' });
    expect(captured.stdout).toHaveLength(1);
    const entry = JSON.parse(captured.stdout[0]);
    expect(entry.level).toBe('info');
    expect(entry.msg).toBe('hello');
    expect(entry.route).toBe('/x');
    expect(entry.ts).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(entry.service).toBe('munchly-server');
  });

  it('routes warn/error to stderr', () => {
    const { logger } = load();
    logger.warn('careful');
    logger.error('boom');
    expect(captured.stdout).toHaveLength(0);
    expect(captured.stderr).toHaveLength(2);
    expect(JSON.parse(captured.stderr[0]).level).toBe('warn');
    expect(JSON.parse(captured.stderr[1]).level).toBe('error');
  });

  it('redacts PII keys in extra context', () => {
    const { logger } = load();
    logger.info('login', { email: 'a@b.com', user_id: 'uid-1' });
    const entry = JSON.parse(captured.stdout[0]);
    expect(entry.email).toBe('[redacted]');
    expect(entry.user_id).toBe('uid-1');
  });

  it('child logger inherits parent context and merges its own', () => {
    const { logger } = load();
    const reqLogger = logger.child({ requestId: 'req-1' });
    reqLogger.info('handled', { route: '/x' });
    const entry = JSON.parse(captured.stdout[0]);
    expect(entry.service).toBe('munchly-server');
    expect(entry.requestId).toBe('req-1');
    expect(entry.route).toBe('/x');
  });
});

describe('logger — level filtering', () => {
  it('drops debug below info threshold', () => {
    process.env.LOG_LEVEL = 'info';
    const { logger } = load();
    logger.debug('quiet');
    logger.info('loud');
    expect(captured.stdout).toHaveLength(1);
    expect(JSON.parse(captured.stdout[0]).msg).toBe('loud');
    delete process.env.LOG_LEVEL;
  });
});
