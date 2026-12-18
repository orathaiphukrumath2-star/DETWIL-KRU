import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createHash, createHmac, generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { GoogleTokenError, validGoogleClientId, verifyGoogleIdToken } from '../lib/googleAuth.ts';

const clientId = '1234567890-abcdefghijklmnop.apps.googleusercontent.com';
const now = Date.UTC(2026, 11, 15, 3, 0, 0);
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const attacker = generateKeyPairSync('rsa', { modulusLength: 2048 });
const keys = [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' }];
const part = value => Buffer.from(JSON.stringify(value)).toString('base64url');
function idToken(claims = {}, header = {}, key = privateKey) {
  const head = part({ alg: 'RS256', kid: 'k1', typ: 'JWT', ...header });
  const body = part({ iss: 'https://accounts.google.com', aud: clientId, azp: clientId, sub: '109876543210', email: ' Teacher@Example.ORG ', email_verified: true, name: ' Teacher Name ', nonce: 'nonce-1', iat: now / 1000 - 10, exp: now / 1000 + 3600, ...claims });
  return `${head}.${body}.${sign('RSA-SHA256', Buffer.from(`${head}.${body}`), key).toString('base64url')}`;
}
const check = (token, options = {}) => verifyGoogleIdToken(token, { clientId, nonce: 'nonce-1', now, keys, ...options });

test('a genuine Google ID token yields only the verified identity', async () => {
  assert.deepEqual(await check(idToken()), { sub: '109876543210', email: 'teacher@example.org', emailVerified: true, name: 'Teacher Name' });
  assert.equal((await check(idToken({ email_verified: 'true', iss: 'accounts.google.com' }))).email, 'teacher@example.org');
  assert.equal(validGoogleClientId(clientId), true);
  for (const value of ['', undefined, 'client', 'https://evil.example/x.apps.googleusercontent.com']) assert.equal(validGoogleClientId(value), false);
});

test('forged, tampered, expired, foreign and replayed tokens are refused', async () => {
  const valid = idToken();
  const [head, , signature] = valid.split('.');
  const cases = {
    'other audience': idToken({ aud: '999-other.apps.googleusercontent.com' }),
    'other issuer': idToken({ iss: 'https://evil.example' }),
    expired: idToken({ exp: now / 1000 - 3600 }),
    'issued in the future': idToken({ iat: now / 1000 + 3600 }),
    'other nonce': idToken({ nonce: 'someone-elses-attempt' }),
    'no nonce': idToken({ nonce: undefined }),
    'unverified email': idToken({ email_verified: false }),
    'bad email': idToken({ email: 'not-an-email' }),
    'bad subject': idToken({ sub: '../../admin' }),
    'signed by another key': idToken({}, {}, attacker.privateKey),
    'unknown key id': idToken({}, { kid: 'k2' }),
    'payload swapped after signing': `${head}.${part({ iss: 'https://accounts.google.com', aud: clientId, sub: '1', email: 'admin@example.org', email_verified: true, nonce: 'nonce-1', iat: now / 1000, exp: now / 1000 + 60 })}.${signature}`,
    'alg none': `${part({ alg: 'none', kid: 'k1' })}.${valid.split('.')[1]}.`,
    'HMAC with the public key': (() => { const h = part({ alg: 'HS256', kid: 'k1' }); const b = valid.split('.')[1]; return `${h}.${b}.${createHmac('sha256', JSON.stringify(keys[0])).update(`${h}.${b}`).digest('base64url')}`; })(),
    malformed: 'not.a.jwt!',
    'not a string': 42,
    'too long': 'a'.repeat(5000),
  };
  for (const [name, token] of Object.entries(cases)) await assert.rejects(check(token), GoogleTokenError, name);
  await assert.rejects(check(valid, { nonce: '' }), GoogleTokenError, 'missing nonce cookie');
  await assert.rejects(check(valid, { clientId: '' }), /Client ID/, 'unconfigured client ID');
});

test('Google keys are cached, and refreshed once when Google rotates them', async () => {
  const original = globalThis.fetch; let calls = 0;
  globalThis.fetch = async url => {
    assert.equal(String(url), 'https://www.googleapis.com/oauth2/v3/certs'); calls++;
    return Response.json({ keys: calls === 1 ? [] : keys }, { headers: { 'Cache-Control': 'public, max-age=20000' } });
  };
  try {
    const token = idToken();
    assert.equal((await verifyGoogleIdToken(token, { clientId, nonce: 'nonce-1', now })).sub, '109876543210');
    assert.equal(calls, 2, 'unknown key id triggers one refresh');
    await verifyGoogleIdToken(token, { clientId, nonce: 'nonce-1', now: now + 1000 });
    assert.equal(calls, 2, 'cached keys are reused');
  } finally { globalThis.fetch = original; }
});

test('the website server verifies the token before calling Apps Script and never forwards browser identity claims', () => {
  const route = readFileSync(new URL('../app/api/works/route.ts', import.meta.url), 'utf8');
  const google = route.slice(route.indexOf('if (googleActions.includes(body.action))'));
  assert.ok(google.indexOf('verifyGoogleIdToken(input.credential') < google.indexOf('callWorkApi'));
  assert.match(google, /credential: _credential, google: _forged, \.\.\.rest/);
  assert.match(google, /\{ \.\.\.rest, google \}/);
  assert.match(route, /jar\.get\(googleNonceCookie\)/);
  for (const action of ['passwordLogin', 'changePassword', 'resetMemberPassword', 'completePasswordReset', 'activateOwner']) assert.doesNotMatch(route, new RegExp(`"${action}"`));
  const server = readFileSync(new URL('../lib/workServer.ts', import.meta.url), 'utf8');
  assert.match(server, /APPS_SCRIPT_SHARED_SECRET/); assert.match(server, /gateway\.length < 32/); assert.match(server, /\{ action, payload, token, gateway \}/);
  const start = readFileSync(new URL('../app/api/auth/google/route.ts', import.meta.url), 'utf8');
  assert.match(start, /httpOnly: true/); assert.match(start, /randomBytes\(24\)/);
  const config = readFileSync(new URL('../next.config.mjs', import.meta.url), 'utf8');
  assert.match(config, /source: "\/studio", headers: \[googleSignIn\]/);
  assert.match(config, /value: "no-referrer"/);
});

const secret = 'gateway-secret-for-tests-0123456789abcdef';
function backend(properties = { DETWIL_GATEWAY_SECRET: secret }) {
  const context = vm.createContext({ console, Date, JSON, Object, String, Number, Array, Boolean, Error,
    PropertiesService: { getScriptProperties: () => ({ getProperty: name => properties[name] ?? null }) },
    Utilities: { formatDate: () => new Date().toISOString(), getUuid: randomUUID, DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' }, computeDigest: (_a, value) => createHash('sha256').update(value).digest(), base64Encode: value => Buffer.from(value).toString('base64') },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: text => ({ text, setMimeType() { return this; } }) },
    DETWIL_handleError: error => ({ ok: false, error: { code: error.code || 'ERROR', message: error.message } }),
  });
  for (const file of ['Config.gs', 'Utils.gs', 'WorkService.gs', 'ReviewService.gs', 'LibraryService.gs', 'MembershipService.gs', 'AuthService.gs', 'Code.gs']) vm.runInContext(readFileSync(new URL('../../apps-script/' + file, import.meta.url), 'utf8'), context);
  context.DETWIL_getScriptProperties_ = () => ({ getProperty: name => properties[name] ?? null });
  const post = body => JSON.parse(context.doPost({ postData: { contents: JSON.stringify(body) } }).text);
  return { context, post };
}

test('Apps Script answers only requests that carry the website secret, and retired password actions are gone', () => {
  const { post, context } = backend();
  const forged = { google: { sub: '1', email: 'admin@example.org', emailVerified: true } };
  assert.equal(post({ action: 'googleLogin', payload: forged }).error.code, 'FORBIDDEN');
  assert.equal(post({ action: 'googleLogin', payload: forged, gateway: 'guess' }).error.code, 'FORBIDDEN');
  assert.equal(post({ action: 'publicWorks', gateway: secret.slice(0, -1) }).error.code, 'FORBIDDEN');
  assert.equal(post({ action: 'setup', gateway: secret }).error.code, 'EDITOR_ONLY');
  for (const action of ['passwordLogin', 'changePassword', 'activateOwner', 'recoveryRequest', 'completePasswordReset', 'resetMemberPassword']) assert.equal(post({ action, gateway: secret }).error.code, 'UNKNOWN_ACTION', action);
  const health = JSON.parse(context.doGet({ parameter: { health: '1' } }).text);
  assert.equal(health.data.gatewayConfigured, true); assert.equal(JSON.stringify(health).includes(secret), false);
  assert.equal('passwordLoginEnabled' in health.data, false);
  const unconfigured = backend({});
  assert.equal(unconfigured.post({ action: 'publicWorks', gateway: '' }).error.code, 'GATEWAY_NOT_CONFIGURED');
  assert.equal(backend({ DETWIL_GATEWAY_SECRET: 'short' }).post({ action: 'publicWorks', gateway: 'short' }).error.code, 'GATEWAY_NOT_CONFIGURED');
});

function editorFixture() {
  const properties = {}; const logs = [];
  const tables = { USERS: [{ UserID: 'owner', Email: 'owner@example.org', DisplayName: 'Owner', PrimaryRole: 'SUPER_ADMIN', AccountStatus: 'ACTIVE', CanLogin: 'TRUE', IsDeleted: 'FALSE' }, { UserID: 'teacher', Email: 'teacher@example.org', PrimaryRole: 'TEACHER', AccountStatus: 'ACTIVE', CanLogin: 'TRUE', IsDeleted: 'FALSE' }], USER_ROLES: [{ UserRoleID: 'g1', UserID: 'owner', RoleCode: 'SUPER_ADMIN', ScopeType: 'GLOBAL', ScopeID: 'DETWIL', Status: 'ACTIVE' }], AUTH_CREDENTIALS: [], AUTH_SESSIONS: [], AUDIT_LOG: [], SCHOOLS: [], WORKS: [] };
  const clone = row => row ? JSON.parse(JSON.stringify(row)) : null;
  const context = vm.createContext({ console: { log: value => logs.push(String(value)) }, Date, JSON, Object, String, Number, Array, Boolean, Error,
    DETWIL: { PROPERTY_KEYS: { GATEWAY_SECRET: 'DETWIL_GATEWAY_SECRET' }, SHEET_SCHEMAS: {} },
    DETWIL_bool: x => x === true || String(x).toUpperCase() === 'TRUE', DETWIL_uuid: randomUUID, DETWIL_nowIso: () => new Date().toISOString(),
    DETWIL_getActiveEmail: () => 'owner@example.org', DETWIL_normalizeEmail: x => String(x || '').trim().toLowerCase(), DETWIL_validateEmail: x => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x),
    DETWIL_jsonSuccess: data => ({ ok: true, data }), DETWIL_jsonError: (code, message) => ({ ok: false, error: { code, message } }),
    DETWIL_readAll: table => (tables[table] || []).map(clone),
    DETWIL_findFirstByField: (table, field, value) => clone((tables[table] || []).find(row => row[field] === value && row.IsDeleted !== 'TRUE')),
    DETWIL_getScriptProperties_: () => ({ getProperty: name => properties[name] ?? null, setProperty: (name, value) => { properties[name] = value; } }),
    Utilities: { DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' }, computeDigest: (_a, value) => createHash('sha256').update(value).digest(), base64Encode: value => Buffer.from(value).toString('base64') },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
  });
  for (const file of ['WorkService.gs', 'ReviewService.gs', 'LibraryService.gs', 'MembershipService.gs', 'AuthService.gs']) vm.runInContext(readFileSync(new URL('../../apps-script/' + file, import.meta.url), 'utf8'), context);
  context.DETWIL_workWrite_ = (table, row, id) => { const index = id ? tables[table].findIndex(r => r[id] === row[id]) : -1; if (index < 0) tables[table].push(clone(row)); else tables[table][index] = clone(row); };
  return { context, properties, logs, tables };
}

test('the owner prepares Google sign-in from the editor without the secret appearing in logs', () => {
  const f = editorFixture();
  const report = f.context.DETWIL_prepareGoogleSignIn();
  const created = f.properties.DETWIL_GATEWAY_SECRET;
  assert.ok(created.length >= 32); assert.equal(report.gatewaySecret, 'สร้างใหม่แล้ว');
  assert.equal(report.ownerEmail, 'owner@example.org'); assert.equal(report.members, 2); assert.equal(report.googleLinked, 0);
  assert.equal(f.logs.join('\n').includes(created), false); assert.equal(JSON.stringify(report).includes(created), false);
  assert.equal(f.context.DETWIL_prepareGoogleSignIn().gatewaySecret, 'มีอยู่แล้ว'); assert.equal(f.properties.DETWIL_GATEWAY_SECRET, created);
  f.context.DETWIL_getActiveEmail = () => 'teacher@example.org';
  assert.throws(() => f.context.DETWIL_prepareGoogleSignIn(), { code: 'FORBIDDEN' });
});

test('the owner can unlink their own Google account from the editor and link the new one by signing in', () => {
  const f = editorFixture();
  const login = sub => f.context.DETWIL_workApi_('googleLogin', { google: { sub, email: 'owner@example.org', emailVerified: true } });
  const first = login('old-google'); assert.equal(first.ok, true, JSON.stringify(first));
  assert.equal(login('new-google').error.code, 'GOOGLE_ACCOUNT_MISMATCH');
  f.context.DETWIL_resetMyGoogleLink();
  assert.equal(f.context.DETWIL_workApi_('session', {}, first.data.token).error.code, 'UNAUTHORIZED');
  assert.equal(login('new-google').ok, true); assert.equal(login('old-google').error.code, 'GOOGLE_ACCOUNT_MISMATCH');
});
