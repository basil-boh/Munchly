const { redactObject, stripQueryString, scrubEvent, PII_KEYS } = require('../pii-scrub');

describe('PII_KEYS regex', () => {
  it.each([
    'email',
    'Email',
    'EMAIL',
    'user_email',
    'phoneNumber',
    'password',
    'oldPassword',
    'token',
    'access_token',
    'authorization',
    'cookie',
    'api_secret',
    'address',
    'postal_code',
    'postcode',
  ])('matches sensitive key "%s"', (key) => {
    expect(PII_KEYS.test(key)).toBe(true);
  });

  it.each(['id', 'name', 'createdAt', 'amount_cents', 'listing_id', 'order_id'])(
    'leaves non-sensitive key "%s" alone',
    (key) => {
      expect(PII_KEYS.test(key)).toBe(false);
    },
  );
});

describe('redactObject', () => {
  it('replaces sensitive scalar values with [redacted]', () => {
    expect(redactObject({ email: 'a@b.com', name: 'Alice' })).toEqual({
      email: '[redacted]',
      name: 'Alice',
    });
  });

  it('recurses into nested objects', () => {
    const out = redactObject({
      user: { email: 'a@b.com', name: 'Alice' },
      meta: { token: 'sk_test_123', ok: true },
    });
    expect(out).toEqual({
      user: { email: '[redacted]', name: 'Alice' },
      meta: { token: '[redacted]', ok: true },
    });
  });

  it('handles arrays of objects', () => {
    const out = redactObject({
      items: [
        { id: 1, password: 'hunter2' },
        { id: 2, password: 'swordfish' },
      ],
    });
    expect(out).toEqual({
      items: [
        { id: 1, password: '[redacted]' },
        { id: 2, password: '[redacted]' },
      ],
    });
  });

  it('passes through primitives and null', () => {
    expect(redactObject(null)).toBe(null);
    expect(redactObject(undefined)).toBe(undefined);
    expect(redactObject('hello')).toBe('hello');
    expect(redactObject(42)).toBe(42);
  });

  it('does not leak the original reference (returns a copy)', () => {
    const input = { email: 'a@b.com' };
    const out = redactObject(input);
    expect(out).not.toBe(input);
    expect(input.email).toBe('a@b.com'); // original untouched
  });
});

describe('stripQueryString', () => {
  it('removes everything after the first ?', () => {
    expect(stripQueryString('https://api/x?token=abc')).toBe('https://api/x');
  });
  it('preserves urls without query strings', () => {
    expect(stripQueryString('https://api/x')).toBe('https://api/x');
  });
  it('passes through non-strings', () => {
    expect(stripQueryString(undefined)).toBe(undefined);
    expect(stripQueryString(null)).toBe(null);
  });
});

describe('scrubEvent — Sentry beforeSend integration', () => {
  it('redacts request headers, cookies, query string, and body', () => {
    const event = {
      request: {
        url: 'https://api/checkout?secret=abc&order=123',
        headers: { authorization: 'Bearer xxx', 'user-agent': 'Mozilla' },
        cookies: 'sid=xyz',
        data: { email: 'a@b.com', listing_id: 'L1' },
      },
    };
    const out = scrubEvent(event);
    expect(out.request.url).toBe('https://api/checkout');
    expect(out.request.headers.authorization).toBe('[redacted]');
    expect(out.request.headers['user-agent']).toBe('Mozilla');
    expect(out.request.cookies).toBe('[redacted]');
    expect(out.request.data.email).toBe('[redacted]');
    expect(out.request.data.listing_id).toBe('L1');
  });

  it('strips email/ip/username from event.user', () => {
    const event = {
      user: { id: 'uid-123', email: 'a@b.com', ip_address: '1.2.3.4', username: 'alice' },
    };
    const out = scrubEvent(event);
    expect(out.user).toEqual({ id: 'uid-123' });
  });

  it('redacts event.extra recursively', () => {
    const event = { extra: { context: { authorization: 'Bearer xxx', requestId: 'req-1' } } };
    const out = scrubEvent(event);
    expect(out.extra.context.authorization).toBe('[redacted]');
    expect(out.extra.context.requestId).toBe('req-1');
  });

  it('passes through events without any sensitive fields', () => {
    const event = { message: 'something happened', level: 'info' };
    expect(scrubEvent(event)).toEqual({ message: 'something happened', level: 'info' });
  });

  it('handles falsy event gracefully', () => {
    expect(scrubEvent(null)).toBe(null);
    expect(scrubEvent(undefined)).toBe(undefined);
  });
});
