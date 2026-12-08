'use strict';

const crypto = require('crypto');

const HAND_TARGET = 8;

const RANKS = [
  ['2', 2], ['3', 3], ['4', 4], ['5', 5], ['6', 6],
  ['7', 7], ['8', 8], ['9', 9], ['10', 10],
  ['J', 11], ['Q', 12], ['K', 13], ['A', 14],
];

const SUITS = [
  { id: 'S', name: 'Bích', symbol: '♠', color: 'black' },
  { id: 'C', name: 'Chuồn', symbol: '♣', color: 'black' },
  { id: 'D', name: 'Rô', symbol: '♦', color: 'red' },
  { id: 'H', name: 'Cơ', symbol: '♥', color: 'red' },
];

const SUIT_ORDER = { S: 0, C: 1, D: 2, H: 3 };

function makeId(prefix = '') {
  return prefix + crypto.randomBytes(4).toString('hex');
}

function getSuit(suitId) {
  return SUITS.find((s) => s.id === suitId) || null;
}

function getRankValue(rank) {
  const entry = RANKS.find(([r]) => r === rank);
  if (!entry) throw new Error(`Rank không hợp lệ: ${rank}`);
  return entry[1];
}

function cardText(card) {
  if (!card) return '';
  const suit = getSuit(card.suit);
  return card.rank + (suit ? suit.symbol : card.suit);
}

function cloneCard(card) {
  if (!card) return null;
  const suit = getSuit(card.suit);
  return {
    ...card,
    text: cardText(card),
    suitName: suit ? suit.name : card.suit,
  };
}

function createCard(rank, suit) {
  return {
    id: rank + suit,
    rank,
    value: getRankValue(rank),
    suit,
  };
}

function createDeck() {
  const deck = [];
  for (const suit of SUITS) {
    for (const [rank] of RANKS) {
      deck.push(createCard(rank, suit.id));
    }
  }
  return deck;
}

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function sortHand(hand, trumpSuit) {
  hand.sort((a, b) => {
    const at = a.suit === trumpSuit ? 1 : 0;
    const bt = b.suit === trumpSuit ? 1 : 0;
    if (at !== bt) return at - bt;
    const sa = SUIT_ORDER[a.suit] ?? 0;
    const sb = SUIT_ORDER[b.suit] ?? 0;
    if (sa !== sb) return sa - sb;
    return a.value - b.value;
  });
}

function pushLog(room, text) {
  room.log.push({ id: makeId('log_'), text, at: Date.now() });
  if (room.log.length > 80) {
    room.log = room.log.slice(-80);
  }
}

function createTanRoom(id, options = {}) {
  const targetPlayers = [2, 3, 4].includes(Number(options.playerCount))
    ? Number(options.playerCount)
    : 2;
  const noTeammate = targetPlayers === 4 ? Boolean(options.noTeammate) : false;

  return {
    id,
    gameType: 'tan',
    targetPlayers,
    noTeammate,
    hostId: null,
    state: 'lobby',
    players: [],
    stock: [],
    trumpCard: null,
    trumpSuit: null,
    table: [],
    attackerIndex: 0,
    defenderIndex: 1,
    attackLimit: HAND_TARGET,
    passedAttackers: [],
    discardCount: 0,
    round: 0,
    winnerId: null,
    pendingSend: null,
    transition: null,
    log: [],
    createdAt: Date.now(),
  };
}

function findPlayerIndex(room, playerId) {
  return room.players.findIndex((p) => p.id === playerId);
}

function nextPlayerIndex(room, start) {
  const n = room.players.length;
  return n ? (start + 1) % n : -1;
}

function currentAttacker(room) {
  return room.players[room.attackerIndex] || null;
}

function currentDefender(room) {
  return room.players[room.defenderIndex] || null;
}

function addPlayer(room, id, name, isBot = false) {
  const target = room.targetPlayers;
  if (!['lobby', 'ended'].includes(room.state)) {
    throw new Error('Ván đang chạy, chỉ người chơi cũ mới có thể vào lại.');
  }
  if (room.players.length >= target) {
    throw new Error(`Phòng đã đủ ${target} người.`);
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
    joinedAt: Date.now(),
  });
  if (!room.hostId && !isBot) {
    room.hostId = id;
  }
  pushLog(room, `${clean} vào bàn.`);
}

function startGame(room) {
  if (!['lobby', 'ended'].includes(room.state)) {
    throw new Error('Ván đã bắt đầu.');
  }
  const target = room.targetPlayers;
  const n = room.players.length;
  if (n < target) throw new Error(`Cần đủ ${target} người chơi.`);
  if (n > target) throw new Error(`Phòng này chỉ chơi ${target} người.`);

  const deck = shuffle(createDeck());
  for (const p of room.players) p.hand = [];

  for (let i = 0; i < HAND_TARGET; i++) {
    for (const p of room.players) {
      p.hand.push(deck.shift());
    }
  }

  const trump = deck.shift();
  room.trumpCard = trump;
  room.trumpSuit = trump.suit;
  room.stock = [...deck, trump];
  room.table = [];
  room.passedAttackers = [];
  room.discardCount = 0;
  room.round = 1;
  room.winnerId = null;
  room.pendingSend = null;
  room.transition = null;
  room.state = 'playing';
  room.log = [];

  for (const p of room.players) {
    sortHand(p.hand, room.trumpSuit);
  }

  room.attackerIndex = crypto.randomInt(0, n);
  room.defenderIndex = nextPlayerIndex(room, room.attackerIndex);
  room.attackLimit = room.players[room.defenderIndex].hand.length;

  const suitName = getSuit(room.trumpSuit).name;
  pushLog(room, `Ván mới bắt đầu! Chất chủ là ${suitName} (${cardText(trump)}).`);
  pushLog(room, `${currentAttacker(room).name} tấn ${currentDefender(room).name}.`);
}

function beats(def, atk, trump) {
  if (!def || !atk) return false;
  if (def.suit === atk.suit && def.value > atk.value) return true;
  if (def.suit === trump && atk.suit !== trump) return true;
  return false;
}

function tableRanks(room) {
  const ranks = new Set();
  for (const pair of room.table) {
    ranks.add(pair.attack.rank);
    if (pair.defense) ranks.add(pair.defense.rank);
  }
  return ranks;
}

function allDefended(room) {
  if (!room.table.length) return false;
  return room.table.every((p) => Boolean(p.defense));
}

function canAttackWith(room, player, card) {
  if (room.state !== 'playing' || room.transition || !card) return false;
  const def = currentDefender(room);
  const atk = currentAttacker(room);
  if (!def || !atk || player.id === def.id) return false;
  if (room.table.length >= room.attackLimit) return false;
  if (room.table.length === 0) return player.id === atk.id;
  if (room.passedAttackers.includes(player.id)) return false;
  return tableRanks(room).has(card.rank);
}

function defenseTargets(room, player, card) {
  if (room.state !== 'playing' || room.transition || !card) return [];
  const def = currentDefender(room);
  if (!def || player.id !== def.id) return [];
  const targets = [];
  for (const pair of room.table) {
    if (!pair.defense && beats(card, pair.attack, room.trumpSuit)) {
      targets.push(pair.id);
    }
  }
  return targets;
}

function removeFromHand(player, cardId) {
  const idx = player.hand.findIndex((c) => c.id === cardId);
  if (idx < 0) throw new Error('Không tìm thấy lá bài trên tay.');
  const [card] = player.hand.splice(idx, 1);
  return card;
}

function playAttack(room, playerId, cardId) {
  const i = findPlayerIndex(room, playerId);
  if (i < 0) throw new Error('Người chơi không tồn tại.');
  const player = room.players[i];
  const card = player.hand.find((c) => c.id === cardId);
  if (!canAttackWith(room, player, card)) {
    throw new Error('Lá này không thể tấn ở lượt hiện tại.');
  }
  const played = removeFromHand(player, cardId);
  room.table.push({
    id: makeId('pair_'),
    attack: played,
    defense: null,
    attackerId: playerId,
    defenderId: null,
  });
  // If an attacker had passed earlier? No, passed attackers can't attack.
  pushLog(room, `${player.name} tấn ${cardText(played)}.`);
}

function playDefense(room, playerId, cardId, targetPairId) {
  const i = findPlayerIndex(room, playerId);
  if (i < 0) throw new Error('Người chơi không tồn tại.');
  const player = room.players[i];
  const card = player.hand.find((c) => c.id === cardId);
  const targets = defenseTargets(room, player, card);
  if (!targets.length) {
    throw new Error('Lá này không đỡ được bài đang tấn.');
  }
  const pairId = targets.includes(targetPairId) ? targetPairId : targets[0];
  const played = removeFromHand(player, cardId);
  const pair = room.table.find((p) => p.id === pairId);
  if (pair) {
    pair.defense = played;
    pair.defenderId = playerId;
    pushLog(room, `${player.name} đỡ ${cardText(pair.attack)} bằng ${cardText(played)}.`);
  }
  maybeCompleteDefense(room);
}

function passAttack(room, playerId) {
  const i = findPlayerIndex(room, playerId);
  if (i < 0) throw new Error('Người chơi không tồn tại.');
  const def = currentDefender(room);
  if (room.state !== 'playing' || room.transition || !room.table.length || room.players[i].id === def.id) {
    throw new Error('Bạn chưa thể bỏ lượt.');
  }
  if (!room.passedAttackers.includes(playerId)) {
    room.passedAttackers.push(playerId);
    pushLog(room, `${room.players[i].name} bỏ lượt tấn.`);
  }
  maybeCompleteDefense(room);
}

function defenderPickUp(room, playerId) {
  const def = currentDefender(room);
  if (room.state !== 'playing' || room.transition || !def || def.id !== playerId || !room.table.length) {
    throw new Error('Chỉ người đang đỡ mới được nhặt bài.');
  }
  const di = room.defenderIndex;
  const collected = [];
  for (const pair of room.table) {
    collected.push(pair.attack);
    if (pair.defense) collected.push(pair.defense);
  }
  room.players[di].hand.push(...collected);
  sortHand(room.players[di].hand, room.trumpSuit);
  pushLog(room, `${def.name} nhặt ${collected.length} lá.`);

  room.transition = {
    type: 'pick_up',
    endsAt: Date.now() + 1600,
    defenderIndex: di,
    drawStartIndex: room.attackerIndex,
    nextAttackIndex: nextPlayerIndex(room, room.defenderIndex),
  };
}

function drawUpToEight(room, startIndex) {
  const n = room.players.length;
  for (let offset = 0; offset < n; offset++) {
    const i = (startIndex + offset) % n;
    let drawn = 0;
    while (room.players[i].hand.length < HAND_TARGET && room.stock.length > 0) {
      room.players[i].hand.push(room.stock.shift());
      drawn++;
    }
    if (drawn > 0) {
      sortHand(room.players[i].hand, room.trumpSuit);
      pushLog(room, `${room.players[i].name} bốc ${drawn} lá.`);
    }
  }
  if (room.stock.length === 0) {
    room.trumpCard = null;
  }
}

function checkWinner(room) {
  if (room.stock.length > 0 || room.table.length > 0) return false;
  for (const p of room.players) {
    if (p.hand.length === 0) {
      room.state = 'ended';
      room.winnerId = p.id;
      room.passedAttackers = [];
      pushLog(room, `🏆 ${p.name} hết bài và thắng ván này!`);
      return true;
    }
  }
  return false;
}

function beginRound(room, attackerIndex) {
  room.round++;
  room.table = [];
  room.passedAttackers = [];
  room.attackerIndex = attackerIndex;
  room.defenderIndex = nextPlayerIndex(room, attackerIndex);
  room.attackLimit = room.players[room.defenderIndex].hand.length;
  pushLog(room, `${currentAttacker(room).name} tấn ${currentDefender(room).name}.`);
}

function completeDefenseSuccess(room) {
  let used = 0;
  for (const p of room.table) used += 1 + (p.defense ? 1 : 0);
  pushLog(room, `${currentDefender(room).name} đỡ thành công! ${used} lá được bỏ.`);

  room.transition = {
    type: 'defense_success',
    endsAt: Date.now() + 1600,
    oldDefenderIndex: room.defenderIndex,
    drawStartIndex: room.attackerIndex,
  };
}

function maybeCompleteDefense(room) {
  if (!allDefended(room)) return;
  const def = currentDefender(room);
  for (const p of room.players) {
    if (p.id === def.id || room.passedAttackers.includes(p.id)) continue;
    for (const c of p.hand) {
      if (canAttackWith(room, p, c)) return;
    }
  }
  completeDefenseSuccess(room);
}

function resolveTransition(room) {
  if (!room.transition) return false;
  const t = room.transition;
  room.transition = null;

  if (t.type === 'defense_success') {
    let used = 0;
    for (const p of room.table) used += 1 + (p.defense ? 1 : 0);
    room.discardCount += used;
    room.table = [];
    drawUpToEight(room, t.drawStartIndex);
    if (!checkWinner(room)) {
      beginRound(room, t.oldDefenderIndex);
    }
  } else if (t.type === 'pick_up') {
    room.table = [];
    drawUpToEight(room, t.drawStartIndex);
    if (!checkWinner(room)) {
      beginRound(room, t.nextAttackIndex);
    }
  }
  return true;
}

/* ── Send card (Gửi bài) ─────────────────────────────────────────────── */

function sendableCardIds(room, player) {
  if (room.state !== 'playing' || room.transition) return [];
  if (!room.table.length) return [];
  if (room.pendingSend) return [];
  if (room.noTeammate) return [];
  const ranks = tableRanks(room);
  return player.hand.filter((c) => ranks.has(c.rank)).map((c) => c.id);
}

function proposeSend(room, fromId, cardId, toId) {
  if (room.noTeammate) throw new Error('Không thể gửi bài trong chế độ chơi cá nhân.');
  if (room.state !== 'playing' || room.transition) throw new Error('Chưa thể gửi bài lúc này.');
  if (room.pendingSend) throw new Error('Đang có một đề xuất gửi bài khác.');
  const fi = findPlayerIndex(room, fromId);
  if (fi < 0) throw new Error('Người chơi không tồn tại.');
  if (fromId === toId) throw new Error('Không thể gửi cho chính mình.');
  const ti = findPlayerIndex(room, toId);
  if (ti < 0) throw new Error('Người nhận không tồn tại.');
  const card = room.players[fi].hand.find((c) => c.id === cardId);
  if (!card) throw new Error('Không tìm thấy lá bài.');
  if (!sendableCardIds(room, room.players[fi]).includes(cardId)) {
    throw new Error('Lá này không gửi được (phải cùng số với lá trên bàn).');
  }

  room.pendingSend = {
    id: makeId('send_'),
    fromId,
    fromName: room.players[fi].name,
    toId,
    toName: room.players[ti].name,
    cardId,
    card: cloneCard(card),
    at: Date.now(),
  };
  pushLog(room, `${room.players[fi].name} muốn gửi ${cardText(card)} cho ${room.players[ti].name}.`);
}

function cancelSend(room, playerId) {
  const ps = room.pendingSend;
  if (!ps) return;
  if (ps.fromId !== playerId) throw new Error('Chỉ người gửi mới hủy được.');
  room.pendingSend = null;
  pushLog(room, `${ps.fromName} đã hủy gửi bài.`);
}

function respondSend(room, playerId, accept) {
  const ps = room.pendingSend;
  if (!ps) throw new Error('Không có đề xuất gửi bài.');
  if (ps.toId !== playerId) throw new Error('Chỉ người nhận mới được trả lời.');
  room.pendingSend = null;

  if (!accept) {
    pushLog(room, `${ps.toName} từ chối nhận ${cardText(ps.card)}.`);
    return;
  }
  const fi = findPlayerIndex(room, ps.fromId);
  const ti = findPlayerIndex(room, ps.toId);
  if (fi < 0 || ti < 0) return;

  const idx = room.players[fi].hand.findIndex((c) => c.id === ps.cardId);
  if (idx < 0) {
    pushLog(room, 'Lá gửi không còn khả dụng.');
    return;
  }
  const [card] = room.players[fi].hand.splice(idx, 1);
  room.players[ti].hand.push(card);
  sortHand(room.players[ti].hand, room.trumpSuit);
  pushLog(room, `${ps.toName} nhận ${cardText(card)} từ ${ps.fromName}.`);
}

function capabilitiesFor(room, playerId) {
  const can = {
    startGame: false,
    attackCardIds: [],
    defenseTargetsByCard: {},
    passAttack: false,
    pickUp: false,
    sendableCardIds: [],
  };
  if (room.transition) return can;
  const i = findPlayerIndex(room, playerId);
  if (i < 0) return can;
  const player = room.players[i];
  const connected = room.players.filter((p) => p.connected || p.isBot).length;
  can.startGame =
    room.hostId === playerId &&
    ['lobby', 'ended'].includes(room.state) &&
    connected === room.targetPlayers;

  if (room.state !== 'playing') return can;

  for (const card of player.hand) {
    if (canAttackWith(room, player, card)) {
      can.attackCardIds.push(card.id);
    }
    const targets = defenseTargets(room, player, card);
    if (targets.length) {
      can.defenseTargetsByCard[card.id] = targets;
    }
  }

  const def = currentDefender(room);
  can.passAttack =
    room.table.length > 0 &&
    player.id !== def.id &&
    !room.passedAttackers.includes(playerId);
  can.pickUp = room.table.length > 0 && player.id === def.id;
  can.sendableCardIds = sendableCardIds(room, player);
  return can;
}

function serializeTanRoom(room, playerId) {
  const i = findPlayerIndex(room, playerId);
  const player = i >= 0 ? room.players[i] : null;
  const trump = getSuit(room.trumpSuit || '');
  const atk = currentAttacker(room);
  const def = currentDefender(room);

  let teammateId = null;
  let teammateHand = null;
  if (!room.noTeammate && room.targetPlayers === 4 && i >= 0 && room.players.length === 4) {
    const ti = (i + 2) % 4;
    teammateId = room.players[ti].id;
    teammateHand = room.players[ti].hand.map(cloneCard);
  }

  return {
    id: room.id,
    gameType: 'tan',
    state: room.state,
    transition: room.transition ? { type: room.transition.type, endsAt: room.transition.endsAt } : null,
    pendingSend: room.pendingSend,
    teammateId,
    teammateHand,
    targetPlayers: room.targetPlayers,
    noTeammate: Boolean(room.noTeammate),
    connectedCount: room.players.filter((p) => p.connected || p.isBot).length,
    hostId: room.hostId,
    playerId,
    players: room.players.map((p, idx) => ({
      id: p.id,
      name: p.name,
      isBot: Boolean(p.isBot),
      index: idx,
      handCount: p.hand.length,
      connected: Boolean(p.connected || p.isBot),
      isHost: p.id === room.hostId,
    })),
    hand: player ? player.hand.map(cloneCard) : [],
    stockCount: room.stock.length,
    discardCount: room.discardCount,
    trumpCard: cloneCard(room.trumpCard),
    trumpSuit: room.trumpSuit,
    trumpSuitName: trump ? trump.name : '',
    table: room.table.map((p) => ({
      id: p.id,
      attack: cloneCard(p.attack),
      defense: cloneCard(p.defense),
      attackerId: p.attackerId,
      defenderId: p.defenderId,
    })),
    attackerId: atk ? atk.id : null,
    defenderId: def ? def.id : null,
    attackLimit: room.attackLimit,
    passedAttackers: [...room.passedAttackers],
    round: room.round,
    winnerId: room.winnerId,
    log: room.log.slice(-50),
    can: capabilitiesFor(room, playerId),
  };
}

/* ── Bot AI for Tấn ──────────────────────────────────────────────────── */

function runTanBotStep(room) {
  if (room.state !== 'playing' || room.transition) return false;

  // If a bot received a send proposal, accept it automatically if helpful
  if (room.pendingSend) {
    const recipient = room.players.find((p) => p.id === room.pendingSend.toId);
    if (recipient && recipient.isBot) {
      respondSend(room, recipient.id, true);
      return true;
    }
  }

  const def = currentDefender(room);
  const atk = currentAttacker(room);

  // 1. If table empty & attacker is bot -> attack with lowest non-trump (or lowest trump)
  if (room.table.length === 0 && atk && atk.isBot && atk.hand.length > 0) {
    const sorted = [...atk.hand].sort((a, b) => {
      const at = a.suit === room.trumpSuit ? 1 : 0;
      const bt = b.suit === room.trumpSuit ? 1 : 0;
      if (at !== bt) return at - bt;
      return a.value - b.value;
    });
    playAttack(room, atk.id, sorted[0].id);
    return true;
  }

  // 2. If there are undefended cards & defender is bot -> defend with lowest beating card, or pick up
  const undefended = room.table.find((p) => !p.defense);
  if (undefended && def && def.isBot) {
    const candidates = def.hand
      .filter((c) => beats(c, undefended.attack, room.trumpSuit))
      .sort((a, b) => {
        const at = a.suit === room.trumpSuit ? 1 : 0;
        const bt = b.suit === room.trumpSuit ? 1 : 0;
        if (at !== bt) return at - bt;
        return a.value - b.value;
      });
    if (candidates.length > 0) {
      playDefense(room, def.id, candidates[0].id, undefended.id);
    } else {
      defenderPickUp(room, def.id);
    }
    return true;
  }

  // 3. If all cards are defended (or waiting for more attacks), check bot attackers
  if (room.table.length > 0) {
    for (const p of room.players) {
      if (!p.isBot || p.id === def.id || room.passedAttackers.includes(p.id)) continue;
      const attackable = p.hand
        .filter((c) => canAttackWith(room, p, c))
        .sort((a, b) => {
          const at = a.suit === room.trumpSuit ? 1 : 0;
          const bt = b.suit === room.trumpSuit ? 1 : 0;
          if (at !== bt) return at - bt;
          return a.value - b.value;
        });
      // Don't waste high trump cards when adding unless low stock
      const goodCard = attackable.find(
        (c) => c.suit !== room.trumpSuit || room.stock.length === 0 || c.value <= 10
      );
      if (goodCard) {
        playAttack(room, p.id, goodCard.id);
        return true;
      } else {
        passAttack(room, p.id);
        return true;
      }
    }
  }

  return false;
}

module.exports = {
  HAND_TARGET,
  RANKS,
  SUITS,
  createTanRoom,
  addPlayer,
  startGame,
  playAttack,
  playDefense,
  passAttack,
  defenderPickUp,
  proposeSend,
  cancelSend,
  respondSend,
  resolveTransition,
  serializeTanRoom,
  runTanBotStep,
  beats,
};
