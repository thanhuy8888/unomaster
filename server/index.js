'use strict';

const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');

const auth = require('./auth');
const rooms = require('./rooms');

const PORT = Number(process.env.PORT) || 3000;
const COOKIE_NAME = 'vegas_token';

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    out[key] = val;
  }
  return out;
}

function setTokenCookie(res, token, req) {
  const maxAge = 60 * 60 * 24 * 30; // 30 days
  const isHttps =
    req?.secure ||
    req?.headers?.['x-forwarded-proto'] === 'https' ||
    process.env.NODE_ENV === 'production';
  const secureFlag = isHttps ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secureFlag}`
  );
}

function clearTokenCookie(res, req) {
  const isHttps =
    req?.secure ||
    req?.headers?.['x-forwarded-proto'] === 'https' ||
    process.env.NODE_ENV === 'production';
  const secureFlag = isHttps ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag}`
  );
}

function createServerApp() {
  const app = express();
  app.set('trust proxy', 1);
  const server = http.createServer(app);
  const io = new Server(server, {
    cors: { origin: false },
    pingInterval: 10000,
    pingTimeout: 20000,
  });

  app.get('/healthz', async (_req, res) => {
    await auth.initDb();
    res.json({
      ok: true,
      db: auth.getDbStatus(),
      dbError: auth.getDbError(),
      uptime: process.uptime(),
      rooms: rooms.listPublicRooms().length,
    });
  });

  app.use(express.json({ limit: '64kb' }));
  app.use(
    express.static(path.join(__dirname, '..', 'public'), {
      etag: true,
      maxAge: 0,
    })
  );

  /* ── REST Auth Endpoints ──────────────────────────────────────────── */

  app.get('/api/auth/me', async (req, res) => {
    try {
      const cookies = parseCookies(req.headers.cookie);
      const token = cookies[COOKIE_NAME] || req.headers['x-auth-token'] || '';
      const acc = await auth.getAccountByToken(token);
      res.json({
        ok: true,
        account: acc ? auth.publicAccount(acc) : null,
        token: acc ? token : null,
      });
    } catch (err) {
      res.status(500).json({ ok: false, message: 'Lỗi máy chủ khi kiểm tra đăng nhập.' });
    }
  });

  app.post('/api/auth/register', async (req, res) => {
    try {
      const { account, token } = await auth.register(req.body || {});
      setTokenCookie(res, token, req);
      res.json({ ok: true, account, token });
    } catch (err) {
      res.status(400).json({ ok: false, message: err.message });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const { account, token } = await auth.login(req.body || {});
      setTokenCookie(res, token, req);
      res.json({ ok: true, account, token });
    } catch (err) {
      res.status(400).json({ ok: false, message: err.message });
    }
  });

  app.post('/api/auth/guest', async (req, res) => {
    try {
      const { account, token } = await auth.loginGuest(req.body || {});
      setTokenCookie(res, token, req);
      res.json({ ok: true, account, token });
    } catch (err) {
      res.status(400).json({ ok: false, message: err.message });
    }
  });

  app.post('/api/auth/logout', async (req, res) => {
    try {
      const cookies = parseCookies(req.headers.cookie);
      const token = cookies[COOKIE_NAME] || req.headers['x-auth-token'] || '';
      await auth.destroySession(token);
      clearTokenCookie(res, req);
      res.json({ ok: true });
    } catch {
      clearTokenCookie(res, req);
      res.json({ ok: true });
    }
  });

  /* ── Socket.IO Real-time Multiplayer ──────────────────────────────── */

  // Track active sockets per accountId so multi-tab reconnects are smooth
  const accountSockets = new Map(); // accountId -> Set<socket>

  function broadcastRoomState(room) {
    if (!room) return;
    const roomChannel = `room:${room.id}`;
    const socketIds = io.sockets.adapter.rooms.get(roomChannel);
    if (!socketIds) return;

    for (const sid of socketIds) {
      const s = io.sockets.sockets.get(sid);
      if (!s || !s.data.account) continue;
      s.emit('room:state', rooms.serializeRoomFor(room, s.data.account.id));
    }
  }

  function broadcastPublicRooms() {
    io.emit('lobby:rooms', rooms.listPublicRooms());
  }

  function updateRoomAndBroadcast(room) {
    broadcastRoomState(room);
    broadcastPublicRooms();
    rooms.scheduleRoomAutomation(room, (updated) => {
      broadcastRoomState(updated);
      broadcastPublicRooms();
    });
  }

  io.use(async (socket, next) => {
    try {
      const cookies = parseCookies(socket.handshake.headers.cookie);
      const token = socket.handshake.auth?.token || cookies[COOKIE_NAME] || '';
      const acc = await auth.getAccountByToken(token);
      if (!acc) {
        return next(new Error('UNAUTHORIZED'));
      }
      socket.data.account = auth.publicAccount(acc);
      socket.data.roomId = null;
      next();
    } catch {
      next(new Error('UNAUTHORIZED'));
    }
  });

  io.on('connection', (socket) => {
    const acc = socket.data.account;
    if (!accountSockets.has(acc.id)) {
      accountSockets.set(acc.id, new Set());
    }
    accountSockets.get(acc.id).add(socket);

    socket.emit('lobby:rooms', rooms.listPublicRooms());

    function safe(handler) {
      return (payload, ack) => {
        try {
          const result = handler(payload || {});
          if (typeof ack === 'function') ack({ ok: true, ...(result || {}) });
        } catch (err) {
          const msg = err.message || 'Đã xảy ra lỗi.';
          socket.emit('app:error', { message: msg });
          if (typeof ack === 'function') ack({ ok: false, message: msg });
        }
      };
    }

    function requireCurrentRoom(expectedGameType = null) {
      const roomId = socket.data.roomId;
      if (!roomId) throw new Error('Bạn chưa ở trong bàn nào.');
      const room = rooms.getRoom(roomId);
      if (!room) throw new Error('Bàn không còn tồn tại.');
      if (expectedGameType && room.gameType !== expectedGameType) {
        throw new Error('Hành động không phù hợp với trò chơi hiện tại.');
      }
      return room;
    }

    function leaveCurrentSocketRoom() {
      const oldId = socket.data.roomId;
      if (!oldId) return;
      socket.leave(`room:${oldId}`);
      socket.data.roomId = null;
      const updated = rooms.leaveRoom(oldId, acc.id);
      if (updated) {
        broadcastRoomState(updated);
      }
      broadcastPublicRooms();
    }

    socket.on(
      'lobby:list',
      safe(() => {
        socket.emit('lobby:rooms', rooms.listPublicRooms());
      })
    );

    socket.on(
      'room:create',
      safe(({ gameType, options }) => {
        leaveCurrentSocketRoom();
        const type = gameType === 'uno' ? 'uno' : 'tan';
        const room = rooms.createRoom(type, acc, options || {});
        socket.data.roomId = room.id;
        socket.join(`room:${room.id}`);
        const serialized = rooms.serializeRoomFor(room, acc.id);
        socket.emit('room:joined', { roomId: room.id, playerId: acc.id, room: serialized });
        broadcastPublicRooms();
        return { roomId: room.id, room: serialized };
      })
    );

    socket.on(
      'room:join',
      safe(({ roomId }) => {
        const cleanId = String(roomId || '').trim().toUpperCase();
        if (!cleanId) throw new Error('Vui lòng nhập mã bàn.');
        if (socket.data.roomId && socket.data.roomId !== cleanId) {
          leaveCurrentSocketRoom();
        }
        const room = rooms.joinRoom(cleanId, acc);
        socket.data.roomId = room.id;
        socket.join(`room:${room.id}`);
        const serialized = rooms.serializeRoomFor(room, acc.id);
        socket.emit('room:joined', { roomId: room.id, playerId: acc.id, room: serialized });
        updateRoomAndBroadcast(room);
        return { roomId: room.id, room: serialized };
      })
    );

    socket.on(
      'room:leave',
      safe(() => {
        leaveCurrentSocketRoom();
        socket.emit('room:left');
      })
    );

    socket.on(
      'room:addBot',
      safe(() => {
        const room = requireCurrentRoom();
        rooms.addBot(room.id, acc.id);
        updateRoomAndBroadcast(room);
      })
    );

    socket.on(
      'room:removeBot',
      safe(({ botId }) => {
        const room = requireCurrentRoom();
        rooms.removeBot(room.id, acc.id, botId);
        updateRoomAndBroadcast(room);
      })
    );

    socket.on(
      'room:start',
      safe(() => {
        const room = requireCurrentRoom();
        rooms.startRoomGame(room.id, acc.id);
        updateRoomAndBroadcast(room);
      })
    );

    socket.on(
      'room:chat',
      safe(({ text, emoji }) => {
        const room = requireCurrentRoom();
        const msgText = String(text || '').trim().slice(0, 120);
        const msgEmoji = String(emoji || '').trim().slice(0, 8);
        if (!msgText && !msgEmoji) return;
        io.to(`room:${room.id}`).emit('room:chat', {
          id: auth.makeId('msg_'),
          playerId: acc.id,
          playerName: acc.displayName,
          text: msgText,
          emoji: msgEmoji,
          at: Date.now(),
        });
      })
    );

    /* ── Tấn Vegas Actions ──────────────────────────────────────────── */

    socket.on(
      'tan:attack',
      safe(({ cardId }) => {
        const room = requireCurrentRoom('tan');
        rooms.tan.playAttack(room, acc.id, cardId);
        updateRoomAndBroadcast(room);
      })
    );

    socket.on(
      'tan:defense',
      safe(({ cardId, targetPairId }) => {
        const room = requireCurrentRoom('tan');
        rooms.tan.playDefense(room, acc.id, cardId, targetPairId);
        updateRoomAndBroadcast(room);
      })
    );

    socket.on(
      'tan:pass',
      safe(() => {
        const room = requireCurrentRoom('tan');
        rooms.tan.passAttack(room, acc.id);
        updateRoomAndBroadcast(room);
      })
    );

    socket.on(
      'tan:pickUp',
      safe(() => {
        const room = requireCurrentRoom('tan');
        rooms.tan.defenderPickUp(room, acc.id);
        updateRoomAndBroadcast(room);
      })
    );

    socket.on(
      'tan:proposeSend',
      safe(({ cardId, toId }) => {
        const room = requireCurrentRoom('tan');
        rooms.tan.proposeSend(room, acc.id, cardId, toId);
        updateRoomAndBroadcast(room);
      })
    );

    socket.on(
      'tan:cancelSend',
      safe(() => {
        const room = requireCurrentRoom('tan');
        rooms.tan.cancelSend(room, acc.id);
        updateRoomAndBroadcast(room);
      })
    );

    socket.on(
      'tan:respondSend',
      safe(({ accept }) => {
        const room = requireCurrentRoom('tan');
        rooms.tan.respondSend(room, acc.id, Boolean(accept));
        updateRoomAndBroadcast(room);
      })
    );

    /* ── UNO Full Extension +10 Actions ─────────────────────────────── */

    socket.on(
      'uno:playCard',
      safe(({ cardId, chosenColor, targetPlayerId }) => {
        const room = requireCurrentRoom('uno');
        rooms.uno.playCard(room, acc.id, cardId, { chosenColor, targetPlayerId });
        updateRoomAndBroadcast(room);
      })
    );

    socket.on(
      'uno:draw',
      safe(() => {
        const room = requireCurrentRoom('uno');
        rooms.uno.drawAction(room, acc.id);
        updateRoomAndBroadcast(room);
      })
    );

    socket.on(
      'uno:pass',
      safe(() => {
        const room = requireCurrentRoom('uno');
        rooms.uno.passAfterDraw(room, acc.id);
        updateRoomAndBroadcast(room);
      })
    );

    socket.on(
      'uno:chooseColor',
      safe(({ color }) => {
        const room = requireCurrentRoom('uno');
        rooms.uno.chooseColor(room, acc.id, color);
        updateRoomAndBroadcast(room);
      })
    );

    socket.on(
      'uno:chooseSwap',
      safe(({ targetPlayerId }) => {
        const room = requireCurrentRoom('uno');
        rooms.uno.chooseSwapTarget(room, acc.id, targetPlayerId);
        updateRoomAndBroadcast(room);
      })
    );

    socket.on(
      'uno:callUno',
      safe(() => {
        const room = requireCurrentRoom('uno');
        rooms.uno.callUno(room, acc.id);
        updateRoomAndBroadcast(room);
      })
    );

    socket.on(
      'uno:catchUno',
      safe(({ targetId }) => {
        const room = requireCurrentRoom('uno');
        rooms.uno.catchUno(room, acc.id, targetId);
        updateRoomAndBroadcast(room);
      })
    );

    /* ── Disconnect Handling ────────────────────────────────────────── */

    socket.on('disconnect', () => {
      const set = accountSockets.get(acc.id);
      if (set) {
        set.delete(socket);
        if (set.size === 0) accountSockets.delete(acc.id);
      }

      const roomId = socket.data.roomId;
      if (!roomId) return;

      // Grace period (2.5s) in case user refreshed the page
      setTimeout(() => {
        const active = accountSockets.get(acc.id);
        if (active && [...active].some((s) => s.data.roomId === roomId)) return;
        const room = rooms.getRoom(roomId);
        if (!room) return;
        const p = room.players.find((x) => x.id === acc.id);
        if (p) {
          p.connected = false;
          broadcastRoomState(room);
          broadcastPublicRooms();
        }
      }, 2500);
    });
  });

  return { app, server, io };
}

if (require.main === module) {
  auth.initDb().then(() => {
    const { server } = createServerApp();
    server.listen(PORT, '0.0.0.0', () => {
      console.log(
        `\n🃏🔥 UnoMaster (UNO Full +10 & Tấn Las Vegas) [DB: ${auth.getDbStatus()}] đang chạy tại: http://localhost:${PORT}\n`
      );
    });
  });
}

module.exports = { createServerApp };
