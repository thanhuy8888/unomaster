/* UNO Full Extension +10 (No Mercy Edition) Table UI Module */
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
        return { corner: '⊘', center: '⊘', sub: 'SKIP', extraClass: 'ucard-action' };
      case 'reverse':
        return { corner: '⇄', center: '⇄', sub: 'REV', extraClass: 'ucard-action' };
      case 'skip_all':
        return { corner: '⊘⊘', center: '⊘⊘', sub: 'ALL', extraClass: 'ucard-ext' };
      case 'discard_all':
        return { corner: '⊞', center: '⊞', sub: 'BỎ HẾT', extraClass: 'ucard-ext' };
      case 'draw2':
        return { corner: '+2', center: '+2', sub: 'RÚT', extraClass: 'ucard-draw' };
      case 'draw4_color':
        return { corner: '+4', center: '+4', sub: 'MÀU', extraClass: 'ucard-draw ucard-hot' };
      case 'wild':
        return { corner: '✦', center: '', sub: 'WILD', extraClass: 'ucard-wild-quad' };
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

  function renderOpponentCard(room, p, myId) {
    const isTurn = room.state === 'playing' && room.currentTurnId === p.id && !p.eliminated;
    const isCatchable = room.can.catchablePlayerIds?.includes(p.id);
    const classes = [
      'uno-seat',
      p.id === myId ? 'is-me' : '',
      isTurn ? 'is-turn' : '',
      p.eliminated ? 'is-eliminated' : '',
      p.isDanger ? 'is-danger' : '',
      !p.connected ? 'offline' : '',
    ]
      .filter(Boolean)
      .join(' ');

    const mercyPct = room.rules.mercyRule ? Math.min(100, Math.round((p.handCount / room.mercyLimit) * 100)) : 0;

    return `<div class="${classes}" data-uno-player="${esc(p.id)}">
      <div class="uno-seat-top">
        <div class="uno-avatar">${p.eliminated ? '💀' : esc((p.name || '?')[0].toUpperCase())}</div>
        <div class="uno-seat-info">
          <div class="uno-seat-name">${esc(p.name)} ${p.isBot ? '<span class="mini-bot">BOT</span>' : ''}</div>
          <div class="uno-seat-badges">
            ${p.eliminated ? '<span class="tag tag-danger">Bị loại</span>' : `<span class="uno-count ${p.handCount === 1 ? 'one-left' : ''}">${p.handCount} lá</span>`}
            ${p.handCount === 1 && p.saidUno && !p.eliminated ? '<span class="tag tag-gold">UNO!</span>' : ''}
            ${isCatchable ? `<button type="button" class="btn-catch-mini" data-catch-uno="${esc(p.id)}">🚨 Bắt +2</button>` : ''}
            ${isTurn ? '<span class="tag tag-green">Lượt</span>' : ''}
          </div>
        </div>
      </div>
      ${room.rules.mercyRule && !p.eliminated ? `
        <div class="mercy-bar" title="Luật 25 lá loại (${p.handCount}/${room.mercyLimit})">
          <div class="mercy-fill ${p.isDanger ? 'danger' : ''}" style="width:${mercyPct}%"></div>
        </div>
      ` : ''}
    </div>`;
  }

  function getGuidance(ctx) {
    const { room, playerId, notice } = ctx;
    if (notice) return notice;
    if (room.state === 'ended') {
      const winner = room.players.find((p) => p.id === room.winnerId);
      return `🏆 ${winner?.name || 'Người chơi'} CHIẾN THẮNG!`;
    }
    const me = room.players.find((p) => p.id === playerId);
    if (me?.eliminated) {
      return '💀 Bạn đã vượt quá 25 lá và bị loại (No Mercy). Đang xem tiếp ván đấu...';
    }
    if (room.pendingAction) {
      const actor = room.players.find((p) => p.id === room.pendingAction.playerId);
      if (room.pendingAction.playerId === playerId) {
        if (room.pendingAction.type === 'color_roulette') return '🎡 Chọn 1 màu cho Color Roulette!';
        if (room.pendingAction.type === 'swap_hand') return '🔀 Chọn 1 đối thủ để đổi toàn bộ bài!';
        return '🎨 Chọn màu muốn đổi!';
      }
      return `Đang chờ ${actor?.name || 'người chơi'} chọn...`;
    }
    if (room.currentTurnId === playerId) {
      if (room.pendingDraw > 0) {
        return room.can.playableCardIds.length > 0
          ? `🔥 ĐANG CỘNG DỒN +${room.pendingDraw}! Đánh lá ≥ +${room.pendingDrawMin} để cộng dồn tiếp hoặc bấm Rút +${room.pendingDraw}!`
          : `💥 ĐANG CỘNG DỒN +${room.pendingDraw}! Không có lá đỡ — bấm Rút +${room.pendingDraw}!`;
      }
      if (room.drawnCardId) {
        return '✨ Lá vừa rút đánh được ngay! Bấm vào lá sáng để đánh hoặc bấm Bỏ lượt.';
      }
      return room.can.playableCardIds.length > 0
        ? 'Lượt của bạn! Chọn lá bài sáng để đánh (hoặc chạm nọc để rút).'
        : 'Không có lá phù hợp — hãy chạm Nọc để rút bài.';
    }
    const cur = room.players.find((p) => p.id === room.currentTurnId);
    return `Đang chờ lượt của ${cur?.name || '...'}...`;
  }

  function renderModals(ctx) {
    const { room, playerId, unoPendingWildCard, unoPendingSwapCard, showUnoRules } = ctx;
    let html = '';

    // 1. Color Picker Modal (client pre-pick for Wild OR server pending choose_color / color_roulette)
    const isRoulette = room.can.mustChooseRouletteColor;
    const isServerColor = room.can.mustChooseColor;
    if (unoPendingWildCard || isServerColor || isRoulette) {
      const title = isRoulette
        ? '🎡 Color Roulette — Chọn màu!'
        : unoPendingWildCard?.value === 'wild_draw10'
          ? '💣 Wild +10 — Chọn màu mới!'
          : unoPendingWildCard?.value === 'wild_draw6'
            ? '⚡ Wild +6 — Chọn màu mới!'
            : '🎨 Chọn màu muốn đổi';
      const hint = isRoulette
        ? 'Bạn sẽ phải rút từng lá từ nọc cho đến khi trúng màu bạn chọn!'
        : 'Màu tiếp theo trên bàn sẽ chuyển sang màu bạn chọn:';
      html += `<div class="overlay">
        <div class="modal uno-color-modal">
          <h3>${title}</h3>
          <p class="modal-hint">${hint}</p>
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

    // 2. Swap Hand Modal (for card 7 with 7-0 rule)
    if (unoPendingSwapCard || room.can.mustChooseSwapTarget) {
      const targets = room.players.filter((p) => p.id !== playerId && !p.eliminated);
      html += `<div class="overlay">
        <div class="modal">
          <h3>🔀 Lá 7 — Chọn người ĐỔI BÀI!</h3>
          <p class="modal-hint">Toàn bộ bài trên tay bạn sẽ hoán đổi với người được chọn:</p>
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

    // 3. Rules Reference Modal
    if (showUnoRules) {
      html += `<div class="overlay" id="uno-rules-overlay">
        <div class="modal modal-wide">
          <h3>📖 Luật UNO Full Extension +10 (No Mercy)</h3>
          <div class="rules-grid">
            <div class="rule-item"><strong>🔥 Cộng dồn (+2 / +4 / +6 / +10)</strong><span>Khi bị dồn rút, bạn được đánh lá rút có giá trị <b>lớn hơn hoặc bằng</b> để đẩy tổng hình phạt sang người kế tiếp!</span></div>
            <div class="rule-item"><strong>💣 Wild +6 &amp; Wild +10</strong><span>Đổi màu và cộng ngay +6 hoặc +10 vào chuỗi cộng dồn! Chỉ Wild +10 mới đè được +10!</span></div>
            <div class="rule-item"><strong>⚡ +4 Cùng màu &amp; Wild Đổi chiều +4</strong><span>+4 cùng màu đánh theo màu/cộng dồn. Wild ⇄+4 đảo chiều và cộng +4 theo chiều mới.</span></div>
            <div class="rule-item"><strong>⊘⊘ Cấm tất cả (Skip All)</strong><span>Cấm toàn bộ đối thủ — bạn được đi tiếp lượt ngay lập tức!</span></div>
            <div class="rule-item"><strong>⊞ Bỏ hết màu (Discard All)</strong><span>Thả 1 phát bỏ sạch toàn bộ lá bài cùng màu đó trên tay!</span></div>
            <div class="rule-item"><strong>🎡 Wild Color Roulette</strong><span>Người kế tiếp phải chọn 1 màu rồi rút liên tục cho đến khi lật đúng lá màu đó và mất lượt!</span></div>
            <div class="rule-item"><strong>🔀 Luật 7-0</strong><span>Đánh <b>7</b> chọn 1 người đổi toàn bộ bài. Đánh <b>0</b> cả bàn xoay bài theo chiều chơi!</span></div>
            <div class="rule-item"><strong>💀 Luật Nhân Từ (25 lá)</strong><span>Cầm từ <b>25 lá trở lên</b> lập tức bị loại khỏi ván! Người cuối cùng còn sống (hoặc hết bài trước) thắng!</span></div>
          </div>
          <div class="modal-actions">
            <button id="uno-close-rules" type="button" class="btn btn-primary">Đã hiểu!</button>
          </div>
        </div>
      </div>`;
    }

    return html;
  }

  function render(ctx) {
    const { room, playerId, isDesktop, muted } = ctx;
    const me = room.players.find((p) => p.id === playerId);
    const playableSet = new Set(room.can.playableCardIds || []);
    const isMyTurn = room.state === 'playing' && room.currentTurnId === playerId && !room.pendingAction;
    const guidance = getGuidance(ctx);

    // Order players starting after me so seats around top/sides follow turn order
    const myIdx = room.players.findIndex((p) => p.id === playerId);
    const opponents = [];
    for (let step = 1; step < room.players.length; step++) {
      opponents.push(room.players[(myIdx + step) % room.players.length]);
    }

    const activeColorHex = COLOR_META[room.activeColor]?.hex || '#ef4444';
    const catchTargets = room.can.catchablePlayerIds || [];

    return `
      <header class="topbar">
        <div class="room-title">
          <span class="game-badge badge-uno">🔥 UNO +10</span>
          <span class="pill pill-code">Bàn ${esc(room.id)}</span>
          <span class="pill">${room.players.length} người</span>
          ${room.rules.mercyRule ? '<span class="pill hide-sm">💀 25 lá loại</span>' : ''}
          ${room.rules.sevenZeroRule ? '<span class="pill hide-sm">🔀 7-0</span>' : ''}
        </div>
        <div class="button-row">
          <button id="uno-open-rules" class="btn btn-ghost" type="button">📖 Luật</button>
          <button id="toggle-mute" class="btn btn-icon" type="button" title="Bật/Tắt âm thanh">${muted ? '🔇' : '🔊'}</button>
          <button id="copy-link" class="btn btn-ghost hide-sm" type="button">🔗 Mời</button>
          <button id="leave-room-game" class="btn btn-danger" type="button">Rời bàn</button>
        </div>
      </header>

      <section class="game-layout uno-layout">
        <div class="table-panel uno-table color-aura-${esc(room.activeColor)}" style="--active-color:${activeColorHex}">
          <div class="uno-opponents-row">
            ${opponents.map((p) => renderOpponentCard(room, p, playerId)).join('')}
          </div>

          <div class="uno-arena">
            <div class="uno-status-strip">
              <div class="uno-color-pill">
                <span class="color-dot dot-${esc(room.activeColor)}"></span>
                <span>Màu hiện tại: <strong>${esc(room.activeColorName)}</strong></span>
              </div>
              <div class="uno-dir-pill ${room.direction === -1 ? 'rev' : ''}">
                ${room.direction === 1 ? '↻ Thuận chiều' : '↺ Ngược chiều'}
              </div>
              <div class="uno-deck-pill">Nọc: <strong>${room.drawPileCount}</strong></div>
            </div>

            ${room.pendingDraw > 0 ? `
              <div class="stack-alert-banner ${room.pendingDraw >= 10 ? 'mega' : ''}">
                <span>🔥 CỘNG DỒN ĐANG CHẠY:</span>
                <strong>+${room.pendingDraw} LÁ</strong>
                <small>(Cần ≥ +${room.pendingDrawMin} để phản đòn)</small>
              </div>
            ` : ''}

            ${room.lastEvent && room.state === 'playing' ? `
              <div class="uno-event-banner ev-${esc(room.lastEvent.type)}">
                <span>${esc(room.lastEvent.text)}</span>
                ${Array.isArray(room.lastEvent.revealed) && room.lastEvent.revealed.length ? `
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
                <div class="winner-sub">${room.winReason === 'last_standing' ? 'Người sống sót cuối cùng (No Mercy)' : 'Đã đánh hết toàn bộ bài!'}</div>
                ${room.can.startGame ? `<button id="uno-rematch" class="btn btn-primary" type="button">🔥 Chơi ván mới</button>` : ''}
              </div>
            ` : `
              <div class="uno-piles">
                <button id="uno-draw-pile" type="button" class="uno-draw-deck ${room.can.draw ? 'can-draw' : ''} ${room.pendingDraw > 0 && isMyTurn ? 'penalty-pulse' : ''}" ${room.can.draw ? '' : 'disabled'}>
                  <div class="uno-back-stack">
                    <div class="uno-card-back b1"></div>
                    <div class="uno-card-back b2"></div>
                    <div class="uno-card-back b3">
                      <span class="uno-back-logo">UNO</span>
                      <span class="uno-back-ext">+10</span>
                    </div>
                  </div>
                  <span class="draw-cta">${room.pendingDraw > 0 && isMyTurn ? `RÚT +${room.pendingDraw}` : `Rút bài (${room.drawPileCount})`}</span>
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
            <div class="hand-title">
              <div class="my-uno-meta">
                <strong>${esc(me?.name || 'Bạn')}</strong>
                <span class="uno-count ${me?.handCount === 1 ? 'one-left' : ''} ${me?.isDanger ? 'danger-count' : ''}">${room.hand.length}${room.rules.mercyRule ? `/${room.mercyLimit}` : ''} lá</span>
                ${me?.saidUno ? '<span class="tag tag-gold">📢 ĐÃ HÔ UNO</span>' : ''}
                ${isMyTurn ? '<span class="tag tag-green">⚡ LƯỢT CỦA BẠN</span>' : ''}
              </div>
              <div class="quick-emojis">
                ${['🔥', '💣', '😂', '😱', '💀'].map((em) => `<button type="button" class="emoji-btn" data-emoji="${em}">${em}</button>`).join('')}
              </div>
            </div>

            <div class="uno-action-bar">
              <button id="uno-btn-draw" type="button" class="btn ${room.pendingDraw > 0 && isMyTurn ? 'btn-danger' : 'btn-amber'}" ${room.can.draw ? '' : 'disabled'}>
                ${room.pendingDraw > 0 && isMyTurn ? `💥 Chịu phạt (+${room.pendingDraw})` : '📥 Rút bài'}
              </button>
              ${room.can.pass ? `<button id="uno-btn-pass" type="button" class="btn btn-ghost">⏭️ Bỏ lượt</button>` : ''}
              <button id="uno-btn-shout" type="button" class="btn btn-uno-shout ${room.can.callUno ? 'ready' : ''}" ${room.can.callUno ? '' : 'disabled'}>
                📢 HÔ UNO!
              </button>
              ${catchTargets.length > 0 ? `<button id="uno-btn-catch" type="button" class="btn btn-danger pulse-btn" data-catch-uno="${esc(catchTargets[0])}">🚨 BẮT UNO (+2)!</button>` : ''}
              ${room.state === 'ended' && room.can.startGame ? `<button id="uno-btn-new" type="button" class="btn btn-primary">Ván mới</button>` : ''}
            </div>

            <div class="uno-guidance">${esc(guidance)}</div>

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

        ${isDesktop ? `
          <aside class="side-panel uno-side">
            <div class="uno-side-summary">
              <h3>🔥 UNO Full +10</h3>
              <div class="stats">
                <div>Lượt: <strong>${esc(room.players.find((p) => p.id === room.currentTurnId)?.name || '—')}</strong></div>
                <div>Màu: <strong style="color:${activeColorHex}">${esc(room.activeColorName)}</strong></div>
                <div>Chiều: <strong>${room.direction === 1 ? 'Thuận ↻' : 'Ngược ↺'}</strong></div>
                <div>Cộng dồn: <strong>${room.pendingDraw > 0 ? `+${room.pendingDraw}` : '0'}</strong></div>
                <div>Nọc / Bỏ: <strong>${room.drawPileCount} / ${room.discardCount}</strong></div>
              </div>
              <div class="rule-chips">
                <span class="tag ${room.rules.stacking ? 'tag-green' : 'tag-muted'}">Cộng dồn</span>
                <span class="tag ${room.rules.mercyRule ? 'tag-red' : 'tag-muted'}">25 lá loại</span>
                <span class="tag ${room.rules.sevenZeroRule ? 'tag-blue' : 'tag-muted'}">Luật 7-0</span>
                <span class="tag ${room.rules.drawToPlay ? 'tag-gold' : 'tag-muted'}">${room.rules.drawToPlay ? 'Rút tới khi có' : 'Rút 1 lá'}</span>
              </div>
            </div>
            <div class="log">
              <h3>Diễn biến</h3>
              <ul class="log-list">
                ${room.log.slice().reverse().map((item) => `<li>${esc(item.text)}</li>`).join('')}
              </ul>
            </div>
          </aside>
        ` : ''}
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

    // Rules modal
    document.querySelector('#uno-open-rules')?.addEventListener('click', () => setState({ showUnoRules: true }));
    document.querySelector('#uno-close-rules')?.addEventListener('click', () => setState({ showUnoRules: false }));
    document.querySelector('#uno-rules-overlay')?.addEventListener('click', (e) => {
      if (e.target.id === 'uno-rules-overlay') setState({ showUnoRules: false });
    });

    // Play card clicks
    const playableSet = new Set(room.can.playableCardIds || []);
    document.querySelectorAll('[data-uno-card]').forEach((el) => {
      el.addEventListener('click', () => {
        const cardId = el.dataset.unoCard;
        const cardColor = el.dataset.unoColor;
        const cardVal = el.dataset.unoVal;
        if (!playableSet.has(cardId)) {
          setState({ notice: 'Lá bài này chưa đánh được ở lượt hiện tại.' });
          return;
        }

        // If this is the LAST card in hand, no color/swap pick needed — play immediately to WIN!
        if (room.hand.length === 1) {
          window.VegasSound.playWin();
          emit('uno:playCard', { cardId, chosenColor: room.activeColor });
          return;
        }

        // Wild cards that require current player to pick a color
        if (cardColor === 'wild' && cardVal !== 'wild_color_roulette') {
          setState({ unoPendingWildCard: { id: cardId, value: cardVal } });
          return;
        }

        // Card 7 with 7-0 rule and 3+ active players -> pick swap target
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

    // Wild / Roulette color choices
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

    // Swap target choices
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
