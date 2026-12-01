'use strict';

const crypto = require('node:crypto');
const { SRP, SrpClient, SrpServer } = require('fast-srp-hap');

const CODE = /^\d{6}$/;
const SESSION = /^[a-f0-9-]{36}$/;
const SECRET = /^[a-f0-9]{64}$/;
const PARAMS = SRP.params.hap;
const ID = Buffer.from('edu-manager.windows-teacher.pair.v2');
const PROOF_BYTES = 64; // The library's HomeKit group uses SHA-512.
const PUBLIC_BYTES = PARAMS.N_length_bits / 8;

const digest = value => crypto.createHash('sha256').update(value).digest('hex');
const failure = (status, code, message) => Object.assign(Error(message), { status, code });

function hex(value, bytes) {
  if (typeof value !== 'string' || value.length !== bytes * 2 || /[^a-f0-9]/.test(value)) throw Error('Invalid pairing message');
  return Buffer.from(value, 'hex');
}

function mac(key, context, values) {
  return crypto.createHmac('sha256', key).update(JSON.stringify([ID.toString(), context, ...values])).digest('hex');
}

function peerBinding(key, challenge) {
  const pin = new crypto.X509Certificate(challenge.cert).fingerprint256;
  return mac(key, 'host-certificate', [challenge.sessionId, challenge.hostId, pin]);
}

function makeClaim(key, sessionId) {
  return mac(key, 'device-enrollment', [sessionId]);
}

function equalSecret(left, right) {
  return SECRET.test(left || '') && SECRET.test(right || '') && crypto.timingSafeEqual(hex(left, 32), hex(right, 32));
}

function createPairingCodes({ now = Date.now, saveDevice }) {
  let active;
  const handshakes = new Map();
  const completed = new Map();
  const expiresIn = 5 * 60000;

  function sweep() {
    const time = now();
    for (const map of [handshakes, completed]) for (const [id, item] of map) if (item.expiresAt <= time) map.delete(id);
    if (active && active.expiresAt <= time) active = undefined;
  }

  function current() {
    sweep();
    if (!active) return null;
    return { code: active.code, expiresAt: active.expiresAt, scope: active.grant.scope,
      studentCount: active.grant.studentIds.length, agent: active.grant.agent };
  }

  function issue(grant) {
    handshakes.clear();
    // A replaced code must stop working immediately, even if the RNG repeats.
    const previous = active?.code;
    let code;
    do { code = String(crypto.randomInt(1_000_000)).padStart(6, '0'); }
    while (code === previous);
    const salt = crypto.randomBytes(32);
    const verifier = SRP.computeVerifier(PARAMS, salt, ID, Buffer.from(code));
    active = { code, salt, verifier, expiresAt: now() + expiresIn, attempts: 0, grant };
    return current();
  }

  function clear() { active = undefined; handshakes.clear(); completed.clear(); }

  function requireActive() {
    sweep();
    if (!active) throw failure(403, 'PAIR_CODE_UNAVAILABLE', '配对码已用完或过期，请在主机生成新码。');
    return active;
  }

  function begin(challenge) {
    const pin = requireActive();
    if (handshakes.size >= 12) throw failure(429, 'PAIR_CODE_BUSY', '连接请求较多，请稍后再试或在主机重新生成配对码。');
    const server = new SrpServer(PARAMS, { username: ID, salt: pin.salt, verifier: pin.verifier }, crypto.randomBytes(32));
    const sessionId = crypto.randomUUID();
    const context = { ...challenge, sessionId };
    handshakes.set(sessionId, { server, context, expiresAt: Math.min(now() + 30000, pin.expiresAt) });
    return { ok: true, ...context, salt: pin.salt.toString('hex'), publicKey: server.computeB().toString('hex') };
  }

  function prove(input) {
    const pin = requireActive();
    const exchange = SESSION.test(input.sessionId || '') && handshakes.get(input.sessionId);
    if (!exchange || exchange.claim) throw failure(403, 'PAIR_SESSION_EXPIRED', '配对会话已过期，请重试。');

    try {
      exchange.server.setA(hex(input.publicKey, PUBLIC_BYTES));
      exchange.server.checkM1(hex(input.proof, PROOF_BYTES));
    } catch {
      handshakes.delete(input.sessionId);
      if (++pin.attempts >= 5) {
        active = undefined;
        handshakes.clear();
        throw failure(403, 'PAIR_CODE_UNAVAILABLE', '输入错误次数过多，请在主机生成新码。');
      }
      throw failure(403, 'PAIR_CODE_INVALID', '配对码不正确，请核对主机上显示的六位数字。');
    }

    const key = exchange.server.computeK();
    const proof = exchange.server.computeM2().toString('hex');
    exchange.claim = makeClaim(key, input.sessionId);
    exchange.server = undefined;
    return { ok: true, proof, binding: peerBinding(key, exchange.context) };
  }

  function finish(input) {
    sweep();
    if (typeof input.token !== 'string' || !SECRET.test(input.token)) throw failure(400, 'INVALID_PAIRING', '设备信息无效。');
    const replay = completed.get(input.sessionId);
    if (replay && equalSecret(input.claim, replay.claim) && replay.deviceId === input.deviceId && equalSecret(digest(input.token), replay.tokenHash)) {
      return replay.result;
    }
    const pin = requireActive();
    const exchange = handshakes.get(input.sessionId);
    if (!exchange?.claim || !equalSecret(input.claim, exchange.claim)) throw failure(403, 'PAIR_SESSION_EXPIRED', '配对会话已过期，请重试。');
    const result = saveDevice(input, pin.grant);
    completed.set(input.sessionId, { claim: exchange.claim, deviceId: input.deviceId, tokenHash: digest(input.token), result, expiresAt: now() + 30000 });
    active = undefined;
    handshakes.clear();
    return result;
  }

  return { issue, current, clear, begin, prove, finish };
}

function pairingClient(code, challenge) {
  if (!CODE.test(code) || !SESSION.test(challenge.sessionId || '') || typeof challenge.hostId !== 'string') throw Error('配对响应无效。');
  const client = new SrpClient(PARAMS, hex(challenge.salt, 32), ID, Buffer.from(code), crypto.randomBytes(32));
  client.setB(hex(challenge.publicKey, PUBLIC_BYTES));
  return {
    proof: { sessionId: challenge.sessionId, publicKey: client.computeA().toString('hex'), proof: client.computeM1().toString('hex') },
    confirm(reply) {
      client.checkM2(hex(reply.proof, PROOF_BYTES));
      const key = client.computeK();
      if (!equalSecret(reply.binding, peerBinding(key, challenge))) throw Error('无法核实主机身份，请重新连接。');
      return makeClaim(key, challenge.sessionId);
    },
  };
}

module.exports = { createPairingCodes, pairingClient, CODE };
