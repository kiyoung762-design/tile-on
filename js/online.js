/* ============================================================
   타일ON (TILE ON) — 🌐 온라인 대결 네트워크 계층
   · 공개 MQTT-over-WSS 브로커(계정·서버비 0원)를 그대로 쓴다.
   · 외부 SDK 없이 MQTT 3.1.1 최소 클라이언트(CONNECT·SUBSCRIBE·PUBLISH QoS0·PING)를 직접 구현.
   · 토픽 규약
       tileon2/r/+            공개 대기실 목록(와일드카드 구독) — 방 안내문(retained)
       tileon2/r/<CODE>       방 토픽 (코드 4자리) — 방 안내문(retained) + 게임 메시지
       tileon2/h/<CODE>/<pid> 그 플레이어에게만 보내는 손패 메시지
   · 누구나 토픽을 알면 읽을 수 있는 공개 브로커다 → 계정·비밀번호·개인정보는 보내지 않는다.
   ============================================================ */
(function (root) {
  'use strict';

  // 443 포트부터 시도(방화벽에 가장 잘 뚫림). 모두 무료 공개 브로커·가입 없음.
  const BROKERS = [
    { url: 'wss://public.cloud.shiftr.io/', user: 'public', pass: 'public', name: 'shiftr' },
    { url: 'wss://broker.hivemq.com:8884/mqtt', name: 'hivemq' },
    { url: 'wss://broker.emqx.io:8084/mqtt', name: 'emqx' },
    { url: 'wss://test.mosquitto.org:8081/mqtt', name: 'mosquitto' }
  ];
  const NS = 'tileon2/';
  const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const KEEPALIVE = 30; // seconds
  const CONNECT_TIMEOUT = 5200;

  function utf8(s) { return new TextEncoder().encode(String(s)); }
  function dec(u8) { return new TextDecoder().decode(u8); }
  function varLen(n) {
    const out = [];
    do { let d = n % 128; n = Math.floor(n / 128); if (n > 0) d |= 128; out.push(d); } while (n > 0);
    return out;
  }
  function packet(type, flags, body) {
    const rl = varLen(body.length);
    const out = new Uint8Array(1 + rl.length + body.length);
    out[0] = (type << 4) | flags;
    out.set(rl, 1);
    out.set(body, 1 + rl.length);
    return out;
  }
  function strField(s) {
    const b = utf8(s);
    const out = new Uint8Array(2 + b.length);
    out[0] = b.length >> 8; out[1] = b.length & 255;
    out.set(b, 2);
    return out;
  }
  function join() {
    let total = 0;
    for (let i = 0; i < arguments.length; i++) total += arguments[i].length;
    const out = new Uint8Array(total);
    let off = 0;
    for (let i = 0; i < arguments.length; i++) { out.set(arguments[i], off); off += arguments[i].length; }
    return out;
  }

  const clientId = 'to2_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  const subs = new Set();       // active topic filters
  let ws = null, st = 'idle';   // idle | connecting | ready | closed | unsupported
  let brokerIdx = -1, brokerName = '';
  let reconnectTimer = null, reconnectDelay = 600;
  let wantOpen = false;
  let rx = new Uint8Array(0);
  let pktId = 1;
  let lastError = '';

  const Net = {
    BROKERS: BROKERS,
    clientId: clientId,
    onMsg: null,        // function (kind, code, pid, msg, topic)
    onStatus: null,     // function (status, info)
    onReconnect: null,  // function () — 연결이 다시 살아났을 때
    lastError: function () { return lastError; },
    brokerName: function () { return brokerName; }
  };

  function setStatus(s, info) {
    st = s;
    if (typeof Net.onStatus === 'function') { try { Net.onStatus(s, info || {}); } catch (e) { /* ignore */ } }
  }
  Net.status = function () { return st; };

  function newCode(len) {
    const n = len || 4;
    let out = '';
    for (let i = 0; i < n; i++) out += CODE_CHARS.charAt(Math.floor(Math.random() * CODE_CHARS.length));
    return out;
  }
  Net.newCode = newCode;
  Net.normCode = function (s) { return String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4); };

  /* ---------------- MQTT packets ---------------- */
  function sendConnect() {
    const br = BROKERS[brokerIdx];
    const flags = 0x02 | 0x80 | 0x40; // clean session + username + password
    const parts = [strField('MQTT'), new Uint8Array([4, flags, KEEPALIVE >> 8, KEEPALIVE & 255]), strField(clientId)];
    if (br.user) { parts.push(strField(br.user)); parts.push(strField(br.pass || '')); }
    ws.send(packet(1, 0, join.apply(null, parts)));
  }
  function sendSubscribe(filter) {
    const id = pktId = (pktId % 65535) + 1;
    const body = join(new Uint8Array([id >> 8, id & 255]), strField(filter), new Uint8Array([0]));
    ws.send(packet(8, 2, body));
  }
  function sendPublish(topic, payload, retain) {
    const body = join(strField(topic), utf8(payload));
    ws.send(packet(3, retain ? 1 : 0, body));
  }

  function handlePacket(type, flags, body) {
    if (type === 2) { // CONNACK
      const rc = body.length > 1 ? body[1] : 1;
      if (rc === 0) {
        reconnectDelay = 600;
        setStatus('ready', { broker: brokerName });
        // re-subscribe everything we had
        subs.forEach(function (f) { try { sendSubscribe(f); } catch (e) { /* ignore */ } });
        if (curFinish) { const f = curFinish; curFinish = null; f(true); }
        if (typeof Net.onReconnect === 'function') { try { Net.onReconnect(); } catch (e) { /* ignore */ } }
      } else {
        lastError = 'connack ' + rc;
        if (curFinish) { const f = curFinish; curFinish = null; f(false); }
        try { ws.close(); } catch (e) { /* ignore */ }
      }
      return;
    }
    if (type === 3) { // PUBLISH (QoS 0 only)
      const qos = (flags >> 1) & 3;
      const tlen = (body[0] << 8) | body[1];
      const topic = dec(body.slice(2, 2 + tlen));
      let pos = 2 + tlen;
      if (qos > 0) pos += 2;
      const payload = dec(body.slice(pos));
      dispatch(topic, payload);
      return;
    }
    // SUBACK(9) / PINGRESP(13) / others: nothing to do
  }
  function dispatch(topic, payload) {
    let msg = null;
    try { msg = JSON.parse(payload); } catch (e) { return; }
    if (!msg || typeof msg !== 'object') return;
    if (typeof Net.onMsg !== 'function') return;
    try {
      if (topic.indexOf(NS + 'h/') === 0) {
        const rest = topic.slice((NS + 'h/').length).split('/');
        Net.onMsg('hand', rest[0], +rest[1], msg, topic);
      } else if (topic.indexOf(NS + 'r/') === 0) {
        const code = topic.slice((NS + 'r/').length);
        // a room message arrives on tileon2/r/<CODE>; it counts as “lobby” while the wildcard is our only match
        const lobbyOnly = subs.has(NS + 'r/+') && !subs.has(NS + 'r/' + code);
        if (lobbyOnly) Net.onMsg('lobby', code, 0, msg, topic);
        else Net.onMsg('room', code, 0, msg, topic);
      }
    } catch (e) { /* ignore handler errors */ }
  }

  function onWsMessage(ev) {
    const chunk = new Uint8Array(ev.data);
    const merged = new Uint8Array(rx.length + chunk.length);
    merged.set(rx, 0); merged.set(chunk, rx.length);
    rx = merged;
    // parse as many whole packets as available
    let i = 0;
    while (rx.length - i >= 2) {
      let mult = 1, len = 0, p = i + 1, byte, done = false;
      while (p < rx.length) {
        byte = rx[p++];
        len += (byte & 127) * mult;
        if (!(byte & 128)) { done = true; break; }
        mult *= 128;
        if (mult > 128 * 128 * 128 * 8) { done = false; break; }
      }
      if (!done) break;
      if (rx.length < p + len) break;
      const type = rx[i] >> 4, flags = rx[i] & 15;
      handlePacket(type, flags, rx.slice(p, p + len));
      i = p + len;
    }
    rx = rx.slice(i);
  }

  /* ---------------- connection ---------------- */
  let connPromise = null;
  let curFinish = null;

  function openBroker(idx) {
    return new Promise(function (resolve) {
      const br = BROKERS[idx];
      let settled = false, okFlag = false;
      let timer = null;
      function finish(ok) {
        if (settled) return; settled = true; okFlag = !!ok;
        clearTimeout(timer);
        if (curFinish === finish) curFinish = null;
        resolve(ok);
      }
      curFinish = finish;
      brokerIdx = idx; brokerName = br.name || br.url;
      rx = new Uint8Array(0);
      try { ws = new WebSocket(br.url, 'mqtt'); } catch (e) { lastError = 'ctor ' + e.message; return finish(false); }
      ws.binaryType = 'arraybuffer';
      timer = setTimeout(function () { lastError = 'timeout ' + brokerName; finish(false); try { ws.close(); } catch (e) { /* ignore */ } }, CONNECT_TIMEOUT);
      ws.onopen = function () { try { sendConnect(); } catch (e) { finish(false); } };
      ws.onmessage = onWsMessage;
      ws.onerror = function () { lastError = 'socket error ' + brokerName; };
      ws.onclose = function () {
        if (!settled || !okFlag) { finish(false); return; }
        // an established connection dropped → reconnect (same broker first, then fallbacks)
        if (!wantOpen) { if (st !== 'idle') setStatus('closed', { broker: brokerName }); return; }
        ws = null;
        setStatus('connecting', { broker: brokerName, reconnect: true });
        scheduleReconnect();
      };
    });
  }

  function scheduleReconnect() {
    if (!wantOpen || reconnectTimer) return;
    reconnectTimer = setTimeout(function () {
      reconnectTimer = null;
      if (!wantOpen || st === 'ready') return;
      attemptConnect(brokerIdx < 0 ? 0 : brokerIdx, BROKERS.length).then(function (ok) {
        if (ok) { reconnectDelay = 600; return; }
        if (!wantOpen) return;
        reconnectDelay = Math.min(6000, Math.round(reconnectDelay * 1.5));
        scheduleReconnect();
      });
    }, reconnectDelay);
  }

  // try up to `count` brokers starting at `startIdx`
  function attemptConnect(startIdx, count) {
    let tried = 0;
    function next() {
      if (!wantOpen) return Promise.resolve(false);
      if (tried >= count) { setStatus('closed', { broker: brokerName, error: lastError }); return Promise.resolve(false); }
      const idx = (startIdx + tried) % BROKERS.length; tried++;
      setStatus('connecting', { broker: BROKERS[idx].name });
      return openBroker(idx).then(function (ok) {
        if (ok) return true;
        closeSocketQuietly();
        return next();
      });
    }
    return next();
  }

  function closeSocketQuietly() {
    if (!ws) return;
    const w = ws; ws = null;
    w.onclose = w.onerror = w.onmessage = w.onopen = null;
    try { w.close(); } catch (e) { /* ignore */ }
  }

  Net.ensure = function () {
    if (typeof WebSocket === 'undefined') { setStatus('unsupported'); return Promise.resolve(false); }
    if (st === 'ready' && ws && ws.readyState === 1) return Promise.resolve(true);
    if (connPromise) return connPromise;
    wantOpen = true;
    reconnectDelay = 600;
    connPromise = attemptConnect(0, BROKERS.length).then(function (ok) {
      connPromise = null;
      if (!ok && wantOpen) scheduleReconnect();
      return ok;
    });
    return connPromise;
  };

  Net.close = function () {
    wantOpen = false;
    if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
    subs.clear();
    if (ws && ws.readyState === 1) { try { ws.send(new Uint8Array([0xE0, 0x00])); } catch (e) { /* ignore */ } } // DISCONNECT
    closeSocketQuietly();
    setStatus('idle');
  };

  /* keep-alive ping */
  setInterval(function () {
    if (st === 'ready' && ws && ws.readyState === 1) { try { ws.send(new Uint8Array([0xC0, 0x00])); } catch (e) { /* ignore */ } }
  }, 22000);

  /* ---------------- pub / sub helpers ---------------- */
  Net.sub = function (filter) {
    if (subs.has(filter)) return;
    subs.add(filter);
    if (st === 'ready' && ws && ws.readyState === 1) { try { sendSubscribe(filter); } catch (e) { /* ignore */ } }
  };
  Net.unsub = function (filter) {
    if (!subs.has(filter)) return;
    subs.delete(filter);
    if (st === 'ready' && ws && ws.readyState === 1 && ws.bufferedAmount < 100000) {
      const id = pktId = (pktId % 65535) + 1;
      try { ws.send(packet(10, 2, join(new Uint8Array([id >> 8, id & 255]), strField(filter)))); } catch (e) { /* ignore */ }
    }
  };
  Net.pub = function (topic, obj, retain) {
    if (st !== 'ready' || !ws || ws.readyState !== 1) return false;
    try { sendPublish(topic, JSON.stringify(obj), !!retain); return true; } catch (e) { return false; }
  };

  Net.topicRoom = function (code) { return NS + 'r/' + code; };
  Net.topicHand = function (code, pid) { return NS + 'h/' + code + '/' + pid; };

  Net.subLobby = function () { Net.sub(NS + 'r/+'); };
  Net.unsubLobby = function () { Net.unsub(NS + 'r/+'); };
  Net.subRoom = function (code) { Net.sub(NS + 'r/' + code); };
  Net.unsubRoom = function (code) { Net.unsub(NS + 'r/' + code); };
  Net.subHand = function (code, pid) { Net.sub(NS + 'h/' + code + '/' + pid); };
  Net.unsubHand = function (code, pid) { Net.unsub(NS + 'h/' + code + '/' + pid); };
  Net.pubRoom = function (code, obj, retain) { return Net.pub(NS + 'r/' + code, obj, retain); };
  Net.pubHand = function (code, pid, obj, retain) { return Net.pub(NS + 'h/' + code + '/' + pid, obj, retain); };
  Net.clearRoomRetained = function (code) {
    // empty retained payload deletes the broker's stored announcement
    if (st !== 'ready' || !ws || ws.readyState !== 1) return;
    try { sendPublish(NS + 'r/' + code, '', true); } catch (e) { /* ignore */ }
  };

  root.TileOnNet = Net;
})(typeof window !== 'undefined' ? window : globalThis);
