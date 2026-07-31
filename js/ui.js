/* ═══════════════════════════════════════════════════════════════════════
   Гекса-Дурак · ИНТЕРФЕЙС
   Все 86 карт — постоянные DOM-узлы в одном слое. Каждый кадр раскладки
   пересчитывает для них transform; плавность даёт CSS-переход с лёгким
   перелётом. Никаких пересозданий узлов — отсюда и инерция, и дешевизна.
   ═══════════════════════════════════════════════════════════════════════ */
(function () {
'use strict';
var HD = window.HD;

var els = {}, game = null, cardEls = {}, index = {}, probe = null;
var aiTimer = null, pendingJoker = null, jokerPick = { suit: null, rank: null };
var soundOn = true;

/* ── Геометрия стола ───────────────────────────────────────────────── */

function geo() {
  var r  = els.table.getBoundingClientRect();
  var pr = probe.getBoundingClientRect();
  var cw = pr.width, ch = pr.height, W = r.width, H = r.height;
  return {
    W: W, H: H, cw: cw, ch: ch,
    deck:    { x: cw * 0.80,     y: H * 0.50 },
    discard: { x: W - cw * 0.80, y: H * 0.50 },
    aiHand:  { x: W * 0.50,      y: ch * 0.58 },
    myHand:  { x: W * 0.50,      y: H - ch * 0.62 },
    mid:     { x: W * 0.50,      y: H * 0.48 }
  };
}

/** Веер. dir отгибает края от ближнего края экрана, чтобы карты не срезало. */
function fan(n, cx, cy, o) {
  var out = [], step = n > 1 ? Math.min(o.maxStep, o.width / (n - 1)) : 0;
  var total = step * (n - 1);
  for (var i = 0; i < n; i++) {
    var t = n > 1 ? (i / (n - 1)) * 2 - 1 : 0;
    out.push({
      x: cx - total / 2 + i * step,
      y: cy + t * t * o.arc * o.dir,
      rot: t * o.tilt
    });
  }
  return out;
}

/** Места для пар на столе: до трёх в ряд, дальше — вторым рядом. */
function spot(i, n, g) {
  var cols = n <= 3 ? Math.max(n, 1) : Math.ceil(n / 2);
  var rows = n <= 3 ? 1 : 2;
  var sx = g.cw * 1.62, sy = g.ch * 0.92;
  var col = i % cols, row = Math.floor(i / cols);
  return {
    x: g.mid.x + (col - (cols - 1) / 2) * sx,
    y: g.mid.y + (row - (rows - 1) / 2) * sy
  };
}

/* ── Создание и отрисовка карт ─────────────────────────────────────── */

function ensureCardEls() {
  HD.buildDeck().forEach(function (c) {
    if (cardEls[c.id]) return;
    var el = document.createElement('div');
    el.className = 'card no-anim';
    el.dataset.id = c.id;
    // .cwrap несёт удар о сукно, .c3d — переворот. Разные слои, чтобы
    // анимация scale не затирала rotateY.
    el.innerHTML = '<div class="cwrap"><div class="c3d">' +
                   '<div class="cf front"><img class="face" alt="" src="' + HD.BLANK_PX + '">' +
                   '<span class="wild-mark">ДЖ</span></div>' +
                   '<div class="cf back"><img class="back-img" alt="" src="' + HD.BLANK_PX + '"></div>' +
                   '</div></div>';
    els.cards.appendChild(el);
    cardEls[c.id] = el;
  });
}

function signature(card, trump, theme) {
  var e = HD.eff(card);
  return (card.joker ? 'j' : 'n') + ':' + (e.suit || '-') + ':' + e.rank + ':' +
         (trump || '-') + ':' + theme;
}

/** Ставит на лицо нужный PNG — весь рисунок карты лежит в файле. */
function paint(el, card, trump, theme) {
  var sig = signature(card, trump, theme);
  if (el.dataset.sig === sig) return;
  el.dataset.sig = sig;

  var front = el.querySelector('.front');
  var img   = front.querySelector('img.face');
  var src   = HD.assets.face(theme, card);
  if (img.getAttribute('src') !== src) img.setAttribute('src', src);
  img.alt = HD.cardName(card);

  var e = HD.eff(card), bare = card.joker && !card.as;
  front.classList.toggle('is-wild',  !!card.joker && !bare);   // джокер в обличье
  front.classList.toggle('is-trump', !bare && e.suit === trump);
}

/** Карта легла рубашкой вверх — гасим лицо, чтобы чужую руку не прочли из DOM. */
function unpaint(el) {
  if (el.dataset.sig === '') return;
  el.dataset.sig = '';
  var img = el.querySelector('img.face');
  img.setAttribute('src', HD.BLANK_PX);
  img.alt = '';
}

/** Смена колоды: новые рубашки всем, лица перерисуются следующим кадром. */
function applyDeckArt(theme) {
  var back = HD.assets.back(theme);
  for (var id in cardEls) {
    cardEls[id].querySelector('img.back-img').setAttribute('src', back);
    cardEls[id].dataset.sig = '';
  }
}

/* ── Раскладка ─────────────────────────────────────────────────────── */

function place(map, card, p) { map[card.id] = p; }

function computeLayout(g) {
  var map = {}, i, n;

  /* Колода: стопка со сдвигом; козырь лежит поперёк снизу. */
  var deck = game.deck, bottomIsTrump = deck.length > 0 && deck[0] === game.trumpCard;
  for (i = 0; i < deck.length; i++) {
    if (i === 0 && bottomIsTrump) continue;
    place(map, deck[i], {
      x: g.deck.x + i * 0.13, y: g.deck.y - i * 0.26,
      rot: (i % 5) - 2, z: 120 + i, down: true
    });
  }
  if (bottomIsTrump) {
    place(map, game.trumpCard, {
      x: g.deck.x + g.cw * 0.60, y: g.deck.y + g.ch * 0.05,
      rot: 90, z: 110, down: false
    });
  }

  /* Руки. */
  var ai = game.hands.ai;
  var af = fan(ai.length, g.aiHand.x, g.aiHand.y,
    { maxStep: g.cw * 0.52, width: Math.min(g.W * 0.5, g.cw * 5.2), arc: g.ch * 0.10, tilt: 9, dir: 1 });
  for (i = 0; i < ai.length; i++) {
    place(map, ai[i], { x: af[i].x, y: af[i].y, rot: af[i].rot + 180, z: 300 + i, down: true, hand: 'ai' });
  }

  var me = game.hands.player;
  var mf = fan(me.length, g.myHand.x, g.myHand.y,
    { maxStep: g.cw * 0.78, width: Math.min(g.W * 0.68, g.cw * 8), arc: g.ch * 0.13, tilt: 7, dir: -1 });
  for (i = 0; i < me.length; i++) {
    place(map, me[i], { x: mf[i].x, y: mf[i].y, rot: mf[i].rot, z: 300 + i, down: false, hand: 'me' });
  }

  /* Стол. */
  n = game.table.length;
  for (i = 0; i < n; i++) {
    var s = spot(i, n, g), pair = game.table[i];
    place(map, pair.atk, { x: s.x, y: s.y, rot: (i % 3) * 2 - 2, z: 500 + i * 4, down: false, slot: i });
    if (pair.def) {
      place(map, pair.def, {
        x: s.x + g.cw * 0.24, y: s.y + g.ch * 0.16,
        rot: 8 + (i % 2) * 3, z: 502 + i * 4, down: false, slot: i
      });
    }
  }

  /* Отбой. */
  for (i = 0; i < game.discard.length; i++) {
    var h = (i * 2654435761) % 100;
    place(map, game.discard[i], {
      x: g.discard.x + (h % 9) - 4, y: g.discard.y + (h % 7) - 3,
      rot: (h % 24) - 12, z: 40 + i, down: true
    });
  }

  return map;
}

function apply(map, g, delays) {
  var trump = game.trump, theme = els.app.dataset.deck, id, el, p;
  for (id in cardEls) {
    el = cardEls[id];
    p  = map[id];
    if (!p) { el.style.opacity = '0'; continue; }
    el.style.opacity = '';
    el.style.transform = 'translate3d(' + (p.x - g.cw / 2).toFixed(2) + 'px,' +
                         (p.y - g.ch / 2).toFixed(2) + 'px,0) rotate(' + p.rot.toFixed(2) + 'deg)';
    el.style.zIndex = p.z;
    // Лампа висит над столом: чем ниже карта, тем длиннее и мягче её тень.
    el.style.setProperty('--sh', (0.25 + 0.75 * (p.y / g.H)).toFixed(3));
    el.style.transitionDelay = (delays && delays[id]) ? delays[id] + 'ms' : '';
    el.classList.toggle('down', !!p.down);
    el.classList.toggle('mine', p.hand === 'me');
    el.classList.toggle('on-table', p.slot !== undefined);
    if (p.down) unpaint(el);
    else paint(el, index[id], trump, theme);
  }
}

function render(delays) {
  if (!game) return;
  var g = geo();
  apply(computeLayout(g), g, delays);
  markPlayable();
  renderHud();
}

function markPlayable() {
  var mine = game.hands.player, active = game.actor() === 'player' && game.phase === 'bout';
  var need = game.demand();
  for (var id in cardEls) cardEls[id].classList.remove('playable', 'muted', 'target');
  mine.forEach(function (c) {
    var el = cardEls[c.id];
    if (!active) return;
    if (game.isPlayable(c, 'player')) el.classList.add('playable');
    else el.classList.add('muted');
  });
  if (active && need === 'defend') {
    game.table.forEach(function (p) {
      if (!p.def) cardEls[p.atk.id].classList.add('target');
    });
  }
}

/* ── Верхний слой интерфейса ───────────────────────────────────────── */

function renderHud() {
  els.deckCount.textContent = game.deck.length;
  els.aiCount.textContent   = game.hands.ai.length;
  els.trumpLabel.innerHTML  = game.trump
    ? '<span class="trump-chip" data-suit="' + game.trump + '">' + HD.glyph(game.trump) +
      HD.SUITS[game.trump].ru + '</span>'
    : '—';

  els.msg.textContent = messageText();
  els.msg.classList.toggle('is-mine', game.actor() === 'player');

  var a = game.actor(), d = game.demand(), mine = a === 'player' && game.phase === 'bout';
  toggle(els.btnTake,   mine && d === 'defend');
  toggle(els.btnDone,   mine && d === 'add' && !game.taking);
  toggle(els.btnEnough, mine && d === 'add' && game.taking);

  var stuck = mine && d === 'add' && game.attackerStuck();
  els.btnDone.classList.toggle('urge', stuck);
  els.btnEnough.classList.toggle('urge', stuck);

  els.aiPlate.classList.toggle('thinking', a === 'ai');

  renderLog();
}

function toggle(el, on) { el.classList.toggle('hidden', !on); }

function messageText() {
  if (game.phase === 'over') {
    return game.result === 'draw' ? 'Ничья' : game.result === 'player' ? 'Вы вышли чисто' : 'Вы — дурак';
  }
  var a = game.actor(), d = game.demand();
  if (a === 'ai') return d === 'defend' ? 'Соперник ищет, чем крыть…' : 'Соперник заходит…';
  if (d === 'attack') return 'Ваш заход';
  if (d === 'defend') return 'Кройте или берите';
  return game.taking ? 'Соперник берёт — можно подкинуть' : 'Подкиньте или закройте ход';
}

function renderLog() {
  var last = game.log.slice(-7);
  els.log.innerHTML = last.map(function (e, i) {
    var op = 0.32 + 0.68 * (i / Math.max(last.length - 1, 1));
    return '<div class="log-row' + (e.who === 'player' ? ' me' : e.who === 'ai' ? ' foe' : '') +
           '" style="opacity:' + op.toFixed(2) + '">' + esc(e.text) + '</div>';
  }).join('');
}

function esc(s) {
  return String(s).replace(/[&<>"]/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
  });
}

/* ── Эффекты по событиям движка ────────────────────────────────────── */

function onEngineEvent(ev) {
  var g = geo();
  if (ev.type === 'attack') {
    var s = spot(game.table.length - 1, game.table.length, g);
    fxLater(s.x, s.y, false);
  } else if (ev.type === 'defend') {
    var s2 = spot(ev.slot, game.table.length, g);
    fxLater(s2.x + g.cw * 0.24, s2.y + g.ch * 0.16, ev.trump);
  } else if (ev.type === 'take') {
    if (soundOn) HD.sfx.take();
  } else if (ev.type === 'sweep') {
    setTimeout(function () { if (soundOn) HD.sfx.sweep(); }, 120);
  } else if (ev.type === 'draw') {
    ev.drawn.forEach(function (_, i) {
      setTimeout(function () { if (soundOn) HD.sfx.draw(); }, 90 + i * 85);
    });
  }
}

/** Удар звучит и пылит не в момент клика, а когда карта долетела. */
function fxLater(x, y, trump) {
  setTimeout(function () {
    if (trump) { HD.fx.sparks(x, y, 1); if (soundOn) HD.sfx.trumpHit(); }
    else       { HD.fx.dust(x, y, 1);   if (soundOn) HD.sfx.thud(); }
    var el = document.querySelector('.card.on-table.just-landed');
    if (el) el.classList.remove('just-landed');
  }, 300);
}

function bounce(card) {
  var el = cardEls[card.id];
  if (!el) return;
  el.classList.remove('land');
  void el.offsetWidth;
  el.classList.add('land');
}

/* ── Ходы игрока ───────────────────────────────────────────────────── */

function onCardClick(ev) {
  var el = ev.target.closest ? ev.target.closest('.card') : null;
  if (!el) return;
  var card = index[el.dataset.id];
  if (!card || !game || game.phase !== 'bout') return;
  if (game.actor() !== 'player') return;
  if (game.hands.player.indexOf(card) < 0) return;

  HD.sfx.unlock();
  var d = game.demand();

  if (d === 'defend') {
    var slots = game.beatableSlots(card);
    if (!slots.length) return nudge(el);
    if (card.joker) return openJoker(card, 'defend', slots[0]);
    doDefend(card, slots[0]);
  } else {
    if (!game.canPlayAttack(card)) return nudge(el);
    if (card.joker) return openJoker(card, 'attack', null);
    doAttack(card);
  }
}

function nudge(el) {
  el.classList.remove('nudge');
  void el.offsetWidth;
  el.classList.add('nudge');
  if (soundOn) HD.sfx.click();
}

function doAttack(card, as) {
  if (!game.attack('player', card, as)) return false;
  bounce(card);
  tick();
  return true;
}

function doDefend(card, slot, as) {
  if (!game.defend('player', card, slot, as)) return false;
  bounce(card);
  tick();
  return true;
}

/* ── Свиток джокера ────────────────────────────────────────────────── */

function openJoker(card, mode, slot) {
  pendingJoker = { card: card, mode: mode, slot: slot };
  jokerPick = { suit: null, rank: null };
  buildJokerSuits();
  buildJokerRanks();
  updateJokerPreview();
  els.jokerModal.classList.remove('hidden');
  if (soundOn) HD.sfx.arcane();
  var g = geo();
  HD.fx.arcane(g.mid.x, g.mid.y);
}

function closeJoker() {
  pendingJoker = null;
  els.jokerModal.classList.add('hidden');
}

/** Законно ли обличье для текущего хода — и почему нет. */
function jokerVerdict(suit, rank) {
  if (!HD.jokerAllowed(suit, rank, game.trump)) return { ok: false, why: HD.JOKER_BAN_REASON };
  if (pendingJoker.mode === 'defend') {
    var probe = { joker: true, suit: null, rank: 0, as: { suit: suit, rank: rank } };
    var atk = game.table[pendingJoker.slot].atk;
    if (!HD.beats(probe, atk, game.trump)) return { ok: false, why: 'Этим обличьем карту не покрыть.' };
  } else if (game.table.length) {
    if (!game.tableRanks()[rank]) return { ok: false, why: 'Такого ранга на столе нет — подкинуть нельзя.' };
  }
  return { ok: true, why: '' };
}

function suitHasAny(suit) {
  for (var r = HD.RANK_MIN; r <= HD.RANK_MAX; r++) if (jokerVerdict(suit, r).ok) return true;
  return false;
}

function buildJokerSuits() {
  els.jokerSuits.innerHTML = HD.SUIT_ORDER.map(function (s) {
    var dead = !suitHasAny(s);
    return '<button class="jsuit" data-suit="' + s + '"' + (dead ? ' disabled' : '') + '>' +
           HD.glyph(s) + '<span>' + HD.SUITS[s].ru + '</span>' +
           (s === game.trump ? '<em class="tr">козырь</em>' : '') + '</button>';
  }).join('');
}

function buildJokerRanks() {
  els.jokerRanks.innerHTML = HD.RANKS.map(function (r) {
    var v = jokerPick.suit ? jokerVerdict(jokerPick.suit, r) : { ok: true };
    var banned = jokerPick.suit && jokerPick.suit === game.trump && r === HD.ACE;
    return '<button class="jrank' + (banned ? ' banned' : '') + '" data-rank="' + r + '"' +
           (v.ok ? '' : ' disabled') + ' title="' + esc(HD.rankName(r)) + '">' +
           '<b>' + HD.rankLabel(r) + '</b><span>' + esc(HD.rankName(r)) + '</span></button>';
  }).join('');
}

function syncJokerButtons() {
  Array.prototype.forEach.call(els.jokerSuits.children, function (b) {
    b.classList.toggle('on', b.dataset.suit === jokerPick.suit);
  });
  Array.prototype.forEach.call(els.jokerRanks.children, function (b) {
    b.classList.toggle('on', +b.dataset.rank === jokerPick.rank);
  });
}

function updateJokerPreview() {
  var s = jokerPick.suit, r = jokerPick.rank, slot = els.jokerSlot;
  var theme = els.app.dataset.deck, chosen = s && r;
  syncJokerButtons();

  slot.innerHTML = '<div class="card static"><div class="cwrap"><div class="c3d">' +
                   '<div class="cf front"><img class="face" alt="">' +
                   '<span class="wild-mark">ДЖ</span></div></div></div></div>';
  paint(slot.firstChild,
        { id: 'preview', joker: true, suit: null, rank: 0, as: chosen ? { suit: s, rank: r } : null },
        game.trump, theme);

  if (chosen) {
    var v = jokerVerdict(s, r);
    els.jokerVerdict.textContent = v.ok
      ? 'Джокер станет: ' + HD.rankName(r) + ' ' + HD.SUITS[s].gen + '.'
      : v.why;
    els.jokerVerdict.classList.toggle('bad', !v.ok);
    els.jokerOk.disabled = !v.ok;
  } else {
    els.jokerVerdict.textContent = s ? 'Выберите номинал.' : 'Выберите масть.';
    els.jokerVerdict.classList.remove('bad');
    els.jokerOk.disabled = true;
  }
}

function confirmJoker() {
  if (!pendingJoker) return;
  var s = jokerPick.suit, r = jokerPick.rank;
  if (!jokerVerdict(s, r).ok) return;
  var pj = pendingJoker, as = { suit: s, rank: r };
  closeJoker();
  var ok = pj.mode === 'defend' ? doDefend(pj.card, pj.slot, as) : doAttack(pj.card, as);
  if (ok) {
    var g = geo();
    var sp = pj.mode === 'defend' ? spot(pj.slot, game.table.length, g)
                                  : spot(game.table.length - 1, game.table.length, g);
    setTimeout(function () { HD.fx.arcane(sp.x, sp.y); }, 260);
  }
}

/* ── Петля хода ────────────────────────────────────────────────────── */

function tick() {
  render();
  if (game.phase === 'over') { showOver(); return; }
  if (game.actor() === 'ai') scheduleAi();
}

function scheduleAi() {
  if (aiTimer) return;
  var d = 480 + Math.random() * 420;
  aiTimer = setTimeout(function () {
    aiTimer = null;
    if (!game || game.phase !== 'bout' || game.actor() !== 'ai') { render(); return; }
    var acted = HD.aiMove(game);
    if (acted === 'attack' || acted === 'defend') {
      var last = game.table[game.table.length - 1];
      bounce(acted === 'attack' ? last.atk : last.def || last.atk);
    }
    tick();
  }, d);
}

/* ── Партия ────────────────────────────────────────────────────────── */

function newGame() {
  clearTimeout(aiTimer); aiTimer = null;
  closeJoker();
  els.overModal.classList.add('hidden');
  HD.fx.clear();

  game = new HD.Game({ onEvent: onEngineEvent });
  game.deal();

  index = {};
  [].concat(game.deck, game.hands.player, game.hands.ai).forEach(function (c) { index[c.id] = c; });

  // Стартуем от колоды: все карты в стопке, затем разлёт по рукам.
  var g = geo();
  for (var id in cardEls) {
    var el = cardEls[id];
    el.classList.add('no-anim');
    el.classList.add('down');
    el.style.transitionDelay = '';
    el.style.transform = 'translate3d(' + (g.deck.x - g.cw / 2) + 'px,' + (g.deck.y - g.ch / 2) + 'px,0)';
    el.dataset.sig = '';
  }
  void els.cards.offsetWidth;
  for (var id2 in cardEls) cardEls[id2].classList.remove('no-anim');

  var delays = {};
  game.hands.player.forEach(function (c, i) { delays[c.id] = 90 + i * 95; });
  game.hands.ai.forEach(function (c, i) { delays[c.id] = 135 + i * 95; });

  if (soundOn) HD.sfx.shuffle();
  render(delays);
  setTimeout(function () {
    for (var id3 in cardEls) cardEls[id3].style.transitionDelay = '';
    tick();
  }, 1250);
}

function showOver() {
  var r = game.result;
  els.overTitle.textContent = r === 'draw' ? 'Ничья' : r === 'player' ? 'Победа' : 'Поражение';
  els.overText.textContent  = r === 'draw'
    ? 'Оба вышли вчистую — стол расходится молча.'
    : r === 'player'
      ? 'Соперник остался с картами на руках. Дурак — он.'
      : 'Карты остались у вас. Дурак — вы.';
  els.overModal.classList.remove('hidden');
  if (soundOn) (r === 'ai' ? HD.sfx.lose : HD.sfx.win)();
}

/* ── Меню и настройки ──────────────────────────────────────────────── */

var DECKS = [
  { id: 'classic',   name: 'Классическая', hint: 'Слоновая кость и багрянец' },
  { id: 'steampunk', name: 'Ржавый стимпанк', hint: 'Латунь, заклёпки, окалина' },
  { id: 'fantasy',   name: 'Тёмное фэнтези', hint: 'Пепел и колдовской огонь' },
  { id: 'royal',     name: 'Королевский двор', hint: 'Лазурь и сусальное золото' },
  { id: 'tarot',     name: 'Таро', hint: 'Пергамент под звёздами' },
  { id: 'minimal',   name: 'Минимализм', hint: 'Бумага, графит, ничего лишнего' }
];

function buildDeckPicker() {
  els.deckPicker.innerHTML = DECKS.map(function (d) {
    return '<button class="deck-opt" data-deck-id="' + d.id + '">' +
           '<span class="deck-swatch">' +
             '<img class="sw-back" src="' + HD.assets.back(d.id) + '" alt="Рубашка: ' + d.name + '">' +
             '<img class="sw-face" src="assets/cards/' + d.id + '/crowns_13.png" alt="">' +
           '</span>' +
           '<b>' + d.name + '</b><em>' + d.hint + '</em></button>';
  }).join('');
  syncDeckPicker();
}

function syncDeckPicker() {
  var cur = els.app.dataset.deck;
  Array.prototype.forEach.call(els.deckPicker.children, function (b) {
    b.classList.toggle('on', b.dataset.deckId === cur);
  });
}

function setDeck(id) {
  els.app.dataset.deck = id;
  try { localStorage.setItem('hd.deck', id); } catch (e) {}
  syncDeckPicker();
  applyDeckArt(id);
  warmDeck(id);
  if (game) render();
}

/** Прогреваем колоду и держим кнопку старта запертой, пока картинки в пути. */
function warmDeck(id) {
  var btn = els.btnStart, label = game ? 'Новая партия' : 'Сдать карты';
  if (HD.assets.isReady(id)) { btn.disabled = false; btn.textContent = label; return; }
  btn.disabled = true;
  HD.assets.preload(id, function (done, total) {
    if (els.app.dataset.deck !== id) return;
    if (done < total) btn.textContent = 'Тасую… ' + Math.round(done / total * 100) + '%';
  }).then(function () {
    if (els.app.dataset.deck !== id) return;
    btn.disabled = false;
    btn.textContent = label;
    if (game) render();
  });
}

function setDiff(id) {
  HD.aiProfile = id;
  try { localStorage.setItem('hd.diff', id); } catch (e) {}
  Array.prototype.forEach.call(els.diffPicker.children, function (b) {
    b.classList.toggle('is-on', b.dataset.diff === id);
  });
}

function openMenu() {
  els.menu.classList.remove('hidden');
  toggle(els.btnResume, !!game && game.phase === 'bout');
  if (!els.btnStart.disabled) els.btnStart.textContent = game ? 'Новая партия' : 'Сдать карты';
}
function closeMenu() { els.menu.classList.add('hidden'); }

/* ── Запуск ────────────────────────────────────────────────────────── */

function cache() {
  var $ = function (id) { return document.getElementById(id); };
  els = {
    app: $('app'), table: $('table'), cards: $('cards'), fx: $('fx'),
    msg: $('message'), log: $('log'),
    deckCount: $('deck-count'), aiCount: $('ai-count'), trumpLabel: $('trump-label'),
    aiPlate: $('ai-plate'),
    btnTake: $('btn-take'), btnDone: $('btn-done'), btnEnough: $('btn-enough'),
    menu: $('menu'), deckPicker: $('deck-picker'), diffPicker: $('diff-picker'),
    btnStart: $('btn-start'), btnResume: $('btn-resume'),
    jokerModal: $('joker-modal'), jokerSuits: $('joker-suits'), jokerRanks: $('joker-ranks'),
    jokerSlot: $('joker-card-slot'), jokerVerdict: $('joker-verdict'),
    jokerOk: $('joker-ok'), jokerCancel: $('joker-cancel'),
    overModal: $('over-modal'), overTitle: $('over-title'), overText: $('over-text'),
    btnAgain: $('btn-again'), btnToMenu: $('btn-to-menu'),
    btnMenu: $('btn-menu'), btnSound: $('btn-sound')
  };
}

function wire() {
  els.cards.addEventListener('click', onCardClick);

  els.btnTake.addEventListener('click', function () {
    HD.sfx.unlock();
    if (game.take('player')) tick();
  });
  els.btnDone.addEventListener('click',  function () { if (game.endBout('player')) tick(); });
  els.btnEnough.addEventListener('click', function () { if (game.endBout('player')) tick(); });

  els.deckPicker.addEventListener('click', function (e) {
    var b = e.target.closest('.deck-opt');
    if (b) { setDeck(b.dataset.deckId); HD.sfx.unlock(); if (soundOn) HD.sfx.click(); }
  });
  els.diffPicker.addEventListener('click', function (e) {
    var b = e.target.closest('.seg-btn');
    if (b) setDiff(b.dataset.diff);
  });

  els.btnStart.addEventListener('click', function () { HD.sfx.unlock(); closeMenu(); newGame(); });
  els.btnResume.addEventListener('click', closeMenu);
  els.btnMenu.addEventListener('click', openMenu);
  els.btnAgain.addEventListener('click', function () { els.overModal.classList.add('hidden'); newGame(); });
  els.btnToMenu.addEventListener('click', function () { els.overModal.classList.add('hidden'); openMenu(); });

  els.btnSound.addEventListener('click', function () {
    soundOn = !soundOn;
    HD.sfx.setEnabled(soundOn);
    els.btnSound.setAttribute('aria-pressed', String(soundOn));
    els.btnSound.textContent = soundOn ? '♪' : '✕';
    els.btnSound.classList.toggle('off', !soundOn);
  });

  els.jokerSuits.addEventListener('click', function (e) {
    var b = e.target.closest('.jsuit');
    if (!b || b.disabled) return;
    jokerPick.suit = b.dataset.suit;
    if (jokerPick.rank && !jokerVerdict(jokerPick.suit, jokerPick.rank).ok) jokerPick.rank = null;
    buildJokerRanks();
    updateJokerPreview();
    if (soundOn) HD.sfx.click();
  });
  els.jokerRanks.addEventListener('click', function (e) {
    var b = e.target.closest('.jrank');
    if (!b || b.disabled) return;
    jokerPick.rank = +b.dataset.rank;
    updateJokerPreview();
    if (soundOn) HD.sfx.click();
  });
  els.jokerOk.addEventListener('click', confirmJoker);
  els.jokerCancel.addEventListener('click', closeJoker);

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (!els.jokerModal.classList.contains('hidden')) closeJoker();
      else if (game && game.phase === 'bout') els.menu.classList.contains('hidden') ? openMenu() : closeMenu();
    }
  });

  var rt = null;
  window.addEventListener('resize', function () {
    clearTimeout(rt);
    rt = setTimeout(function () { HD.fx.resize(); if (game) render(); }, 90);
  });
}

HD.boot = function () {
  cache();
  HD.installSprite();

  probe = document.createElement('div');
  probe.className = 'card-probe';
  els.table.appendChild(probe);

  HD.fx.init(els.fx);
  ensureCardEls();
  buildDeckPicker();

  var deck = 'classic', diff = 'sharp';
  try {
    var d = localStorage.getItem('hd.deck');
    if (d && DECKS.some(function (x) { return x.id === d; })) deck = d;
    var f = localStorage.getItem('hd.diff');
    if (f && ['calm', 'sharp', 'ruthless'].indexOf(f) >= 0) diff = f;
  } catch (e) {}

  wire();
  setDiff(diff);
  setDeck(deck);
};

})();
