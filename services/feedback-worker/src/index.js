const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const VALID_CATEGORIES = new Set(['bug', 'idea', 'praise', 'other']);
const VALID_PLATFORMS = new Set(['ios', 'android', 'web', 'web-landing', 'unknown']);
const VALID_LANDING_EVENTS = new Set([
  'page_view',
  'cta_app_store',
  'cta_google_play',
  'cta_feedback',
]);
const VALID_REVIEW_ACTIONS = new Set([
  'shown',
  'tapped_rate',
  'tapped_feedback',
  'dismissed',
]);
const VALID_GAME_EVENTS = new Set(['started', 'won', 'abandoned']);
const VALID_DRAW_MODES = new Set(['draw1', 'draw3', 'default']);
const VALID_DEAL_TYPES = new Set(['winning', 'standard', 'daily', 'custom_seed', 'default']);
const VALID_SETTING_KEYS = new Set([
  'four_color_deck',
  'left_handed',
  'zen_mode',
  'victory_cascade',
  'daily_reminder',
  'haptics',
  'sound',
  'auto_stack',
  'pretty_stack',
  'theme',
  'card_back',
  'card_face',
  'draw_mode',
]);
const VALID_CROSS_PROMO_EVENTS = new Set(['impression', 'click']);
const VALID_AD_EVENTS = new Set([
  'att_personalized',
  'att_non_personalized',
  'banner_loaded',
  'banner_failed',
  'banner_clicked',
  'sdk_failed',
  'ump_consent_required',
  'ump_consent_obtained',
  'ump_blocked',
]);
const VALID_FEATURE_EVENTS = new Set([
  'undo',
  'hint',
  'auto_complete',
  'pause',
  'share_seed',
  'daily_open',
  'leaderboard_open',
  'style_open',
  'stats_open',
  'personal_best',
  'deadlock_detected',
  'handle_reroll',
  'privacy_options',
  'ad_error',
  'js_error',
]);

const BOT_UA_REGEX =
  /bot|crawl|spider|slurp|mediapartners-google|adsbot-google|apis-google|google-read-aloud|google-inspectiontool|google-extended|chatgpt-user|perplexity-user|claude-user|meta-externalagent|anthropic-ai|headlesschrome|playwright|puppeteer|lighthouse|gtmetrix|pingdom|uptimerobot/i;

const FEEDBACK_MAX_PER_HOUR = 6;

const CATEGORY_EMOJI = {
  bug: '🐛',
  idea: '💡',
  praise: '❤️',
  other: '💬',
};

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow',
      ...CORS_HEADERS,
    },
  });
}

function noContentResponse() {
  return new Response(null, {
    status: 204,
    headers: {
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow',
      ...CORS_HEADERS,
    },
  });
}

function isBotRequest(request) {
  const ua = (request.headers.get('User-Agent') || '').trim();
  if (!ua) return true;
  return BOT_UA_REGEX.test(ua);
}

function slugifyToken(raw, maxLen = 32, fallback = 'unknown') {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, maxLen);
  return cleaned || fallback;
}

function normalizePlatform(raw) {
  const p = String(raw || 'unknown').trim().toLowerCase();
  if (VALID_PLATFORMS.has(p)) return p;
  if (p.startsWith('ios')) return 'ios';
  if (p.startsWith('android')) return 'android';
  if (p.startsWith('web')) return 'web';
  return 'unknown';
}

function normalizeSource(raw) {
  let s = String(raw || '').trim().toLowerCase();
  if (!s) return 'direct';
  if (/^https?:\/\//.test(s)) {
    try {
      s = new URL(s).hostname.toLowerCase();
    } catch {
      s = '';
    }
  }
  s = s.replace(/^www\./, '').replace(/[^a-z0-9._-]/g, '').slice(0, 64);
  return s || 'direct';
}

function utcDayBucket(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

function utcIsoWeekBucket(now = new Date()) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const wk = Math.ceil(((d.getTime() - yearStart.getTime()) / 864e5 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(wk).padStart(2, '0')}`;
}

function utcHourBucket(now = new Date()) {
  const d = new Date(now);
  d.setUTCMinutes(0, 0, 0);
  return d.toISOString().replace('.000Z', 'Z');
}

async function sha256Hex(input) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, 32);
}

async function recordFeedbackOutcome(env, { appSlug, category, platform, outcome }) {
  if (!env?.DB) return;
  try {
    await env.DB.prepare(
      `INSERT INTO feedback_events_daily (day_bucket, app_slug, category, platform, outcome, count)
       VALUES (?, ?, ?, ?, ?, 1)
       ON CONFLICT(day_bucket, app_slug, category, platform, outcome) DO UPDATE SET
         count = feedback_events_daily.count + 1`
    )
      .bind(utcDayBucket(), appSlug, category, platform, outcome)
      .run();
  } catch {
    // Non-fatal
  }
}

async function checkAndIncrementFeedbackRateLimit(request, env) {
  if (!env?.DB) return { limited: false };
  try {
    const ip = request.headers.get('CF-Connecting-IP') || '0.0.0.0';
    const hourBucket = utcHourBucket();
    const salt = env.IP_HASH_SALT || 'gamerboy-fb';
    const ipHash = await sha256Hex(`${salt}:${hourBucket}:${ip}`);

    const row = await env.DB.prepare(
      `INSERT INTO feedback_rate_limits (hour_bucket, ip_hash, count)
       VALUES (?, ?, 1)
       ON CONFLICT(hour_bucket, ip_hash) DO UPDATE SET
         count = feedback_rate_limits.count + 1
       RETURNING count`
    )
      .bind(hourBucket, ipHash)
      .first();

    // Opportunistically prune old rate-limit buckets (>24h ago)
    const pruneCutoff = utcHourBucket(new Date(Date.now() - 24 * 3600_000));
    if (Number(row?.count || 0) === 1) {
      env.DB.prepare(`DELETE FROM feedback_rate_limits WHERE hour_bucket < ?`)
        .bind(pruneCutoff)
        .run()
        .catch(() => {});
    }

    return { limited: Number(row?.count || 0) > FEEDBACK_MAX_PER_HOUR };
  } catch {
    return { limited: false };
  }
}

function buildAppTelemetryStmts(db, periods, ev, payloadIsOwner = false) {
  if (!ev || typeof ev !== 'object') return [];
  const { day: dayBucket, week: weekBucket, month: monthBucket, hour: hourBucket } = periods;
  const type = String(ev.type || '').trim();
  const appSlug = slugifyToken(ev.app || 'gb-solitaire', 32, 'gb-solitaire');
  const platform = normalizePlatform(ev.platform);

  const isOwnerEvent = ev.isOwner === true || ev.isOwner === 1 || payloadIsOwner;

  if (
    type === 'dau_ping' ||
    type === 'wau_ping' ||
    type === 'mau_ping' ||
    type === 'active_user'
  ) {
    if (platform !== 'ios' && platform !== 'android') return [];
    const rawPeriod = String(ev.period || '').trim().toLowerCase();
    const periodType =
      type === 'active_user'
        ? rawPeriod === 'week' || rawPeriod === 'month'
          ? rawPeriod
          : 'day'
        : type === 'dau_ping'
          ? 'day'
          : type === 'wau_ping'
            ? 'week'
            : 'month';
    const periodKey =
      periodType === 'day'
        ? dayBucket
        : periodType === 'week'
          ? weekBucket
          : monthBucket;
    const isOwner = isOwnerEvent ? 1 : 0;
    const out = [
      db
        .prepare(
          `INSERT INTO active_user_pings (period_type, period_key, app_slug, platform, is_owner, count)
           VALUES (?, ?, ?, ?, ?, 1)
           ON CONFLICT(period_type, period_key, app_slug, platform, is_owner) DO UPDATE SET
             count = active_user_pings.count + 1`
        )
        .bind(periodType, periodKey, appSlug, platform, isOwner),
    ];
    if (periodType === 'day' && hourBucket) {
      out.push(
        db
          .prepare(
            `INSERT INTO active_usage_hourly (hour_bucket, app_slug, platform, is_owner, event_type, count)
             VALUES (?, ?, ?, ?, 'dau_ping', 1)
             ON CONFLICT(hour_bucket, app_slug, platform, is_owner, event_type) DO UPDATE SET
               count = active_usage_hourly.count + 1`
          )
          .bind(hourBucket, appSlug, platform, isOwner)
      );
    }
    return out;
  }

  // Drop owner-device gameplay/product telemetry so Matt's own sessions never skew product metrics
  if (isOwnerEvent) return [];

  if (type === 'review_prompt') {
    const action = String(ev.action || '').trim().toLowerCase();
    if (!VALID_REVIEW_ACTIONS.has(action)) return [];
    return [
      db
        .prepare(
          `INSERT INTO review_prompt_daily (day_bucket, app_slug, platform, action, count)
           VALUES (?, ?, ?, ?, 1)
           ON CONFLICT(day_bucket, app_slug, platform, action) DO UPDATE SET
             count = review_prompt_daily.count + 1`
        )
        .bind(dayBucket, appSlug, platform, action),
    ];
  }

  if (type === 'game_loop') {
    const event = String(ev.event || '').trim().toLowerCase();
    const drawMode = VALID_DRAW_MODES.has(String(ev.drawMode || '').toLowerCase())
      ? String(ev.drawMode).toLowerCase()
      : 'default';
    const dealType = VALID_DEAL_TYPES.has(String(ev.dealType || '').toLowerCase())
      ? String(ev.dealType).toLowerCase()
      : 'default';
    if (!VALID_GAME_EVENTS.has(event)) return [];
    const out = [
      db
        .prepare(
          `INSERT INTO game_loop_daily (day_bucket, app_slug, platform, event, draw_mode, deal_type, count)
           VALUES (?, ?, ?, ?, ?, ?, 1)
           ON CONFLICT(day_bucket, app_slug, platform, event, draw_mode, deal_type) DO UPDATE SET
             count = game_loop_daily.count + 1`
        )
        .bind(dayBucket, appSlug, platform, event, drawMode, dealType),
    ];
    if (event === 'started' && hourBucket && (platform === 'ios' || platform === 'android')) {
      out.push(
        db
          .prepare(
            `INSERT INTO active_usage_hourly (hour_bucket, app_slug, platform, is_owner, event_type, count)
             VALUES (?, ?, ?, 0, 'game_started', 1)
             ON CONFLICT(hour_bucket, app_slug, platform, is_owner, event_type) DO UPDATE SET
               count = active_usage_hourly.count + 1`
          )
          .bind(hourBucket, appSlug, platform)
      );
    }
    return out;
  }

  if (type === 'setting') {
    const key = String(ev.key || '').trim().toLowerCase();
    if (!VALID_SETTING_KEYS.has(key)) return [];
    const value = slugifyToken(ev.value, 32, '');
    if (!value) return [];
    return [
      db
        .prepare(
          `INSERT INTO settings_toggles_daily (day_bucket, app_slug, platform, setting_key, setting_value, count)
           VALUES (?, ?, ?, ?, ?, 1)
           ON CONFLICT(day_bucket, app_slug, platform, setting_key, setting_value) DO UPDATE SET
             count = settings_toggles_daily.count + 1`
        )
        .bind(dayBucket, appSlug, platform, key, value),
    ];
  }

  if (type === 'achievement') {
    const achievementId = slugifyToken(ev.achievementId, 40, '');
    if (!achievementId) return [];
    return [
      db
        .prepare(
          `INSERT INTO achievements_daily (day_bucket, app_slug, platform, achievement_id, unlocks)
           VALUES (?, ?, ?, ?, 1)
           ON CONFLICT(day_bucket, app_slug, platform, achievement_id) DO UPDATE SET
             unlocks = achievements_daily.unlocks + 1`
        )
        .bind(dayBucket, appSlug, platform, achievementId),
    ];
  }

  if (type === 'cross_promo') {
    const sourceApp = slugifyToken(ev.sourceApp || appSlug, 32, 'gb-solitaire');
    const targetApp = slugifyToken(ev.targetApp, 32, '');
    const event = String(ev.event || '').trim().toLowerCase();
    if (!targetApp || !VALID_CROSS_PROMO_EVENTS.has(event)) return [];
    return [
      db
        .prepare(
          `INSERT INTO cross_promo_daily (day_bucket, source_app, target_app, platform, event, count)
           VALUES (?, ?, ?, ?, ?, 1)
           ON CONFLICT(day_bucket, source_app, target_app, platform, event) DO UPDATE SET
             count = cross_promo_daily.count + 1`
        )
        .bind(dayBucket, sourceApp, targetApp, platform, event),
    ];
  }

  if (type === 'ad_event') {
    const event = String(ev.event || '').trim().toLowerCase();
    if (!VALID_AD_EVENTS.has(event)) return [];
    const placement = slugifyToken(ev.placement || 'default', 24, 'default');
    return [
      db
        .prepare(
          `INSERT INTO ad_events_daily (day_bucket, app_slug, platform, placement, event, count)
           VALUES (?, ?, ?, ?, ?, 1)
           ON CONFLICT(day_bucket, app_slug, platform, placement, event) DO UPDATE SET
             count = ad_events_daily.count + 1`
        )
        .bind(dayBucket, appSlug, platform, placement, event),
    ];
  }

  if (type === 'feature_event') {
    const event = String(ev.event || '').trim().toLowerCase();
    if (!VALID_FEATURE_EVENTS.has(event)) return [];
    const appVersion = slugifyToken(ev.appVersion || 'unknown', 24, 'unknown');
    const detail = slugifyToken(ev.detail || 'default', 48, 'default');
    return [
      db
        .prepare(
          `INSERT INTO feature_events_daily (day_bucket, app_slug, platform, app_version, event, detail, count)
           VALUES (?, ?, ?, ?, ?, ?, 1)
           ON CONFLICT(day_bucket, app_slug, platform, app_version, event, detail) DO UPDATE SET
             count = feature_events_daily.count + 1`
        )
        .bind(dayBucket, appSlug, platform, appVersion, event, detail),
    ];
  }

  return [];
}

async function handleWebTelemetry(request, env) {
  if (request.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
  }
  if (isBotRequest(request)) {
    return noContentResponse();
  }
  let payload;
  try {
    const text = await request.text();
    if (text.length > 512) return jsonResponse({ ok: false, error: 'Payload too large' }, 413);
    payload = JSON.parse(text);
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON body' }, 400);
  }

  const event = String(payload?.event || '').trim().toLowerCase();
  if (!VALID_LANDING_EVENTS.has(event)) {
    return jsonResponse({ ok: false, error: 'Invalid landing event' }, 400);
  }
  const source = normalizeSource(payload?.source);

  if (env?.DB) {
    try {
      await env.DB.prepare(
        `INSERT INTO landing_events_daily (day_bucket, event, source, count)
         VALUES (?, ?, ?, 1)
         ON CONFLICT(day_bucket, event, source) DO UPDATE SET
           count = landing_events_daily.count + 1`
      )
        .bind(utcDayBucket(), event, source)
        .run();
    } catch (err) {
      console.error(JSON.stringify({ event: 'web_telemetry_failed', error: String(err) }));
    }
  }

  return jsonResponse({ ok: true }, 202);
}

async function handleAppTelemetry(request, env) {
  if (request.method !== 'POST') {
    return jsonResponse({ ok: false, error: 'Method not allowed' }, 405);
  }
  if (isBotRequest(request)) {
    return noContentResponse();
  }
  let payload;
  try {
    const text = await request.text();
    if (text.length > 4096) return jsonResponse({ ok: false, error: 'Payload too large' }, 413);
    payload = JSON.parse(text);
  } catch {
    return jsonResponse({ ok: false, error: 'Invalid JSON body' }, 400);
  }

  const list = Array.isArray(payload?.events) ? payload.events.slice(0, 20) : [payload];
  if (!env?.DB) {
    return jsonResponse({ ok: true, recorded: 0 }, 202);
  }

  const now = new Date();
  const dayBucket = utcDayBucket(now);
  const periods = {
    day: dayBucket,
    week: utcIsoWeekBucket(now),
    month: dayBucket.slice(0, 7),
    hour: utcHourBucket(now),
  };
  const payloadIsOwner = payload?.isOwner === true || payload?.isOwner === 1;
  const stmts = [];
  for (const ev of list) {
    stmts.push(...buildAppTelemetryStmts(env.DB, periods, ev, payloadIsOwner));
  }

  if (stmts.length === 0) {
    return jsonResponse({ ok: false, error: 'No valid telemetry events' }, 400);
  }

  try {
    if (stmts.length === 1) {
      await stmts[0].run();
    } else {
      await env.DB.batch(stmts);
    }
  } catch (err) {
    console.error(JSON.stringify({ event: 'app_telemetry_failed', error: String(err) }));
    return jsonResponse({ ok: false, error: 'Telemetry temporarily unavailable' }, 503);
  }

  return jsonResponse({ ok: true, recorded: stmts.length }, 202);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (request.method === 'GET' && (url.pathname === '/' || url.pathname === '/health')) {
      return jsonResponse({
        ok: true,
        service: 'gamerboy-feedback',
        configured: Boolean(env.GITHUB_TOKEN),
        d1Bound: Boolean(env.DB),
      });
    }

    if (url.pathname === '/telemetry/web') {
      return handleWebTelemetry(request, env);
    }

    if (url.pathname === '/telemetry/app') {
      return handleAppTelemetry(request, env);
    }

    if (request.method !== 'POST' || url.pathname !== '/feedback') {
      return jsonResponse({ ok: false, error: 'Not found' }, 404);
    }

    let payload;
    try {
      const text = await request.text();
      if (text.length > 4096) {
        return jsonResponse({ ok: false, error: 'Payload too large.' }, 413);
      }
      payload = JSON.parse(text);
    } catch {
      return jsonResponse({ ok: false, error: 'Invalid JSON body' }, 400);
    }

    const appName =
      typeof payload?.app === 'string' && payload.app.trim().length > 0
        ? payload.app.trim().slice(0, 60)
        : 'GB Solitaire';
    const appSlug = slugifyToken(appName, 32, 'gb-solitaire');
    const rawCategory =
      typeof payload?.category === 'string' ? payload.category.trim().toLowerCase() : 'other';
    const category = VALID_CATEGORIES.has(rawCategory) ? rawCategory : 'other';
    const platform = normalizePlatform(payload?.platform);

    // Silent honeypot check for automated spam
    if (payload && typeof payload.website === 'string' && payload.website.trim().length > 0) {
      await recordFeedbackOutcome(env, { appSlug, category, platform, outcome: 'honeypot_blocked' });
      return jsonResponse({ ok: true, accepted: true }, 201);
    }

    const message = typeof payload?.message === 'string' ? payload.message.trim() : '';
    if (message.length < 3 || message.length > 2000) {
      return jsonResponse(
        { ok: false, error: 'Feedback message must be between 3 and 2000 characters.' },
        400
      );
    }

    // Hourly IP-hash rate limit guard against spam floods
    const rateCheck = await checkAndIncrementFeedbackRateLimit(request, env);
    if (rateCheck.limited) {
      await recordFeedbackOutcome(env, { appSlug, category, platform, outcome: 'rate_limited' });
      return jsonResponse(
        { ok: false, error: 'Too many feedback submissions recently. Please try again later.' },
        429
      );
    }

    const appVersion =
      typeof payload?.version === 'string' ? payload.version.trim().slice(0, 24) : '';
    const contact =
      typeof payload?.contact === 'string' ? payload.contact.trim().slice(0, 120) : '';
    const extra =
      typeof payload?.extra === 'string' ? payload.extra.trim().slice(0, 200) : '';

    if (!env.GITHUB_TOKEN) {
      console.error(JSON.stringify({ event: 'feedback_missing_token', appName, category }));
      await recordFeedbackOutcome(env, { appSlug, category, platform, outcome: 'github_error' });
      return jsonResponse(
        { ok: false, error: 'Feedback service is not configured yet.' },
        503
      );
    }

    const repo = env.GITHUB_REPO || 'MattBriselli/GamerBoy';
    const firstLine = message.split(/\r?\n/)[0].slice(0, 72);
    const title = `${CATEGORY_EMOJI[category]} [${appName}] ${firstLine}`;

    const bodyLines = [
      '### Player Feedback',
      '',
      message,
      '',
      '---',
      `- **App:** ${appName}${appVersion ? ` v${appVersion}` : ''}`,
      `- **Category:** ${category}`,
      `- **Platform:** ${platform}`,
      ...(extra ? [`- **Context:** ${extra}`] : []),
      ...(contact
        ? ['- **Reply Contact:** Provided (stored privately in D1 — omitted from public issue)']
        : []),
    ];

    const labels = ['user-feedback', category, appSlug];

    const ghRes = await fetch(`https://api.github.com/repos/${repo}/issues`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.GITHUB_TOKEN}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'User-Agent': 'gamerboy-feedback-worker',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify({
        title,
        body: bodyLines.join('\n'),
        labels,
      }),
    });

    if (!ghRes.ok) {
      const errText = await ghRes.text();
      console.error(
        JSON.stringify({
          event: 'github_issue_failed',
          status: ghRes.status,
          appName,
          category,
          detail: errText.slice(0, 300),
        })
      );
      await recordFeedbackOutcome(env, { appSlug, category, platform, outcome: 'github_error' });
      return jsonResponse(
        { ok: false, error: 'Could not submit feedback right now. Please try again.' },
        502
      );
    }

    const created = await ghRes.json();
    if (contact && env?.DB) {
      try {
        await env.DB.prepare(
          `INSERT INTO feedback_contacts (created_at, app_slug, category, platform, issue_number, contact, message_preview)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
          .bind(
            new Date().toISOString(),
            appSlug,
            category,
            platform,
            Number(created.number || 0),
            contact,
            firstLine
          )
          .run();
      } catch (err) {
        console.error(JSON.stringify({ event: 'feedback_contact_store_failed', error: String(err) }));
      }
    }
    await recordFeedbackOutcome(env, { appSlug, category, platform, outcome: 'submitted' });
    console.log(
      JSON.stringify({
        event: 'feedback_issue_created',
        appName,
        category,
        issueNumber: created.number,
      })
    );

    return jsonResponse({ ok: true, issueNumber: created.number }, 201);
  },
};
