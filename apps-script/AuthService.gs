// Members sign in with their Google account; Apps Script never accepts passwords.
// The website server verifies each Google ID token (signature, audience, issuer, expiry,
// nonce and verified email) and sends only the verified identity here. The shared gateway
// secret proves a request came from that server, so nobody can call this web app directly
// and claim to be a member.
var DETWIL_GOOGLE_ALGORITHM = 'GOOGLE_SUB_V1';

function DETWIL_gatewaySecret_() {
  return String(DETWIL_getScriptProperties_().getProperty(DETWIL.PROPERTY_KEYS.GATEWAY_SECRET) || '');
}

// Returns an error envelope, or null when the request carries the shared secret.
function DETWIL_gatewayError_(value) {
  var secret = DETWIL_gatewaySecret_();
  if (secret.length < 32) return DETWIL_jsonError('GATEWAY_NOT_CONFIGURED', 'หลังบ้านยังไม่ได้ตั้งรหัสเชื่อมต่อกับเว็บไซต์ กรุณาให้ผู้ดูแลรัน DETWIL_prepareGoogleSignIn');
  // Compare digests so the comparison time does not depend on how much of the secret matched.
  if (typeof value !== 'string' || DETWIL_workHash_('gateway:' + value) !== DETWIL_workHash_('gateway:' + secret)) return DETWIL_jsonError('FORBIDDEN', 'คำขอไม่ได้มาจากเว็บไซต์ DETWIL');
  return null;
}

function DETWIL_googleIdentity_(payload) {
  var google = payload && payload.google;
  var sub = google && typeof google.sub === 'string' ? google.sub : '';
  var email = google && typeof google.email === 'string' ? DETWIL_normalizeEmail(google.email) : '';
  if (!/^[0-9A-Za-z_-]{1,255}$/.test(sub) || google.emailVerified !== true || email.length > 254 || !DETWIL_validateEmail(email)) {
    DETWIL_workError_('UNAUTHORIZED', 'ยืนยันบัญชี Google ไม่สำเร็จ กรุณาลองใหม่');
  }
  return { sub: sub, email: email, name: String(google.name || '').trim().slice(0, 150) };
}

function DETWIL_googleSubHash_(sub) {
  return DETWIL_workHash_('google-sub:' + sub);
}

function DETWIL_googleLinked_(credential) {
  return Boolean(credential) && credential.CredentialStatus === 'ACTIVE' && credential.PasswordAlgorithm === DETWIL_GOOGLE_ALGORITHM && Boolean(credential.PasswordHash);
}

// Each member keeps one credential row. Linking replaces any old password hash for good;
// an empty sub leaves the row unlinked, so the next verified sign-in with the member's email links it.
function DETWIL_googleCredential_(user, sub, existing, actorId) {
  var now = DETWIL_nowIso();
  var row = existing || { CredentialID: DETWIL_uuid(), UserID: user.UserID, CreatedAt: now, CreatedBy: actorId, IsDeleted: 'FALSE' };
  return Object.assign(row, {
    Email: user.Email,
    PasswordHash: sub ? DETWIL_googleSubHash_(sub) : '',
    PasswordSalt: '',
    PasswordAlgorithm: DETWIL_GOOGLE_ALGORITHM,
    PasswordUpdatedAt: now,
    MustChangePassword: 'FALSE',
    FailedLoginCount: 0,
    LockedUntil: '',
    LastFailedLoginAt: '',
    CredentialStatus: 'ACTIVE',
    UpdatedAt: now,
    UpdatedBy: actorId
  });
}

function DETWIL_memberCanSignIn_(user) {
  return Boolean(user) && !DETWIL_bool(user.IsDeleted) && ['ACTIVE', 'PENDING'].indexOf(user.AccountStatus) >= 0 && DETWIL_bool(user.CanLogin) &&
    (!user.StartDate || new Date(user.StartDate).getTime() <= Date.now()) && (!user.EndDate || new Date(user.EndDate).getTime() >= Date.now());
}

function DETWIL_revokeSessions_(userId) {
  DETWIL_readAll('AUTH_SESSIONS').filter(function(session) { return session.UserID === userId && !DETWIL_bool(session.IsDeleted); }).forEach(function(session) {
    session.IsDeleted = 'TRUE';
    DETWIL_workWrite_('AUTH_SESSIONS', session, 'SessionID');
  });
}

// Runs inside the write lock.
function DETWIL_googleLogin_(payload) {
  var google = DETWIL_googleIdentity_(payload);
  var user = DETWIL_findFirstByField('USERS', 'Email', google.email);
  if (!user) DETWIL_workError_('ACCOUNT_NOT_FOUND', 'ยังไม่มีสมาชิกที่ใช้อีเมล ' + google.email + ' กรุณาสมัครสมาชิกก่อน');
  if (!DETWIL_memberCanSignIn_(user)) DETWIL_workError_('FORBIDDEN', 'บัญชีนี้ถูกระงับหรือหมดอายุ กรุณาติดต่อผู้ดูแลระบบ');
  var credential = DETWIL_findFirstByField('AUTH_CREDENTIALS', 'UserID', user.UserID);
  if (credential && credential.CredentialStatus !== 'ACTIVE') DETWIL_workError_('FORBIDDEN', 'บัญชีนี้ถูกระงับ กรุณาติดต่อผู้ดูแลระบบ');
  var subHash = DETWIL_googleSubHash_(google.sub);
  // A Workspace address can be given to a new person later; the Google account ID cannot.
  if (DETWIL_googleLinked_(credential) && credential.PasswordHash !== subHash) DETWIL_workError_('GOOGLE_ACCOUNT_MISMATCH', 'บัญชี Google นี้ไม่ใช่บัญชีที่ผูกกับสมาชิกนี้ไว้ หากเปลี่ยนบัญชี Google กรุณาติดต่อผู้ดูแลระบบ');
  var other = DETWIL_findFirstByField('AUTH_CREDENTIALS', 'PasswordHash', subHash);
  if (other && other.UserID !== user.UserID) DETWIL_workError_('GOOGLE_ACCOUNT_MISMATCH', 'บัญชี Google นี้ผูกกับสมาชิกอื่นแล้ว กรุณาติดต่อผู้ดูแลระบบ');
  var firstLink = !DETWIL_googleLinked_(credential);
  if (firstLink) {
    DETWIL_workWrite_('AUTH_CREDENTIALS', DETWIL_googleCredential_(user, google.sub, credential, user.UserID), 'CredentialID');
    // Sessions issued before the link (for example by an old password) stop working now.
    DETWIL_revokeSessions_(user.UserID);
  }
  user.AuthMode = 'GOOGLE';
  user.PasswordLoginEnabled = 'FALSE';
  user.LastLoginAt = DETWIL_nowIso();
  user.LoginCount = Number(user.LoginCount || 0) + 1;
  user.UpdatedAt = DETWIL_nowIso();
  DETWIL_workWrite_('USERS', user, 'UserID');
  DETWIL_memberAudit_(user, firstLink ? 'GOOGLE_LINK' : 'GOOGLE_LOGIN', user.UserID, firstLink ? 'Google account linked; any password removed.' : 'Google sign-in.');
  return DETWIL_startSession_(user, payload);
}

// Editor-only. Creates the secret shared with the website once, and reports who can sign in.
function DETWIL_prepareGoogleSignIn() {
  var owner = DETWIL_owner_();
  var props = DETWIL_getScriptProperties_();
  var created = false;
  if (DETWIL_gatewaySecret_().length < 32) {
    props.setProperty(DETWIL.PROPERTY_KEYS.GATEWAY_SECRET, (DETWIL_uuid() + DETWIL_uuid() + DETWIL_uuid()).replace(/-/g, ''));
    created = true;
  }
  var credentials = {};
  DETWIL_readAll('AUTH_CREDENTIALS').forEach(function(row) { if (!DETWIL_bool(row.IsDeleted)) credentials[row.UserID] = row; });
  var members = DETWIL_readAll('USERS').filter(function(user) { return !DETWIL_bool(user.IsDeleted); });
  var linked = members.filter(function(user) { return DETWIL_googleLinked_(credentials[user.UserID]); }).length;
  var report = {
    gatewaySecret: created ? 'สร้างใหม่แล้ว' : 'มีอยู่แล้ว',
    copySecretFrom: 'Project Settings > Script Properties > ' + DETWIL.PROPERTY_KEYS.GATEWAY_SECRET + ' ไปใส่ใน Vercel ชื่อ APPS_SCRIPT_SHARED_SECRET',
    ownerEmail: owner.Email,
    ownerGoogleLinked: DETWIL_googleLinked_(credentials[owner.UserID]),
    members: members.length,
    googleLinked: linked,
    notLinkedYet: members.length - linked,
    next: 'สมาชิกเข้าสู่ระบบที่ /studio ด้วยบัญชี Google ของอีเมลที่สมัครไว้ ระบบจะผูกบัญชีให้ในครั้งแรก'
  };
  console.log(JSON.stringify(report, null, 2));
  return report;
}

// Editor-only recovery for the owner: unlinks the owner's own Google account so the next
// sign-in with the owner's email links it again (for example after a Google account was recreated).
function DETWIL_resetMyGoogleLink() {
  var owner = DETWIL_owner_();
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var credential = DETWIL_findFirstByField('AUTH_CREDENTIALS', 'UserID', owner.UserID);
    if (credential) DETWIL_workWrite_('AUTH_CREDENTIALS', DETWIL_googleCredential_(owner, '', credential, owner.UserID), 'CredentialID');
    DETWIL_revokeSessions_(owner.UserID);
    DETWIL_memberAudit_(owner, 'RELINK_GOOGLE', owner.UserID, 'Owner unlinked own Google account from the editor.');
  } finally { lock.releaseLock(); }
  console.log('ยกเลิกการผูกแล้ว เข้าสู่ระบบด้วย Google บัญชี ' + owner.Email + ' เพื่อผูกใหม่');
  return { email: owner.Email };
}
