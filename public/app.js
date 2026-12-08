/* Vegas Card Hub — Real-time Socket.IO Frontend Controller */
(() => {
  const app = document.querySelector('#app');
  const toastLayer = document.querySelector('#toast-layer');

  const state = {
    account: null,
    token: localStorage.getItem('vegas.token') || '',
    socket: null,
    connected: false,
    authTab: 'login', // 'login' | 'register' | 'guest'
    selectedGame: localStorage.getItem('unomaster.game') === 'tan' ? 'tan' : 'uno',
    // Tấn create options
    tanPlayerCount: [2, 3, 4].includes(Number(localStorage.getItem('tan.playerCount')))
      ? Number(localStorage.getItem('tan.playerCount'))
      : 2,
    tanNoTeammate: localStorage.getItem('tan.noTeammate') === 'true',
    // UNO create options
    unoMaxPlayers: [2, 3, 4, 6, 8].includes(Number(localStorage.getItem('uno.maxPlayers')))
      ? Number(localStorage.getItem('uno.maxPlayers'))
      : 4,
    unoStacking: localStorage.getItem('uno.stacking') !== 'false',
    unoMercyRule: localStorage.getItem('uno.mercyRule') !== 'false',
    unoSevenZero: localStorage.getItem('uno.sevenZero') !== 'false',
    unoDrawToPlay: localStorage.getItem('uno.drawToPlay') === 'true',
    // Live state
    publicRooms: [],
    room: null,
    playerId: '',
    notice: '',
    // Tấn UI local state
    selectedTargetId: null,
    showSendPicker: false,
    sendCardId: null,
    sendToId: null,
    // UNO UI local state
    unoPendingWildCard: null,
    unoPendingSwapCard: null,
    showUnoRules: false,
    // Internal trackers
    _lastEventId: null,
    _prevRoom: null,
    _lastRenderedKey: null,
  };

  function esc(v) {
    return String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function isDesktopLayout() {
    return window.innerWidth >= 900 && window.innerHeight >= 520;
  }

  function roomFromUrl() {
    return (new URLSearchParams(window.location.search).get('room') || '').trim().toUpperCase();
  }

  function setRoomInUrl(roomId) {
    const url = new URL(window.location.href);
    if (roomId) url.searchParams.set('room', roomId);
    else url.searchParams.delete('room');
    window.history.replaceState({}, '', url);
  }

  function showToast(text, kind = 'info') {
    if (!toastLayer || !text) return;
    const el = document.createElement('div');
    el.className = `toast toast-${kind}`;
    el.textContent = text;
    toastLayer.appendChild(el);
    requestAnimationFrame(() => el.classList.add('show'));
    setTimeout(() => {
      el.classList.remove('show');
      setTimeout(() => el.remove(), 260);
    }, 2800);
  }

  function setState(patch, shouldRender = true) {
    Object.assign(state, patch);
    if (shouldRender) render(true);
  }

  /* ── REST Auth API ──────────────────────────────────────────────────── */

  async function apiAuth(endpoint, payload = null) {
    if (window.location.protocol === 'file:') {
      return { ok: false, message: 'Hãy mở qua http://localhost:3000 (chạy npm start), không mở trực tiếp file HTML.' };
    }
    try {
      const opts = {
        method: payload ? 'POST' : 'GET',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
      };
      if (state.token) opts.headers['X-Auth-Token'] = state.token;
      if (payload) opts.body = JSON.stringify(payload);
      const res = await fetch(endpoint, opts);
      const text = await res.text();
      try {
        return JSON.parse(text);
      } catch {
        return { ok: false, message: `Máy chủ phản hồi lỗi (HTTP ${res.status}). Đợi 10 giây rồi thử lại.` };
      }
    } catch {
      return { ok: false, message: 'Không kết nối được máy chủ (server đang khởi động lại hoặc chưa chạy). Đợi vài giây rồi thử lại.' };
    }
  }

  /* ── Socket.IO Connection ───────────────────────────────────────────── */

  function disconnectSocket() {
    if (state.socket) {
      state.socket.disconnect();
      state.socket = null;
    }
    state.connected = false;
  }

  function connectSocket() {
    disconnectSocket();
    if (!state.account) return;

    const socket = window.io({
      auth: { token: state.token },
      transports: ['websocket', 'polling'],
      reconnectionDelay: 600,
    });
    state.socket = socket;

    socket.on('connect', () => {
      state.connected = true;
      socket.emit('lobby:list');
      const urlCode = roomFromUrl();
      if (state.room?.id) {
        socket.emit('room:join', { roomId: state.room.id });
      } else if (urlCode) {
        socket.emit('room:join', { roomId: urlCode });
      }
      render(true);
    });

    socket.on('disconnect', () => {
      state.connected = false;
      render(true);
    });

    socket.on('connect_error', (err) => {
      if (err.message === 'UNAUTHORIZED') {
        clearAuth();
        render(true);
      }
    });

    socket.on('lobby:rooms', (list) => {
      state.publicRooms = Array.isArray(list) ? list : [];
      if (!state.room) render(true);
    });

    socket.on('room:joined', ({ roomId, playerId, room }) => {
      state.room = room;
      state.playerId = playerId;
      state.notice = '';
      state.selectedTargetId = null;
      state.showSendPicker = false;
      state.unoPendingWildCard = null;
      state.unoPendingSwapCard = null;
      setRoomInUrl(roomId);
      render(true);
    });

    socket.on('room:state', (room) => {
      const prev = state._prevRoom;
      state._prevRoom = state.room;
      state.room = room;
      state.playerId = room.playerId;
      state.notice = '';
      if (room.state !== 'playing') {
        state.unoPendingWildCard = null;
        state.unoPendingSwapCard = null;
        state.showSendPicker = false;
      }
      render(true);
      handleSoundAndFxTriggers(prev, room);
    });

    socket.on('room:left', () => {
      state.room = null;
      state._prevRoom = null;
      state.selectedTargetId = null;
      state.showSendPicker = false;
      state.unoPendingWildCard = null;
      state.unoPendingSwapCard = null;
      state.showUnoRules = false;
      setRoomInUrl('');
      socket.emit('lobby:list');
      render(true);
    });

    socket.on('room:chat', (msg) => {
      const content = msg.emoji ? `${msg.playerName}: ${msg.emoji}` : `${msg.playerName}: ${msg.text}`;
      showToast(content, 'chat');
    });

    socket.on('app:error', ({ message }) => {
      state.notice = message || 'Có lỗi xảy ra.';
      showToast(state.notice, 'error');
      render(true);
    });
  }

  function emit(event, payload = {}) {
    if (!state.socket || !state.connected) {
      showToast('Đang kết nối lại máy chủ...', 'error');
      return;
    }
    state.socket.emit(event, payload);
  }

  function handleSoundAndFxTriggers(oldRoom, newRoom) {
    if (!newRoom) return;
    const fx = window.UnoFX;

    if (oldRoom && oldRoom.state !== 'ended' && newRoom.state === 'ended') {
      window.VegasSound.playWin();
      fx?.confettiExplosion();
      return;
    }

    if (newRoom.gameType === 'uno' && newRoom.lastEvent && newRoom.lastEvent.id !== state._lastEventId) {
      state._lastEventId = newRoom.lastEvent.id;
      const ev = newRoom.lastEvent;
      const t = ev.type;

      if (t === 'stack') {
        const total = Number(ev.amount || newRoom.pendingDraw || 0);
        const added = Number(ev.added || 0);
        window.VegasSound.playStackImpact(total >= 6 || added >= 6, total >= 20);
        fx?.stackBurst({ added, total, color: ev.color || newRoom.activeColor, reversed: Boolean(ev.reversed) });
      } else if (t === 'penalty_draw') {
        const amt = Number(ev.amount || 2);
        window.VegasSound.playStackImpact(amt >= 6, amt >= 20);
        fx?.shakeTable(amt >= 10);
        if (ev.targetId) fx?.flyCardsToPlayer(ev.targetId, state.playerId, amt, true);
      } else if (t === 'roulette_done') {
        window.VegasSound.playSpecial();
        fx?.centerStamp({ icon: '🎡', title: `ROULETTE +${ev.amount || 1}!`, theme: ev.color || 'purple' });
        if (ev.targetId) fx?.flyCardsToPlayer(ev.targetId, state.playerId, Number(ev.amount || 3), true);
      } else if (t === 'uno_shout') {
        window.VegasSound.playUnoShout();
        fx?.centerStamp({ icon: '📢', title: 'UNO!!', subtitle: ev.text, theme: 'gold' });
      } else if (t === 'uno_catch') {
        window.VegasSound.playStackImpact(false);
        fx?.centerStamp({ icon: '🚨', title: 'BẮT UNO +2!', theme: 'red' });
        if (ev.targetId) fx?.flyCardsToPlayer(ev.targetId, state.playerId, 2, true);
      } else if (t === 'reverse') {
        window.VegasSound.playSpecial();
        fx?.reverseSwirl(newRoom.direction);
      } else if (t === 'skip') {
        window.VegasSound.playSpecial();
        fx?.centerStamp({ icon: '⊘', title: 'CẤM LƯỢT!', theme: ev.color || 'red' });
      } else if (t === 'skip_all') {
        window.VegasSound.playUnoShout();
        fx?.centerStamp({ icon: '⚡', title: 'CẤM CẢ BÀN!', subtitle: 'Đi tiếp lượt ngay!', theme: ev.color || 'gold' });
      } else if (t === 'discard_all') {
        window.VegasSound.playSpecial();
        fx?.centerStamp({ icon: '⊞', title: 'BỎ HẾT MÀU!', theme: ev.color || 'blue' });
      } else if (t === 'swap') {
        window.VegasSound.playSpecial();
        fx?.centerStamp({ icon: '🔀', title: 'ĐỔI BÀI!', subtitle: ev.text, theme: 'purple' });
      } else if (t === 'rotate') {
        window.VegasSound.playSpecial();
        fx?.reverseSwirl(newRoom.direction);
        fx?.centerStamp({ icon: '🌀', title: 'XOAY BÀI CẢ BÀN!', theme: 'blue' });
      } else if (t === 'eliminated') {
        window.VegasSound.playStackImpact(true, true);
        fx?.shakeTable(true);
        fx?.centerStamp({ icon: '💀', title: 'BỊ LOẠI (25 LÁ)!', subtitle: ev.text, theme: 'red' });
      }
      return;
    }

    if (newRoom.gameType === 'tan' && oldRoom && newRoom.state === 'playing' && oldRoom.state === 'playing') {
      const countCards = (r) => (r.table || []).reduce((s, p) => s + (p.attack ? 1 : 0) + (p.defense ? 1 : 0), 0);
      if (countCards(newRoom) > countCards(oldRoom)) {
        window.VegasSound.playCardSlap();
        // Check if newest card played is a Trump card
        const lastPair = newRoom.table[newRoom.table.length - 1];
        const newestCard = lastPair?.defense || lastPair?.attack;
        if (newestCard && newestCard.suit === newRoom.trumpSuit) {
          fx?.centerStamp({ icon: '✨', title: `BÀI CHỦ ${newestCard.text || ''}`, theme: 'gold' });
        }
      }
      if (!oldRoom.transition && newRoom.transition) {
        if (newRoom.transition.type === 'defense_success') {
          window.VegasSound.playUnoShout();
          fx?.centerStamp({ icon: '🛡️', title: 'ĐỠ THÀNH CÔNG!', theme: 'green' });
        } else if (newRoom.transition.type === 'pick_up') {
          window.VegasSound.playStackImpact(false);
          fx?.centerStamp({ icon: '📥', title: 'NHẶT BÀI!', theme: 'red' });
          if (newRoom.defenderId) fx?.flyCardsToPlayer(newRoom.defenderId, state.playerId, countCards(oldRoom) || 2, false);
        }
      }
    }
  }

  function clearAuth() {
    disconnectSocket();
    state.account = null;
    state.token = '';
    state.room = null;
    state.playerId = '';
    localStorage.removeItem('vegas.token');
    setRoomInUrl('');
  }

  /* ── Screens ────────────────────────────────────────────────────────── */

  function renderAuthScreen() {
    const tab = state.authTab;
    const urlCode = roomFromUrl();
    app.innerHTML = `
      <section class="entry-grid">
        <div class="hero-panel">
          <div class="hero-top">
            <span class="eyebrow">🎴 Chơi Trực Tuyến • 2 Game Bài Đỉnh Cao</span>
            <img src="/banner.svg" alt="UnoMaster Banner" class="hero-banner" />
            <h1>UnoMaster</h1>
            <p class="hero-sub">Chơi <strong>UNO Full Extension +10</strong> rực rỡ vui tươi &amp; <strong>Tấn Las Vegas</strong> cổ điển siêu mượt theo thời gian thực cùng bạn bè hoặc Bot AI.</p>
          </div>
          <div class="hero-showcase" aria-hidden="true">
            ${window.TanUI.cardHtml({ id: 'AH', rank: 'A', suit: 'H' }, { className: 'showcase-c1' }, 'H')}
            ${window.TanUI.cardHtml({ id: 'KS', rank: 'K', suit: 'S' }, { className: 'showcase-c2' }, 'H')}
            ${window.UnoUI.unoCardHtml({ id: 's1', color: 'wild', value: 'wild_draw10' }, { className: 'showcase-c3' })}
            ${window.UnoUI.unoCardHtml({ id: 's2', color: 'red', value: 'draw4_color' }, { className: 'showcase-c4' })}
          </div>
        </div>

        <div class="glass-panel auth-card">
          <div class="auth-tabs" role="tablist">
            <button type="button" class="${tab === 'login' ? 'active' : ''}" data-auth-tab="login">Đăng nhập</button>
            <button type="button" class="${tab === 'register' ? 'active' : ''}" data-auth-tab="register">Đăng ký</button>
            <button type="button" class="${tab === 'guest' ? 'active' : ''}" data-auth-tab="guest">⚡ Chơi nhanh</button>
          </div>

          ${urlCode ? `<div class="join-banner">Đăng nhập xong bạn sẽ vào thẳng bàn <strong>${esc(urlCode)}</strong></div>` : ''}

          ${tab === 'guest' ? `
            <form id="guest-form" class="form-stack">
              <div class="field">
                <label for="guest-name">Tên hiển thị trên bàn</label>
                <input id="guest-name" maxlength="18" placeholder="VD: Thần Bài 99" autofocus />
              </div>
              <button class="btn btn-primary btn-lg" type="submit">⚡ Vào chơi ngay</button>
              <p class="muted-note">Không cần mật khẩu — tạo phiên khách tức thì để chơi cùng bạn bè.</p>
            </form>
          ` : `
            <form id="auth-form" class="form-stack">
              <div class="field">
                <label for="auth-username">Username</label>
                <input id="auth-username" maxlength="24" autocomplete="username" placeholder="vd: vegasplayer" required />
              </div>
              ${tab === 'register' ? `
                <div class="field">
                  <label for="auth-display">Tên hiển thị</label>
                  <input id="auth-display" maxlength="18" autocomplete="nickname" placeholder="Tên trên bàn" />
                </div>
              ` : ''}
              <div class="field">
                <label for="auth-password">Mật khẩu</label>
                <input id="auth-password" type="password" ${tab === 'register' ? 'minlength="6"' : ''} autocomplete="${tab === 'register' ? 'new-password' : 'current-password'}" placeholder="${tab === 'register' ? 'Tối thiểu 6 ký tự' : 'Nhập mật khẩu'}" required />
              </div>
              <button class="btn btn-primary btn-lg" type="submit">${tab === 'register' ? 'Tạo tài khoản' : 'Đăng nhập'}</button>
            </form>
          `}

          ${state.notice ? `<div class="inline-error">${esc(state.notice)}</div>` : ''}
        </div>
      </section>
    `;

    document.querySelectorAll('[data-auth-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.authTab = btn.dataset.authTab;
        state.notice = '';
        render(true);
      });
    });

    document.querySelector('#guest-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const displayName = document.querySelector('#guest-name').value.trim();
      const res = await apiAuth('/api/auth/guest', { displayName });
      if (!res.ok) {
        state.notice = res.message || 'Không thể vào chế độ khách.';
        render(true);
        return;
      }
      onAuthSuccess(res);
    });

    document.querySelector('#auth-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const username = document.querySelector('#auth-username').value.trim();
      const password = document.querySelector('#auth-password').value;
      const displayName = document.querySelector('#auth-display')?.value.trim();
      const ep = tab === 'register' ? '/api/auth/register' : '/api/auth/login';
      const res = await apiAuth(ep, { username, password, displayName });
      if (!res.ok) {
        state.notice = res.message || 'Đăng nhập thất bại.';
        render(true);
        return;
      }
      onAuthSuccess(res);
    });
  }

  function onAuthSuccess(res) {
    state.account = res.account;
    state.playerId = res.account.id;
    state.token = res.token || '';
    state.notice = '';
    if (state.token) localStorage.setItem('vegas.token', state.token);
    connectSocket();
    render(true);
  }

  function renderHubScreen() {
    const g = state.selectedGame;
    const urlCode = roomFromUrl();
    const openRooms = state.publicRooms;

    app.innerHTML = `
      <header class="topbar hub-topbar">
        <div class="room-title">
          <h1 class="brand-logo">🎴 UnoMaster</h1>
          <span class="conn-pill ${state.connected ? 'on' : 'off'}">
            <i class="dot"></i>${state.connected ? 'Đang trực tuyến' : 'Đang kết nối...'}
          </span>
        </div>
        <div class="button-row">
          <span class="pill">👤 ${esc(state.account.displayName)}</span>
          <button id="toggle-mute" class="btn btn-icon" type="button" title="Bật/Tắt âm thanh">${window.VegasSound.isMuted() ? '🔇' : '🔊'}</button>
          <button id="logout-btn" class="btn btn-ghost" type="button">Đăng xuất</button>
        </div>
      </header>

      <section class="hub-selector">
        <button type="button" class="game-card gc-uno ${g === 'uno' ? 'selected' : ''}" data-select-game="uno">
          <div class="gc-icon">🔥</div>
          <div class="gc-body">
            <div class="gc-title">UNO Full Extension +10 <span class="new-pill">HOT</span></div>
            <div class="gc-desc">Vui tươi, rực rỡ • 2–8 người • Cộng dồn +2/+4/+6/+10 • Bỏ hết • 7-0 • 25 lá loại</div>
          </div>
          <span class="gc-check">${g === 'uno' ? '✓ Đang chọn' : 'Chọn'}</span>
        </button>

        <button type="button" class="game-card gc-tan ${g === 'tan' ? 'selected' : ''}" data-select-game="tan">
          <div class="gc-icon">🃏</div>
          <div class="gc-body">
            <div class="gc-title">Tấn Las Vegas</div>
            <div class="gc-desc">Phong cách bàn bài Las Vegas • 2–4 người • Chéo cánh, soi bài đồng đội &amp; Gửi bài</div>
          </div>
          <span class="gc-check">${g === 'tan' ? '✓ Đang chọn' : 'Chọn'}</span>
        </button>
      </section>

      <section class="hub-grid">
        <div class="glass-panel">
          <h2 class="section-title">${g === 'uno' ? '🔥 Tạo bàn UNO Full +10' : '🃏 Tạo bàn Tấn Las Vegas'}</h2>

          ${g === 'tan' ? `
            <form id="create-tan-form" class="form-stack">
              <div class="field">
                <label>Số người chơi</label>
                <div class="segmented seg-3">
                  ${[2, 3, 4].map((n) => `<button type="button" class="${state.tanPlayerCount === n ? 'active' : ''}" data-tan-count="${n}">${n} người</button>`).join('')}
                </div>
              </div>
              ${state.tanPlayerCount === 4 ? `
                <div class="field">
                  <label>Chế độ bàn 4 người</label>
                  <div class="segmented seg-2">
                    <button type="button" class="${!state.tanNoTeammate ? 'active' : ''}" data-tan-mode="team">🤝 Chéo cánh</button>
                    <button type="button" class="${state.tanNoTeammate ? 'active' : ''}" data-tan-mode="solo">⚔️ Cá nhân</button>
                  </div>
                </div>
              ` : ''}
              <button class="btn btn-primary btn-lg" type="submit">🃏 Mở bàn Tấn Las Vegas</button>
            </form>
          ` : `
            <form id="create-uno-form" class="form-stack">
              <div class="field">
                <label>Số người tối đa</label>
                <div class="segmented seg-5">
                  ${[2, 3, 4, 6, 8].map((n) => `<button type="button" class="${state.unoMaxPlayers === n ? 'active' : ''}" data-uno-max="${n}">${n}</button>`).join('')}
                </div>
              </div>
              <div class="field">
                <label>Luật mở rộng Full Extension +10</label>
                <div class="toggle-grid">
                  <label class="toggle-chip ${state.unoStacking ? 'on' : ''}">
                    <input type="checkbox" id="opt-stacking" ${state.unoStacking ? 'checked' : ''} />
                    <span>🔥 Cộng dồn +2/+4/+6/+10</span>
                  </label>
                  <label class="toggle-chip ${state.unoMercyRule ? 'on' : ''}">
                    <input type="checkbox" id="opt-mercy" ${state.unoMercyRule ? 'checked' : ''} />
                    <span>💀 25 lá bị loại (No Mercy)</span>
                  </label>
                  <label class="toggle-chip ${state.unoSevenZero ? 'on' : ''}">
                    <input type="checkbox" id="opt-70" ${state.unoSevenZero ? 'checked' : ''} />
                    <span>🔀 Luật 7 Đổi bài • 0 Xoay bài</span>
                  </label>
                  <label class="toggle-chip ${state.unoDrawToPlay ? 'on' : ''}">
                    <input type="checkbox" id="opt-drawtoplay" ${state.unoDrawToPlay ? 'checked' : ''} />
                    <span>📥 Rút liên tục đến khi đánh được</span>
                  </label>
                </div>
              </div>
              <button class="btn btn-uno btn-lg" type="submit">🔥 Mở bàn UNO +10</button>
            </form>
          `}

          <div class="divider"></div>

          <form id="join-code-form" class="form-row">
            <div class="field">
              <label for="room-code-input">Vào bằng mã bàn</label>
              <input id="room-code-input" maxlength="5" value="${esc(urlCode)}" placeholder="VD: ABCDE" />
            </div>
            <button class="btn btn-amber" type="submit">Vào bàn</button>
          </form>

          ${state.notice ? `<div class="inline-error">${esc(state.notice)}</div>` : ''}
        </div>

        <div class="glass-panel">
          <div class="panel-head-row">
            <h2 class="section-title">🌐 Phòng đang mở (${openRooms.length})</h2>
            <button id="refresh-rooms" class="btn btn-ghost btn-sm" type="button">↻ Làm mới</button>
          </div>
          ${openRooms.length === 0 ? `
            <div class="empty-rooms">
              <div class="empty-icon">🎴</div>
              <p>Chưa có phòng nào đang mở.</p>
              <span>Hãy tạo một bàn Tấn hoặc UNO +10 bên trái (có thể thêm Bot AI để chơi ngay)!</span>
            </div>
          ` : `
            <div class="room-browser-list">
              ${openRooms
                .map((r) => `
                  <div class="room-row">
                    <div class="room-row-left">
                      <div class="room-row-top">
                        <span class="game-badge ${r.gameType === 'uno' ? 'badge-uno' : 'badge-tan'}">${r.gameType === 'uno' ? '🔥 UNO +10' : '🃏 TẤN'}</span>
                        <strong class="room-row-code">${esc(r.id)}</strong>
                        <span class="tag ${r.state === 'lobby' ? 'tag-green' : 'tag-muted'}">${r.state === 'lobby' ? 'Đang chờ' : r.state === 'playing' ? 'Đang chơi' : 'Kết thúc'}</span>
                      </div>
                      <div class="room-row-meta">Chủ bàn: <strong>${esc(r.hostName)}</strong> • ${esc(r.modeLabel)} • <strong>${r.playerCount}/${r.maxPlayers}</strong> người</div>
                    </div>
                    <button type="button" class="btn ${r.state === 'lobby' ? 'btn-primary' : 'btn-ghost'} btn-sm" data-quick-join="${esc(r.id)}">
                      ${r.state === 'lobby' ? 'Vào ngay' : 'Vào lại'}
                    </button>
                  </div>
                `)
                .join('')}
            </div>
          `}
        </div>
      </section>
    `;

    document.querySelectorAll('[data-select-game]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedGame = btn.dataset.selectGame;
        localStorage.setItem('unomaster.game', state.selectedGame);
        state.notice = '';
        render(true);
      });
    });

    document.querySelectorAll('[data-tan-count]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.tanPlayerCount = Number(btn.dataset.tanCount);
        localStorage.setItem('tan.playerCount', String(state.tanPlayerCount));
        render(true);
      });
    });

    document.querySelectorAll('[data-tan-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.tanNoTeammate = btn.dataset.tanMode === 'solo';
        localStorage.setItem('tan.noTeammate', String(state.tanNoTeammate));
        render(true);
      });
    });

    document.querySelectorAll('[data-uno-max]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.unoMaxPlayers = Number(btn.dataset.unoMax);
        localStorage.setItem('uno.maxPlayers', String(state.unoMaxPlayers));
        render(true);
      });
    });

    const wireToggle = (id, key, storageKey) => {
      document.querySelector(id)?.addEventListener('change', (e) => {
        state[key] = e.target.checked;
        localStorage.setItem(storageKey, String(state[key]));
        render(true);
      });
    };
    wireToggle('#opt-stacking', 'unoStacking', 'uno.stacking');
    wireToggle('#opt-mercy', 'unoMercyRule', 'uno.mercyRule');
    wireToggle('#opt-70', 'unoSevenZero', 'uno.sevenZero');
    wireToggle('#opt-drawtoplay', 'unoDrawToPlay', 'uno.drawToPlay');

    document.querySelector('#create-tan-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      emit('room:create', {
        gameType: 'tan',
        options: {
          playerCount: state.tanPlayerCount,
          noTeammate: state.tanPlayerCount === 4 ? state.tanNoTeammate : false,
        },
      });
    });

    document.querySelector('#create-uno-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      emit('room:create', {
        gameType: 'uno',
        options: {
          maxPlayers: state.unoMaxPlayers,
          stacking: state.unoStacking,
          mercyRule: state.unoMercyRule,
          sevenZeroRule: state.unoSevenZero,
          drawToPlay: state.unoDrawToPlay,
        },
      });
    });

    document.querySelector('#join-code-form')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const roomId = document.querySelector('#room-code-input').value.trim().toUpperCase();
      if (roomId) emit('room:join', { roomId });
    });

    document.querySelectorAll('[data-quick-join]').forEach((btn) => {
      btn.addEventListener('click', () => emit('room:join', { roomId: btn.dataset.quickJoin }));
    });

    document.querySelector('#refresh-rooms')?.addEventListener('click', () => emit('lobby:list'));
    wireCommonTopbar();
  }

  function renderLobbyScreen() {
    const room = state.room;
    const isUno = room.gameType === 'uno';
    const capacity = isUno ? room.maxPlayers : room.targetPlayers;
    const isHost = room.hostId === state.playerId;
    const seats = [...room.players];
    while (seats.length < capacity) seats.push(null);

    const modeDesc = isUno
      ? [
          `Tối đa ${capacity} người`,
          room.rules.stacking ? '🔥 Cộng dồn +2/+4/+6/+10' : 'Không cộng dồn',
          room.rules.mercyRule ? '💀 25 lá bị loại' : '',
          room.rules.sevenZeroRule ? '🔀 Luật 7-0' : '',
          room.rules.drawToPlay ? '📥 Rút tới khi đánh được' : '',
        ]
          .filter(Boolean)
          .join(' • ')
      : capacity === 4
        ? room.noTeammate
          ? '4 người (Cá nhân)'
          : '4 người (Chéo cánh)'
        : `${capacity} người`;

    app.innerHTML = `
      <header class="topbar">
        <div class="room-title">
          <span class="game-badge ${isUno ? 'badge-uno' : 'badge-tan'}">${isUno ? '🔥 UNO +10' : '🃏 TẤN LAS VEGAS'}</span>
          <span class="pill pill-code">Bàn ${esc(room.id)}</span>
          <span class="pill">${room.players.length}/${capacity} người</span>
        </div>
        <div class="button-row">
          <button id="toggle-mute" class="btn btn-icon" type="button">${window.VegasSound.isMuted() ? '🔇' : '🔊'}</button>
          <button id="copy-link" class="btn btn-amber" type="button">🔗 Sao chép link mời</button>
          <button id="leave-lobby" class="btn btn-danger" type="button">Rời bàn</button>
        </div>
      </header>

      <section class="glass-panel lobby-box">
        <div class="lobby-head">
          <div>
            <h2>Phòng chờ ${isUno ? 'UNO Full Extension +10' : 'Tấn Las Vegas'}</h2>
            <p class="lobby-sub">${esc(modeDesc)}</p>
          </div>
          <div class="table-code-box" id="copy-code-box" title="Bấm để sao chép mã bàn">
            <small>MÃ BÀN</small>
            <strong>${esc(room.id)}</strong>
          </div>
        </div>

        <div class="seat-grid seats-${Math.min(capacity, 4)}">
          ${seats
            .map((p, i) =>
              p
                ? `<div class="lobby-seat filled ${p.id === state.playerId ? 'is-me' : ''}">
                    <div class="lobby-seat-head">
                      <div class="lobby-avatar">${p.isBot ? '🤖' : esc((p.name || '?')[0].toUpperCase())}</div>
                      <div>
                        <div class="player-name">${esc(p.name)}</div>
                        <div class="seat-meta">
                          ${p.id === state.playerId ? '<span class="tag tag-gold">Bạn</span>' : ''}
                          ${p.isHost ? '<span class="tag tag-green">Chủ bàn</span>' : ''}
                          ${p.isBot ? '<span class="tag tag-purple">Bot AI</span>' : ''}
                          ${!p.connected ? '<span class="tag tag-muted">Offline</span>' : ''}
                        </div>
                      </div>
                    </div>
                    ${isHost && p.isBot ? `<button type="button" class="btn-remove-bot" data-remove-bot="${esc(p.id)}" title="Xóa Bot">✕</button>` : ''}
                  </div>`
                : `<div class="lobby-seat empty">Ghế ${i + 1} • Đang chờ...</div>`
            )
            .join('')}
        </div>

        <div class="lobby-actions">
          ${isHost && room.players.length < capacity ? `<button id="add-bot-btn" class="btn btn-cyan" type="button">🤖 + Thêm Bot AI</button>` : ''}
          <button id="start-game-btn" class="btn ${isUno ? 'btn-uno' : 'btn-primary'} btn-lg" type="button" ${room.can.startGame ? '' : 'disabled'}>
            ${room.can.startGame
              ? '▶️ Bắt đầu ván ngay!'
              : isHost
                ? isUno
                  ? 'Cần ít nhất 2 người chơi'
                  : `Chờ đủ ${capacity} người chơi (hoặc thêm Bot)`
                : 'Đang chờ chủ bàn bắt đầu...'}
          </button>
        </div>

        ${state.notice ? `<div class="inline-error">${esc(state.notice)}</div>` : ''}
      </section>
    `;

    document.querySelector('#start-game-btn')?.addEventListener('click', () => emit('room:start'));
    document.querySelector('#add-bot-btn')?.addEventListener('click', () => emit('room:addBot'));
    document.querySelectorAll('[data-remove-bot]').forEach((btn) => {
      btn.addEventListener('click', () => emit('room:removeBot', { botId: btn.dataset.removeBot }));
    });
    document.querySelector('#leave-lobby')?.addEventListener('click', () => emit('room:leave'));
    document.querySelector('#copy-code-box')?.addEventListener('click', () => {
      navigator.clipboard?.writeText(room.id);
      showToast(`Đã sao chép mã bàn: ${room.id}`);
    });
    wireCommonTopbar();
  }

  function renderGameScreen() {
    const room = state.room;
    const ctx = {
      room,
      playerId: state.playerId,
      isDesktop: isDesktopLayout(),
      muted: window.VegasSound.isMuted(),
      notice: state.notice,
      selectedTargetId: state.selectedTargetId,
      showSendPicker: state.showSendPicker,
      sendCardId: state.sendCardId,
      sendToId: state.sendToId,
      unoPendingWildCard: state.unoPendingWildCard,
      unoPendingSwapCard: state.unoPendingSwapCard,
      showUnoRules: state.showUnoRules,
      emit,
      setState,
    };

    const prevHand = document.querySelector('.hand, .uno-hand');
    const prevScroll = prevHand ? prevHand.scrollLeft : 0;

    app.innerHTML = room.gameType === 'uno' ? window.UnoUI.render(ctx) : window.TanUI.render(ctx);

    if (prevScroll) {
      const nextHand = document.querySelector('.hand, .uno-hand');
      if (nextHand) nextHand.scrollLeft = prevScroll;
    }

    if (room.gameType === 'uno') {
      window.UnoUI.wire(ctx);
    } else {
      window.TanUI.wire(ctx);
    }

    document.querySelector('#leave-room-game')?.addEventListener('click', () => emit('room:leave'));
    document.querySelectorAll('[data-emoji]').forEach((btn) => {
      btn.addEventListener('click', () => emit('room:chat', { emoji: btn.dataset.emoji }));
    });
    wireCommonTopbar();
  }

  function wireCommonTopbar() {
    document.querySelector('#toggle-mute')?.addEventListener('click', () => {
      const m = window.VegasSound.toggleMute();
      showToast(m ? '🔇 Đã tắt âm thanh' : '🔊 Đã bật âm thanh');
      render(true);
    });
    document.querySelector('#copy-link')?.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(window.location.href);
        showToast('🔗 Đã sao chép link mời vào bàn!');
      } catch {
        showToast(`Mã bàn: ${state.room?.id || ''}`);
      }
    });
    document.querySelector('#logout-btn')?.addEventListener('click', async () => {
      await apiAuth('/api/auth/logout', {});
      clearAuth();
      render(true);
    });
  }

  function applyBodyTheme(screen) {
    let theme = 'theme-hub';
    if (screen === 'lobby' || screen === 'game') {
      theme = state.room?.gameType === 'tan' ? 'theme-tan' : 'theme-uno';
    } else if (screen === 'hub' && state.selectedGame === 'tan') {
      theme = 'theme-hub-tan';
    }
    document.body.className = theme;
  }

  function render(force = false) {
    let screen = 'auth';
    if (state.account) {
      if (!state.room) screen = 'hub';
      else if (state.room.state === 'lobby') screen = 'lobby';
      else screen = 'game';
    }

    applyBodyTheme(screen);

    if (!force && state._lastRenderedKey === screen) return;
    state._lastRenderedKey = screen;

    if (screen === 'auth') renderAuthScreen();
    else if (screen === 'hub') renderHubScreen();
    else if (screen === 'lobby') renderLobbyScreen();
    else renderGameScreen();
  }

  // Responsive breakpoint re-render
  let resizeTimer = null;
  let lastDesktop = isDesktopLayout();
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const now = isDesktopLayout();
      if (now !== lastDesktop) {
        lastDesktop = now;
        render(true);
      }
    }, 150);
  });

  async function init() {
    try {
      const res = await apiAuth('/api/auth/me');
      if (res.ok && res.account) {
        state.account = res.account;
        state.playerId = res.account.id;
        if (res.token) {
          state.token = res.token;
          localStorage.setItem('vegas.token', res.token);
        }
        connectSocket();
      }
    } catch {
      // ignore initial offline error
    }
    render(true);
  }

  init();
})();
