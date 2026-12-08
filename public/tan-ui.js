/* Tấn Vegas Table UI Module */
window.TanUI = (() => {
  const SUITS = {
    S: { name: 'Bích', symbol: '♠', color: 'black' },
    C: { name: 'Chuồn', symbol: '♣', color: 'black' },
    D: { name: 'Rô', symbol: '♦', color: 'red' },
    H: { name: 'Cơ', symbol: '♥', color: 'red' },
  };

  function cardHtml(card, options = {}, trumpSuit = null) {
    if (!card) return '';
    const suit = SUITS[card.suit] || { symbol: card.suit, color: 'black' };
    const classes = [
      'pcard',
      suit.color,
      trumpSuit && card.suit === trumpSuit ? 'trump' : '',
      options.playable ? 'playable' : '',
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

  function esc(v) {
    return String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function playerById(room, id) {
    return room?.players.find((p) => p.id === id) || null;
  }

  function roleTags(room, player, myId) {
    const tags = [];
    if (player.id === room.winnerId) tags.push('<span class="tag tag-green">🏆 Thắng</span>');
    if (player.id === room.attackerId && room.state === 'playing') tags.push('<span class="tag tag-red">🗡️ Tấn</span>');
    if (player.id === room.defenderId && room.state === 'playing') tags.push('<span class="tag tag-blue">🛡️ Đỡ</span>');
    if (player.id === myId) tags.push('<span class="tag tag-gold">Bạn</span>');
    if (player.isBot) tags.push('<span class="tag tag-purple">🤖 Bot</span>');
    if (player.isHost) tags.push('<span class="tag">Chủ bàn</span>');
    if (!player.connected) tags.push('<span class="tag tag-muted">Offline</span>');
    return tags.join('');
  }

  function renderPlayerChip(room, player, myId) {
    const isTeammate = player.id === room.teammateId;
    const reveal = isTeammate && Array.isArray(room.teammateHand) ? room.teammateHand : null;
    const isActiveTurn =
      room.state === 'playing' &&
      (player.id === room.attackerId || player.id === room.defenderId);
    const classes = [
      'player-chip',
      player.id === myId ? 'me' : '',
      isTeammate ? 'teammate' : '',
      isActiveTurn ? 'active-seat' : '',
      !player.connected ? 'offline' : '',
    ]
      .filter(Boolean)
      .join(' ');
    return `<div class="${classes}" data-seat-player="${esc(player.id)}">
      <div class="chip-line">
        <span class="player-name">${esc(player.name)}${isTeammate ? ' 🤝' : ''}</span>
        <span class="hand-count">${player.handCount} lá</span>
      </div>
      <div class="seat-meta">${roleTags(room, player, myId)}</div>
      ${reveal ? `<div class="chip-hand">${reveal.map((c) => cardHtml(c, { className: 'mini' }, room.trumpSuit)).join('')}</div>` : ''}
    </div>`;
  }

  function getNoticeText(ctx) {
    const { room, playerId, selectedTargetId, notice } = ctx;
    if (notice) return notice;
    if (room.state === 'ended') {
      const w = playerById(room, room.winnerId);
      return `🏆 ${w?.name || 'Người chơi'} đã hết bài và chiến thắng!`;
    }
    if (room.transition) {
      return room.transition.type === 'defense_success'
        ? '🛡️ Đỡ thành công! Chuẩn bị bốc bài & qua vòng mới...'
        : '📥 Đã nhặt bài. Chuẩn bị bốc bài & qua vòng mới...';
    }
    const attackIds = new Set(room.can.attackCardIds);
    const defCards = room.can.defenseTargetsByCard || {};
    const isDefender = room.defenderId === playerId;
    const hasPlayable = room.hand.some((c) => attackIds.has(c.id) || Boolean(defCards[c.id]));
    const allDefended = room.table.length > 0 && room.table.every((p) => Boolean(p.defense));

    if (!hasPlayable) {
      if (isDefender) {
        if (room.table.length > 0 && !allDefended) {
          return 'Không có lá đỡ phù hợp — hãy bấm Nhặt bài.';
        }
        return 'Đang chờ đối thủ tấn hoặc bỏ lượt...';
      }
      if (room.table.length > 0) {
        return room.passedAttackers.includes(playerId)
          ? 'Bạn đã bỏ lượt. Đợi người khác tấn hoặc đỡ.'
          : 'Hết lá tấn phù hợp — hãy bấm Bỏ lượt.';
      }
      const atk = playerById(room, room.attackerId);
      return `Đang chờ ${atk?.name || 'người tấn'} mở bài...`;
    }

    if (isDefender) {
      return selectedTargetId
        ? 'Chọn lá bài sáng trên tay để đỡ cặp đang chọn.'
        : 'Chọn lá bài sáng để đỡ (hoặc chạm vào cặp bài muốn đỡ trước).';
    }
    return room.table.length === 0
      ? 'Lượt của bạn! Chọn bất kỳ lá bài nào để tấn mở đầu.'
      : 'Bạn có lá cùng số — có thể tấn thêm hoặc bấm Bỏ lượt.';
  }

  function renderTurnOrder(room, myId) {
    if (room.state !== 'playing' || !room.players.length) return '';
    const startIdx = room.players.findIndex((p) => p.id === room.attackerId);
    if (startIdx < 0) return '';
    const n = room.players.length;
    const ordered = [];
    for (let k = 0; k < n; k++) ordered.push(room.players[(startIdx + k) % n]);
    const seq = ordered
      .map((p) => {
        const icon = p.id === room.attackerId ? '🗡️ ' : p.id === room.defenderId ? '🛡️ ' : '';
        return `<span class="turn-name ${p.id === myId ? 'me' : ''}">${icon}${esc(p.name)}</span>`;
      })
      .join('<span class="turn-arrow">→</span>');
    return `<div class="turn-order"><span class="turn-label">Thứ tự:</span> ${seq}</div>`;
  }

  function renderBattlefield(ctx) {
    const { room, playerId, selectedTargetId } = ctx;
    if (room.state === 'ended') {
      const winner = playerById(room, room.winnerId);
      return `<div class="winner-banner">
        <div class="winner-trophy">🏆</div>
        <div class="winner-title">${esc(winner?.name || 'Người thắng')} CHIẾN THẮNG!</div>
        <div class="winner-sub">Đã đánh hết bài trên tay</div>
        ${room.can.startGame ? `<button id="tan-winner-rematch" class="btn btn-primary" type="button">Chơi ván mới</button>` : ''}
      </div>`;
    }
    if (!room.table.length) {
      const attacker = playerById(room, room.attackerId);
      return `<div class="table-waiting">
        <span class="pulse-dot"></span>
        <span>${esc(attacker?.name || 'Người tấn')} đang chọn lá mở đầu...</span>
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
          <h3>🤝 ${esc(ps.fromName)} muốn gửi bài cho bạn</h3>
          <div class="modal-card">${cardHtml(ps.card, {}, room.trumpSuit)}</div>
          <div class="modal-actions">
            <button id="send-accept" class="btn btn-primary" type="button">Đồng ý nhận</button>
            <button id="send-decline" class="btn btn-ghost" type="button">Từ chối</button>
          </div>
        </div>
      </div>`;
    } else if (ps && ps.fromId === playerId) {
      html += `<div class="overlay">
        <div class="modal">
          <h3>Đang chờ ${esc(ps.toName)} trả lời…</h3>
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
          <p class="modal-hint">Chọn lá bài muốn gửi:</p>
          <div class="modal-cards">
            ${sendable.map((c) => `<button type="button" class="send-card-pick ${activeCardId === c.id ? 'sel' : ''}" data-send-card="${esc(c.id)}">${cardHtml(c, {}, room.trumpSuit)}</button>`).join('')}
          </div>
          <p class="modal-hint">Chọn người nhận:</p>
          <div class="modal-recipients">
            ${recipients.map((p) => `<button type="button" class="btn ${sendToId === p.id ? 'btn-primary' : 'btn-ghost'}" data-send-to="${esc(p.id)}">${esc(p.name)}</button>`).join('')}
          </div>
          <div class="modal-actions">
            <button id="send-confirm" class="btn btn-primary" type="button" ${activeCardId && sendToId ? '' : 'disabled'}>Gửi ngay</button>
            <button id="send-cancel" class="btn btn-ghost" type="button">Hủy</button>
          </div>
        </div>
      </div>`;
    }
    return html;
  }

  function render(ctx) {
    const { room, playerId, isDesktop, muted } = ctx;
    const me = playerById(room, playerId);
    const noticeText = getNoticeText(ctx);
    const attackIds = new Set(room.can.attackCardIds);
    const defCards = room.can.defenseTargetsByCard || {};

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

    const modeBadge =
      room.targetPlayers === 2
        ? 'Đấu đôi'
        : room.targetPlayers === 3
          ? 'Bàn 3'
          : room.noTeammate
            ? 'Bàn 4 (Cá nhân)'
            : 'Bàn 4 (Chéo cánh)';

    const actionsHtml = `
      <button id="pass-attack" class="btn btn-amber" type="button" ${room.can.passAttack ? '' : 'disabled'}>Bỏ lượt</button>
      <button id="pick-up" class="btn btn-danger" type="button" ${room.can.pickUp ? '' : 'disabled'}>Nhặt bài</button>
      ${room.can.sendableCardIds?.length ? '<button id="send-card" class="btn btn-cyan" type="button">🤝 Gửi bài</button>' : ''}
      ${room.state === 'ended' && room.can.startGame ? '<button id="new-game" class="btn btn-primary" type="button">Ván mới</button>' : ''}
    `;

    return `
      <header class="topbar">
        <div class="room-title">
          <span class="game-badge badge-tan">🃏 TẤN LAS VEGAS</span>
          <span class="pill pill-code">Bàn ${esc(room.id)}</span>
          <span class="pill">${modeBadge}</span>
        </div>
        <div class="button-row">
          <button id="toggle-mute" class="btn btn-icon" type="button" title="Bật/Tắt âm thanh">${muted ? '🔇' : '🔊'}</button>
          <button id="copy-link" class="btn btn-ghost hide-sm" type="button">🔗 Mời bạn</button>
          <button id="leave-room-game" class="btn btn-danger" type="button">Rời bàn</button>
        </div>
      </header>

      <section class="game-layout">
        <div class="table-panel felt-tan ${n === 4 ? 'table-4-players' : n === 3 ? 'table-3-players' : 'table-2-players'}">
          <div class="table-seat seat-top">${opponentTop ? renderPlayerChip(room, opponentTop, playerId) : ''}</div>
          ${n >= 3 ? `
            <div class="table-seat seat-left">${opponentLeft ? renderPlayerChip(room, opponentLeft, playerId) : ''}</div>
            <div class="table-seat seat-right">${opponentRight ? renderPlayerChip(room, opponentRight, playerId) : ''}</div>
          ` : ''}
          <div class="table-seat seat-bottom">${me ? renderPlayerChip(room, me, playerId) : ''}</div>

          <div class="game-status-bar">
            <div class="status-item"><span>Chủ:</span> <strong class="suit-icon ${room.trumpSuit === 'H' || room.trumpSuit === 'D' ? 'red' : ''}">${esc(room.trumpSuitName)} ${esc(SUITS[room.trumpSuit]?.symbol || '')}</strong></div>
            <div class="status-item"><span>Nọc:</span> <strong>${room.stockCount}</strong></div>
            <div class="status-item"><span>Bỏ:</span> <strong>${room.discardCount}</strong></div>
            <div class="status-item"><span>Vòng:</span> <strong>${room.round || 0}</strong></div>
            <div class="status-item"><span>Lượt:</span> <strong>${room.table.length}/${room.attackLimit}</strong></div>
          </div>

          <div class="center-table">
            ${renderTurnOrder(room, playerId)}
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
                ${room.discardCount > 0 ? `
                  <div class="discard-pile">
                    <div class="discard-cards-stack">
                      <div class="deck-card-back discard-bottom-card"></div>
                      <div class="deck-card-back discard-top-card"><span class="discard-count-badge">${room.discardCount}</span></div>
                    </div>
                  </div>` : ''}
              </div>
              <div class="battlefield-container">${renderBattlefield(ctx)}</div>
            </div>
          </div>

          <section class="hand-panel">
            <div class="hand-title">
              <span>Bài trên tay (${room.hand.length} lá)</span>
              <div class="quick-emojis">
                ${['🔥', '😂', '😱', '👏', '💀'].map((em) => `<button type="button" class="emoji-btn" data-emoji="${em}">${em}</button>`).join('')}
              </div>
            </div>
            <div class="hand">
              ${room.hand.map((c) => cardHtml(c, { button: true, playable: attackIds.has(c.id) || Boolean(defCards[c.id]) }, room.trumpSuit)).join('')}
            </div>
            ${!isDesktop ? `
              <div class="actions">${actionsHtml}</div>
              <div class="notice">${esc(noticeText)}</div>
            ` : ''}
          </section>
        </div>

        <aside class="side-panel">
          <div class="trump-box">
            ${room.trumpCard ? cardHtml(room.trumpCard, {}, room.trumpSuit) : '<div class="empty-trump">Hết nọc</div>'}
            <div class="stats">
              <div>Chất chủ: <strong>${esc(room.trumpSuitName)} ${esc(SUITS[room.trumpSuit]?.symbol || '')}</strong></div>
              <div>Nọc: <strong>${room.stockCount}</strong> lá</div>
              <div>Bỏ: <strong>${room.discardCount}</strong> lá</div>
              <div>Vòng: <strong>${room.round || 0}</strong></div>
              <div>Tấn: <strong>${room.table.length}/${room.attackLimit}</strong></div>
            </div>
          </div>

          ${isDesktop ? `
            <div class="side-actions-panel">
              <div class="notice-box">${esc(noticeText)}</div>
              <div class="actions vertical-actions">${actionsHtml}</div>
            </div>
          ` : ''}

          <div class="log">
            <h3>Diễn biến</h3>
            <ul class="log-list">
              ${room.log.slice().reverse().map((item) => `<li>${esc(item.text)}</li>`).join('')}
            </ul>
          </div>
        </aside>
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
        setState({ notice: 'Lá này chưa đánh được ở lượt hiện tại.' });
      });
    });

    // Send card modals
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
