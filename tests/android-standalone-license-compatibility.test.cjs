const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { createLicenseV3Record } = require('../tools/license-admin-app/license-core.cjs');
const { verifyLicenseTokenV3 } = require('../electron/license-entitlements.cjs');
const read = relative => JSON.parse(fs.readFileSync(path.join(__dirname, '..', relative), 'utf8'));
const android = read('android-standalone-manager/app/src/main/res/raw/trusted_license_issuers.json');
const desktop = read('public/license/trusted-issuers.json');

test('Android retains the original platform issuer authority and the bounded online issuer', () => {
  for (const expected of desktop.issuers) {
    const actual = android.issuers.find(row => row.keyId === expected.keyId);
    assert.ok(actual, expected.keyId);
    assert.equal(actual.publicKey.trim(), expected.publicKey.trim());
    assert.equal(actual.maxEdition, expected.maxEdition, `Missing authority breaks retained licenses: ${expected.keyId}`);
  }
  assert.equal(android.issuers.find(row => row.keyId === 'license-platform-2026-01').maxEdition, 'PLATFORM');
  assert.equal(android.issuers.find(row => row.keyId === 'activation-online-20261125').maxEdition, 'ORG');
});

test('packaged issuer authority accepts platform licenses only for the platform issuer', () => {
  // Ephemeral test keys and a fixture device; no production license is created or replaced.
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  for (const issuer of android.issuers) {
    const record = createLicenseV3Record({ productId: 'ANDROID_STANDALONE', plan: 'PLATFORM', studentLimit: 99,
      deviceLimit: 1, devicePolicy: 'required_binding', deviceId: 'ANDROID-FIXTURE-DEVICE', expiresAt: '2027-12-31' },
      { privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }), keyId: issuer.keyId });
    const result = verifyLicenseTokenV3(record.code, { productId: 'ANDROID_STANDALONE', deviceId: 'ANDROID-FIXTURE-DEVICE',
      trustedIssuers: { issuers: [{ ...issuer, publicKey: publicKey.export({ type: 'spki', format: 'pem' }) }] }, now: '2026-12-09T00:00:00Z' });
    assert.equal(result.ok, issuer.maxEdition === 'PLATFORM', issuer.keyId);
  }
});
