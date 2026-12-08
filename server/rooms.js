'use strict';

const crypto = require('crypto');
const tan = require('./games/tan');
const uno = require('./games/uno');

const BOT_NAMES = [
  'Bot Vegas',
  'Bot Joker',
  'Bot Ace',
  'Bot Queen',
  'Bot Turbo',
  'Bot Neon',
  'Bot Lucky',
];

const rooms = new Map();
const roomTimers = new Map(); // roomId -> { transition, bot, sendExpire }

function getTimers(roomId) {
  if (!roomTimers.has(roomId)) {
    roomTimers.set(roomId, { transition: null, bot: null, sendExpire: null });
  }
  return roomTimers.get(roomId);
}

function clearAllTimers(roomId) {
  const t = roomTimers.get(roomId);
  if (!t) return;
  if (t.transition) clearTimeout(t.transition);
  if (t.bot) clearTimeout(t.bot);
  if (t.sendExpire) clearTimeout(t.sendExpire);
  roomTimers.delete(roomId);
}

function makeRoomId() {
  const alpha = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 200; attempt++) {
    let id = '';
    for (let i = 0; i < 5; i++) {
      id += alpha[crypto.randomInt(0, alpha.length)];
    }
    if (!rooms.has(id)) return id;
  }
  throw new Error('Không tạo được mã phòng.');
}

function getRoom(roomId) {
  if (!roomId) return null;
  return rooms.get(String(roomId).trim().toUpperCase()) || null;
}

function createRoom(gameType, account, options = {}) {
  const roomId = makeRoomId();
  let room;
  if (gameType === 'uno') {
    room = uno.createUnoRoom(roomId, options);
    uno.addPlayer(room, account.id, account.displayName, false);
  } else {
    room = tan.createTanRoom(roomId, options);
    tan.addPlayer(room, account.id, account.displayName, false);
  }
  rooms.set(roomId, room);
  return room;
}

function joinRoom(roomId, account) {
  const room = getRoom(roomId);
  if (!room) throw new Error('Không tìm thấy bàn này.');

  const existing = room.players.find((p) => p.id === account.id);
  if (existing) {
    existing.name = account.displayName;
    existing.connected = true;
    return room;
  }

  // Clean offline non-bot players in lobby before adding
  if (room.state === 'lobby') {
    room.players = room.players.filter((p) => p.connected || p.isBot);
    if (!room.players.some((p) => p.id === room.hostId)) {
      const nextHuman = room.players.find((p) => !p.isBot);
      room.hostId = nextHuman ? nextHuman.id : null;
    }
  }

  if (room.gameType === 'uno') {
    uno.addPlayer(room, account.id, account.displayName, false);
  } else {
    tan.addPlayer(room, account.id, account.displayName, false);
  }
  return room;
}

function leaveRoom(roomId, playerId) {
  const room = getRoom(roomId);
  if (!room) return null;

  if (room.state === 'lobby') {
    room.players = room.players.filter((p) => p.id !== playerId);
    const humans = room.players.filter((p) => !p.isBot);
    if (humans.length === 0) {
      clearAllTimers(room.id);
      rooms.delete(room.id);
      return null;
    }
    if (room.hostId === playerId) {
      room.hostId = humans[0].id;
    }
  } else {
    const p = room.players.find((x) => x.id === playerId);
    if (p) p.connected = false;
    const connectedHumans = room.players.filter((x) => !x.isBot && x.connected);
    if (connectedHumans.length === 0 && room.state === 'ended') {
      clearAllTimers(room.id);
      rooms.delete(room.id);
      return null;
    }
  }
  return room;
}

function addBot(roomId, requesterId) {
  const room = getRoom(roomId);
  if (!room) throw new Error('Không tìm thấy bàn.');
  if (room.hostId !== requesterId) throw new Error('Chỉ chủ bàn mới được thêm Bot.');
  if (!['lobby', 'ended'].includes(room.state)) throw new Error('Chỉ thêm Bot ở phòng chờ.');

  const usedNames = new Set(room.players.map((p) => p.name));
  const botName =
    BOT_NAMES.find((n) => !usedNames.has(n)) || `Bot #${room.players.length + 1}`;
  const botId = `bot_${crypto.randomBytes(4).toString('hex')}`;

  if (room.gameType === 'uno') {
    uno.addPlayer(room, botId, botName, true);
  } else {
    tan.addPlayer(room, botId, botName, true);
  }
  return room;
}

function removeBot(roomId, requesterId, botId) {
  const room = getRoom(roomId);
  if (!room) throw new Error('Không tìm thấy bàn.');
  if (room.hostId !== requesterId) throw new Error('Chỉ chủ bàn mới được xóa Bot.');
  if (!['lobby', 'ended'].includes(room.state)) throw new Error('Chỉ xóa Bot ở phòng chờ.');

  room.players = room.players.filter((p) => !(p.id === botId && p.isBot));
  return room;
}

function startRoomGame(roomId, requesterId) {
  const room = getRoom(roomId);
  if (!room) throw new Error('Không tìm thấy bàn.');
  if (room.hostId !== requesterId) throw new Error('Chỉ chủ bàn được bắt đầu ván.');

  if (['lobby', 'ended'].includes(room.state)) {
    room.players = room.players.filter((p) => p.connected || p.isBot);
  }

  if (room.gameType === 'uno') {
    uno.startGame(room);
  } else {
    tan.startGame(room);
  }
  return room;
}

function serializeRoomFor(room, playerId) {
  if (!room) return null;
  if (room.gameType === 'uno') {
    return uno.serializeUnoRoom(room, playerId);
  }
  return tan.serializeTanRoom(room, playerId);
}

function listPublicRooms() {
  const list = [];
  for (const room of rooms.values()) {
    const humans = room.players.filter((p) => !p.isBot && p.connected);
    if (humans.length === 0 && Date.now() - room.createdAt > 5 * 60 * 1000) continue;

    const host = room.players.find((p) => p.id === room.hostId);
    const maxP = room.gameType === 'uno' ? room.maxPlayers : room.targetPlayers;
    list.push({
      id: room.id,
      gameType: room.gameType,
      state: room.state,
      hostName: host ? host.name : room.players[0]?.name || '—',
      playerCount: room.players.length,
      maxPlayers: maxP,
      modeLabel:
        room.gameType === 'uno'
          ? `Full +10${room.rules.mercyRule ? ' • 25 lá loại' : ''}${room.rules.sevenZeroRule ? ' • 7-0' : ''}`
          : maxP === 4
            ? room.noTeammate
              ? '4 người (Cá nhân)'
              : '4 người (Chéo cánh)'
            : `${maxP} người`,
      createdAt: room.createdAt,
    });
  }
  return list.sort((a, b) => b.createdAt - a.createdAt);
}

function scheduleRoomAutomation(room, onBroadcast) {
  if (!room) return;
  const timers = getTimers(room.id);

  // 1. Tấn transition timer (defense_success / pick_up)
  if (room.gameType === 'tan' && room.transition) {
    if (timers.transition) clearTimeout(timers.transition);
    const delay = Math.max(150, room.transition.endsAt - Date.now());
    timers.transition = setTimeout(() => {
      timers.transition = null;
      const current = getRoom(room.id);
      if (!current) return;
      if (tan.resolveTransition(current)) {
        onBroadcast(current);
        scheduleRoomAutomation(current, onBroadcast);
      }
    }, delay);
  }

  // 2. Tấn pendingSend expiration (30s)
  if (room.gameType === 'tan' && room.pendingSend) {
    if (timers.sendExpire) clearTimeout(timers.sendExpire);
    const delay = Math.max(200, room.pendingSend.at + 30000 - Date.now());
    timers.sendExpire = setTimeout(() => {
      timers.sendExpire = null;
      const current = getRoom(room.id);
      if (!current || !current.pendingSend) return;
      if (Date.now() - current.pendingSend.at >= 29500) {
        current.pendingSend = null;
        onBroadcast(current);
      }
    }, delay);
  } else if (timers.sendExpire) {
    clearTimeout(timers.sendExpire);
    timers.sendExpire = null;
  }

  // 3. Bot AI turn scheduler (relaxed pacing so humans can easily follow every play)
  if (timers.bot) {
    clearTimeout(timers.bot);
    timers.bot = null;
  }
  const hasBot = room.players.some((p) => p.isBot);
  if (hasBot && room.state === 'playing' && !room.transition) {
    let botDelay = room.gameType === 'uno' ? 1900 : 1700;
    if (
      room.gameType === 'uno' &&
      room.lastEvent &&
      ['stack', 'swap', 'rotate', 'discard_all', 'skip_all', 'roulette_done', 'eliminated', 'penalty_draw'].includes(
        room.lastEvent.type
      ) &&
      Date.now() - room.lastEvent.at < 2400
    ) {
      botDelay = 2600;
    }
    timers.bot = setTimeout(() => {
      timers.bot = null;
      const current = getRoom(room.id);
      if (!current || current.state !== 'playing') return;
      try {
        const acted =
          current.gameType === 'uno'
            ? uno.runUnoBotStep(current)
            : tan.runTanBotStep(current);
        if (acted) {
          onBroadcast(current);
          scheduleRoomAutomation(current, onBroadcast);
        }
      } catch (err) {
        // Ignore bot edge errors gracefully
        console.error('[Bot error]', err.message);
      }
    }, botDelay);
  }
}

// Periodic stale room cleanup every 10 minutes
setInterval(() => {
  const now = Date.now();
  for (const [id, room] of rooms.entries()) {
    const hasConnectedHuman = room.players.some((p) => !p.isBot && p.connected);
    if (!hasConnectedHuman && now - room.createdAt > 30 * 60 * 1000) {
      clearAllTimers(id);
      rooms.delete(id);
    }
  }
}, 10 * 60 * 1000).unref();

module.exports = {
  getRoom,
  createRoom,
  joinRoom,
  leaveRoom,
  addBot,
  removeBot,
  startRoomGame,
  serializeRoomFor,
  listPublicRooms,
  scheduleRoomAutomation,
  tan,
  uno,
};
