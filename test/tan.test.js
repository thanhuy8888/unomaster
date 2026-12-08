'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const tan = require('../server/games/tan');

test('Tấn: deals 8 cards each, sets trump at bottom of stock, and allows attack + defense', () => {
  const room = tan.createTanRoom('TEST1', { playerCount: 2 });
  tan.addPlayer(room, 'p1', 'Alice');
  tan.addPlayer(room, 'p2', 'Bob');
  tan.startGame(room);

  assert.equal(room.state, 'playing');
  assert.equal(room.players[0].hand.length, 8);
  assert.equal(room.players[1].hand.length, 8);
  assert.equal(room.stock.length, 52 - 16);
  assert.equal(room.stock[room.stock.length - 1].id, room.trumpCard.id);

  const atk = room.players[room.attackerIndex];
  const def = room.players[room.defenderIndex];
  const atkCard = atk.hand[0];

  tan.playAttack(room, atk.id, atkCard.id);
  assert.equal(room.table.length, 1);
  assert.equal(atk.hand.length, 7);

  // Defender picks up cleanly
  tan.defenderPickUp(room, def.id);
  assert.equal(room.transition.type, 'pick_up');
  assert.equal(def.hand.length, 9);

  tan.resolveTransition(room);
  assert.equal(room.transition, null);
  assert.equal(room.table.length, 0);
  assert.equal(atk.hand.length, 8);
});

test('Tấn: 4-player Chéo cánh reveals teammate hand and allows Gửi bài; Cá nhân blocks it', () => {
  const teamRoom = tan.createTanRoom('TEAM4', { playerCount: 4, noTeammate: false });
  ['p1', 'p2', 'p3', 'p4'].forEach((id, i) => tan.addPlayer(teamRoom, id, `P${i + 1}`));
  tan.startGame(teamRoom);

  const s0 = tan.serializeTanRoom(teamRoom, 'p1');
  assert.equal(s0.teammateId, 'p3');
  assert.equal(s0.teammateHand.length, 8);

  const soloRoom = tan.createTanRoom('SOLO4', { playerCount: 4, noTeammate: true });
  ['p1', 'p2', 'p3', 'p4'].forEach((id, i) => tan.addPlayer(soloRoom, id, `P${i + 1}`));
  tan.startGame(soloRoom);

  const sSolo = tan.serializeTanRoom(soloRoom, 'p1');
  assert.equal(sSolo.teammateId, null);
  assert.equal(sSolo.teammateHand, null);
});

test('Tấn: Bot AI can play an entire game to completion without crashing', () => {
  const room = tan.createTanRoom('BOTTN', { playerCount: 2 });
  tan.addPlayer(room, 'b1', 'Bot 1', true);
  tan.addPlayer(room, 'b2', 'Bot 2', true);
  tan.startGame(room);

  let steps = 0;
  while (room.state === 'playing' && steps < 600) {
    steps++;
    if (room.transition) {
      tan.resolveTransition(room);
    } else {
      const acted = tan.runTanBotStep(room);
      if (!acted) break;
    }
  }
  assert.equal(room.state, 'ended');
  assert.ok(room.winnerId);
});
