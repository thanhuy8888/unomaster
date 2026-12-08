'use strict';

const crypto = require('crypto');

const COLORS = ['red', 'yellow', 'green', 'blue'];
const COLOR_NAMES = {
  red: 'Đỏ',
  yellow: 'Vàng',
  green: 'Xanh lá',
  blue: 'Xanh dương',
  wild: 'Đen (Đổi màu)',
};

const MERCY_LIMIT = 25;
const INITIAL_HAND_SIZE = 7;

function makeId(prefix = '') {
  return prefix + crypto.randomBytes(4).toString('hex');
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function pushLog(room, text) {
  room.log.push({ id: makeId('ulog_'), text, at: Date.now() });
  if (room.log.length > 80) {
    room.log = room.log.slice(-80);
  }
}

function makeCard(color, value, drawValue = 0) {
  return {
    id: makeId('u_'),
    color,
    value: String(value),
    drawValue,
  };
}

function cardLabel(card) {
  if (!card) return '';
  const colorName = COLOR_NAMES[card.color] || card.color;
  switch (card.value) {
    case 'skip': return `Cấm lượt (${colorName})`;
    case 'reverse': return `Đổi chiều (${colorName})`;
    case 'draw2': return `+2 (${colorName})`;
    case 'draw4_color': return `+4 (${colorName})`;
    case 'skip_all': return `Cấm tất cả (${colorName})`;
    case 'discard_all': return `Bỏ hết màu (${colorName})`;
    case 'wild': return 'Wild Đổi màu';
    case 'wild_draw4': return 'Wild +4';
    case 'wild_draw6': return 'Wild +6';
    case 'wild_draw10': return 'Wild +10 🔥';
    case 'wild_reverse_draw4': return 'Wild Đổi chiều +4';
    case 'wild_color_roulette': return 'Wild Rút tới màu 🎡';
    default: return `${card.value} (${colorName})`;
  }
}

/**
 * Full Extension +10 (No Mercy) UNO Deck — 152 cards
 */
function createUnoDeck() {
  const deck = [];

  for (const color of COLORS) {
    // Numbers 0..9 (2 of each)
    for (let n = 0; n <= 9; n++) {
      deck.push(makeCard(color, String(n), 0));
      deck.push(makeCard(color, String(n), 0));
    }
    // Colored Action & Extension cards (2 of each)
    for (let copy = 0; copy < 2; copy++) {
      deck.push(makeCard(color, 'skip', 0));
      deck.push(makeCard(color, 'reverse', 0));
      deck.push(makeCard(color, 'draw2', 2));
      deck.push(makeCard(color, 'draw4_color', 4));
      deck.push(makeCard(color, 'skip_all', 0));
      deck.push(makeCard(color, 'discard_all', 0));
    }
  }

  // Wild & No Mercy +4 / +6 / +10 Extension cards (4 of each)
  for (let i = 0; i < 4; i++) {
    deck.push(makeCard('wild', 'wild', 0));
    deck.push(makeCard('wild', 'wild_draw4', 4));
    deck.push(makeCard('wild', 'wild_draw6', 6));
    deck.push(makeCard('wild', 'wild_draw10', 10));
    deck.push(makeCard('wild', 'wild_reverse_draw4', 4));
    deck.push(makeCard('wild', 'wild_color_roulette', 0));
  }

  return deck;
}

const COLOR_SORT = { red: 0, yellow: 1, green: 2, blue: 3, wild: 4 };
const VALUE_SORT = {
  '0': 0, '1': 1, '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7, '8': 8, '9': 9,
  skip: 10, reverse: 11, skip_all: 12, discard_all: 13, draw2: 14, draw4_color: 15,
  wild: 20, wild_color_roulette: 21, wild_reverse_draw4: 22, wild_draw4: 23, wild_draw6: 24, wild_draw10: 25,
};

function sortUnoHand(hand) {
  hand.sort((a, b) => {
    const ca = COLOR_SORT[a.color] ?? 9;
    const cb = COLOR_SORT[b.color] ?? 9;
    if (ca !== cb) return ca - cb;
    return (VALUE_SORT[a.value] ?? 99) - (VALUE_SORT[b.value] ?? 99);
  });
}

function createUnoRoom(id, options = {}) {
  const allowedMax = [2, 3, 4, 6, 8];
  const maxPlayers = allowedMax.includes(Number(options.maxPlayers))
    ? Number(options.maxPlayers)
    : 4;

  const rules = {
    stacking: options.stacking !== undefined ? Boolean(options.stacking) : true,
    mercyRule: options.mercyRule !== undefined ? Boolean(options.mercyRule) : true,
    sevenZeroRule: options.sevenZeroRule !== undefined ? Boolean(options.sevenZeroRule) : true,
    drawToPlay: options.drawToPlay !== undefined ? Boolean(options.drawToPlay) : false,
  };

  return {
    id,
    gameType: 'uno',
    maxPlayers,
    rules,
    hostId: null,
    state: 'lobby',
    players: [],
    drawPile: [],
    discardPile: [],
    activeColor: 'red',
    direction: 1, // 1 = clockwise, -1 = counter-clockwise
    currentTurnIndex: 0,
    pendingDraw: 0,
    pendingDrawMin: 0,
    drawnCardId: null, // If current player drew 1 card and can still play it or pass
    pendingAction: null, // { type: 'choose_color' | 'swap_hand' | 'color_roulette', playerId, ... }
    lastEvent: null, // Visual FX banner for clients: { id, type, text, color, amount, cards }
    winnerId: null,
    winReason: null,
    turnCount: 0,
    log: [],
    createdAt: Date.now(),
  };
}

function findPlayerIndex(room, playerId) {
  return room.players.findIndex((p) => p.id === playerId);
}

function activePlayers(room) {
  return room.players.filter((p) => !p.eliminated);
}

function currentPlayer(room) {
  return room.players[room.currentTurnIndex] || null;
}

function topDiscard(room) {
  return room.discardPile.length ? room.discardPile[room.discardPile.length - 1] : null;
}

function nextActiveIndex(room, fromIndex, steps = 1) {
  const n = room.players.length;
  if (n === 0) return -1;
  const activeCount = activePlayers(room).length;
  if (activeCount === 0) return -1;

  let idx = fromIndex;
  let moved = 0;
  let guard = 0;
  while (moved < steps && guard < n * 10) {
    idx = (idx + room.direction + n) % n;
    if (!room.players[idx].eliminated) {
      moved++;
    }
    guard++;
  }
  return idx;
}

function addPlayer(room, id, name, isBot = false) {
  if (!['lobby', 'ended'].includes(room.state)) {
    throw new Error('Ván UNO đang chạy, chỉ người chơi cũ mới có thể vào lại.');
  }
  if (room.players.length >= room.maxPlayers) {
    throw new Error(`Phòng đã đầy (${room.maxPlayers} người).`);
  }
  if (room.players.some((p) => p.id === id)) {
    throw new Error('Người chơi đã ở trong phòng.');
  }

  const clean = String(name || `Người ${room.players.length + 1}`).trim().slice(0, 18);
  room.players.push({
    id,
    name: clean,
    isBot: Boolean(isBot),
    hand: [],
    connected: true,
    eliminated: false,
    saidUno: false,
    joinedAt: Date.now(),
  });
  if (!room.hostId && !isBot) {
    room.hostId = id;
  }
  pushLog(room, `${clean} vào bàn UNO.`);
}

function refillDrawPile(room) {
  if (room.drawPile.length > 0) return;
  if (room.discardPile.length <= 1) return;
  const top = room.discardPile.pop();
  const recycled = shuffle(room.discardPile);
  room.discardPile = [top];
  room.drawPile.push(...recycled);
  pushLog(room, '🔄 Đã xào lại xấp bài bỏ vào nọc.');
}

function drawCardsFromPile(room, count) {
  const drawn = [];
  for (let i = 0; i < count; i++) {
    if (room.drawPile.length === 0) {
      refillDrawPile(room);
    }
    if (room.drawPile.length === 0) break;
    drawn.push(room.drawPile.shift());
  }
  return drawn;
}

function setLastEvent(room, type, text, extra = {}) {
  room.lastEvent = {
    id: makeId('ev_'),
    type,
    text,
    at: Date.now(),
    ...extra,
  };
}

function startGame(room) {
  if (!['lobby', 'ended'].includes(room.state)) {
    throw new Error('Ván UNO đã bắt đầu.');
  }
  if (room.players.length < 2) {
    throw new Error('Cần ít nhất 2 người chơi để bắt đầu UNO.');
  }

  const deck = shuffle(createUnoDeck());
  room.drawPile = deck;
  room.discardPile = [];
  room.direction = 1;
  room.pendingDraw = 0;
  room.pendingDrawMin = 0;
  room.drawnCardId = null;
  room.pendingAction = null;
  room.winnerId = null;
  room.winReason = null;
  room.turnCount = 1;
  room.log = [];
  room.state = 'playing';

  for (const p of room.players) {
    p.hand = [];
    p.eliminated = false;
    p.saidUno = false;
  }

  for (let i = 0; i < INITIAL_HAND_SIZE; i++) {
    for (const p of room.players) {
      p.hand.push(room.drawPile.shift());
    }
  }
  for (const p of room.players) {
    sortUnoHand(p.hand);
  }

  // Flip starting number card (0-9) so game starts cleanly
  let firstCard = null;
  const deferred = [];
  while (room.drawPile.length > 0) {
    const c = room.drawPile.shift();
    if (c.color !== 'wild' && /^[0-9]$/.test(c.value)) {
      firstCard = c;
      break;
    }
    deferred.push(c);
  }
  if (deferred.length) {
    room.drawPile.push(...deferred);
    shuffle(room.drawPile);
  }
  if (!firstCard) {
    firstCard = room.drawPile.shift();
  }

  room.discardPile.push(firstCard);
  room.activeColor = firstCard.color === 'wild' ? COLORS[crypto.randomInt(0, 4)] : firstCard.color;
  room.currentTurnIndex = crypto.randomInt(0, room.players.length);

  pushLog(room, `🔥 Ván UNO Full +10 bắt đầu! Lá mở đầu: ${cardLabel(firstCard)}.`);
  pushLog(room, `Lượt đầu thuộc về ${currentPlayer(room).name}.`);
  setLastEvent(room, 'start', `Bắt đầu ván UNO! Lượt của ${currentPlayer(room).name}`, { color: room.activeColor });
}

function checkMercyElimination(room, player) {
  if (!room.rules.mercyRule || player.eliminated) return false;
  if (player.hand.length >= MERCY_LIMIT) {
    player.eliminated = true;
    const count = player.hand.length;
    // Return eliminated player's hand to draw pile
    room.drawPile.push(...player.hand);
    player.hand = [];
    shuffle(room.drawPile);

    pushLog(room, `💀 ${player.name} cầm tới ${count} lá (≥ ${MERCY_LIMIT}) — BỊ LOẠI (No Mercy)!`);
    setLastEvent(room, 'eliminated', `💀 ${player.name} BỊ LOẠI (${count} lá)!`, { playerId: player.id });

    const alive = activePlayers(room);
    if (alive.length === 1) {
      room.state = 'ended';
      room.winnerId = alive[0].id;
      room.winReason = 'last_standing';
      room.pendingAction = null;
      room.pendingDraw = 0;
      room.pendingDrawMin = 0;
      pushLog(room, `🏆 ${alive[0].name} là người sống sót cuối cùng và CHIẾN THẮNG!`);
      setLastEvent(room, 'win', `🏆 ${alive[0].name} thắng (sống sót cuối cùng)!`, { winnerId: alive[0].id });
    }
    return true;
  }
  return false;
}

function checkHandWin(room, player) {
  if (player.hand.length === 0 && !player.eliminated) {
    room.state = 'ended';
    room.winnerId = player.id;
    room.winReason = 'empty_hand';
    room.pendingAction = null;
    room.pendingDraw = 0;
    room.pendingDrawMin = 0;
    room.drawnCardId = null;
    pushLog(room, `🏆 ${player.name} đánh hết bài và CHIẾN THẮNG!`);
    setLastEvent(room, 'win', `🏆 ${player.name} CHIẾN THẮNG!`, { winnerId: player.id });
    return true;
  }
  return false;
}

function canPlayCard(room, player, card) {
  if (room.state !== 'playing' || !player || player.eliminated || !card) return false;
  if (room.pendingAction) return false;
  const cur = currentPlayer(room);
  if (!cur || cur.id !== player.id) return false;

  // If player already drew 1 card this turn, only that card can be played
  if (room.drawnCardId && card.id !== room.drawnCardId) {
    return false;
  }

  // Stacking attack active!
  if (room.pendingDraw > 0) {
    if (!room.rules.stacking) return false;
    return card.drawValue > 0 && card.drawValue >= room.pendingDrawMin;
  }

  // Normal turn
  if (card.color === 'wild') return true;
  if (card.color === room.activeColor) return true;
  const top = topDiscard(room);
  if (top && card.value === top.value) return true;
  return false;
}

function advanceTurn(room, steps = 1) {
  room.drawnCardId = null;
  room.turnCount++;
  room.currentTurnIndex = nextActiveIndex(room, room.currentTurnIndex, steps);
}

function playCard(room, playerId, cardId, options = {}) {
  const idx = findPlayerIndex(room, playerId);
  if (idx < 0) throw new Error('Người chơi không tồn tại.');
  const player = room.players[idx];
  const cardIdx = player.hand.findIndex((c) => c.id === cardId);
  if (cardIdx < 0) throw new Error('Không tìm thấy lá bài trên tay.');
  const card = player.hand[cardIdx];

  if (!canPlayCard(room, player, card)) {
    throw new Error(
      room.pendingDraw > 0
        ? `Đang có cộng dồn +${room.pendingDraw}! Bạn phải đánh lá +${room.pendingDrawMin} trở lên hoặc rút bài.`
        : 'Lá bài này không hợp lệ ở lượt hiện tại.'
    );
  }

  const chosenColor = COLORS.includes(options.chosenColor) ? options.chosenColor : null;
  const targetPlayerId = options.targetPlayerId || null;

  // Remove card from hand
  player.hand.splice(cardIdx, 1);
  room.drawnCardId = null;

  // Reset UNO call if hand != 1; if hand == 1 and they pre-called UNO, keep it!
  if (player.hand.length !== 1) {
    player.saidUno = false;
  }

  // Handle Discard All before placing played card on top
  let extraDiscarded = 0;
  if (card.value === 'discard_all') {
    const sameColor = player.hand.filter((c) => c.color === card.color);
    player.hand = player.hand.filter((c) => c.color !== card.color);
    extraDiscarded = sameColor.length;
    if (sameColor.length) {
      room.discardPile.push(...sameColor);
    }
    if (player.hand.length !== 1) {
      player.saidUno = false;
    }
  }

  // Place played card on top of discard pile
  room.discardPile.push(card);

  // Set color for colored cards immediately
  if (card.color !== 'wild') {
    room.activeColor = card.color;
  }

  if (extraDiscarded > 0) {
    pushLog(room, `${player.name} đánh ${cardLabel(card)} và bỏ thêm ${extraDiscarded} lá cùng màu!`);
    setLastEvent(room, 'discard_all', `💥 ${player.name} Bỏ hết ${extraDiscarded + 1} lá màu ${COLOR_NAMES[card.color]}!`, { color: card.color });
  } else {
    pushLog(room, `${player.name} đánh ${cardLabel(card)}.`);
  }

  // Check immediate win (empty hand)
  if (checkHandWin(room, player)) {
    return;
  }

  const aliveCount = activePlayers(room).length;

  // Resolve card effects
  switch (card.value) {
    case 'skip': {
      const skippedIdx = nextActiveIndex(room, room.currentTurnIndex, 1);
      const skipped = room.players[skippedIdx];
      pushLog(room, `⊘ ${skipped.name} bị cấm lượt!`);
      setLastEvent(room, 'skip', `⊘ ${skipped.name} bị cấm lượt!`, { color: room.activeColor });
      advanceTurn(room, 2);
      return;
    }

    case 'skip_all': {
      pushLog(room, `⊘⊘ ${player.name} cấm cả bàn và đi tiếp!`);
      setLastEvent(room, 'skip_all', `⚡ ${player.name} CẤM CẢ BÀN — đi tiếp!`, { color: room.activeColor });
      room.drawnCardId = null;
      room.turnCount++;
      // currentTurnIndex stays on same player!
      return;
    }

    case 'reverse': {
      if (aliveCount === 2) {
        pushLog(room, `⇄ Đổi chiều (2 người) — ${player.name} đi tiếp!`);
        setLastEvent(room, 'reverse', `⇄ ${player.name} đổi chiều & đi tiếp!`, { color: room.activeColor });
        room.drawnCardId = null;
        room.turnCount++;
      } else {
        room.direction *= -1;
        pushLog(room, `⇄ Đổi chiều chơi (${room.direction === 1 ? 'Thuận' : 'Ngược'} chiều kim đồng hồ)!`);
        setLastEvent(room, 'reverse', `⇄ Đổi chiều chơi!`, { color: room.activeColor, direction: room.direction });
        advanceTurn(room, 1);
      }
      return;
    }

    case 'draw2':
    case 'draw4_color': {
      room.pendingDraw += card.drawValue;
      room.pendingDrawMin = card.drawValue;
      setLastEvent(room, 'stack', `🔥 ${player.name} +${card.drawValue} → Tổng +${room.pendingDraw}!`, {
        color: room.activeColor,
        added: card.drawValue,
        amount: room.pendingDraw,
        mega: room.pendingDraw >= 10,
      });
      pushLog(room, `🔥 Cộng dồn rút bài lên +${room.pendingDraw}!`);
      advanceTurn(room, 1);
      return;
    }

    case 'wild': {
      if (chosenColor) {
        room.activeColor = chosenColor;
        pushLog(room, `🎨 ${player.name} đổi sang màu ${COLOR_NAMES[chosenColor]}.`);
        setLastEvent(room, 'wild', `🎨 Đổi sang màu ${COLOR_NAMES[chosenColor]}`, { color: chosenColor });
        advanceTurn(room, 1);
      } else {
        room.pendingAction = { type: 'choose_color', playerId: player.id, cardValue: 'wild' };
      }
      return;
    }

    case 'wild_draw4':
    case 'wild_draw6':
    case 'wild_draw10': {
      room.pendingDraw += card.drawValue;
      room.pendingDrawMin = card.drawValue;
      if (chosenColor) {
        room.activeColor = chosenColor;
        const icon = card.drawValue >= 10 ? '💣' : card.drawValue >= 6 ? '⚡' : '🔥';
        pushLog(room, `${icon} ${player.name} tung ${cardLabel(card)} → màu ${COLOR_NAMES[chosenColor]} (Cộng dồn +${room.pendingDraw})!`);
        setLastEvent(room, 'stack', `${icon} ${player.name} +${card.drawValue} → Tổng +${room.pendingDraw}!`, {
          color: chosenColor,
          added: card.drawValue,
          amount: room.pendingDraw,
          mega: card.drawValue >= 6 || room.pendingDraw >= 10,
        });
        advanceTurn(room, 1);
      } else {
        room.pendingAction = { type: 'choose_color', playerId: player.id, cardValue: card.value, added: card.drawValue };
      }
      return;
    }

    case 'wild_reverse_draw4': {
      room.pendingDraw += 4;
      room.pendingDrawMin = 4;
      if (aliveCount >= 3) {
        room.direction *= -1;
      }
      if (chosenColor) {
        room.activeColor = chosenColor;
        pushLog(room, `⇄🔥 ${player.name} tung Wild Đổi chiều +4 → màu ${COLOR_NAMES[chosenColor]} (Tổng +${room.pendingDraw})!`);
        setLastEvent(room, 'stack', `⇄🔥 ${player.name} Đổi chiều +4 → Tổng +${room.pendingDraw}!`, {
          color: chosenColor,
          added: 4,
          amount: room.pendingDraw,
          mega: room.pendingDraw >= 10,
          reversed: true,
        });
        advanceTurn(room, 1);
      } else {
        room.pendingAction = { type: 'choose_color', playerId: player.id, cardValue: card.value, added: 4 };
      }
      return;
    }

    case 'wild_color_roulette': {
      const targetIdx = nextActiveIndex(room, room.currentTurnIndex, 1);
      const target = room.players[targetIdx];
      room.pendingAction = {
        type: 'color_roulette',
        playerId: target.id,
        playedById: player.id,
        targetIndex: targetIdx,
      };
      pushLog(room, `🎡 ${player.name} tung Color Roulette lên ${target.name}! Chờ ${target.name} chọn màu...`);
      setLastEvent(room, 'roulette_wait', `🎡 ${target.name} phải chọn màu Roulette!`, { targetId: target.id });
      return;
    }

    case '7': {
      if (room.rules.sevenZeroRule) {
        const others = activePlayers(room).filter((p) => p.id !== player.id);
        if (others.length === 1) {
          performHandSwap(room, player, others[0]);
          advanceTurn(room, 1);
          return;
        }
        if (targetPlayerId) {
          const target = others.find((p) => p.id === targetPlayerId);
          if (target) {
            performHandSwap(room, player, target);
            advanceTurn(room, 1);
            return;
          }
        }
        room.pendingAction = { type: 'swap_hand', playerId: player.id };
        pushLog(room, `🔀 ${player.name} đánh lá 7 — đang chọn người đổi bài...`);
        return;
      }
      advanceTurn(room, 1);
      return;
    }

    case '0': {
      if (room.rules.sevenZeroRule && aliveCount >= 2) {
        performZeroRotation(room);
      }
      advanceTurn(room, 1);
      return;
    }

    default: {
      advanceTurn(room, 1);
      return;
    }
  }
}

function performHandSwap(room, p1, p2) {
  const tmp = p1.hand;
  p1.hand = p2.hand;
  p2.hand = tmp;
  sortUnoHand(p1.hand);
  sortUnoHand(p2.hand);
  p1.saidUno = p1.hand.length === 1;
  p2.saidUno = p2.hand.length === 1;
  pushLog(room, `🔀 ${p1.name} và ${p2.name} ĐỔI TOÀN BỘ BÀI cho nhau!`);
  setLastEvent(room, 'swap', `🔀 ${p1.name} ⇄ ${p2.name} đổi bài!`, { color: room.activeColor });
}

function performZeroRotation(room) {
  const aliveIndices = [];
  let idx = room.currentTurnIndex;
  const n = room.players.length;
  for (let step = 0; step < n; step++) {
    if (!room.players[idx].eliminated) {
      aliveIndices.push(idx);
    }
    idx = (idx + room.direction + n) % n;
  }
  if (aliveIndices.length < 2) return;

  // Each player passes their hand to the next player in direction
  const hands = aliveIndices.map((i) => room.players[i].hand);
  for (let k = 0; k < aliveIndices.length; k++) {
    const destIdx = aliveIndices[(k + 1) % aliveIndices.length];
    room.players[destIdx].hand = hands[k];
    sortUnoHand(room.players[destIdx].hand);
    room.players[destIdx].saidUno = room.players[destIdx].hand.length === 1;
  }
  pushLog(room, `🌀 Lá 0! Toàn bộ bàn XOAY BÀI theo chiều chơi!`);
  setLastEvent(room, 'rotate', `🌀 LÁ 0 — XOAY BÀI CẢ BÀN!`, { color: room.activeColor });
}

function chooseColor(room, playerId, color) {
  if (!COLORS.includes(color)) throw new Error('Màu không hợp lệ.');
  const pa = room.pendingAction;
  if (!pa || pa.playerId !== playerId) {
    throw new Error('Không phải lượt bạn chọn màu.');
  }

  if (pa.type === 'choose_color') {
    room.pendingAction = null;
    room.activeColor = color;
    const player = room.players[findPlayerIndex(room, playerId)];
    pushLog(room, `🎨 ${player.name} chọn màu ${COLOR_NAMES[color]}.`);
    if (room.pendingDraw > 0) {
      setLastEvent(room, 'stack', `🔥 Màu ${COLOR_NAMES[color]} — Cộng dồn +${room.pendingDraw}!`, {
        color,
        added: pa.added || room.pendingDrawMin,
        amount: room.pendingDraw,
        mega: room.pendingDraw >= 6,
      });
    } else {
      setLastEvent(room, 'wild', `🎨 Đổi sang màu ${COLOR_NAMES[color]}`, { color });
    }
    advanceTurn(room, 1);
    return;
  }

  if (pa.type === 'color_roulette') {
    room.pendingAction = null;
    const targetIdx = pa.targetIndex;
    const target = room.players[targetIdx];
    room.activeColor = color;

    const revealed = [];
    let guard = 0;
    while (guard < 60) {
      guard++;
      const [c] = drawCardsFromPile(room, 1);
      if (!c) break;
      revealed.push(c);
      if (c.color === color) break;
    }

    target.hand.push(...revealed);
    sortUnoHand(target.hand);
    target.saidUno = false;

    pushLog(
      room,
      `🎡 ${target.name} chọn màu ${COLOR_NAMES[color]} và phải rút ${revealed.length} lá (mất lượt)!`
    );
    setLastEvent(room, 'roulette_done', `🎡 ${target.name} rút ${revealed.length} lá cho tới màu ${COLOR_NAMES[color]}!`, {
      color,
      targetId: target.id,
      amount: revealed.length,
      revealed: revealed.slice(-8),
    });

    checkMercyElimination(room, target);
    if (room.state !== 'playing') return;

    // Target loses their turn -> advance past target
    room.currentTurnIndex = targetIdx;
    advanceTurn(room, 1);
    return;
  }

  throw new Error('Hành động không hợp lệ.');
}

function chooseSwapTarget(room, playerId, targetPlayerId) {
  const pa = room.pendingAction;
  if (!pa || pa.type !== 'swap_hand' || pa.playerId !== playerId) {
    throw new Error('Không phải lượt bạn chọn người đổi bài.');
  }
  const p1 = room.players.find((p) => p.id === playerId);
  const p2 = room.players.find((p) => p.id === targetPlayerId && !p.eliminated && p.id !== playerId);
  if (!p1 || !p2) throw new Error('Người chơi đổi bài không hợp lệ.');

  room.pendingAction = null;
  performHandSwap(room, p1, p2);
  advanceTurn(room, 1);
}

function drawAction(room, playerId) {
  if (room.state !== 'playing' || room.pendingAction) {
    throw new Error('Chưa thể rút bài lúc này.');
  }
  const cur = currentPlayer(room);
  if (!cur || cur.id !== playerId) {
    throw new Error('Chưa đến lượt bạn.');
  }

  // Case 1: Accepting a stacking draw penalty (+2, +4, +6, +10, +16...)
  if (room.pendingDraw > 0) {
    const count = room.pendingDraw;
    room.pendingDraw = 0;
    room.pendingDrawMin = 0;
    const cards = drawCardsFromPile(room, count);
    cur.hand.push(...cards);
    sortUnoHand(cur.hand);
    cur.saidUno = false;

    pushLog(room, `💥 ${cur.name} nhận phạt rút ${cards.length} lá và mất lượt!`);
    setLastEvent(room, 'penalty_draw', `💥 ${cur.name} rút +${cards.length} lá!`, {
      targetId: cur.id,
      amount: cards.length,
      color: room.activeColor,
    });

    checkMercyElimination(room, cur);
    if (room.state !== 'playing') return;

    advanceTurn(room, 1);
    return;
  }

  // Case 2: Already drew once this turn
  if (room.drawnCardId) {
    throw new Error('Bạn đã rút bài lượt này. Hãy đánh lá vừa rút hoặc bỏ lượt.');
  }

  // Case 3: Draw-to-Play mode (No Mercy variant)
  if (room.rules.drawToPlay) {
    const drawn = [];
    let playableCard = null;
    let guard = 0;
    while (guard < 40) {
      guard++;
      const [c] = drawCardsFromPile(room, 1);
      if (!c) break;
      drawn.push(c);
      cur.hand.push(c);
      cur.saidUno = false;
      if (checkMercyElimination(room, cur)) {
        if (room.state === 'playing') {
          advanceTurn(room, 1);
        }
        return;
      }
      if (canPlayCard(room, cur, c)) {
        playableCard = c;
        break;
      }
    }
    sortUnoHand(cur.hand);
    pushLog(room, `${cur.name} rút ${drawn.length} lá.`);
    if (playableCard) {
      room.drawnCardId = playableCard.id;
    } else {
      advanceTurn(room, 1);
    }
    return;
  }

  // Case 4: Standard Draw 1
  const [card] = drawCardsFromPile(room, 1);
  if (!card) {
    pushLog(room, 'Hết bài để rút, chuyển lượt.');
    advanceTurn(room, 1);
    return;
  }

  cur.hand.push(card);
  sortUnoHand(cur.hand);
  cur.saidUno = false;
  pushLog(room, `${cur.name} rút 1 lá.`);

  if (checkMercyElimination(room, cur)) {
    if (room.state === 'playing') {
      advanceTurn(room, 1);
    }
    return;
  }

  // If the drawn card is immediately playable, allow playing it or passing!
  if (canPlayCard(room, cur, card)) {
    room.drawnCardId = card.id;
  } else {
    advanceTurn(room, 1);
  }
}

function passAfterDraw(room, playerId) {
  if (room.state !== 'playing' || room.pendingAction) {
    throw new Error('Không thể bỏ lượt lúc này.');
  }
  const cur = currentPlayer(room);
  if (!cur || cur.id !== playerId || !room.drawnCardId) {
    throw new Error('Chỉ được bỏ lượt sau khi rút bài.');
  }
  pushLog(room, `${cur.name} giữ lá vừa rút và qua lượt.`);
  advanceTurn(room, 1);
}

function callUno(room, playerId) {
  if (room.state !== 'playing') throw new Error('Ván chưa bắt đầu.');
  const player = room.players.find((p) => p.id === playerId && !p.eliminated);
  if (!player) throw new Error('Người chơi không hợp lệ.');
  if (player.hand.length > 2) {
    throw new Error('Chỉ hô UNO khi còn 1 hoặc 2 lá!');
  }
  if (!player.saidUno) {
    player.saidUno = true;
    pushLog(room, `📢 ${player.name} HÔ UNO!!`);
    setLastEvent(room, 'uno_shout', `📢 ${player.name}: UNO!!`, { playerId: player.id });
  }
}

function catchUno(room, catcherId, targetId) {
  if (room.state !== 'playing') throw new Error('Ván chưa bắt đầu.');
  const catcher = room.players.find((p) => p.id === catcherId && !p.eliminated);
  const target = room.players.find((p) => p.id === targetId && !p.eliminated);
  if (!catcher || !target || catcher.id === target.id) {
    throw new Error('Không thể bắt UNO người này.');
  }
  if (target.hand.length !== 1 || target.saidUno) {
    throw new Error(`${target.name} đã hô UNO hoặc không còn 1 lá.`);
  }

  const penalty = drawCardsFromPile(room, 2);
  target.hand.push(...penalty);
  sortUnoHand(target.hand);
  target.saidUno = false;

  pushLog(room, `🚨 ${catcher.name} BẮT UNO ${target.name}! ${target.name} bị phạt +2 lá!`);
  setLastEvent(room, 'uno_catch', `🚨 ${catcher.name} bắt UNO ${target.name} (+2 lá)!`, {
    targetId: target.id,
  });

  checkMercyElimination(room, target);
}

function capabilitiesForUno(room, playerId) {
  const can = {
    startGame: false,
    playableCardIds: [],
    draw: false,
    pass: false,
    callUno: false,
    catchablePlayerIds: [],
    mustChooseColor: false,
    mustChooseRouletteColor: false,
    mustChooseSwapTarget: false,
  };

  const idx = findPlayerIndex(room, playerId);
  if (idx < 0) return can;
  const player = room.players[idx];
  const connectedCount = room.players.filter((p) => p.connected || p.isBot).length;

  can.startGame =
    room.hostId === playerId &&
    ['lobby', 'ended'].includes(room.state) &&
    connectedCount >= 2;

  if (room.state !== 'playing' || player.eliminated) return can;

  if (room.pendingAction) {
    if (room.pendingAction.playerId === playerId) {
      if (room.pendingAction.type === 'choose_color') can.mustChooseColor = true;
      if (room.pendingAction.type === 'color_roulette') can.mustChooseRouletteColor = true;
      if (room.pendingAction.type === 'swap_hand') can.mustChooseSwapTarget = true;
    }
    return can;
  }

  const isMyTurn = currentPlayer(room)?.id === playerId;
  if (isMyTurn) {
    for (const c of player.hand) {
      if (canPlayCard(room, player, c)) {
        can.playableCardIds.push(c.id);
      }
    }
    can.draw = !room.drawnCardId;
    can.pass = Boolean(room.drawnCardId);
  }

  can.callUno = player.hand.length <= 2 && player.hand.length >= 1 && !player.saidUno;

  for (const other of room.players) {
    if (other.id !== playerId && !other.eliminated && other.hand.length === 1 && !other.saidUno) {
      can.catchablePlayerIds.push(other.id);
    }
  }

  return can;
}

function serializeUnoRoom(room, playerId) {
  const idx = findPlayerIndex(room, playerId);
  const player = idx >= 0 ? room.players[idx] : null;
  const cur = currentPlayer(room);

  return {
    id: room.id,
    gameType: 'uno',
    state: room.state,
    maxPlayers: room.maxPlayers,
    rules: room.rules,
    mercyLimit: MERCY_LIMIT,
    connectedCount: room.players.filter((p) => p.connected || p.isBot).length,
    hostId: room.hostId,
    playerId,
    players: room.players.map((p, i) => ({
      id: p.id,
      name: p.name,
      isBot: Boolean(p.isBot),
      index: i,
      handCount: p.hand.length,
      connected: Boolean(p.connected || p.isBot),
      eliminated: Boolean(p.eliminated),
      saidUno: Boolean(p.saidUno),
      isHost: p.id === room.hostId,
      isDanger: room.rules.mercyRule && p.hand.length >= 18 && !p.eliminated,
    })),
    hand: player ? player.hand : [],
    drawPileCount: room.drawPile.length,
    discardCount: room.discardPile.length,
    topCard: topDiscard(room),
    recentDiscards: room.discardPile.slice(-4),
    activeColor: room.activeColor,
    activeColorName: COLOR_NAMES[room.activeColor] || room.activeColor,
    direction: room.direction,
    currentTurnId: cur ? cur.id : null,
    pendingDraw: room.pendingDraw,
    pendingDrawMin: room.pendingDrawMin,
    drawnCardId: cur && cur.id === playerId ? room.drawnCardId : null,
    pendingAction: room.pendingAction,
    lastEvent: room.lastEvent,
    winnerId: room.winnerId,
    winReason: room.winReason,
    turnCount: room.turnCount,
    log: room.log.slice(-50),
    can: capabilitiesForUno(room, playerId),
  };
}

/* ── Smart Bot AI for UNO Full +10 ───────────────────────────────────── */

function pickBestColorForBot(hand) {
  const counts = { red: 0, yellow: 0, green: 0, blue: 0 };
  for (const c of hand) {
    if (counts[c.color] !== undefined) counts[c.color]++;
  }
  let best = COLORS[crypto.randomInt(0, 4)];
  let max = -1;
  for (const col of COLORS) {
    if (counts[col] > max) {
      max = counts[col];
      best = col;
    }
  }
  return best;
}

function runUnoBotStep(room) {
  if (room.state !== 'playing') return false;

  // 1. Check if any bot can catch someone who forgot UNO
  for (const bot of room.players) {
    if (!bot.isBot || bot.eliminated) continue;
    for (const target of room.players) {
      if (target.id !== bot.id && !target.eliminated && target.hand.length === 1 && !target.saidUno) {
        // 50% chance per tick so human still has a fair window to shout UNO!
        if (crypto.randomInt(0, 100) < 40) {
          catchUno(room, bot.id, target.id);
          return true;
        }
      }
    }
  }

  // 2. Handle pending actions assigned to a bot
  if (room.pendingAction) {
    const pa = room.pendingAction;
    const actor = room.players.find((p) => p.id === pa.playerId);
    if (!actor || !actor.isBot) return false;

    if (pa.type === 'choose_color') {
      chooseColor(room, actor.id, pickBestColorForBot(actor.hand));
      return true;
    }
    if (pa.type === 'color_roulette') {
      chooseColor(room, actor.id, COLORS[crypto.randomInt(0, 4)]);
      return true;
    }
    if (pa.type === 'swap_hand') {
      const others = activePlayers(room)
        .filter((p) => p.id !== actor.id)
        .sort((a, b) => a.hand.length - b.hand.length);
      if (others.length) {
        chooseSwapTarget(room, actor.id, others[0].id);
        return true;
      }
    }
    return false;
  }

  // 3. Current turn belongs to a bot
  const cur = currentPlayer(room);
  if (!cur || !cur.isBot || cur.eliminated) return false;

  const playable = cur.hand.filter((c) => canPlayCard(room, cur, c));

  if (playable.length === 0) {
    if (room.drawnCardId) {
      passAfterDraw(room, cur.id);
    } else {
      drawAction(room, cur.id);
    }
    return true;
  }

  // Smart card priority:
  // - If stacking: play smallest valid draw card first (save +10 unless needed!)
  // - Otherwise: prefer discard_all (if >= 2 of that color), then action/draw cards, then numbers, save wilds for last!
  playable.sort((a, b) => {
    if (room.pendingDraw > 0) {
      return a.drawValue - b.drawValue;
    }
    const score = (c) => {
      if (c.value === 'discard_all') {
        const same = cur.hand.filter((x) => x.color === c.color).length;
        return same >= 2 ? 100 + same : 40;
      }
      if (c.value === 'skip_all') return 90;
      if (c.value === 'draw4_color') return 85;
      if (c.value === 'draw2') return 80;
      if (c.value === 'skip' || c.value === 'reverse') return 70;
      if (c.color !== 'wild') return 60;
      if (c.value === 'wild_draw10') return 25;
      if (c.value === 'wild_draw6') return 28;
      if (c.value === 'wild_draw4' || c.value === 'wild_reverse_draw4') return 30;
      return 20;
    };
    return score(b) - score(a);
  });

  const chosen = playable[0];

  // Bot shouts UNO 85% of the time when dropping to 1 card
  if (cur.hand.length === 2 && !cur.saidUno && crypto.randomInt(0, 100) < 85) {
    callUno(room, cur.id);
  }

  const chosenColor = chosen.color === 'wild' ? pickBestColorForBot(cur.hand) : null;
  let targetPlayerId = null;
  if (chosen.value === '7' && room.rules.sevenZeroRule) {
    const others = activePlayers(room)
      .filter((p) => p.id !== cur.id)
      .sort((a, b) => a.hand.length - b.hand.length);
    if (others.length) targetPlayerId = others[0].id;
  }

  playCard(room, cur.id, chosen.id, { chosenColor, targetPlayerId });
  return true;
}

module.exports = {
  COLORS,
  COLOR_NAMES,
  MERCY_LIMIT,
  INITIAL_HAND_SIZE,
  createUnoDeck,
  createUnoRoom,
  addPlayer,
  startGame,
  canPlayCard,
  playCard,
  chooseColor,
  chooseSwapTarget,
  drawAction,
  passAfterDraw,
  callUno,
  catchUno,
  serializeUnoRoom,
  runUnoBotStep,
};
