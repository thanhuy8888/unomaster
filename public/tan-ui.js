/* Tấn Las Vegas — Clean, Spacious, Full-Width Casino Table UI */
window.TanUI = (() => {
  const SUITS = {
    S: { name: 'Bích', symbol: '♠', color: 'black' },
    C: { name: 'Chuồn', symbol: '♣', color: 'black' },
    D: { name: 'Rô', symbol: '♦', color: 'red' },
    H: { name: 'Cơ', symbol: '♥', color: 'red' },
  };

  function esc(v) {
    return String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function cardHtml(card, options = {}, trumpSuit = null) {
    if (!card) return '';
    const suit = SUITS[card.suit] || { symbol: card.suit, color: 'black' };
    const classes = [
      'pcard',
      suit.color,
      trumpSuit && card.suit === trumpSuit ? 'trump' : '',
      options.playable ? 'playable' : '',
      options.dimmed ? 'dimmed' : '',
      options.className || '',
    ]
      .filter(Boolean)
      .join(' ');
    const attrs = options.button
      ? `type="button" data-card-id="${esc(card.id)}" aria-label="${esc(card.text || card.id)}"`
      : '';
    const tag = options.button ? 'button' : 'div';
    return `<${tag} class="${classes}" ${attrs}>
      <span class="pcard-rank">${esc(card.rank)}</span>
      <span class="pcard-suit">${esc(suit.symbol)}</span>
      <span class="pcard-corner">${esc(card.rank)}</span>
    </${tag}>`;
  }

  function playerById(room, id) {
    return room?.players.find((p) => p.id === id) || null;
  }

  function roleTags(room, player) {
    const tags = [];
    if (player.id === room.winnerId) tags.push('<span class="tag tag-green">🏆 Thắng</span>');
    if (player.id === room.attackerId && room.state === 'playing') tags.push('<span class="tag tag-red">🗡️ Tấn</span>');
    if (player.id === room.defenderId && room.state === 'playing') tags.push('<span class="tag tag-blue">🛡️ Đỡ</span>');
    if (!player.connected) tags.push('<span class="tag tag-muted">Offline</span>');
    return tags.join('');
  }

  function renderPlayerChip(room, player, myId) {
    const isTeammate = player.id === room.teammateId;
    const reveal = isTeammate && Array.isArray(room.teammateHand) ? room.teammateHand : null;
    const isActive =
      room.state === 'playing' &&
      (player.id === room.attackerId || player.id === room.defenderId);
    const classes = [
      'player-chip',
      player.id === myId ? 'me' : '',
      isActive ? 'active-seat' : '',
      !player.connected ? 'offline' : '',
    ]
      .filter(Boolean)
      .join(' ');
    return `<div class="${classes}" data-seat-player="${esc(player.id)}">
      <div class="chip-line">
        <span class="player-name">${esc(player.name)}${isTeammate ? ' 🤝' : ''}</span>
        <span class="hand-count">${player.handCount} lá</span>
      </div>
      <div class="seat-meta">${roleTags(room, player)}</div>
      ${reveal ? `<div class="chip-hand">${reveal.map((c) => cardHtml(c, { className: 'mini' }, room.trumpSuit)).join('')}</div>` : ''}
    </div>`;
  }

  function getLastActionText(ctx) {
    const { room, notice } = ctx;
    if (notice) return notice;
    if (room.transition) {
      return room.transition.type === 'defense_success'
        ? '🛡️ Đỡ thành công! Sang vòng mới...'
        : '📥 Đã nhặt bài! Sang vòng mới...';
    }
    const last = room.log?.[room.log.length - 1];
    return last ? last.text : '';
  }

  function renderBattlefield(ctx) {
    const { room, playerId, selectedTargetId } = ctx;
    if (room.state === 'ended') {
      const winner = playerById(room, room.winnerId);
      return `<div class="winner-banner">
        <div class="winner-trophy">🏆</div>
        <div class="winner-title">${esc(winner?.name || 'Người thắng')} CHIẾN THẮNG!</div>
        ${room.can.startGame ? `<button id="tan-winner-rematch" class="btn btn-primary btn-lg" type="button">🃏 Chơi ván mới</button>` : ''}
      </div>`;
    }
    if (!room.table.length) {
      const attacker = playerById(room, room.attackerId);
      return `<div class="table-waiting">
        <span class="pulse-dot"></span>
        <span>${esc(attacker?.name || 'Người tấn')} đang mở bài...</span>
      </div>`;
    }
    const defender = playerById(room, room.defenderId);
    return `<div class="battlefield">
      ${room.table
        .map((pair) => {
          const canTarget = room.defenderId === playerId && !pair.defense;
          const selected = selectedTargetId === pair.id;
          return `<div class="pair ${canTarget ? 'pair-target' : ''} ${selected ? 'selected' : ''}" data-target-id="${esc(pair.id)}">
            <div class="slot">${cardHtml(pair.attack, {}, room.trumpSuit)}</div>
            <div class="slot">${pair.defense ? cardHtml(pair.defense, {}, room.trumpSuit) : `<span class="empty-slot">${defender ? esc(defender.name) : 'Đỡ'}</span>`}</div>
          </div>`;
        })
        .join('')}
    </div>`;
  }

  function renderSendOverlays(ctx) {
    const { room, playerId, showSendPicker, sendCardId, sendToId } = ctx;
    let html = '';
    const ps = room.pendingSend;
    if (ps && ps.toId === playerId) {
      html += `<div class="overlay" id="recv-overlay">
        <div class="modal">
          <h3>🤝 ${esc(ps.fromName)} gửi bài cho bạn</h3>
          <div class="modal-card">${cardHtml(ps.card, {}, room.trumpSuit)}</div>
          <div class="modal-actions">
            <button id="send-accept" class="btn btn-primary" type="button">Nhận</button>
            <button id="send-decline" class="btn btn-ghost" type="button">Từ chối</button>
          </div>
        </div>
      </div>`;
    } else if (ps && ps.fromId === playerId) {
      html += `<div class="overlay">
        <div class="modal">
          <h3>Đang chờ ${esc(ps.toName)}...</h3>
          <div class="modal-card">${cardHtml(ps.card, {}, room.trumpSuit)}</div>
          <div class="modal-actions">
            <button id="send-cancel-wait" class="btn btn-ghost" type="button">Hủy gửi</button>
          </div>
        </div>
      </div>`;
    }

    if (showSendPicker && !ps && room.can.sendableCardIds?.length) {
      const sendable = room.hand.filter((c) => room.can.sendableCardIds.includes(c.id));
      const activeCardId = sendCardId || sendable[0]?.id || null;
      const recipients = room.players.filter((p) => p.id !== playerId);
      html += `<div class="overlay" id="send-overlay">
        <div class="modal">
          <h3>🤝 Gửi bài</h3>
          <div class="modal-cards">
            ${sendable.map((c) => `<button type="button" class="send-card-pick ${activeCardId === c.id ? 'sel' : ''}" data-send-card="${esc(c.id)}">${cardHtml(c, {}, room.trumpSuit)}</button>`).join('')}
          </div>
          <p class="modal-hint">Gửi cho:</p>
          <div class="modal-recipients">
            ${recipients.map((p) => `<button type="button" class="btn ${sendToId === p.id ? 'btn-primary' : 'btn-ghost'}" data-send-to="${esc(p.id)}">${esc(p.name)}</button>`).join('')}
          </div>
          <div class="modal-actions">
            <button id="send-confirm" class="btn btn-primary" type="button" ${activeCardId && sendToId ? '' : 'disabled'}>Gửi</button>
            <button id="send-cancel" class="btn btn-ghost" type="button">Hủy</button>
          </div>
        </div>
      </div>`;
    }
    return html;
  }

  function render(ctx) {
    const { room, playerId, muted } = ctx;
    const attackIds = new Set(room.can.attackCardIds);
    const defCards = room.can.defenseTargetsByCard || {};
    const hasAnyPlayable = room.hand.some((c) => attackIds.has(c.id) || Boolean(defCards[c.id]));
    const isDefender = room.defenderId === playerId;
    const isAttacker = room.attackerId === playerId;

    const myIndex = room.players.findIndex((p) => p.id === playerId);
    const n = room.players.length;
    let opponentLeft = null;
    let opponentTop = null;
    let opponentRight = null;
    if (myIndex === -1) {
      opponentLeft = room.players[0] || null;
      opponentTop = room.players[1] || null;
      opponentRight = room.players[2] || null;
    } else if (n === 2) {
      opponentTop = room.players[(myIndex + 1) % n];
    } else if (n === 3) {
      opponentLeft = room.players[(myIndex + 1) % n];
      opponentRight = room.players[(myIndex + 2) % n];
    } else if (n === 4) {
      opponentLeft = room.players[(myIndex + 1) % n];
      opponentTop = room.players[(myIndex + 2) % n];
      opponentRight = room.players[(myIndex + 3) % n];
    }

    const suitInfo = SUITS[room.trumpSuit] || { symbol: '', color: 'black' };
    const lastText = getLastActionText(ctx);

    return `
      <header class="topbar">
        <div class="room-title">
          <span class="game-badge badge-tan">🃏 TẤN LAS VEGAS</span>
          <span class="pill pill-code">Bàn ${esc(room.id)}</span>
          <span class="pill">Chủ: <strong class="suit-inline ${suitInfo.color}">${esc(suitInfo.symbol)} ${esc(room.trumpSuitName)}</strong></span>
        </div>
        <div class="button-row">
          <button id="toggle-mute" class="btn btn-icon" type="button" title="Bật/Tắt âm thanh">${muted ? '🔇' : '🔊'}</button>
          <button id="copy-link" class="btn btn-ghost hide-sm" type="button">🔗 Mời</button>
          <button id="leave-room-game" class="btn btn-danger" type="button">Rời bàn</button>
        </div>
      </header>

      <section class="game-layout-full">
        <div class="table-panel felt-tan ${n === 4 ? 'table-4-players' : n === 3 ? 'table-3-players' : 'table-2-players'}">
          <div class="table-seat seat-top">${opponentTop ? renderPlayerChip(room, opponentTop, playerId) : ''}</div>
          ${n >= 3 ? `
            <div class="table-seat seat-left">${opponentLeft ? renderPlayerChip(room, opponentLeft, playerId) : ''}</div>
            <div class="table-seat seat-right">${opponentRight ? renderPlayerChip(room, opponentRight, playerId) : ''}</div>
          ` : ''}

          <div class="center-table">
            ${lastText && room.state === 'playing' ? `
              <div class="action-callout tan-callout">${esc(lastText)}</div>
            ` : ''}

            <div class="center-table-layout">
              <div class="table-piles">
                <div class="deck-pile">
                  ${room.stockCount > 0 ? `
                    <div class="stock-cards-visual">
                      <div class="deck-card-back pile-bottom-card"></div>
                      <div class="deck-card-back pile-mid-card"></div>
                      <div class="deck-card-back pile-top-card"><span class="stock-count-badge">${room.stockCount}</span></div>
                    </div>` : ''}
                  ${room.trumpCard ? `<div class="trump-card-visual">${cardHtml(room.trumpCard, { className: 'trump-card-rotated' }, room.trumpSuit)}</div>` : ''}
                </div>
              </div>
              <div class="battlefield-container">${renderBattlefield(ctx)}</div>
            </div>
          </div>

          <section class="hand-panel tan-hand-panel ${hasAnyPlayable ? 'my-turn-glow' : ''}">
            <div class="hand-bar-clean">
              <div class="my-uno-meta">
                ${isDefender && room.state === 'playing'
                  ? '<span class="tag tag-blue">🛡️ Bạn đang đỡ</span>'
                  : isAttacker && room.state === 'playing'
                    ? '<span class="tag tag-red">🗡️ Bạn tấn</span>'
                    : ''}
                <span class="tan-count-pill">${room.hand.length} lá</span>
              </div>

              <div class="uno-action-bar-inline">
                ${room.can.passAttack ? '<button id="pass-attack" class="btn btn-amber" type="button">Bỏ lượt</button>' : ''}
                ${room.can.pickUp ? '<button id="pick-up" class="btn btn-danger" type="button">Nhặt bài</button>' : ''}
                ${room.can.sendableCardIds?.length ? '<button id="send-card" class="btn btn-cyan" type="button">🤝 Gửi bài</button>' : ''}
                ${room.state === 'ended' && room.can.startGame ? '<button id="new-game" class="btn btn-primary" type="button">Ván mới</button>' : ''}
              </div>
            </div>

            <div class="hand">
              ${room.hand
                .map((c) => {
                  const playable = attackIds.has(c.id) || Boolean(defCards[c.id]);
                  return cardHtml(c, { button: true, playable, dimmed: hasAnyPlayable && !playable }, room.trumpSuit);
                })
                .join('')}
            </div>
          </section>
        </div>
      </section>
      ${renderSendOverlays(ctx)}
    `;
  }

  function wire(ctx) {
    const { room, playerId, emit, setState } = ctx;

    document.querySelector('#pass-attack')?.addEventListener('click', () => emit('tan:pass'));
    document.querySelector('#pick-up')?.addEventListener('click', () => emit('tan:pickUp'));
    document.querySelector('#new-game')?.addEventListener('click', () => emit('room:start'));
    document.querySelector('#tan-winner-rematch')?.addEventListener('click', () => emit('room:start'));

    document.querySelectorAll('[data-target-id]').forEach((el) => {
      el.addEventListener('click', () => {
        if (room.defenderId !== playerId) return;
        setState({ selectedTargetId: el.dataset.targetId });
      });
    });

    document.querySelectorAll('[data-card-id]').forEach((el) => {
      el.addEventListener('click', () => {
        const cardId = el.dataset.cardId;
        if (room.can.attackCardIds.includes(cardId)) {
          window.VegasSound.playCardSlap();
          el.classList.add('playing');
          emit('tan:attack', { cardId });
          return;
        }
        const targets = room.can.defenseTargetsByCard?.[cardId];
        if (targets?.length) {
          const targetPairId = targets.includes(ctx.selectedTargetId) ? ctx.selectedTargetId : targets[0];
          setState({ selectedTargetId: null }, false);
          window.VegasSound.playCardSlap();
          el.classList.add('playing');
          emit('tan:defense', { cardId, targetPairId });
          return;
        }
      });
    });

    document.querySelector('#send-card')?.addEventListener('click', () => {
      setState({ showSendPicker: true, sendCardId: null, sendToId: null });
    });
    document.querySelectorAll('[data-send-card]').forEach((el) => {
      el.addEventListener('click', () => setState({ sendCardId: el.dataset.sendCard }));
    });
    document.querySelectorAll('[data-send-to]').forEach((el) => {
      el.addEventListener('click', () => setState({ sendToId: el.dataset.sendTo }));
    });
    document.querySelector('#send-confirm')?.addEventListener('click', () => {
      const sendable = room.hand.filter((c) => room.can.sendableCardIds.includes(c.id));
      const cardId = ctx.sendCardId || sendable[0]?.id;
      const toId = ctx.sendToId;
      if (!cardId || !toId) return;
      setState({ showSendPicker: false, sendCardId: null, sendToId: null }, false);
      emit('tan:proposeSend', { cardId, toId });
    });
    document.querySelector('#send-cancel')?.addEventListener('click', () => {
      setState({ showSendPicker: false, sendCardId: null, sendToId: null });
    });
    document.querySelector('#send-cancel-wait')?.addEventListener('click', () => emit('tan:cancelSend'));
    document.querySelector('#send-accept')?.addEventListener('click', () => emit('tan:respondSend', { accept: true }));
    document.querySelector('#send-decline')?.addEventListener('click', () => emit('tan:respondSend', { accept: false }));
  }

  return { cardHtml, render, wire };
})();
