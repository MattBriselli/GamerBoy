const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const VALID_CATEGORIES = new Set(['bug', 'idea', 'praise', 'other']);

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
      ...CORS_HEADERS,
    },
  });
}

function slugifyApp(name) {
  return String(name || 'gamerboy')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'gamerboy';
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
      });
    }

    if (request.method !== 'POST' || url.pathname !== '/feedback') {
      return jsonResponse({ ok: false, error: 'Not found' }, 404);
    }

    let payload;
    try {
      payload = await request.json();
    } catch {
      return jsonResponse({ ok: false, error: 'Invalid JSON body' }, 400);
    }

    // Silent honeypot check for automated spam
    if (payload && typeof payload.website === 'string' && payload.website.trim().length > 0) {
      return jsonResponse({ ok: true, accepted: true }, 201);
    }

    const message = typeof payload?.message === 'string' ? payload.message.trim() : '';
    if (message.length < 3 || message.length > 2000) {
      return jsonResponse(
        { ok: false, error: 'Feedback message must be between 3 and 2000 characters.' },
        400
      );
    }

    const appName =
      typeof payload?.app === 'string' && payload.app.trim().length > 0
        ? payload.app.trim().slice(0, 60)
        : 'GB Solitaire';
    const appVersion =
      typeof payload?.version === 'string' ? payload.version.trim().slice(0, 24) : '';
    const rawCategory =
      typeof payload?.category === 'string' ? payload.category.trim().toLowerCase() : 'other';
    const category = VALID_CATEGORIES.has(rawCategory) ? rawCategory : 'other';
    const contact =
      typeof payload?.contact === 'string' ? payload.contact.trim().slice(0, 120) : '';
    const platform =
      typeof payload?.platform === 'string' ? payload.platform.trim().slice(0, 48) : 'unknown';
    const extra =
      typeof payload?.extra === 'string' ? payload.extra.trim().slice(0, 200) : '';

    if (!env.GITHUB_TOKEN) {
      console.error(JSON.stringify({ event: 'feedback_missing_token', appName, category }));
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
      ...(contact ? [`- **Reply Contact:** ${contact}`] : []),
    ];

    const labels = ['user-feedback', category, slugifyApp(appName)];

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
      return jsonResponse(
        { ok: false, error: 'Could not submit feedback right now. Please try again.' },
        502
      );
    }

    const created = await ghRes.json();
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
