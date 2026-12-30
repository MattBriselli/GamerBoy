import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';

function createMockDb({ rateLimitCount = 1 } = {}) {
  const calls = [];
  const makeStmt = (sql, bound = []) => ({
    sql,
    bound,
    bind(...args) {
      return makeStmt(sql, args);
    },
    async run() {
      calls.push({ kind: 'run', sql, bound });
      return { success: true, meta: { changes: 1 } };
    },
    async first() {
      calls.push({ kind: 'first', sql, bound });
      return { count: rateLimitCount };
    },
  });
  return {
    calls,
    prepare(sql) {
      return makeStmt(sql);
    },
    async batch(stmts) {
      for (const s of stmts) {
        calls.push({ kind: 'batch', sql: s.sql, bound: s.bound });
      }
      return stmts.map(() => ({ success: true, meta: { changes: 1 } }));
    },
  };
}

function makeReq(path, body, { ua = 'GBSolitaire/1.0.0 CFNetwork/1568 Darwin/24.0.0' } = {}) {
  const headers = new Headers({
    'Content-Type': 'application/json',
    'CF-Connecting-IP': '203.0.113.42',
  });
  if (ua !== null) headers.set('User-Agent', ua);
  return new Request(`https://gamerboy-feedback.mattbriselli.workers.dev${path}`, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

test('health endpoint reports d1Bound and configured status', async () => {
  const res = await worker.fetch(
    new Request('https://gamerboy-feedback.mattbriselli.workers.dev/health'),
    { DB: createMockDb(), GITHUB_TOKEN: 'tok' }
  );
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.d1Bound, true);
  assert.equal(body.configured, true);
});

test('web and app telemetry return 204 with zero D1 writes for bots and empty UA', async () => {
  for (const ua of [
    'Mediapartners-Google',
    'Googlebot/2.1',
    'ChatGPT-User/1.0',
    'Perplexity-User/1.0',
    'Claude-User/1.0',
    'Meta-ExternalAgent/1.1',
    'Google-Extended',
    'HeadlessChrome/131',
    'Playwright/1.48',
    '',
    null,
  ]) {
    const db = createMockDb();
    const webRes = await worker.fetch(makeReq('/telemetry/web', { event: 'page_view', source: 'reddit.com' }, { ua }), { DB: db });
    assert.equal(webRes.status, 204);
    const appRes = await worker.fetch(makeReq('/telemetry/app', { type: 'review_prompt', action: 'shown', app: 'GB Solitaire', platform: 'ios' }, { ua }), { DB: db });
    assert.equal(appRes.status, 204);
    assert.equal(db.calls.length, 0);
  }
});

test('web telemetry records normalized source and landing events', async () => {
  const db = createMockDb();
  const res = await worker.fetch(
    makeReq('/telemetry/web', { event: 'cta_app_store', source: 'https://www.reddit.com/r/iosgaming' }),
    { DB: db }
  );
  assert.equal(res.status, 202);
  assert.equal(db.calls.length, 1);
  assert.match(db.calls[0].sql, /INSERT INTO landing_events_daily/);
  assert.equal(db.calls[0].bound[1], 'cta_app_store');
  assert.equal(db.calls[0].bound[2], 'reddit.com');
});

test('app telemetry supports batching across review prompt, game loop, settings, achievements, and cross-promo', async () => {
  const db = createMockDb();
  const res = await worker.fetch(
    makeReq('/telemetry/app', {
      events: [
        { type: 'review_prompt', app: 'GB Solitaire', platform: 'ios', action: 'tapped_rate' },
        { type: 'game_loop', app: 'GB Solitaire', platform: 'ios', event: 'won', drawMode: 'draw3', dealType: 'daily' },
        { type: 'setting', app: 'GB Solitaire', platform: 'ios', key: 'four_color_deck', value: 'on' },
        { type: 'achievement', app: 'GB Solitaire', platform: 'ios', achievementId: 'speed_demon' },
        { type: 'cross_promo', sourceApp: 'gb-solitaire', targetApp: 'gb-freecell', platform: 'ios', event: 'click' },
        { type: 'ad_event', app: 'GB Solitaire', platform: 'ios', placement: 'sdk', event: 'att_personalized' },
        { type: 'ad_event', app: 'GB Solitaire', platform: 'ios', placement: 'game', event: 'banner_loaded' },
      ],
    }),
    { DB: db }
  );
  assert.equal(res.status, 202);
  const body = await res.json();
  assert.equal(body.recorded, 7);
  assert.equal(db.calls.length, 7);
  assert.match(db.calls[0].sql, /review_prompt_daily/);
  assert.match(db.calls[1].sql, /game_loop_daily/);
  assert.match(db.calls[2].sql, /settings_toggles_daily/);
  assert.match(db.calls[3].sql, /achievements_daily/);
  assert.match(db.calls[4].sql, /cross_promo_daily/);
  assert.match(db.calls[5].sql, /ad_events_daily/);
  assert.equal(db.calls[5].bound[3], 'sdk');
  assert.equal(db.calls[5].bound[4], 'att_personalized');
  assert.match(db.calls[6].sql, /ad_events_daily/);
  assert.equal(db.calls[6].bound[3], 'game');
  assert.equal(db.calls[6].bound[4], 'banner_loaded');
});

test('app telemetry records zero-ID dau_ping, wau_ping, and mau_ping into active_user_pings with isOwner flag', async () => {
  const db = createMockDb();
  const res = await worker.fetch(
    makeReq('/telemetry/app', {
      events: [
        { type: 'dau_ping', app: 'gb-solitaire', platform: 'ios', isOwner: false },
        { type: 'wau_ping', app: 'gb-solitaire', platform: 'ios', isOwner: true },
        { type: 'mau_ping', app: 'gb-solitaire', platform: 'android', isOwner: false },
        { type: 'dau_ping', app: 'gb-solitaire', platform: 'web', isOwner: false },
      ],
    }),
    { DB: db }
  );
  assert.equal(res.status, 202);
  const body = await res.json();
  assert.equal(body.recorded, 4);
  assert.equal(db.calls.length, 4);
  assert.match(db.calls[0].sql, /INSERT INTO active_user_pings/);
  assert.equal(db.calls[0].bound[0], 'day');
  assert.match(db.calls[0].bound[1], /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(db.calls[0].bound[2], 'gb-solitaire');
  assert.equal(db.calls[0].bound[3], 'ios');
  assert.equal(db.calls[0].bound[4], 0);
  assert.match(db.calls[1].sql, /INSERT INTO active_usage_hourly/);
  assert.match(db.calls[1].bound[0], /^\d{4}-\d{2}-\d{2}T\d{2}:00:00Z$/);
  assert.equal(db.calls[1].bound[1], 'gb-solitaire');
  assert.equal(db.calls[1].bound[2], 'ios');
  assert.equal(db.calls[1].bound[3], 0);
  assert.equal(db.calls[2].bound[0], 'week');
  assert.match(db.calls[2].bound[1], /^\d{4}-W\d{2}$/);
  assert.equal(db.calls[2].bound[4], 1);
  assert.equal(db.calls[3].bound[0], 'month');
  assert.match(db.calls[3].bound[1], /^\d{4}-\d{2}$/);
  assert.equal(db.calls[3].bound[3], 'android');
  assert.equal(db.calls[3].bound[4], 0);
});

test('app telemetry records feature_event and ignores owner gameplay telemetry while preserving owner pings', async () => {
  const db = createMockDb();
  const res = await worker.fetch(
    makeReq('/telemetry/app', {
      events: [
        { type: 'feature_event', app: 'gb-solitaire', platform: 'ios', appVersion: '1.0.0', event: 'hint', detail: 'default' },
        { type: 'feature_event', app: 'gb-solitaire', platform: 'ios', appVersion: '1.0.0', event: 'ad_error', detail: 'no_fill' },
        { type: 'feature_event', app: 'gb-solitaire', platform: 'ios', appVersion: '1.1.0', event: 'stats_open', detail: 'stats' },
        { type: 'feature_event', app: 'gb-solitaire', platform: 'ios', appVersion: '1.1.0', event: 'personal_best', detail: 'time' },
        { type: 'feature_event', app: 'gb-solitaire', platform: 'ios', appVersion: '1.1.0', event: 'deadlock_detected', detail: 'shown' },
        { type: 'game_loop', app: 'gb-solitaire', platform: 'ios', event: 'won', isOwner: true },
        { type: 'dau_ping', app: 'gb-solitaire', platform: 'ios', isOwner: true },
      ],
    }),
    { DB: db }
  );
  assert.equal(res.status, 202);
  const body = await res.json();
  assert.equal(body.recorded, 7);
  assert.match(db.calls[0].sql, /INSERT INTO feature_events_daily/);
  assert.equal(db.calls[0].bound[3], '1-0-0');
  assert.equal(db.calls[0].bound[4], 'hint');
  assert.equal(db.calls[1].bound[4], 'ad_error');
  assert.equal(db.calls[1].bound[5], 'no_fill');
  assert.equal(db.calls[2].bound[4], 'stats_open');
  assert.equal(db.calls[2].bound[5], 'stats');
  assert.equal(db.calls[3].bound[4], 'personal_best');
  assert.equal(db.calls[3].bound[5], 'time');
  assert.equal(db.calls[4].bound[4], 'deadlock_detected');
  assert.equal(db.calls[4].bound[5], 'shown');
  assert.match(db.calls[5].sql, /INSERT INTO active_user_pings/);
  assert.equal(db.calls[5].bound[4], 1);
  assert.match(db.calls[6].sql, /INSERT INTO active_usage_hourly/);
  assert.equal(db.calls[6].bound[3], 1);
});

test('feedback endpoint keeps reply contact private in D1 and omits it from public GitHub issue', async () => {
  const db = createMockDb();
  let capturedIssueBody = '';
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('api.github.com/repos/')) {
      const parsed = JSON.parse(init.body);
      capturedIssueBody = parsed.body;
      return new Response(JSON.stringify({ number: 99 }), {
        status: 201,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return origFetch(url, init);
  };
  try {
    const res = await worker.fetch(
      makeReq('/feedback', {
        app: 'GB Solitaire',
        category: 'bug',
        message: 'Cards overlapped on iPad',
        contact: 'player@example.com',
      }),
      { DB: db, GITHUB_TOKEN: 'tok' }
    );
    assert.equal(res.status, 201);
    assert.ok(!capturedIssueBody.includes('player@example.com'));
    assert.match(capturedIssueBody, /stored privately in D1/);
    const contactCall = db.calls.find((c) => /INSERT INTO feedback_contacts/.test(c.sql));
    assert.ok(contactCall);
    assert.equal(contactCall.bound[4], 99);
    assert.equal(contactCall.bound[5], 'player@example.com');
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('feedback endpoint catches honeypot spam and enforces hourly rate limit', async () => {
  const dbSpam = createMockDb();
  const spamRes = await worker.fetch(
    makeReq('/feedback', { app: 'GB Solitaire', category: 'bug', message: 'spam', website: 'http://spam.example' }),
    { DB: dbSpam }
  );
  assert.equal(spamRes.status, 201);
  assert.equal(dbSpam.calls.length, 1);
  assert.equal(dbSpam.calls[0].bound[4], 'honeypot_blocked');

  const dbRate = createMockDb({ rateLimitCount: 7 });
  const rateRes = await worker.fetch(
    makeReq('/feedback', { app: 'GB Solitaire', category: 'bug', message: 'valid feedback message' }),
    { DB: dbRate, GITHUB_TOKEN: 'tok' }
  );
  assert.equal(rateRes.status, 429);
  assert.ok(dbRate.calls.some((c) => c.bound?.[4] === 'rate_limited'));
});
