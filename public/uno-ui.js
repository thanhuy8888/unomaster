/* UNO Full Extension +10 — Clean, Spacious, Joyful UI */
window.UnoUI = (() => {
  const COLOR_META = {
    red: { name: 'Đỏ', hex: '#ef4444' },
    yellow: { name: 'Vàng', hex: '#facc15' },
    green: { name: 'Xanh lá', hex: '#22c55e' },
    blue: { name: 'Xanh dương', hex: '#3b82f6' },
  };

  function esc(v) {
    return String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function cardMeta(card) {
    if (!card) return { corner: '', center: '', sub: '', extraClass: '' };
    switch (card.value) {
      case 'skip':
        return { corner: '⊘', center: '⊘', sub: 'CẤM', extraClass: 'ucard-action' };
      case 'reverse':
        return { corner: '⇄', center: '⇄', sub: 'ĐỔI', extraClass: 'ucard-action' };
      case 'skip_all':
        return { corner: '⊘⊘', center: '⊘⊘', sub: 'CẤM HẾT', extraClass: 'ucard-ext' };
      case 'discard_all':
        return { corner: '⊞', center: '⊞', sub: 'BỎ HẾT', extraClass: 'ucard-ext' };
      case 'draw2':
        return { corner: '+2', center: '+2', sub: '', extraClass: 'ucard-draw' };
      case 'draw4_color':
        return { corner: '+4', center: '+4', sub: 'MÀU', extraClass: 'ucard-draw ucard-hot' };
      case 'wild':
        return { corner: '✦', center: '', sub: 'ĐỔI MÀU', extraClass: 'ucard-wild-quad' };
      case 'wild_draw4':
        return { corner: '+4', center: '+4', sub: 'WILD', extraClass: 'ucard-wild-draw' };
      case 'wild_draw6':
        return { corner: '+6', center: '+6', sub: 'MEGA', extraClass: 'ucard-wild-6' };
      case 'wild_draw10':
        return { corner: '+10', center: '+10', sub: 'NO MERCY', extraClass: 'ucard-wild-10' };
      case 'wild_reverse_draw4':
        return { corner: '⇄+4', center: '⇄+4', sub: 'WILD', extraClass: 'ucard-wild-rev4' };
      case 'wild_color_roulette':
        return { corner: '🎡', center: '🎡', sub: 'ROULETTE', extraClass: 'ucard-wild-roulette' };
      default:
        return { corner: card.value, center: card.value, sub: '', extraClass: 'ucard-num' };
    }
  }

  function unoCardHtml(card, options = {}) {
    if (!card) return '';
    const m = cardMeta(card);
    const classes = [
      'ucard',
      `ucard-${card.color}`,
      m.extraClass,
      options.playable ? 'playable' : '',
      options.dimmed ? 'dimmed' : '',
      options.isDrawn ? 'just-drawn' : '',
      options.className || '',
    ]
      .filter(Boolean)
      .join(' ');
    const tag = options.button ? 'button' : 'div';
    const attrs = options.button
      ? `type="button" data-uno-card="${esc(card.id)}" data-uno-color="${esc(card.color)}" data-uno-val="${esc(card.value)}"`
      : '';

    const centerContent =
      card.value === 'wild'
        ? `<span class="wild-wheel"><i></i><i></i><i></i><i></i></span>`
        : `<span class="ucard-center-val">${esc(m.center)}</span>${m.sub ? `<span class="ucard-sub">${esc(m.sub)}</span>` : ''}`;

    return `<${tag} class="${classes}" ${attrs}>
      <span class="ucard-pip tl">${esc(m.corner)}</span>
      <span class="ucard-oval">${centerContent}</span>
      <span class="ucard-pip br">${esc(m.corner)}</span>
    </${tag}>`;
  }

  function renderOpponentCard(room, p) {
    const isTurn = room.state === 'playing' && room.currentTurnId === p.id && !p.eliminated;
    const isCatchable = room.can.catchablePlayerIds?.includes(p.id);
    const showMercy = room.rules.mercyRule && !p.eliminated && p.handCount >= 15;
    const mercyPct = showMercy ? Math.min(100, Math.round((p.handCount / room.mercyLimit) * 100)) : 0;

    const classes = [
      'uno-seat',
      isTurn ? 'is-turn' : '',
      p.eliminated ? 'is-eliminated' : '',
      p.isDanger ? 'is-danger' : '',
      !p.connected ? 'offline' : '',
    ]
      .filter(Boolean)
      .join(' ');

    return `<div class="${classes}" data-uno-player="${esc(p.id)}">
      <div class="uno-seat-top">
        <div class="uno-avatar">${p.eliminated ? '💀' : esc((p.name || '?')[0].toUpperCase())}</div>
        <div class="uno-seat-info">
          <div class="uno-seat-name">${esc(p.name)}</div>
          <div class="uno-seat-badges">
            ${p.eliminated
              ? '<span class="tag tag-danger">Bị loại</span>'
              : `<span class="uno-count ${p.handCount === 1 ? 'one-left' : ''} ${p.isDanger ? 'danger-count' : ''}">${p.handCount} lá</span>`}
            ${p.handCount === 1 && p.saidUno && !p.eliminated ? '<span class="tag tag-gold">UNO!</span>' : ''}
            ${isCatchable ? `<button type="button" class="btn-catch-mini" data-catch-uno="${esc(p.id)}">🚨 Bắt +2</button>` : ''}
            ${isTurn ? '<span class="tag tag-green">Đang đi</span>' : ''}
          </div>
        </div>
      </div>
      ${showMercy ? `
        <div class="mercy-bar" title="${p.handCount}/${room.mercyLimit} lá">
          <div class="mercy-fill ${p.isDanger ? 'danger' : ''}" style="width:${mercyPct}%"></div>
        </div>
      ` : ''}
    </div>`;
  }

  function getLastActionText(room) {
    if (room.lastEvent?.text) return room.lastEvent.text;
    const lastLog = room.log?.[room.log.length - 1];
    return lastLog ? lastLog.text : '';
  }

  function renderModals(ctx) {
    const { room, playerId, unoPendingWildCard, unoPendingSwapCard } = ctx;
    let html = '';

    const isRoulette = room.can.mustChooseRouletteColor;
    const isServerColor = room.can.mustChooseColor;
    if (unoPendingWildCard || isServerColor || isRoulette) {
      const title = isRoulette
        ? '🎡 Chọn màu Roulette'
        : unoPendingWildCard?.value === 'wild_draw10'
          ? '💣 Wild +10 — Chọn màu'
          : unoPendingWildCard?.value === 'wild_draw6'
            ? '⚡ Wild +6 — Chọn màu'
            : '🎨 Chọn màu mới';
      html += `<div class="overlay">
        <div class="modal uno-color-modal">
          <h3>${title}</h3>
          <div class="color-grid">
            <button type="button" class="color-choice cc-red" data-pick-color="red"><span>ĐỎ</span></button>
            <button type="button" class="color-choice cc-yellow" data-pick-color="yellow"><span>VÀNG</span></button>
            <button type="button" class="color-choice cc-green" data-pick-color="green"><span>XANH LÁ</span></button>
            <button type="button" class="color-choice cc-blue" data-pick-color="blue"><span>XANH DƯƠNG</span></button>
          </div>
          ${unoPendingWildCard ? `<div class="modal-actions"><button id="uno-cancel-wild" type="button" class="btn btn-ghost">Hủy</button></div>` : ''}
        </div>
      </div>`;
    }

    if (unoPendingSwapCard || room.can.mustChooseSwapTarget) {
      const targets = room.players.filter((p) => p.id !== playerId && !p.eliminated);
      html += `<div class="overlay">
        <div class="modal">
          <h3>🔀 Chọn người đổi bài</h3>
          <div class="swap-list">
            ${targets
              .map(
                (t) => `<button type="button" class="swap-target-btn" data-swap-target="${esc(t.id)}">
                  <span class="swap-name">${esc(t.name)}</span>
                  <span class="uno-count ${t.handCount <= 2 ? 'one-left' : ''}">${t.handCount} lá</span>
                </button>`
              )
              .join('')}
          </div>
          ${unoPendingSwapCard ? `<div class="modal-actions"><button id="uno-cancel-swap" type="button" class="btn btn-ghost">Hủy</button></div>` : ''}
        </div>
      </div>`;
    }

    return html;
  }

  function render(ctx) {
    const { room, playerId, muted, notice } = ctx;
    const me = room.players.find((p) => p.id === playerId);
    const cur = room.players.find((p) => p.id === room.currentTurnId);
    const playableSet = new Set(room.can.playableCardIds || []);
    const isMyTurn = room.state === 'playing' && room.currentTurnId === playerId && !room.pendingAction;

    const myIdx = room.players.findIndex((p) => p.id === playerId);
    const opponents = [];
    for (let step = 1; step < room.players.length; step++) {
      opponents.push(room.players[(myIdx + step) % room.players.length]);
    }

    const activeColorHex = COLOR_META[room.activeColor]?.hex || '#ef4444';
    const catchTargets = room.can.catchablePlayerIds || [];
    const lastText = notice || getLastActionText(room);

    return `
      <header class="topbar">
        <div class="room-title">
          <span class="game-badge badge-uno">🔥 UNO +10</span>
          <span class="pill pill-code">Bàn ${esc(room.id)}</span>
        </div>
        <div class="button-row">
          <button id="toggle-mute" class="btn btn-icon" type="button" title="Bật/Tắt âm thanh">${muted ? '🔇' : '🔊'}</button>
          <button id="copy-link" class="btn btn-ghost hide-sm" type="button">🔗 Mời</button>
          <button id="leave-room-game" class="btn btn-danger" type="button">Rời bàn</button>
        </div>
      </header>

      <section class="game-layout-full">
        <div class="table-panel uno-table color-aura-${esc(room.activeColor)}" style="--active-color:${activeColorHex}">
          <div class="uno-opponents-row">
            ${opponents.map((p) => renderOpponentCard(room, p)).join('')}
          </div>

          <div class="uno-arena">
            <div class="uno-status-strip">
              <div class="uno-color-pill">
                <span class="color-dot dot-${esc(room.activeColor)}"></span>
                <strong>${esc(room.activeColorName)}</strong>
                <span class="strip-sep">•</span>
                <span>${room.direction === 1 ? '↻ Thuận' : '↺ Ngược'}</span>
              </div>
            </div>

            ${room.pendingDraw > 0 ? `
              <div class="stack-alert-banner ${room.pendingDraw >= 10 ? 'mega' : ''}">
                <span>🔥 CỘNG DỒN</span>
                <strong>+${room.pendingDraw} LÁ</strong>
              </div>
            ` : ''}

            ${lastText && room.state === 'playing' ? `
              <div class="action-callout" key="${esc(room.lastEvent?.id || room.turnCount)}">
                <span>${esc(lastText)}</span>
                ${Array.isArray(room.lastEvent?.revealed) && room.lastEvent.revealed.length ? `
                  <div class="roulette-strip">
                    ${room.lastEvent.revealed.map((c) => unoCardHtml(c, { className: 'ucard-mini' })).join('')}
                  </div>
                ` : ''}
              </div>
            ` : ''}

            ${room.state === 'ended' ? `
              <div class="winner-banner uno-winner">
                <div class="winner-trophy">🏆</div>
                <div class="winner-title">${esc(room.players.find((p) => p.id === room.winnerId)?.name || 'Người thắng')} CHIẾN THẮNG!</div>
                ${room.can.startGame ? `<button id="uno-rematch" class="btn btn-uno btn-lg" type="button">🔥 Chơi ván mới</button>` : ''}
              </div>
            ` : `
              <div class="uno-piles">
                <button id="uno-draw-pile" type="button" class="uno-draw-deck ${room.can.draw ? 'can-draw' : ''} ${room.pendingDraw > 0 && isMyTurn ? 'penalty-pulse' : ''}" ${room.can.draw ? '' : 'disabled'}>
                  <div class="uno-back-stack">
                    <div class="uno-card-back b1"></div>
                    <div class="uno-card-back b2"></div>
                    <div class="uno-card-back b3">
                      <span class="uno-back-logo">UNO</span>
                      <span class="uno-back-ext">${room.pendingDraw > 0 && isMyTurn ? `+${room.pendingDraw}` : room.drawPileCount}</span>
                    </div>
                  </div>
                  <span class="draw-cta">${room.pendingDraw > 0 && isMyTurn ? `Rút +${room.pendingDraw}` : 'Rút bài'}</span>
                </button>

                <div class="uno-discard-pile">
                  ${(room.recentDiscards || []).slice(0, -1).map((c, idx) => `
                    <div class="discard-under under-${idx}">${unoCardHtml(c)}</div>
                  `).join('')}
                  <div class="discard-top">${unoCardHtml(room.topCard)}</div>
                </div>
              </div>
            `}
          </div>

          <section class="hand-panel uno-hand-panel ${isMyTurn ? 'my-turn-glow' : ''}">
            <div class="hand-bar-clean">
              <div class="my-uno-meta">
                ${isMyTurn
                  ? `<span class="turn-spotlight">⚡ LƯỢT CỦA BẠN</span>`
                  : me?.eliminated
                    ? `<span class="tag tag-danger">💀 Bạn đã bị loại</span>`
                    : `<span class="turn-waiting-chip">Lượt của <strong>${esc(cur?.name || '...')}</strong></span>`}
                <span class="uno-count big-count ${me?.handCount === 1 ? 'one-left' : ''} ${me?.isDanger ? 'danger-count' : ''}">
                  ${room.hand.length}${room.rules.mercyRule && room.hand.length >= 15 ? `/${room.mercyLimit}` : ''} lá
                </span>
                ${me?.saidUno ? '<span class="tag tag-gold">UNO!</span>' : ''}
              </div>

              <div class="uno-action-bar-inline">
                ${room.can.draw && room.pendingDraw > 0 ? `<button id="uno-btn-draw" type="button" class="btn btn-danger">💥 Rút +${room.pendingDraw}</button>` : ''}
                ${room.can.pass ? `<button id="uno-btn-pass" type="button" class="btn btn-amber">⏭️ Bỏ lượt</button>` : ''}
                ${room.can.callUno ? `<button id="uno-btn-shout" type="button" class="btn btn-uno-shout ready">📢 UNO!</button>` : ''}
                ${catchTargets.length > 0 ? `<button id="uno-btn-catch" type="button" class="btn btn-danger pulse-btn" data-catch-uno="${esc(catchTargets[0])}">🚨 BẮT UNO (+2)</button>` : ''}
                ${room.state === 'ended' && room.can.startGame ? `<button id="uno-btn-new" type="button" class="btn btn-uno">Ván mới</button>` : ''}
              </div>
            </div>

            <div class="uno-hand">
              ${room.hand
                .map((c) => {
                  const playable = playableSet.has(c.id);
                  return unoCardHtml(c, {
                    button: true,
                    playable,
                    dimmed: isMyTurn && !playable,
                    isDrawn: room.drawnCardId === c.id,
                  });
                })
                .join('')}
            </div>
          </section>
        </div>
      </section>
      ${renderModals(ctx)}
    `;
  }

  function wire(ctx) {
    const { room, emit, setState } = ctx;

    const triggerDraw = () => {
      if (!room.can.draw) return;
      window.VegasSound.playDraw();
      emit('uno:draw');
    };

    document.querySelector('#uno-draw-pile')?.addEventListener('click', triggerDraw);
    document.querySelector('#uno-btn-draw')?.addEventListener('click', triggerDraw);
    document.querySelector('#uno-btn-pass')?.addEventListener('click', () => emit('uno:pass'));
    document.querySelector('#uno-btn-shout')?.addEventListener('click', () => {
      window.VegasSound.playUnoShout();
      emit('uno:callUno');
    });
    document.querySelector('#uno-rematch')?.addEventListener('click', () => emit('room:start'));
    document.querySelector('#uno-btn-new')?.addEventListener('click', () => emit('room:start'));

    document.querySelectorAll('[data-catch-uno]').forEach((btn) => {
      btn.addEventListener('click', () => {
        window.VegasSound.playStackImpact(false);
        emit('uno:catchUno', { targetId: btn.dataset.catchUno });
      });
    });

    const playableSet = new Set(room.can.playableCardIds || []);
    document.querySelectorAll('[data-uno-card]').forEach((el) => {
      el.addEventListener('click', () => {
        const cardId = el.dataset.unoCard;
        const cardColor = el.dataset.unoColor;
        const cardVal = el.dataset.unoVal;
        if (!playableSet.has(cardId)) return;

        if (room.hand.length === 1) {
          window.VegasSound.playWin();
          emit('uno:playCard', { cardId, chosenColor: room.activeColor });
          return;
        }

        if (cardColor === 'wild' && cardVal !== 'wild_color_roulette') {
          setState({ unoPendingWildCard: { id: cardId, value: cardVal } });
          return;
        }

        const aliveOthers = room.players.filter((p) => p.id !== room.playerId && !p.eliminated);
        if (cardVal === '7' && room.rules.sevenZeroRule && aliveOthers.length >= 2) {
          setState({ unoPendingSwapCard: { id: cardId } });
          return;
        }

        window.VegasSound.playCardSlap();
        el.classList.add('playing');
        emit('uno:playCard', { cardId });
      });
    });

    document.querySelectorAll('[data-pick-color]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const color = btn.dataset.pickColor;
        if (ctx.unoPendingWildCard) {
          const card = ctx.unoPendingWildCard;
          setState({ unoPendingWildCard: null }, false);
          if (['wild_draw6', 'wild_draw10'].includes(card.value)) {
            window.VegasSound.playStackImpact(true);
          } else {
            window.VegasSound.playSpecial();
          }
          emit('uno:playCard', { cardId: card.id, chosenColor: color });
        } else {
          window.VegasSound.playSpecial();
          emit('uno:chooseColor', { color });
        }
      });
    });

    document.querySelector('#uno-cancel-wild')?.addEventListener('click', () => {
      setState({ unoPendingWildCard: null });
    });

    document.querySelectorAll('[data-swap-target]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetPlayerId = btn.dataset.swapTarget;
        window.VegasSound.playSpecial();
        if (ctx.unoPendingSwapCard) {
          const card = ctx.unoPendingSwapCard;
          setState({ unoPendingSwapCard: null }, false);
          emit('uno:playCard', { cardId: card.id, targetPlayerId });
        } else {
          emit('uno:chooseSwap', { targetPlayerId });
        }
      });
    });

    document.querySelector('#uno-cancel-swap')?.addEventListener('click', () => {
      setState({ unoPendingSwapCard: null });
    });
  }

  return { unoCardHtml, render, wire };
})();
