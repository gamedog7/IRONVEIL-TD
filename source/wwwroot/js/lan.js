// 局域网 1V1 对战：WebView2 宿主桥接（TCP 房间 / UDP 发现 / 防火墙自动放行）+ 对局协议。
// 角色分工：一方「主机」创建房间（监听 TCP + UDP 应答），另一方「客机」搜索或输入地址加入。
// 握手：双方互发 hello → 主机发 start → 两边同时开始同一局对战。
// 玩法：每方一颗核心（200 点），用 9 类防御车守住自家公路；花信用点派出「攻击车」，
//       攻击车会出现在对手的公路上冲向对手核心；攻击车撞到对手核心造成伤害并回传战报。

export const LAN = Object.freeze({
  coreHp: 200,
  startingCredits: 900,
  baseIncome: 12,        // 每秒基础补给（信用点）
  hpGrowthPerSec: 0.004, // 攻击车耐久随时间成长（每 60 秒 +24%）
  hitCredit: 4,          // 对敌方核心每点伤害返还的「战功补给」
  defaultPort: 47100,
  protoVer: 2,
});

// 攻击车：id 与 config.js 的 ENEMIES 对应，直接复用 3D 模型与数值
export const LAN_UNITS = [
  { id: 'scout', name: '沙狐突击车', role: '轻型 · 高速袭扰', cost: 60, icon: 'i-arrow', accent: '#7ee6ff', key: 'F1' },
  { id: 'apc', name: '铁壁装甲车', role: '装甲 · 稳步推进', cost: 150, icon: 'i-shield', accent: '#ffd15c', key: 'F2' },
  { id: 'tank', name: '重锤主战坦克', role: '重装 · 高额毁伤', cost: 300, icon: 'i-target', accent: '#ff9c3c', key: 'F3' },
  { id: 'drone', name: '蜂刺无人机', role: '空中 · 直扑基地', cost: 200, icon: 'i-bolt', accent: '#b08cff', key: 'F4' },
  { id: 'boss', name: '利维坦要塞', role: '终极 · 陆行要塞', cost: 900, icon: 'i-crown', accent: '#ff5c48', key: 'F5' },
];
export const LAN_UNIT_MAP = Object.fromEntries(LAN_UNITS.map((u) => [u.id, u]));

const NAME_KEY = 'ironveil.lanName';
const FW_OK = { already: 1, allowed: 1 };

function defaultName() {
  return `指挥官-${1000 + Math.floor(Math.random() * 9000)}`;
}

export class LANManager {
  constructor(app) {
    this.app = app;
    this.webview = (typeof window !== 'undefined' && window.chrome && window.chrome.webview) ? window.chrome.webview : null;
    this.available = !!this.webview;
    this.reset();
    if (this.webview) {
      this.webview.addEventListener('message', (ev) => {
        const d = ev && ev.data;
        if (d && d.type === 'lan') this._onHostEvent(d);
      });
    }
  }

  reset() {
    this.role = null;          // 'host' | 'guest' | null
    this.state = 'idle';       // idle | hosting | joining | connected
    this.connected = false;    // 与对手的 TCP 链路
    this.inMatch = false;
    this.peerName = '';
    this.roomName = '';
    this.joinTarget = null;
    this.rooms = [];
    this.hostInfo = null;
    this.firewall = null;      // {status, message}
    this.error = '';
    this.opponentCoreHp = LAN.coreHp;
    this.latency = 0;
    this.incomingCount = 0;
    this.hitsOnOpponent = 0;
    this.iWantRematch = false;
    this.peerWantsRematch = false;
    this.peerLeft = false;
    this.round = 0;
    this._pingTimer = null;
    this._ackTimer = null;
    // 攻击车确认 / 防御车镜像同步状态（每次重置房间都会清空）
    this.attacksSent = 0;      // 本局派出的攻击车数量
    this.attacksAcked = 0;     // 对手已确认生成的攻击车数量
    this.attackSeq = 0;        // 攻击车报文序号（确认 + 重发用）
    this.towerSeq = 0;         // 己方防御车网络编号
    this._pendingAcks = new Map(); // aid -> { unit, at, tries }
    this._seenAids = new Set();    // 已生成的对手攻击车 aid（去重）
  }

  // 新一局开始时重置对局内的同步状态（但保留连接/角色/昵称）
  resetMatchStats() {
    this.opponentCoreHp = LAN.coreHp;
    this.incomingCount = 0;
    this.hitsOnOpponent = 0;
    this.latency = 0;
    this.attacksSent = 0;
    this.attacksAcked = 0;
    this.attackSeq = 0;
    this.towerSeq = 0;
    this._pendingAcks.clear();
    this._seenAids.clear();
  }

  get displayName() {
    let n = '';
    try { n = localStorage.getItem(NAME_KEY) || ''; } catch (e) { /* ignore */ }
    if (!n) { n = defaultName(); this.setName(n); }
    return n;
  }

  setName(name) {
    const v = String(name || '').trim().slice(0, 12);
    if (!v) return;
    try { localStorage.setItem(NAME_KEY, v); } catch (e) { /* ignore */ }
  }

  _toHost(obj) {
    if (!this.webview) return;
    try { this.webview.postMessage(obj); } catch (e) { console.warn('[LAN] postMessage failed', e); }
  }

  // ------------------------------------------------------------ lobby actions
  hostRoom(port, roomName) {
    if (!this.available) { this.error = '当前环境不支持局域网服务（需桌面版 EXE）'; return; }
    this.reset();
    this.role = 'host';
    this.state = 'hosting';
    this.roomName = String(roomName || '').trim().slice(0, 18) || `${this.displayName} 的房间`;
    this.firewall = { status: 'checking', message: '正在检查防火墙…' };
    this.error = '';
    const p = Number(port) || LAN.defaultPort;
    this._toHost({ type: 'lanHost', port: p, name: this.roomName });
    this.app.ui.refreshLanLobby();
  }

  discover() {
    if (!this.available) { this.error = '当前环境不支持局域网服务（需桌面版 EXE）'; return; }
    this._toHost({ type: 'lanDiscover' });
  }

  joinRoom(ip, port) {
    if (!this.available) { this.error = '当前环境不支持局域网服务（需桌面版 EXE）'; return; }
    const host = String(ip || '').trim();
    if (!/^[0-9a-zA-Z.\-]{3,64}$/.test(host)) { this.error = '主机地址格式不正确（示例：192.168.1.23:47100）'; this.app.ui.refreshLanLobby(); return; }
    const oldHost = this.role === 'host';
    this.reset();
    this.role = 'guest';
    this.state = 'joining';
    this.joinTarget = { ip: host, port: Number(port) || LAN.defaultPort };
    this.error = '';
    this._toHost({ type: 'lanJoin', ip: host, port: this.joinTarget.port });
    this.app.ui.refreshLanLobby();
    if (oldHost) { /* host state was reset; C# side closes old listener on new command */ }
  }

  leaveRoom(silent = false) {
    if (this.connected && this.inMatch) this._send({ op: 'leave' });
    this._stopPing();
    this._toHost({ type: 'lanClose' });
    const name = this.peerName;
    this.reset();
    this.error = '';
    if (!silent) this.app.ui.refreshLanLobby();
    return name;
  }

  // 玩家在对局中/结算页返回主菜单：通知对手并断开
  onLocalExit() {
    if (!this.webview && !this.connected) return;
    const had = this.connected || this.state !== 'idle';
    if (had) this.leaveRoom(true);
  }

  // ------------------------------------------------------------ match protocol
  send(obj) { return this._send(obj); }

  _send(obj) {
    if (!this.connected || !this.webview) return false;
    this._toHost({ type: 'lanSend', data: obj });
    return true;
  }

  _sendHello() {
    this.connected = true;
    this._send({ op: 'hello', name: this.displayName, ver: LAN.protoVer });
  }

  _emitStart() {
    if (this.role !== 'host') return;
    this.round++;
    this.iWantRematch = false;
    this.peerWantsRematch = false;
    this._send({ op: 'start', round: this.round });
    this.app.startLanMatch(false);
  }

  startPing() {
    this._stopPing();
    this._pingTimer = setInterval(() => {
      if (this.connected) this._send({ op: 'ping', t: performance.now() });
    }, 2000);
    // 攻击车报文确认：1.1 秒内没收到对手的 attackAck 就自动重发（最多 6 次），确保对方一定能刷出攻击车
    this._ackTimer = setInterval(() => this._flushPendingAcks(), 600);
  }

  _stopPing() {
    if (this._pingTimer) { clearInterval(this._pingTimer); this._pingTimer = null; }
    if (this._ackTimer) { clearInterval(this._ackTimer); this._ackTimer = null; }
  }

  // 派出攻击车（带确认序号）。返回 aid（0 表示发送失败）
  sendAttack(unitId) {
    const aid = ++this.attackSeq;
    const ok = this._send({ op: 'attack', unit: unitId, n: 1, aid });
    if (!ok) { this.attackSeq = Math.max(0, this.attackSeq - 1); return 0; }
    this.attacksSent += 1;
    this._pendingAcks.set(aid, { unit: unitId, at: performance.now(), tries: 1 });
    return aid;
  }

  _flushPendingAcks() {
    if (!this.connected || this._pendingAcks.size === 0) return;
    const now = performance.now();
    for (const [aid, p] of this._pendingAcks) {
      if (p.tries >= 6 || now - p.at > 8000) { this._pendingAcks.delete(aid); continue; }
      if (now - p.at > 1100) {
        p.at = now; p.tries += 1;
        this._send({ op: 'attack', unit: p.unit, n: 1, aid });
      }
    }
  }

  _onHostEvent(d) {
    const ui = this.app.ui;
    switch (d.ev) {
      case 'hosting':
        this.hostInfo = {
          port: d.port, roomName: d.name || this.roomName,
          addresses: Array.isArray(d.addresses) ? d.addresses : [],
        };
        this.state = 'hosting';
        if (ui) ui.refreshLanLobby();
        break;
      case 'firewall':
        this.firewall = { status: d.status || 'error', message: d.message || '' };
        if (ui) ui.refreshLanLobby();
        break;
      case 'discovered': {
        let rooms = Array.isArray(d.rooms) ? d.rooms.slice() : [];
        const self = this.hostInfo;
        if (this.state === 'hosting' && self && self.addresses) {
          rooms = rooms.filter((r) => !self.addresses.some((a) => String(a).split(':')[0] === r.ip && Number(self.port) === Number(r.port)));
        }
        this.rooms = rooms;
        if (ui) ui.refreshLanLobby();
        break;
      }
      case 'joined':
        // 客机已连上主机
        this.state = 'connected';
        this.joinTarget = { ip: d.host || (this.joinTarget ? this.joinTarget.ip : ''), port: d.port || (this.joinTarget ? this.joinTarget.port : LAN.defaultPort) };
        this._sendHello();
        if (ui) ui.refreshLanLobby();
        break;
      case 'peerConnected':
        // 主机：有对手接入
        this.connected = true;
        this._sendHello();
        if (ui) ui.refreshLanLobby();
        break;
      case 'message':
        this._onPeerMessage(d.raw);
        break;
      case 'peerLeft':
        this._handlePeerLeft(false);
        break;
      case 'error':
        this.error = d.message || '局域网通信发生错误';
        this.connected = false;
        if (this.role === 'guest') { this.state = 'idle'; this.role = null; }
        else if (this.state === 'joining') { this.state = 'idle'; this.role = null; }
        if (this.state === 'hosting' && this.role === 'host' && !this.hostInfo) this.state = 'idle';
        if (ui) { ui.refreshLanLobby(); if (this.error) ui.toast(this.error, 'bad'); }
        break;
      case 'closed':
        break;
      default:
        break;
    }
  }

  _onPeerMessage(raw) {
    let m = raw;
    if (typeof raw === 'string') {
      try { m = JSON.parse(raw); } catch (e) { return; }
    }
    if (!m || typeof m !== 'object' || typeof m.op !== 'string') return;
    const app = this.app, ui = app.ui;
    switch (m.op) {
      case 'hello': {
        this.peerName = String(m.name || '对手').trim().slice(0, 14) || '对手';
        this.connected = true;
        if (this.state === 'joining' || this.state === 'connected') this.state = 'connected';
        if (ui) {
          ui.refreshLanLobby();
          ui.toast(`与 ${this.peerName} 建立连接（协议 v${Number(m.ver) || 2}）`, 'good');
        }
        if (this.role === 'host' && !this.inMatch) this._emitStart();
        break;
      }
      case 'start': {
        // 客机收到主机开局指令（或双方同意的再战）
        this.iWantRematch = false;
        this.peerWantsRematch = false;
        if (this.role === 'host') { this.round = Math.max(this.round, Number(m.round) || 0); break; } // 主机自己已开局
        app.startLanMatch(true);
        break;
      }
      case 'attack': {
        const unit = String(m.unit || '');
        const n = Math.max(1, Math.min(4, Number(m.n) || 1));
        const aid = Math.max(0, Math.round(Number(m.aid) || 0));
        if (aid && this._seenAids.has(aid)) { this._send({ op: 'attackAck', aid }); break; } // 重复报文：只补发确认
        const spawned = app.onLanIncomingAttack(unit, n);
        if (spawned && aid) {
          this._seenAids.add(aid);
          if (this._seenAids.size > 512) { const it = this._seenAids.values(); this._seenAids.delete(it.next().value); }
          this._send({ op: 'attackAck', aid }); // 告诉派出方：攻击车已经出现在我的公路上
        }
        break;
      }
      case 'attackAck': {
        const aid = Math.max(0, Math.round(Number(m.aid) || 0));
        if (aid && this._pendingAcks.delete(aid)) {
          this.attacksAcked += 1;
          app.onLanAttackAcked(aid);
        }
        break;
      }
      case 'tower': {
        // 对手部署 / 升级 / 出售防御车 → 在本方地图上同步镜像（红色敌方涂装，仅展示）
        app.onLanPeerTower(m);
        break;
      }
      case 'hit': {
        const dmg = Math.max(0, Math.round(Number(m.dmg) || 0));
        const hp = Math.max(0, Math.min(LAN.coreHp, Math.round(Number(m.hp) || 0)));
        this.opponentCoreHp = hp;
        this.hitsOnOpponent += 1;
        const g = app.game;
        if (g && g.mode === 'lan' && g.state === 'playing' && dmg > 0) {
          const bonus = Math.round(dmg * LAN.hitCredit);
          g.addCredits(bonus);
          g.stats.creditsEarned += bonus;
          if (ui) ui.toast(`攻击车命中 ${this.peerName || '对手'} 基地 −${dmg} · 敌方核心 ${hp}/${LAN.coreHp} · 战功补给 +${bonus}`, hp <= 0 ? 'good' : 'info');
          if (app.audio) app.audio.play('coreHit', 0.55);
        }
        break;
      }
      case 'dead':
        app.onLanOpponentDead(false);
        break;
      case 'rematch':
        this.peerWantsRematch = true;
        if (ui && app.state !== 'menu') ui.toast(`${this.peerName || '对手'} 请求再战一场`, 'info');
        if (ui) ui.syncHud();
        this._checkRematch();
        break;
      case 'leave':
        this._handlePeerLeft(true);
        break;
      case 'ping':
        this._send({ op: 'pong', t: m.t });
        break;
      case 'pong':
        if (typeof m.t === 'number') this.latency = Math.max(0, Math.round(performance.now() - m.t));
        break;
      default:
        break;
    }
  }

  _checkRematch() {
    if (this.iWantRematch && this.peerWantsRematch && this.role === 'host') this._emitStart();
  }

  // 结算页点「再战一场」
  requestRematch() {
    if (!this.connected) { this.app.ui.toast('对手已离开，无法再战', 'warn'); return false; }
    if (this.iWantRematch) { this.app.ui.toast('已发送再战请求，等待对手确认', 'info'); return true; }
    this.iWantRematch = true;
    this._send({ op: 'rematch' });
    this._checkRematch();
    if (this.role !== 'host' || !this.peerWantsRematch) {
      this.app.ui.toast(this.peerWantsRematch ? '已确认再战，正在开局…' : '已发送再战请求，等待对手在结算页点「再战一场」', 'info');
    }
    return true;
  }

  _handlePeerLeft(explicit) {
    const had = this.connected || this.peerLeft === false;
    this._stopPing();
    this.peerLeft = true;
    this.connected = false;
    this.iWantRematch = false;
    this.peerWantsRematch = false;
    if (this._pendingAcks) this._pendingAcks.clear();
    const app = this.app, ui = app.ui, g = app.game;
    if (this.inMatch) {
      if (g && g.state === 'playing') {
        if (ui) ui.toast('对手已离开战局 · 判定本局胜利', 'good');
        app.onLanOpponentDead(true);
      } else if (ui) {
        ui.toast('对手已离开房间，无法再战（返回主菜单后可重新创建房间）', 'warn');
        ui.syncHud();
      }
      if (ui) ui.refreshLanLobby();
      return;
    }
    if (ui && had) ui.toast(explicit ? '对手已断开连接' : '对手已断开连接', 'warn');
    if (this.role === 'host') {
      this.state = 'hosting';
      this.peerName = '';
      this.connected = false;
      if (ui) ui.refreshLanLobby();
    } else {
      this.state = 'idle';
      this.role = null;
      if (ui) ui.refreshLanLobby();
    }
  }

  // ------------------------------------------------------------ game callbacks
  // 己方攻击车撞上对手核心（由 Game.enemyReachedCore 调用）
  onLocalCoreDamaged(dmg, hp) {
    if (!this.inMatch) return;
    if (this.connected) {
      const d = Math.max(0, Math.round(dmg));
      const h = Math.max(0, Math.round(hp));
      if (d > 0) this._send({ op: 'hit', dmg: d, hp: h });
      if (h <= 0) this._send({ op: 'dead' });
    }
    if (dmg > 0 && this.app.ui) this.app.ui.toast(`己方核心遭到攻击 −${Math.round(dmg)}（剩余 ${Math.max(0, Math.round(hp))}/${LAN.coreHp}）`, 'bad');
  }
}