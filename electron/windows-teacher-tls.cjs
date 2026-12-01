'use strict';

const { generateKeyPairSync, randomBytes, sign, X509Certificate } = require('node:crypto');
const https = require('node:https');
const fs = require('node:fs/promises');
const { pipeline } = require('node:stream/promises');
const { createReadStream } = require('node:fs');

const SERVER_NAME = 'education-teacher.local';
const PORT = 18779;

function der(tag, ...parts) {
  const body = Buffer.concat(parts);
  const size = body.length < 128 ? Buffer.from([body.length]) : body.length < 256 ? Buffer.from([0x81, body.length]) : Buffer.from([0x82, body.length >> 8, body.length & 255]);
  return Buffer.concat([Buffer.from([tag]), size, body]);
}

function createIdentity(now = Date.now()) {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const algorithm = Buffer.from('300a06082a8648ce3d040302', 'hex');
  const name = der(0x30, der(0x31, der(0x30, Buffer.from('0603550403', 'hex'), der(0x0c, Buffer.from(SERVER_NAME)))));
  const time = value => der(0x18, Buffer.from(new Date(value).toISOString().replace(/[-:T]/g, '').slice(0, 14) + 'Z'));
  const serial = randomBytes(16);
  serial[0] &= 127;
  serial[0] |= 1;
  const subjectAltName = der(0x30, Buffer.from('0603551d11', 'hex'), der(4, der(0x30, der(0x82, Buffer.from(SERVER_NAME)))));
  const tbs = der(0x30, der(0xa0, der(2, Buffer.from([2]))), der(2, serial), algorithm, name,
    der(0x30, time(now - 86400000), time(now + 86400000 * 365 * 5)), name,
    publicKey.export({ type: 'spki', format: 'der' }), der(0xa3, der(0x30, subjectAltName)));
  const certificate = der(0x30, tbs, algorithm, der(3, Buffer.from([0]), sign('sha256', tbs, privateKey)));
  return {
    key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
    cert: new X509Certificate(certificate).toString(),
  };
}

function endpoint(value) {
  const raw = String(value || '').trim();
  if (!raw) throw new Error('请输入主机地址。');
  const url = new URL(raw.includes('://') ? raw : 'https://' + raw);
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('主机地址必须是 HTTPS 地址。');
  }
  if (!url.port && !/:443\/?$/.test(raw)) url.port = String(PORT);
  return url.origin;
}

async function requestHost(connection, route, options, unpinned = false) {
  const host = endpoint(connection.address);
  const target = new URL(host + route);
  const body = options.body === undefined ? undefined : Buffer.from(JSON.stringify(options.body));
  const length = options.file ? (await fs.stat(options.file)).size : body?.length;
  const cert = unpinned ? null : new X509Certificate(connection.cert);
  return new Promise((resolve, reject) => {
    const request = https.request(target, {
      method: options.method || (body || options.file ? 'POST' : 'GET'),
      ...(unpinned ? { rejectUnauthorized: false, agent: false } : { ca: cert.toString() }),
      servername: SERVER_NAME,
      minVersion: 'TLSv1.2',
      checkServerIdentity: (name, peer) => {
        if (cert && peer.fingerprint256 !== cert.fingerprint256) return Error('主机证书已改变。');
        return require('node:tls').checkServerIdentity(name, peer);
      },
      signal: AbortSignal.timeout(options.timeoutMs || (options.file ? 180000 : 75000)),
      headers: {
        ...(connection.token ? { Authorization: 'Bearer ' + connection.token } : {}),
        ...(length === undefined ? {} : { 'Content-Length': length }),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      },
    }, response => {
      const chunks = [];
      let size = 0;
      response.on('data', part => {
        if ((size += part.length) > 16 * 1024 * 1024) response.destroy(Error('主机响应过大。'));
        else chunks.push(part);
      });
      response.on('error', reject);
      response.on('end', () => {
        try {
          const value = JSON.parse(Buffer.concat(chunks).toString());
          if (response.statusCode >= 400) throw Object.assign(Error(value.message || value.code || '主机请求失败。'), { code: value.code, status: response.statusCode });
          resolve(value);
        } catch (error) { reject(error); }
      });
    });
    request.on('error', reject);
    if (options.file) pipeline(createReadStream(options.file), request).catch(reject);
    else request.end(body);
  });
}

function callHost(connection, route, options = {}) {
  return requestHost(connection, route, options);
}

// These two requests carry only SRP public values. Validate the server proof
// and the certificate binding before using pinned HTTPS for enrollment.
function callPairHandshake(address, step, body) {
  if (!['start', 'prove'].includes(step)) throw Error('Invalid pairing step');
  return requestHost({ address }, '/api/windows-teacher/v1/pair-code/' + step, { body, timeoutMs: 7000 }, true);
}

module.exports = { PORT, createIdentity, endpoint, callHost, callPairHandshake };
