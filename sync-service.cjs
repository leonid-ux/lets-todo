const crypto = require('node:crypto');
const dgram = require('node:dgram');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const QRCode = require('qrcode');
const { PROTOCOL_VERSION, isSyncMessage } = require('./sync-protocol.cjs');

const DISCOVERY_PORT = 45454;
const DEFAULT_PORT = 45455;
const OFFER_TTL_MS = 5 * 60 * 1000;
const REQUEST_TTL_MS = 2 * 60 * 1000;
const MAX_FRAME_BYTES = 1024 * 1024;
const MAX_TOTAL_DEVICES = 5;
const MAX_PAIRED_DEVICES = MAX_TOTAL_DEVICES - 1;
const GROUP_FULL = 'В группе уже пять устройств';

const base64url = value => Buffer.from(value).toString('base64url');
const fromBase64url = value => Buffer.from(String(value), 'base64url');
const sha256 = value => crypto.createHash('sha256').update(value).digest();
const hmac = (key, value) => crypto.createHmac('sha256', key).update(value).digest();
const safeEqual = (left, right) => {
  const a = Buffer.from(String(left)); const b = Buffer.from(String(right));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

function localAddresses() {
  return Object.values(os.networkInterfaces()).flat().filter(item => item && item.family === 'IPv4' && !item.internal).map(item => item.address);
}

function discoveryTargets(host) {
  if (host) {
    if (!net.isIPv4(host)) throw new Error('Введите IPv4-адрес устройства');
    return [host];
  }
  const targets = new Set(['255.255.255.255']);
  for (const address of Object.values(os.networkInterfaces()).flat()) {
    if (address?.family !== 'IPv4' || address.internal) continue;
    const mask = address.netmask.split('.').map(Number);
    targets.add(address.address.split('.').map((part, index) => Number(part) | (255 ^ mask[index])).join('.'));
  }
  return [...targets];
}

async function discover(host = '', port = DISCOVERY_PORT) {
  const targets = discoveryTargets(host);
  const socket = dgram.createSocket('udp4');
  const services = new Map();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { socket.close(); resolve([...services.values()]); }, 1800);
    socket.once('error', error => { clearTimeout(timer); socket.close(); reject(error); });
    socket.on('message', (message, remote) => {
      if (host && remote.address !== host) return;
      try {
        const service = JSON.parse(message.toString('utf8'));
        if (service?.type === 'lets-todo.service' && service.version === PROTOCOL_VERSION && typeof service.deviceId === 'string') {
          services.set(service.deviceId, { ...service, host: remote.address });
        }
      } catch (_) {}
    });
    socket.bind(0, () => {
      socket.setBroadcast(true);
      const request = JSON.stringify({ type: 'lets-todo.discover', version: PROTOCOL_VERSION });
      for (const address of targets) socket.send(request, port, address, () => {});
    });
  });
}

function encryptedFrame(key, payload) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(payload), 'utf8'), cipher.final()]);
  return { type: 'secure', iv: base64url(iv), data: base64url(ciphertext), tag: base64url(cipher.getAuthTag()) };
}

function decryptFrame(key, frame) {
  const iv = fromBase64url(frame.iv); const tag = fromBase64url(frame.tag); const data = fromBase64url(frame.data);
  if (iv.length !== 12 || tag.length !== 16 || data.length > MAX_FRAME_BYTES) throw new Error('Некорректный защищённый пакет');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return JSON.parse(Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8'));
}

function deriveKey(privateKey, publicKey, salt) {
  const secret = crypto.diffieHellman({
    privateKey: crypto.createPrivateKey({ key: fromBase64url(privateKey), type: 'pkcs8', format: 'der' }),
    publicKey: crypto.createPublicKey({ key: fromBase64url(publicKey), type: 'spki', format: 'der' }),
  });
  return Buffer.from(crypto.hkdfSync('sha256', secret, salt, Buffer.from('lets-todo/session/v1'), 32));
}

class ClientConnection {
  constructor({ host, port }) {
    if (!net.isIPv4(host) || !Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Некорректный адрес устройства');
    this.socket = net.createConnection({ host, port });
    this.socket.setNoDelay(true);
    this.socket.setEncoding('utf8');
    this.socket.setTimeout(15000);
    const connecting = setTimeout(() => this.socket.destroy(new Error('Устройство недоступно')), 3500);
    this.socket.once('connect', () => clearTimeout(connecting));
    this.socket.once('close', () => clearTimeout(connecting));
    this.messages = [];
    this.seen = new Set();
    let remaining = '';
    this.socket.on('data', chunk => {
      remaining += chunk;
      if (Buffer.byteLength(remaining) > MAX_FRAME_BYTES) return this.close();
      let end;
      while ((end = remaining.indexOf('\n')) >= 0) {
        let message;
        try { message = JSON.parse(remaining.slice(0, end)); }
        catch (_) { return this.close(); }
        remaining = remaining.slice(end + 1);
        if (this.waiter) this.waiter.resolve(message);
        else if (this.messages.length === 1) return this.close();
        else this.messages.push(message);
      }
    });
    this.socket.on('timeout', () => this.socket.destroy(new Error('Устройство не ответило')));
    this.socket.on('error', error => this.waiter?.reject(error));
    this.socket.on('close', () => this.waiter?.reject(new Error('Соединение с устройством закрыто')));
  }

  send(message) {
    const line = JSON.stringify(message) + '\n';
    if (this.socket.destroyed) throw new Error('Соединение с устройством закрыто');
    if (Buffer.byteLength(line) > MAX_FRAME_BYTES) throw new Error('Слишком много данных для одного сеанса синхронизации');
    this.socket.write(line);
  }

  async receive() {
    const message = this.messages.shift() ?? await new Promise((resolve, reject) => {
      if (this.socket.destroyed) reject(new Error('Соединение с устройством закрыто'));
      else this.waiter = { resolve: message => { this.waiter = null; resolve(message); }, reject: error => { this.waiter = null; reject(error); } };
    });
    if (message?.type === 'error') throw new Error(message.message || 'Подключение отклонено');
    return message;
  }

  async secureReceive() {
    const frame = await this.receive();
    if (frame?.type !== 'secure' || this.seen.has(frame.iv) || this.seen.size >= 4096) throw new Error('Необходимо обновить защищённую сессию');
    this.seen.add(frame.iv);
    return decryptFrame(this.key, frame);
  }

  close() { this.socket.destroy(); }
}

function readRoster(roster, hostId, localId) {
  if (!Array.isArray(roster) || roster.length > MAX_TOTAL_DEVICES) return [];
  return roster.filter(device => typeof device?.id === 'string' && device.id !== localId && device.id !== hostId)
    .map(({ id, name, platform, status, pairedAt, lastConnectedAt }) => ({ id, name, platform, status, pairedAt, lastConnectedAt, canUnpair: false }));
}

class SyncService {
  constructor({ userDataPath, deviceName, protectSecret, unprotectSecret, onStateChanged, onPairingRequest, onSyncMessage, discoveryPort = DISCOVERY_PORT, listenHost = '0.0.0.0', listenPort = DEFAULT_PORT }) {
    this.deviceName = deviceName;
    this.discoveryPort = discoveryPort;
    this.listenHost = listenHost;
    this.listenPort = listenPort;
    this.onStateChanged = onStateChanged;
    this.onPairingRequest = onPairingRequest;
    this.onSyncMessage = onSyncMessage;
    this.protectSecret = protectSecret;
    this.unprotectSecret = unprotectSecret;
    this.statePath = path.join(userDataPath, 'device-sync.json');
    this.state = this.readState();
    this.client = null;
    this.clientPairing = null;
    this.ensureIdentity();
    this.offer = null;
    this.pending = new Map();
    this.connections = new Map();
    this.sockets = new Set();
    this.server = null;
    this.discovery = null;
    this.port = listenPort;
    this.available = false;
  }

  readState() {
    try {
      const parsed = JSON.parse(fs.readFileSync(this.statePath, 'utf8'));
      const serverPrivateKey = parsed.serverPrivateKeyProtected ? this.unprotectSecret?.(parsed.serverPrivateKeyProtected) : parsed.serverPrivateKey;
      const devices = Array.isArray(parsed.devices) ? parsed.devices.map(device => ({
        ...device,
        lastConnectedAt: Number(device.lastConnectedAt || device.lastSeen || device.pairedAt) || 0,
      })) : [];
      return { deviceId: parsed.deviceId || crypto.randomUUID(), serverPrivateKey, serverPublicKey: parsed.serverPublicKey, devices, peer: parsed.peer };
    } catch (_) { return { deviceId: crypto.randomUUID(), devices: [] }; }
  }

  ensureIdentity() {
    if (this.state.serverPrivateKey && this.state.serverPublicKey) return;
    const keys = crypto.generateKeyPairSync('x25519');
    this.state.serverPrivateKey = base64url(keys.privateKey.export({ type: 'pkcs8', format: 'der' }));
    this.state.serverPublicKey = base64url(keys.publicKey.export({ type: 'spki', format: 'der' }));
  }

  writeState() {
    fs.mkdirSync(path.dirname(this.statePath), { recursive: true });
    const devices = this.state.devices.map(({ sessionKey, socket, ...device }) => ({ ...device, status: 'offline' }));
    const saved = { deviceId: this.state.deviceId, serverPrivateKeyProtected: this.protectSecret?.(this.state.serverPrivateKey), serverPublicKey: this.state.serverPublicKey, devices, peer: this.state.peer };
    const temporary = this.statePath + '.tmp';
    fs.writeFileSync(temporary, JSON.stringify(saved, null, 2), { mode: 0o600 });
    fs.renameSync(temporary, this.statePath);
  }

  async start() {
    await this.startTcp();
    if (this.state.devices.length) await this.startDiscovery();
    this.writeState();
    this.available = true;
    this.emitState();
  }

  startTcp() {
    return new Promise((resolve, reject) => {
      const listen = port => {
        this.server = net.createServer(socket => this.acceptSocket(socket));
        const onError = error => {
          if (error.code === 'EADDRINUSE' && port === DEFAULT_PORT) {
            this.server.removeAllListeners();
            listen(0);
            return;
          }
          reject(error);
        };
        this.server.once('error', onError);
        this.server.listen(port, this.listenHost, () => {
          this.server.off('error', onError);
          this.server.on('error', () => this.emitState());
          this.port = this.server.address().port;
          resolve();
        });
      };
      listen(this.listenPort);
    });
  }

  startDiscovery() {
    if (this.discovery) return this.discoveryReady;
    this.discovery = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    this.discovery.on('message', (message, remote) => {
      let request; try { request = JSON.parse(message.toString('utf8')); } catch (_) { return; }
      if (this.state.peer || this.clientPairing || request?.type !== 'lets-todo.discover' || request?.version !== PROTOCOL_VERSION) return;
      const activeOffer = this.offer && this.offer.expiresAt > Date.now() ? this.offer : null;
      const response = Buffer.from(JSON.stringify({ type: 'lets-todo.service', version: PROTOCOL_VERSION, deviceId: this.state.deviceId, name: this.deviceName, platform: 'Windows', port: this.port, pairingAvailable: Boolean(activeOffer), offerId: activeOffer?.id, publicKey: activeOffer?.publicKey, expiresAt: activeOffer?.expiresAt }));
      this.discovery.send(response, remote.port, remote.address);
    });
    this.discoveryReady = new Promise((resolve, reject) => {
      const socket = this.discovery;
      const failed = error => {
        this.discovery = null;
        socket.close();
        reject(error);
      };
      socket.once('error', failed);
      socket.bind(this.discoveryPort, this.listenHost, () => {
        socket.off('error', failed);
        socket.on('error', () => {});
        resolve();
      });
    });
    return this.discoveryReady;
  }

  async createOffer() {
    if (this.state.peer || this.clientPairing) throw new Error('Код создаётся на основном устройстве группы');
    if (this.state.devices.length >= MAX_PAIRED_DEVICES) throw new Error(GROUP_FULL);
    await this.startDiscovery();
    const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    const offer = { id: crypto.randomUUID(), code, expiresAt: Date.now() + OFFER_TTL_MS, attempts: 0, privateKey: crypto.createPrivateKey({ key: fromBase64url(this.state.serverPrivateKey), type: 'pkcs8', format: 'der' }), publicKey: this.state.serverPublicKey };
    const payload = { v: PROTOCOL_VERSION, offerId: offer.id, code, addresses: localAddresses(), port: this.port, publicKey: offer.publicKey, expiresAt: offer.expiresAt, deviceId: this.state.deviceId, name: this.deviceName, platform: 'Windows' };
    offer.qrPayload = `lets-todo://pair?data=${base64url(JSON.stringify(payload))}`;
    offer.qrDataUrl = await QRCode.toDataURL(offer.qrPayload, { width: 260, margin: 2, color: { dark: '#111315', light: '#ffffff' }, errorCorrectionLevel: 'M' });
    if (this.state.peer || this.clientPairing || this.state.devices.length >= MAX_PAIRED_DEVICES) throw new Error('Не удалось создать код подключения');
    this.offer = offer;
    setTimeout(() => { if (this.offer?.id === offer.id && this.offer.expiresAt <= Date.now()) { this.offer = null; this.emitState(); } }, OFFER_TTL_MS + 100).unref();
    this.emitState();
    return this.publicState();
  }

  cancelOffer() { this.offer = null; this.emitState(); }

  hostedDevices() {
    return this.state.devices.map(({ id, name, platform, pairedAt, lastSeen, lastConnectedAt }) => ({
      id, name, platform, pairedAt, lastSeen, lastConnectedAt, status: this.connections.has(id) ? 'online' : 'offline',
    }));
  }

  roster() {
    return [{ id: this.state.deviceId, name: this.deviceName, platform: 'Windows', status: 'online' }, ...this.hostedDevices()];
  }

  publicState() {
    const offer = this.offer && this.offer.expiresAt > Date.now() ? { id: this.offer.id, code: this.offer.code, expiresAt: this.offer.expiresAt, qrDataUrl: this.offer.qrDataUrl, addresses: localAddresses(), port: this.port } : null;
    const peer = this.state.peer;
    const online = Boolean(this.client && !this.client.socket.destroyed);
    const devices = peer ? [
      { id: peer.deviceId, name: peer.name, platform: peer.platform, status: online ? 'online' : 'offline', pairedAt: peer.pairedAt, lastConnectedAt: peer.lastConnectedAt },
      ...(peer.roster || []).map(device => online ? device : { ...device, status: 'offline' }),
    ] : this.hostedDevices();
    return { available: this.available, deviceId: this.state.deviceId, deviceName: this.deviceName, client: Boolean(peer), pairing: Boolean(this.clientPairing), addresses: localAddresses(), port: this.port, discoveryPort: this.discoveryPort, offer, devices, pending: [...this.pending.values()].map(item => ({ requestId: item.requestId, device: item.device, verificationCode: item.verificationCode, expiresAt: item.expiresAt })) };
  }

  emitState() { this.onStateChanged?.(this.publicState()); }

  async pair({ code, host } = {}) {
    if (this.state.peer || this.state.devices.length || this.pending.size || this.clientPairing) {
      throw new Error('Сначала завершите текущее подключение или выйдите из группы');
    }
    code = String(code || '').replace(/\s/g, '');
    if (!/^\d{6}$/.test(code)) throw new Error('Введите шестизначный код');
    this.offer = null;
    this.discovery?.close();
    this.discovery = null;
    const pairing = {};
    this.clientPairing = pairing;
    this.emitState();
    try {
      const offers = (await discover(String(host || '').trim(), this.discoveryPort)).filter(offer => offer.pairingAvailable && offer.deviceId !== this.state.deviceId);
      if (offers.length > 1) throw new Error('Найдено несколько устройств с активным кодом. Укажите IP-адрес нужного устройства');
      if (!offers.length) throw new Error('Устройство не найдено. Проверьте общую сеть и откройте код подключения');
      if (this.clientPairing !== pairing) throw new Error('Подключение отменено');
      const offer = offers[0];
      const connection = new ClientConnection(offer);
      pairing.connection = connection;
      pairing.offer = offer;
      const { deviceId, serverPrivateKey, serverPublicKey: publicKey } = this.state;
      connection.key = deriveKey(serverPrivateKey, offer.publicKey, sha256(`lets-todo/pair/${offer.offerId}/${code}`));
      const device = { id: deviceId, name: this.deviceName, platform: 'Windows' };
      connection.send({ type: 'pair.request', version: PROTOCOL_VERSION, offerId: offer.offerId, code, device, publicKey });
      const challenge = await connection.receive();
      const transcript = JSON.stringify({ version: PROTOCOL_VERSION, offerId: offer.offerId, server: offer.deviceId, client: deviceId, serverPublicKey: offer.publicKey, clientPublicKey: publicKey });
      if (challenge?.type !== 'pair.challenge' || challenge.serverPublicKey !== offer.publicKey ||
          !safeEqual(challenge.proof, base64url(hmac(connection.key, `server:${transcript}`)))) {
        throw new Error('Не удалось подтвердить подлинность устройства');
      }
      connection.socket.setTimeout(REQUEST_TTL_MS);
      connection.socket.once('close', () => {
        if (this.clientPairing === pairing && !pairing.confirming) { this.clientPairing = null; this.emitState(); }
      });
      const verificationCode = String(hmac(connection.key, `verify:${transcript}`).readUInt32BE(0) % 1000000).padStart(6, '0');
      return { name: offer.name, verificationCode };
    } catch (error) {
      pairing.connection?.close();
      this.clientPairing = null;
      this.emitState();
      throw error;
    }
  }

  async finishPair(accepted) {
    const pairing = this.clientPairing;
    if (!pairing?.connection || pairing.confirming) return false;
    pairing.confirming = true;
    const { offer, connection } = pairing;
    try {
      if (!accepted) return true;
      const response = await connection.secureReceive();
      if (response?.type !== 'pair.accepted' || response.deviceId !== offer.deviceId) throw new Error('Устройство не подтвердило подключение');
      const host = response.groupDevices?.find?.(device => device.id === offer.deviceId);
      this.state.peer = {
        deviceId: offer.deviceId, name: host?.name || offer.name, platform: host?.platform || 'Windows',
        host: offer.host, port: offer.port, publicKey: offer.publicKey, pairedAt: Date.now(), lastConnectedAt: Date.now(),
        roster: readRoster(response.groupDevices, offer.deviceId, this.state.deviceId),
      };
      try { this.writeState(); }
      catch (error) { this.state.peer = null; throw error; }
      this.client = connection;
      connection.socket.setTimeout(0);
      return true;
    } finally {
      if (this.client !== connection) connection.close();
      this.clientPairing = null;
      this.emitState();
    }
  }

  async reconnect(peer, address) {
    const connection = new ClientConnection(address);
    const deviceId = this.state.deviceId;
    const nonce = base64url(crypto.randomBytes(32));
    try {
      connection.send({ type: 'session.hello', deviceId, clientNonce: nonce });
      const challenge = await connection.receive();
      if (challenge?.type !== 'session.challenge' || challenge.serverPublicKey !== peer.publicKey ||
          fromBase64url(challenge.serverNonce).length !== 32) throw new Error('Ключ устройства изменился. Выполните сопряжение заново');
      const { serverNonce } = challenge;
      const salt = sha256(Buffer.concat([fromBase64url(nonce), fromBase64url(serverNonce)]));
      connection.key = deriveKey(this.state.serverPrivateKey, peer.publicKey, salt);
      const proof = base64url(hmac(connection.key, `session:${deviceId}:${nonce}:${serverNonce}`));
      connection.send({ type: 'session.authenticate', deviceId, clientNonce: nonce, serverNonce, proof });
      const response = await connection.secureReceive();
      if (response?.type !== 'session.accepted' || response.deviceId !== peer.deviceId) throw new Error('Подключение не подтверждено');
      peer.host = address.host;
      peer.port = address.port;
      peer.lastConnectedAt = Date.now();
      this.writeState();
      return connection;
    } catch (error) {
      connection.close();
      throw error;
    }
  }

  async exchange(snapshot) {
    if (!this.state.peer || this.clientPairing || this.leaving) throw new Error('Сначала подключитесь к группе');
    if (this.clientExchange) return this.clientExchange;
    const peer = this.state.peer;
    this.clientExchange = this.exchangeWithHost(peer, snapshot);
    try { return await this.clientExchange; }
    finally { this.clientExchange = null; this.emitState(); }
  }

  async exchangeWithHost(peer, snapshot) {
    try {
      if (!this.client || this.client.socket.destroyed) {
        try { this.client = await this.reconnect(peer, peer); }
        catch (error) {
          const found = (await discover(this.listenHost === '127.0.0.1' ? this.listenHost : '', this.discoveryPort)).find(device => device.deviceId === peer.deviceId);
          if (!found || (found.host === peer.host && found.port === peer.port)) throw error;
          this.client = await this.reconnect(peer, found);
        }
      }
      this.client.socket.setTimeout(15000);
      this.client.send(encryptedFrame(this.client.key, { type: 'sync.push', snapshot }));
      const result = await this.client.secureReceive();
      if (result?.type !== 'sync.result' || !result.ok || !result.snapshot) throw new Error(result?.error || 'Ошибка синхронизации');
      this.client.socket.setTimeout(0);
      const roster = readRoster(result.groupDevices, peer.deviceId, this.state.deviceId);
      if (JSON.stringify(roster) !== JSON.stringify(peer.roster)) { peer.roster = roster; this.writeState(); }
      return { snapshot: result.snapshot };
    } catch (error) {
      this.client?.close();
      this.client = null;
      throw error;
    }
  }

  async leaveGroup(deviceId) {
    if (deviceId !== this.state.peer?.deviceId || this.leaving) return false;
    this.leaving = true;
    try {
      await this.clientExchange?.catch(() => {});
      if (this.client && !this.client.socket.destroyed) {
        this.client.socket.setTimeout(15000);
        this.client.send(encryptedFrame(this.client.key, { type: 'device.unpair', deviceId: this.state.deviceId }));
        const result = await this.client.secureReceive();
        if (result?.type !== 'device.unpaired' || result.deviceId !== deviceId) throw new Error('Устройство не подтвердило отключение');
      }
      const peer = this.state.peer;
      this.state.peer = null;
      try { this.writeState(); }
      catch (error) { this.state.peer = peer; throw error; }
      return true;
    } finally {
      this.client?.close();
      this.client = null;
      this.leaving = false;
      this.emitState();
    }
  }

  acceptSocket(socket) {
    if (this.state.peer || this.clientPairing) return socket.destroy();
    this.sockets.add(socket);
    socket.setTimeout(REQUEST_TTL_MS);
    socket.setNoDelay(true);
    socket.setEncoding('utf8');
    let buffer = '';
    socket.on('data', chunk => {
      buffer += chunk;
      if (Buffer.byteLength(buffer) > MAX_FRAME_BYTES) return socket.destroy();
      let newline;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline); buffer = buffer.slice(newline + 1);
        if (!line) continue;
        let message; try { message = JSON.parse(line); } catch (_) { return socket.destroy(); }
        this.handleMessage(socket, message);
      }
    });
    socket.on('timeout', () => socket.destroy());
    socket.on('error', () => {});
    socket.on('close', () => this.handleClose(socket));
  }

  send(socket, message) { if (!socket.destroyed) socket.write(`${JSON.stringify(message)}\n`); }

  handleMessage(socket, message) {
    if (!socket.syncSession) return this.handlePairRequest(socket, message);
    if (message?.type !== 'secure') return socket.destroy();
    if (socket.syncSession.seenIvs.has(message.iv)) return socket.destroy();
    socket.syncSession.seenIvs.add(message.iv);
    if (socket.syncSession.seenIvs.size > 1000) socket.syncSession.seenIvs.delete(socket.syncSession.seenIvs.values().next().value);
    let payload; try { payload = decryptFrame(socket.syncSession.key, message); } catch (_) { return socket.destroy(); }
    if (payload?.type === 'device.unpair') return this.handleRemoteUnpair(socket, payload);
    if (!isSyncMessage(payload)) return;
    const { deviceId, key } = socket.syncSession;
    this.onSyncMessage?.(deviceId, payload, response => this.send(socket, encryptedFrame(key, { ...response, groupDevices: this.roster() })));
  }

  handleRemoteUnpair(socket, message) {
    const session = socket.syncSession;
    if (!session || message.deviceId !== session.deviceId) return socket.destroy();
    try { if (!this.removeMember(session.deviceId)) return socket.destroy(); }
    catch (_) { return socket.destroy(); }
    this.send(socket, encryptedFrame(session.key, { type: 'device.unpaired', deviceId: this.state.deviceId }));
    if (this.connections.get(session.deviceId) === socket) this.connections.delete(session.deviceId);
    socket.syncSession = null;
    socket.end();
    this.emitState();
  }

  handlePairRequest(socket, message) {
    if (this.state.peer || this.clientPairing) return socket.destroy();
    if (message?.type === 'session.hello') return this.handleSessionHello(socket, message);
    if (message?.type === 'session.authenticate') return this.handleSessionAuthentication(socket, message);
    const offer = this.offer;
    if (message?.type !== 'pair.request' || message?.version !== PROTOCOL_VERSION || !offer || offer.expiresAt <= Date.now() || message.offerId !== offer.id) return this.rejectSocket(socket, 'Предложение подключения недействительно');
    offer.attempts += 1;
    if (offer.attempts > 8 || !safeEqual(message.code, offer.code)) return this.rejectSocket(socket, 'Неверный или истёкший код');
    const device = { id: String(message.device?.id || ''), name: String(message.device?.name || 'Android-устройство').slice(0, 80), platform: String(message.device?.platform || 'Android').slice(0, 40) };
    if (!device.id || device.id === this.state.deviceId || device.id.length > 128) return this.rejectSocket(socket, 'Некорректные данные устройства');
    const alreadyPaired = this.state.devices.some(item => item.id === device.id);
    const pendingNewDevices = new Set([...this.pending.values()].filter(item => !this.state.devices.some(saved => saved.id === item.device.id)).map(item => item.device.id));
    if (!alreadyPaired && !pendingNewDevices.has(device.id) && this.state.devices.length + pendingNewDevices.size >= MAX_PAIRED_DEVICES) return this.rejectSocket(socket, GROUP_FULL);
    let clientKey; try { clientKey = crypto.createPublicKey({ key: fromBase64url(message.publicKey), type: 'spki', format: 'der' }); } catch (_) { return this.rejectSocket(socket, 'Некорректный ключ устройства'); }
    let secret; try { secret = crypto.diffieHellman({ privateKey: offer.privateKey, publicKey: clientKey }); } catch (_) { return this.rejectSocket(socket, 'Не удалось согласовать ключ'); }
    const transcript = JSON.stringify({ version: PROTOCOL_VERSION, offerId: offer.id, server: this.state.deviceId, client: device.id, serverPublicKey: offer.publicKey, clientPublicKey: message.publicKey });
    const salt = sha256(`lets-todo/pair/${offer.id}/${offer.code}`);
    const key = Buffer.from(crypto.hkdfSync('sha256', secret, salt, Buffer.from('lets-todo/session/v1'), 32));
    const verificationCode = String(hmac(key, `verify:${transcript}`).readUInt32BE(0) % 1000000).padStart(6, '0');
    const requestId = crypto.randomUUID();
    const pending = { requestId, socket, device, key, clientPublicKey: message.publicKey, verificationCode, expiresAt: Date.now() + REQUEST_TTL_MS };
    this.pending.set(requestId, pending);
    this.send(socket, { type: 'pair.challenge', version: PROTOCOL_VERSION, serverPublicKey: offer.publicKey, proof: base64url(hmac(key, `server:${transcript}`)) });
    this.onPairingRequest?.({ requestId, device, verificationCode, expiresAt: pending.expiresAt });
    this.emitState();
  }

  handleSessionHello(socket, message) {
    const device = this.state.devices.find(item => item.id === String(message.deviceId));
    let clientNonce;
    try { clientNonce = fromBase64url(message.clientNonce); } catch (_) { return this.rejectSocket(socket, 'Некорректный запрос сессии'); }
    if (!device || clientNonce.length !== 32) return this.rejectSocket(socket, 'Устройство не сопряжено');
    const serverNonce = crypto.randomBytes(32);
    socket.syncHandshake = { device, clientNonce, serverNonce, expiresAt: Date.now() + 30000 };
    this.send(socket, { type: 'session.challenge', version: PROTOCOL_VERSION, serverNonce: base64url(serverNonce), serverPublicKey: this.state.serverPublicKey });
  }

  handleSessionAuthentication(socket, message) {
    const handshake = socket.syncHandshake;
    if (!handshake || !this.state.devices.includes(handshake.device) || handshake.expiresAt <= Date.now() || message.deviceId !== handshake.device.id || message.clientNonce !== base64url(handshake.clientNonce) || message.serverNonce !== base64url(handshake.serverNonce)) return this.rejectSocket(socket, 'Проверка сессии не пройдена');
    let clientKey; let privateKey;
    try {
      clientKey = crypto.createPublicKey({ key: fromBase64url(handshake.device.publicKey), type: 'spki', format: 'der' });
      privateKey = crypto.createPrivateKey({ key: fromBase64url(this.state.serverPrivateKey), type: 'pkcs8', format: 'der' });
    } catch (_) { return this.rejectSocket(socket, 'Ключ устройства повреждён'); }
    let secret;
    try { secret = crypto.diffieHellman({ privateKey, publicKey: clientKey }); }
    catch (_) { return this.rejectSocket(socket, 'Ключ устройства повреждён'); }
    const salt = sha256(Buffer.concat([handshake.clientNonce, handshake.serverNonce]));
    const key = Buffer.from(crypto.hkdfSync('sha256', secret, salt, Buffer.from('lets-todo/session/v1'), 32));
    const transcript = `session:${handshake.device.id}:${message.clientNonce}:${message.serverNonce}`;
    const expected = base64url(hmac(key, transcript));
    if (!safeEqual(message.proof, expected)) return this.rejectSocket(socket, 'Проверка подлинности устройства не пройдена');
    delete socket.syncHandshake;
    socket.syncSession = { deviceId: handshake.device.id, key, seenIvs: new Set() };
    socket.setTimeout(0);
    this.connections.get(handshake.device.id)?.destroy();
    this.connections.set(handshake.device.id, socket);
    handshake.device.lastSeen = Date.now();
    handshake.device.lastConnectedAt = handshake.device.lastSeen;
    try { this.writeState(); }
    catch (_) { return socket.destroy(); }
    this.send(socket, encryptedFrame(key, { type: 'session.accepted', version: PROTOCOL_VERSION, deviceId: this.state.deviceId }));
    this.emitState();
  }

  confirmPairing(requestId, accepted) {
    if (requestId === 'join') return this.finishPair(accepted);
    const pending = this.pending.get(requestId);
    if (!pending || pending.expiresAt <= Date.now() || pending.socket.destroyed) return false;
    this.pending.delete(requestId);
    if (!accepted) { this.rejectSocket(pending.socket, 'Подключение отклонено'); this.emitState(); return true; }
    const now = Date.now();
    const existing = this.state.devices.find(item => item.id === pending.device.id);
    if (!existing && this.state.devices.length >= MAX_PAIRED_DEVICES) {
      this.pending.delete(requestId);
      this.rejectSocket(pending.socket, GROUP_FULL);
      this.emitState();
      return false;
    }
    const record = { ...pending.device, publicKey: pending.clientPublicKey, pairedAt: existing?.pairedAt || now, lastSeen: now, lastConnectedAt: now, status: 'offline' };
    const previous = this.state.devices;
    this.state.devices = [...this.state.devices.filter(item => item.id !== record.id), record];
    try { this.writeState(); }
    catch (error) {
      this.state.devices = previous;
      this.rejectSocket(pending.socket, 'Не удалось сохранить список устройств');
      this.emitState();
      throw error;
    }
    pending.socket.syncSession = { deviceId: record.id, key: pending.key, seenIvs: new Set() };
    pending.socket.setTimeout(0);
    this.connections.get(record.id)?.destroy();
    this.connections.set(record.id, pending.socket);
    this.offer = null;
    this.send(pending.socket, encryptedFrame(pending.key, { type: 'pair.accepted', version: PROTOCOL_VERSION, deviceId: this.state.deviceId, groupDevices: this.roster() }));
    this.emitState();
    return true;
  }

  rejectSocket(socket, reason) { this.send(socket, { type: 'error', message: reason }); socket.end(); }

  handleClose(socket) {
    this.sockets.delete(socket);
    for (const [requestId, pending] of this.pending) if (pending.socket === socket) this.pending.delete(requestId);
    const deviceId = socket.syncSession?.deviceId;
    if (deviceId && this.connections.get(deviceId) === socket) {
      this.connections.delete(deviceId);
      const device = this.state.devices.find(item => item.id === deviceId); if (device) device.lastSeen = Date.now();
      if (this.available) {
        try { this.writeState(); } catch (_) {}
      }
    }
    this.emitState();
  }

  unpair(deviceId) {
    if (this.state.peer) return this.leaveGroup(deviceId);
    if (!this.removeMember(deviceId)) return false;
    this.connections.get(deviceId)?.destroy();
    this.emitState();
    return true;
  }

  removeMember(deviceId) {
    const previous = this.state.devices;
    this.state.devices = this.state.devices.filter(item => item.id !== deviceId);
    if (previous.length === this.state.devices.length) return false;
    try { this.writeState(); }
    catch (error) { this.state.devices = previous; throw error; }
    return true;
  }

  stop() {
    this.available = false;
    for (const socket of this.sockets) socket.destroy();
    this.client?.close();
    this.clientPairing?.connection?.close();
    this.clientPairing = null;
    this.discovery?.close();
    this.discovery = null;
    this.server?.close();
    this.server = null;
  }
}

module.exports = { SyncService };
