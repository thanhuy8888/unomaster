/* UnoMaster 60fps Visual FX Engine — Stacking Combos, Flying Cards, Shockwaves & Confetti */
window.UnoFX = (() => {
  const COLOR_HEX = {
    red: '#ef4444',
    yellow: '#facc15',
    green: '#22c55e',
    blue: '#3b82f6',
    gold: '#f59e0b',
    purple: '#a855f7',
  };

  function getLayer() {
    let layer = document.querySelector('#fx-layer');
    if (!layer) {
      layer = document.createElement('div');
      layer.id = 'fx-layer';
      layer.className = 'fx-layer';
      document.body.appendChild(layer);
    }
    return layer;
  }

  function spawn(el, durationMs) {
    const layer = getLayer();
    layer.appendChild(el);
    setTimeout(() => el.remove(), durationMs);
    return el;
  }

  function shakeTable(heavy = false) {
    const target = document.querySelector('.table-panel');
    if (!target) return;
    const cls = heavy ? 'fx-shake-heavy' : 'fx-shake';
    target.classList.remove('fx-shake', 'fx-shake-heavy');
    void target.offsetWidth;
    target.classList.add(cls);
    setTimeout(() => target.classList.remove(cls), heavy ? 560 : 380);
  }

  function spawnSparks(cx, cy, count, palette) {
    const layer = getLayer();
    for (let i = 0; i < count; i++) {
      const sp = document.createElement('div');
      sp.className = 'fx-spark';
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const dist = 70 + Math.random() * 190;
      const dx = Math.cos(angle) * dist;
      const dy = Math.sin(angle) * dist;
      const size = 6 + Math.random() * 9;
      sp.style.left = `${cx}px`;
      sp.style.top = `${cy}px`;
      sp.style.width = `${size}px`;
      sp.style.height = `${size}px`;
      sp.style.background = palette[i % palette.length];
      sp.style.setProperty('--dx', `${dx.toFixed(1)}px`);
      sp.style.setProperty('--dy', `${dy.toFixed(1)}px`);
      layer.appendChild(sp);
      setTimeout(() => sp.remove(), 820);
    }
  }

  function spawnShockwave(cx, cy, colorHex, big = false) {
    const ring = document.createElement('div');
    ring.className = `fx-shockwave ${big ? 'big' : ''}`;
    ring.style.left = `${cx}px`;
    ring.style.top = `${cy}px`;
    ring.style.borderColor = colorHex;
    spawn(ring, 760);
  }

  function getCenterPoint() {
    const arena =
      document.querySelector('.uno-discard-pile') ||
      document.querySelector('.battlefield-container') ||
      document.querySelector('.table-panel');
    if (!arena) return { x: window.innerWidth / 2, y: window.innerHeight * 0.42 };
    const r = arena.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  /**
   * Dramatic Stacking Burst for +2 / +4 / +6 / +10 / +14 / +20 / +30...
   */
  function stackBurst({ added = 0, total = 0, color = 'red', reversed = false }) {
    const { x, y } = getCenterPoint();
    const isMega = total >= 10 || added >= 6;
    const isUltra = total >= 20;
    const accent = COLOR_HEX[color] || '#f97316';

    shakeTable(isMega);
    spawnShockwave(x, y, isUltra ? '#facc15' : accent, isMega);
    if (isMega) {
      setTimeout(() => spawnShockwave(x, y, '#fef08a', true), 120);
    }

    const palette = isUltra
      ? ['#ef4444', '#facc15', '#22c55e', '#3b82f6', '#f97316', '#ec4899']
      : isMega
        ? ['#fef08a', '#f97316', '#ef4444', '#a855f7']
        : ['#fef08a', '#fb923c', accent];

    const sparkCount = isUltra ? 46 : isMega ? 30 : 16;
    spawnSparks(x, y, sparkCount, palette);

    // 1. Flying "+added" card chip that slams into the total
    if (added > 0 && total > added) {
      const chip = document.createElement('div');
      chip.className = `fx-add-chip ${added >= 10 ? 'mega' : ''}`;
      chip.style.left = `${x}px`;
      chip.style.top = `${y}px`;
      chip.textContent = `+${added}`;
      spawn(chip, 900);
    }

    // 2. Hero glowing Total Counter (+4, +10, +20!!)
    const hero = document.createElement('div');
    hero.className = `fx-stack-hero ${isUltra ? 'ultra' : isMega ? 'mega' : 'normal'}`;
    hero.style.left = `${x}px`;
    hero.style.top = `${y}px`;
    const tagText = isUltra
      ? '💥 SIÊU CỘNG DỒN!!'
      : total >= 10
        ? '💣 NO MERCY COMBO!'
        : added >= 6
          ? '⚡ MEGA CỘNG DỒN!'
          : reversed
            ? '⇄ ĐỔI CHIỀU +4!'
            : '🔥 CỘNG DỒN!';
    hero.innerHTML = `
      <span class="fx-stack-tag">${tagText}</span>
      <strong class="fx-stack-num">+${total}</strong>
      ${added > 0 && total > added ? `<span class="fx-stack-math">(+${total - added} + ${added})</span>` : ''}
    `;
    spawn(hero, isUltra ? 1850 : isMega ? 1550 : 1250);

    if (reversed) {
      reverseSwirl(-1);
    }
  }

  /**
   * Flying stream of cards from Draw Deck into victim's seat (+4, +10, +20, Roulette, Pick-up)
   */
  function flyCardsToPlayer(targetId, myId, count = 4, isUno = true) {
    const srcEl =
      document.querySelector('.uno-draw-deck') ||
      document.querySelector('.stock-cards-visual') ||
      document.querySelector('.battlefield-container');
    const destEl =
      targetId === myId
        ? document.querySelector('.hand-panel')
        : document.querySelector(`[data-uno-player="${CSS.escape(targetId)}"]`) ||
          document.querySelector(`[data-seat-player="${CSS.escape(targetId)}"]`) ||
          document.querySelector('.uno-opponents-row');

    if (!srcEl || !destEl) return;

    const src = srcEl.getBoundingClientRect();
    const dst = destEl.getBoundingClientRect();
    const sx = src.left + src.width / 2;
    const sy = src.top + src.height / 2;
    const dx = dst.left + dst.width / 2;
    const dy = dst.top + dst.height / 2;

    const visualCards = Math.min(Math.max(count, 1), 12);
    const stepMs = visualCards >= 8 ? 55 : 85;
    const layer = getLayer();

    for (let i = 0; i < visualCards; i++) {
      setTimeout(() => {
        const card = document.createElement('div');
        card.className = isUno ? 'fx-fly-card fx-fly-uno' : 'fx-fly-card fx-fly-tan';
        card.style.left = `${sx - 24}px`;
        card.style.top = `${sy - 34}px`;
        const jitterX = (Math.random() - 0.5) * 32;
        const jitterY = (Math.random() - 0.5) * 24;
        const rot = (Math.random() - 0.5) * 380;
        card.style.setProperty('--tx', `${(dx - sx + jitterX).toFixed(1)}px`);
        card.style.setProperty('--ty', `${(dy - sy + jitterY).toFixed(1)}px`);
        card.style.setProperty('--rot', `${rot.toFixed(0)}deg`);
        layer.appendChild(card);
        setTimeout(() => card.remove(), 660);
      }, i * stepMs);
    }

    // Show floating "+N LÁ!" badge on victim
    const badge = document.createElement('div');
    badge.className = `fx-victim-badge ${count >= 10 ? 'mega' : ''}`;
    badge.style.left = `${dx}px`;
    badge.style.top = `${Math.max(60, dy - 16)}px`;
    badge.textContent = `+${count} LÁ!`;
    spawn(badge, 1450);
  }

  function reverseSwirl(direction = 1) {
    const { x, y } = getCenterPoint();
    const el = document.createElement('div');
    el.className = `fx-swirl ${direction === -1 ? 'ccw' : 'cw'}`;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.innerHTML = '<span>⇄</span>';
    spawn(el, 1100);
  }

  function centerStamp({ icon = '⚡', title = '', subtitle = '', theme = 'gold' }) {
    const { x, y } = getCenterPoint();
    const el = document.createElement('div');
    el.className = `fx-stamp fx-stamp-${theme}`;
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.innerHTML = `
      <div class="fx-stamp-icon">${icon}</div>
      <div class="fx-stamp-title">${title}</div>
      ${subtitle ? `<div class="fx-stamp-sub">${subtitle}</div>` : ''}
    `;
    spawn(el, 1350);
    spawnSparks(x, y, 16, [COLOR_HEX[theme] || '#facc15', '#ffffff', '#fb923c']);
  }

  function confettiExplosion() {
    const layer = getLayer();
    const colors = ['#ef4444', '#facc15', '#22c55e', '#3b82f6', '#f97316', '#ec4899', '#a855f7'];
    for (let i = 0; i < 65; i++) {
      const piece = document.createElement('div');
      piece.className = 'fx-confetti';
      piece.style.left = `${Math.random() * 100}vw`;
      piece.style.background = colors[i % colors.length];
      piece.style.animationDelay = `${(Math.random() * 0.7).toFixed(2)}s`;
      piece.style.animationDuration = `${(2.1 + Math.random() * 1.4).toFixed(2)}s`;
      piece.style.setProperty('--drift', `${((Math.random() - 0.5) * 160).toFixed(0)}px`);
      layer.appendChild(piece);
      setTimeout(() => piece.remove(), 3800);
    }
  }

  return {
    stackBurst,
    flyCardsToPlayer,
    reverseSwirl,
    centerStamp,
    confettiExplosion,
    shakeTable,
  };
})();
