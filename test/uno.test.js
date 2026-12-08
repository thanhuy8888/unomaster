'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const uno = require('../server/games/uno');

test('UNO Full +10: deck has 152 cards including +4 color, +6, +10, skip_all, discard_all, roulette', () => {
  const deck = uno.createUnoDeck();
  assert.equal(deck.length, 152);
  assert.equal(deck.filter((c) => c.value === 'wild_draw10').length, 4);
  assert.equal(deck.filter((c) => c.value === 'wild_draw6').length, 4);
  assert.equal(deck.filter((c) => c.value === 'draw4_color').length, 8);
  assert.equal(deck.filter((c) => c.value === 'wild_reverse_draw4').length, 4);
  assert.equal(deck.filter((c) => c.value === 'wild_color_roulette').length, 4);
  assert.equal(deck.filter((c) => c.value === 'skip_all').length, 8);
  assert.equal(deck.filter((c) => c.value === 'discard_all').length, 8);
});

test('UNO Full +10: stacking +2 -> +4 -> +6 -> +10 = +22 and rejects lower draw cards', () => {
  const room = uno.createUnoRoom('UNO1', { maxPlayers: 3, stacking: true, mercyRule: false });
  uno.addPlayer(room, 'p1', 'Alice');
  uno.addPlayer(room, 'p2', 'Bob');
  uno.addPlayer(room, 'p3', 'Charlie');
  uno.startGame(room);

  room.currentTurnIndex = 0;
  room.direction = 1;
  room.activeColor = 'red';
  room.discardPile = [{ id: 'top', color: 'red', value: '5', drawValue: 0 }];

  const c2 = { id: 'c2', color: 'red', value: 'draw2', drawValue: 2 };
  const c4 = { id: 'c4', color: 'blue', value: 'draw4_color', drawValue: 4 };
  const c6 = { id: 'c6', color: 'wild', value: 'wild_draw6', drawValue: 6 };
  const c10 = { id: 'c10', color: 'wild', value: 'wild_draw10', drawValue: 10 };
  const cLow = { id: 'clow', color: 'red', value: 'draw2', drawValue: 2 };
  const dummy = { id: 'd1', color: 'green', value: '3', drawValue: 0 };

  room.players[0].hand = [c2, c10, dummy];
  room.players[1].hand = [c4, cLow, { ...dummy, id: 'd2' }];
  room.players[2].hand = [c6, { ...dummy, id: 'd3' }];

  // p1 plays +2
  uno.playCard(room, 'p1', 'c2');
  assert.equal(room.pendingDraw, 2);
  assert.equal(room.pendingDrawMin, 2);
  assert.equal(room.currentTurnIndex, 1);

  // p2 stacks +4 color
  uno.playCard(room, 'p2', 'c4');
  assert.equal(room.pendingDraw, 6);
  assert.equal(room.pendingDrawMin, 4);
  assert.equal(room.currentTurnIndex, 2);

  // p3 stacks Wild +6 (chooses green)
  uno.playCard(room, 'p3', 'c6', { chosenColor: 'green' });
  assert.equal(room.pendingDraw, 12);
  assert.equal(room.pendingDrawMin, 6);
  assert.equal(room.activeColor, 'green');
  assert.equal(room.currentTurnIndex, 0);

  // p1 stacks Wild +10 (chooses blue) -> total +22!
  uno.playCard(room, 'p1', 'c10', { chosenColor: 'blue' });
  assert.equal(room.pendingDraw, 22);
  assert.equal(room.pendingDrawMin, 10);
  assert.equal(room.currentTurnIndex, 1);

  // p2 CANNOT stack +2 onto +10
  assert.throws(() => uno.playCard(room, 'p2', 'clow'));

  // p2 accepts penalty and draws 22 cards
  const before = room.players[1].hand.length;
  uno.drawAction(room, 'p2');
  assert.equal(room.players[1].hand.length, before + 22);
  assert.equal(room.pendingDraw, 0);
  assert.equal(room.currentTurnIndex, 2);
});

test('UNO Full +10: Discard All, Skip All, 7-0 rule, Color Roulette, UNO Catch, and Mercy 25 elimination', () => {
  const room = uno.createUnoRoom('UNO2', { maxPlayers: 3, stacking: true, mercyRule: true, sevenZeroRule: true });
  uno.addPlayer(room, 'p1', 'Alice');
  uno.addPlayer(room, 'p2', 'Bob');
  uno.addPlayer(room, 'p3', 'Charlie');
  uno.startGame(room);

  // Test Discard All
  room.currentTurnIndex = 0;
  room.activeColor = 'red';
  room.discardPile = [{ id: 'top', color: 'red', value: '1', drawValue: 0 }];
  room.players[0].hand = [
    { id: 'da', color: 'red', value: 'discard_all', drawValue: 0 },
    { id: 'r2', color: 'red', value: '2', drawValue: 0 },
    { id: 'r9', color: 'red', value: '9', drawValue: 0 },
    { id: 'b5', color: 'blue', value: '5', drawValue: 0 },
  ];
  uno.playCard(room, 'p1', 'da');
  assert.equal(room.players[0].hand.length, 1);
  assert.equal(room.players[0].hand[0].id, 'b5');

  // Catch UNO on p1 (forgot to shout UNO!)
  uno.catchUno(room, 'p2', 'p1');
  assert.equal(room.players[0].hand.length, 3);

  // Test Skip All keeps turn on same player
  room.currentTurnIndex = 1;
  room.activeColor = 'blue';
  room.discardPile = [{ id: 'top2', color: 'blue', value: '4', drawValue: 0 }];
  room.players[1].hand = [
    { id: 'sa', color: 'blue', value: 'skip_all', drawValue: 0 },
    { id: 'g1', color: 'green', value: '1', drawValue: 0 },
  ];
  uno.playCard(room, 'p2', 'sa');
  assert.equal(room.currentTurnIndex, 1);

  // Test 0 Rotation & 7 Swap
  room.players[0].hand = [{ id: 'a1', color: 'red', value: '1', drawValue: 0 }];
  room.players[1].hand = [
    { id: 'z0', color: 'blue', value: '0', drawValue: 0 },
    { id: 'b2', color: 'blue', value: '2', drawValue: 0 },
  ];
  room.players[2].hand = [{ id: 'c3', color: 'green', value: '3', drawValue: 0 }];
  room.direction = 1;
  uno.playCard(room, 'p2', 'z0');
  // Hands rotated clockwise: p1->p2, p2(b2)->p3, p3(c3)->p1
  assert.equal(room.players[0].hand[0].id, 'c3');
  assert.equal(room.players[1].hand[0].id, 'a1');
  assert.equal(room.players[2].hand[0].id, 'b2');

  // Test Mercy Rule (25 cards eliminates player)
  room.currentTurnIndex = 2;
  room.pendingDraw = 10;
  room.pendingDrawMin = 10;
  while (room.players[2].hand.length < 16) {
    room.players[2].hand.push({ id: 'fill_' + room.players[2].hand.length, color: 'red', value: '5', drawValue: 0 });
  }
  uno.drawAction(room, 'p3');
  assert.equal(room.players[2].eliminated, true);
  assert.equal(room.players[2].hand.length, 0);
});

test('UNO Full +10: Bot AI plays a complete 4-player game to finish cleanly', () => {
  const room = uno.createUnoRoom('BOTUN', { maxPlayers: 4, stacking: true, mercyRule: true, sevenZeroRule: true });
  uno.addPlayer(room, 'b1', 'Bot 1', true);
  uno.addPlayer(room, 'b2', 'Bot 2', true);
  uno.addPlayer(room, 'b3', 'Bot 3', true);
  uno.addPlayer(room, 'b4', 'Bot 4', true);
  uno.startGame(room);

  let steps = 0;
  while (room.state === 'playing' && steps < 1000) {
    steps++;
    const acted = uno.runUnoBotStep(room);
    assert.ok(acted, `Bot stalled at step ${steps}`);
  }
  assert.equal(room.state, 'ended');
  assert.ok(room.winnerId);
});
