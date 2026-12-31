#!/usr/bin/env node
/**
 * Reusable zero-dependency App Store Connect REST API CLI for GamerBoy Studio.
 * Reads credentials from ~/.appstoreconnect/config.json (never stored in Git).
 *
 * Usage:
 *   node scripts/asc.mjs status [--app 6843199668]
 *   node scripts/asc.mjs cancel-review --submission <submissionId>
 *   node scripts/asc.mjs prepare --version 1.1.0 --build 10 [--whats-new "..."] [--update-version-id <id>] [--app 6843199668]
 *   node scripts/asc.mjs metadata --version-id <versionId> [--promo "..."] [--description "..."] [--description-file <path>] [--keywords "..."] [--whats-new "..."] [--locale en-US]
 *   node scripts/asc.mjs screenshots --version-id <versionId> --display-type <APP_IPHONE_61|APP_IPHONE_67|APP_IPAD_PRO_3GEN_129> --dir <folder> [--locale en-US]
 *   node scripts/asc.mjs list-screenshots --version-id <versionId> [--locale en-US]
 *   node scripts/asc.mjs submit --version-id <versionId> [--app 6843199668]
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DEFAULT_APP_ID = '6843199668'; // GB Solitaire
const API_BASE = 'https://api.appstoreconnect.apple.com/v1';

function loadConfig() {
  const cfgPath =
    process.env.ASC_CONFIG_PATH ||
    path.join(os.homedir(), '.appstoreconnect', 'config.json');
  if (!fs.existsSync(cfgPath)) {
    throw new Error(`Missing App Store Connect config at ${cfgPath}`);
  }
  const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
  if (!cfg.keyId || !cfg.issuerId || !cfg.privateKeyPath) {
    throw new Error(`Invalid ASC config in ${cfgPath}`);
  }
  if (!fs.existsSync(cfg.privateKeyPath)) {
    throw new Error(`Missing ASC private key at ${cfg.privateKeyPath}`);
  }
  return {
    keyId: cfg.keyId,
    issuerId: cfg.issuerId,
    privateKeyPem: fs.readFileSync(cfg.privateKeyPath, 'utf8'),
  };
}

function base64Url(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function createJwt({ keyId, issuerId, privateKeyPem }) {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(
    JSON.stringify({ alg: 'ES256', kid: keyId, typ: 'JWT' })
  );
  const payload = base64Url(
    JSON.stringify({
      iss: issuerId,
      iat: now - 30,
      exp: now + 15 * 60,
      aud: 'appstoreconnect-v1',
    })
  );
  const signingInput = `${header}.${payload}`;
  const sig = crypto.sign('sha256', Buffer.from(signingInput), {
    key: privateKeyPem,
    dsaEncoding: 'ieee-p1363',
  });
  return `${signingInput}.${base64Url(sig)}`;
}

async function ascFetch(token, method, endpoint, body) {
  const url = endpoint.startsWith('http') ? endpoint : `${API_BASE}${endpoint}`;
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  if (!res.ok) {
    const details = json?.errors
      ? json.errors
          .map((e) => `${e.status} ${e.code}: ${e.title} — ${e.detail}`)
          .join('\n')
      : text;
    throw new Error(`ASC ${method} ${endpoint} failed (${res.status}):\n${details}`);
  }
  return json;
}

function parseArgs(argv) {
  const cmd = argv[2] || 'status';
  const flags = {};
  for (let i = 3; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        flags[key] = true;
      } else {
        flags[key] = next;
        i++;
      }
    }
  }
  return { cmd, flags };
}

async function cmdStatus(token, appId) {
  const [appRes, versionsRes, buildsRes, submissionsRes] = await Promise.all([
    ascFetch(token, 'GET', `/apps/${appId}`),
    ascFetch(
      token,
      'GET',
      `/apps/${appId}/appStoreVersions?include=build&limit=10`
    ),
    ascFetch(
      token,
      'GET',
      `/builds?filter[app]=${appId}&include=preReleaseVersion&sort=-uploadedDate&limit=8`
    ),
    ascFetch(
      token,
      'GET',
      `/apps/${appId}/reviewSubmissions?include=items&limit=10`
    ),
  ]);

  const includedById = new Map();
  for (const item of [
    ...(versionsRes.included || []),
    ...(buildsRes.included || []),
    ...(submissionsRes.included || []),
  ]) {
    includedById.set(`${item.type}:${item.id}`, item);
  }

  console.log(
    `\nApp: ${appRes.data.attributes.name} (${appRes.data.attributes.bundleId}) [ID: ${appId}]`
  );

  console.log('\n--- App Store Versions ---');
  for (const v of versionsRes.data || []) {
    const bRef = v.relationships?.build?.data;
    const build = bRef ? includedById.get(`builds:${bRef.id}`) : null;
    const buildLabel = build
      ? `Build ${build.attributes.version} (${build.attributes.processingState})`
      : 'no build';
    console.log(
      `  • ${v.attributes.versionString} | ${v.attributes.appStoreState} | ${buildLabel} | id=${v.id}`
    );
  }

  console.log('\n--- Review Submissions ---');
  for (const s of submissionsRes.data || []) {
    console.log(
      `  • ${s.attributes.state} | submitted=${s.attributes.submittedDate || 'n/a'} | platform=${s.attributes.platform} | id=${s.id}`
    );
  }

  console.log('\n--- Recent Builds ---');
  for (const b of buildsRes.data || []) {
    const preRef = b.relationships?.preReleaseVersion?.data;
    const pre = preRef
      ? includedById.get(`preReleaseVersions:${preRef.id}`)
      : null;
    const marketingVer = pre?.attributes?.version || '?';
    console.log(
      `  • v${marketingVer} (${b.attributes.version}) | ${b.attributes.processingState} | expired=${b.attributes.expired} | uploaded=${b.attributes.uploadedDate} | id=${b.id}`
    );
  }
}

async function cmdCancelReview(token, submissionId) {
  if (!submissionId) throw new Error('--submission <submissionId> is required');
  const res = await ascFetch(token, 'PATCH', `/reviewSubmissions/${submissionId}`, {
    data: {
      type: 'reviewSubmissions',
      id: submissionId,
      attributes: { canceled: true },
    },
  });
  console.log(
    `Canceled submission ${res.data.id} -> state=${res.data.attributes.state}`
  );
}

async function cmdPrepare(token, appId, flags) {
  const versionString = flags.version;
  const buildNumber = flags.build ? String(flags.build) : null;
  const whatsNew = flags['whats-new'];
  let versionId = flags['update-version-id'] || null;

  if (!versionString) throw new Error('--version <x.y.z> is required');

  // 1. Find matching build ID if --build specified
  let buildId = null;
  if (buildNumber) {
    const buildsRes = await ascFetch(
      token,
      'GET',
      `/builds?filter[app]=${appId}&filter[version]=${encodeURIComponent(
        buildNumber
      )}&include=preReleaseVersion&limit=10`
    );
    const matching = (buildsRes.data || []).find(
      (b) => !b.attributes.expired && b.attributes.processingState === 'VALID'
    );
    if (!matching) {
      throw new Error(`No VALID non-expired build found with version=${buildNumber}`);
    }
    buildId = matching.id;
    console.log(`Resolved Build ${buildNumber} -> id=${buildId}`);
  }

  // 2. Update existing editable version OR create new version
  if (versionId) {
    const updated = await ascFetch(token, 'PATCH', `/appStoreVersions/${versionId}`, {
      data: {
        type: 'appStoreVersions',
        id: versionId,
        attributes: { versionString },
      },
    });
    console.log(
      `Updated version ${updated.data.id} -> ${updated.data.attributes.versionString} (${updated.data.attributes.appStoreState})`
    );
  } else {
    const created = await ascFetch(token, 'POST', '/appStoreVersions', {
      data: {
        type: 'appStoreVersions',
        attributes: {
          platform: 'IOS',
          versionString,
          releaseType: 'AFTER_APPROVAL',
        },
        relationships: {
          app: { data: { type: 'apps', id: appId } },
        },
      },
    });
    versionId = created.data.id;
    console.log(
      `Created version ${versionId} -> ${created.data.attributes.versionString} (${created.data.attributes.appStoreState})`
    );
  }

  // 3. Attach build
  if (buildId) {
    await ascFetch(token, 'PATCH', `/appStoreVersions/${versionId}/relationships/build`, {
      data: { type: 'builds', id: buildId },
    });
    console.log(`Attached Build ${buildNumber} (${buildId}) to version ${versionId}`);
  }

  // 4. Set What's New on en-US localization if provided
  if (whatsNew) {
    const locs = await ascFetch(
      token,
      'GET',
      `/appStoreVersions/${versionId}/appStoreVersionLocalizations`
    );
    const enUs =
      (locs.data || []).find((l) => l.attributes.locale === 'en-US') ||
      locs.data?.[0];
    if (!enUs) {
      throw new Error(`No localization found for version ${versionId}`);
    }
    await ascFetch(token, 'PATCH', `/appStoreVersionLocalizations/${enUs.id}`, {
      data: {
        type: 'appStoreVersionLocalizations',
        id: enUs.id,
        attributes: { whatsNew },
      },
    });
    console.log(`Updated What's New (${enUs.attributes.locale}) on ${enUs.id}`);
  }

  console.log(`\nPrepared versionId=${versionId}`);
}

async function resolveLocalization(token, versionId, locale = 'en-US') {
  const locs = await ascFetch(
    token,
    'GET',
    `/appStoreVersions/${versionId}/appStoreVersionLocalizations`
  );
  const match =
    (locs.data || []).find((l) => l.attributes.locale === locale) ||
    locs.data?.[0];
  if (!match) {
    throw new Error(`No localization found for version ${versionId}`);
  }
  return match;
}

async function cmdMetadata(token, flags) {
  const versionId = flags['version-id'];
  if (!versionId) throw new Error('--version-id <versionId> is required');
  const loc = await resolveLocalization(token, versionId, flags.locale || 'en-US');

  const attributes = {};
  if (flags.promo !== undefined) attributes.promotionalText = flags.promo;
  if (flags.description !== undefined) attributes.description = flags.description;
  if (flags['description-file']) {
    attributes.description = fs.readFileSync(flags['description-file'], 'utf8').trim();
  }
  if (flags.keywords !== undefined) attributes.keywords = flags.keywords;
  if (flags['whats-new'] !== undefined) attributes.whatsNew = flags['whats-new'];

  if (Object.keys(attributes).length === 0) {
    throw new Error('Provide at least one of --promo, --description, --description-file, --keywords, --whats-new');
  }

  await ascFetch(token, 'PATCH', `/appStoreVersionLocalizations/${loc.id}`, {
    data: {
      type: 'appStoreVersionLocalizations',
      id: loc.id,
      attributes,
    },
  });
  console.log(
    `Updated ${Object.keys(attributes).join(', ')} on localization ${loc.attributes.locale} (${loc.id})`
  );
}

async function cmdListScreenshots(token, flags) {
  const versionId = flags['version-id'];
  if (!versionId) throw new Error('--version-id <versionId> is required');
  const loc = await resolveLocalization(token, versionId, flags.locale || 'en-US');
  const sets = await ascFetch(
    token,
    'GET',
    `/appStoreVersionLocalizations/${loc.id}/appScreenshotSets?include=appScreenshots`
  );
  const inc = new Map((sets.included || []).map((x) => [x.id, x]));
  console.log(`\nScreenshots for version=${versionId} (${loc.attributes.locale}):`);
  for (const s of sets.data || []) {
    const refs = s.relationships?.appScreenshots?.data || [];
    console.log(`  • ${s.attributes.screenshotDisplayType} (${refs.length} files) [setId=${s.id}]`);
    for (const r of refs) {
      const sh = inc.get(r.id);
      const dims = sh?.attributes?.imageAsset
        ? `${sh.attributes.imageAsset.width}x${sh.attributes.imageAsset.height}`
        : 'processing';
      const state = sh?.attributes?.assetDeliveryState?.state || '?';
      console.log(`      - ${sh?.attributes?.fileName} | ${dims} | ${state}`);
    }
  }
}

async function cmdScreenshots(token, flags) {
  const versionId = flags['version-id'];
  const displayType = flags['display-type'];
  const dir = flags.dir;
  if (!versionId) throw new Error('--version-id <versionId> is required');
  if (!displayType) throw new Error('--display-type <APP_IPHONE_61|...> is required');
  if (!dir || !fs.existsSync(dir)) throw new Error(`--dir not found: ${dir}`);

  const files = fs
    .readdirSync(dir)
    .filter((f) => /\.(png|jpe?g)$/i.test(f))
    .sort()
    .slice(0, 10);
  if (files.length === 0) {
    throw new Error(`No PNG/JPEG files found in ${dir}`);
  }

  const loc = await resolveLocalization(token, versionId, flags.locale || 'en-US');
  const setsRes = await ascFetch(
    token,
    'GET',
    `/appStoreVersionLocalizations/${loc.id}/appScreenshotSets?include=appScreenshots`
  );

  let set = (setsRes.data || []).find(
    (s) => s.attributes.screenshotDisplayType === displayType
  );

  if (!set) {
    const created = await ascFetch(token, 'POST', '/appScreenshotSets', {
      data: {
        type: 'appScreenshotSets',
        attributes: { screenshotDisplayType: displayType },
        relationships: {
          appStoreVersionLocalization: {
            data: { type: 'appStoreVersionLocalizations', id: loc.id },
          },
        },
      },
    });
    set = created.data;
    console.log(`Created screenshot set ${displayType} (${set.id})`);
  } else {
    const existingRefs = set.relationships?.appScreenshots?.data || [];
    if (existingRefs.length > 0) {
      console.log(
        `Deleting ${existingRefs.length} existing screenshot(s) from ${displayType} (${set.id})...`
      );
      for (const ref of existingRefs) {
        await ascFetch(token, 'DELETE', `/appScreenshots/${ref.id}`);
      }
    }
  }

  const uploadedIds = [];
  for (const fileName of files) {
    const filePath = path.join(dir, fileName);
    const bytes = fs.readFileSync(filePath);
    const md5 = crypto.createHash('md5').update(bytes).digest('hex');

    // 1. Reserve screenshot slot
    const reserved = await ascFetch(token, 'POST', '/appScreenshots', {
      data: {
        type: 'appScreenshots',
        attributes: {
          fileName,
          fileSize: bytes.length,
        },
        relationships: {
          appScreenshotSet: {
            data: { type: 'appScreenshotSets', id: set.id },
          },
        },
      },
    });

    const shotId = reserved.data.id;
    const ops = reserved.data.attributes.uploadOperations || [];

    // 2. Upload binary chunk(s)
    for (const op of ops) {
      const slice = bytes.subarray(op.offset, op.offset + op.length);
      const headers = {};
      for (const h of op.requestHeaders || []) {
        headers[h.name] = h.value;
      }
      const putRes = await fetch(op.url, {
        method: op.method || 'PUT',
        headers,
        body: slice,
      });
      if (!putRes.ok) {
        const body = await putRes.text();
        throw new Error(
          `Upload chunk failed for ${fileName} (${putRes.status}): ${body}`
        );
      }
    }

    // 3. Commit upload with MD5 checksum
    await ascFetch(token, 'PATCH', `/appScreenshots/${shotId}`, {
      data: {
        type: 'appScreenshots',
        id: shotId,
        attributes: {
          uploaded: true,
          sourceFileChecksum: md5,
        },
      },
    });

    uploadedIds.push(shotId);
    console.log(`  ✓ Uploaded ${fileName} (${bytes.length} bytes) -> ${shotId}`);
  }

  // Enforce deterministic display order
  await ascFetch(
    token,
    'PATCH',
    `/appScreenshotSets/${set.id}/relationships/appScreenshots`,
    {
      data: uploadedIds.map((id) => ({ type: 'appScreenshots', id })),
    }
  );
  console.log(
    `Completed ${displayType}: ${uploadedIds.length} screenshots ordered on set ${set.id}`
  );
}

async function cmdSubmit(token, appId, versionId) {
  if (!versionId) throw new Error('--version-id <versionId> is required');

  // Reuse an existing READY_FOR_REVIEW submission if present, else create one
  const existing = await ascFetch(
    token,
    'GET',
    `/apps/${appId}/reviewSubmissions?filter[state]=READY_FOR_REVIEW&include=items`
  );
  let submissionId = existing.data?.[0]?.id || null;

  if (!submissionId) {
    const created = await ascFetch(token, 'POST', '/reviewSubmissions', {
      data: {
        type: 'reviewSubmissions',
        attributes: { platform: 'IOS' },
        relationships: {
          app: { data: { type: 'apps', id: appId } },
        },
      },
    });
    submissionId = created.data.id;
    console.log(`Created reviewSubmission ${submissionId}`);
  } else {
    console.log(`Reusing READY_FOR_REVIEW reviewSubmission ${submissionId}`);
  }

  // Ensure version is added as an item
  const itemsRes = await ascFetch(
    token,
    'GET',
    `/reviewSubmissions/${submissionId}/items`
  );
  const alreadyIncluded = (itemsRes.data || []).some(
    (item) => item.relationships?.appStoreVersion?.data?.id === versionId
  );

  if (!alreadyIncluded) {
    await ascFetch(token, 'POST', '/reviewSubmissionItems', {
      data: {
        type: 'reviewSubmissionItems',
        relationships: {
          reviewSubmission: {
            data: { type: 'reviewSubmissions', id: submissionId },
          },
          appStoreVersion: {
            data: { type: 'appStoreVersions', id: versionId },
          },
        },
      },
    });
    console.log(`Added version ${versionId} to reviewSubmission ${submissionId}`);
  }

  // Confirm submission
  const submitted = await ascFetch(
    token,
    'PATCH',
    `/reviewSubmissions/${submissionId}`,
    {
      data: {
        type: 'reviewSubmissions',
        id: submissionId,
        attributes: { submitted: true },
      },
    }
  );
  console.log(
    `Submitted reviewSubmission ${submitted.data.id} -> state=${submitted.data.attributes.state}`
  );
}

async function main() {
  const { cmd, flags } = parseArgs(process.argv);
  const appId = String(flags.app || DEFAULT_APP_ID);
  const token = createJwt(loadConfig());

  if (cmd === 'status') {
    await cmdStatus(token, appId);
  } else if (cmd === 'cancel-review') {
    await cmdCancelReview(token, flags.submission);
  } else if (cmd === 'prepare') {
    await cmdPrepare(token, appId, flags);
  } else if (cmd === 'metadata') {
    await cmdMetadata(token, flags);
  } else if (cmd === 'screenshots') {
    await cmdScreenshots(token, flags);
  } else if (cmd === 'list-screenshots') {
    await cmdListScreenshots(token, flags);
  } else if (cmd === 'submit') {
    await cmdSubmit(token, appId, flags['version-id']);
  } else {
    throw new Error(`Unknown command: ${cmd}`);
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
