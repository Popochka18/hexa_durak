/* ═══════════════════════════════════════════════════════════════════════
   Гекса-Дурак · МОДЕЛЬ КОЛОДЫ
   6 мастей × 14 номиналов + 2 джокера = 86 карт.
   Короля нет. Ранг «Башня» стоит между Валетом и Дамой.
   ═══════════════════════════════════════════════════════════════════════ */
(function () {
'use strict';
var HD = window.HD || (window.HD = {});

/* ── Масти ─────────────────────────────────────────────────────────── */

HD.SUIT_ORDER = ['wheels', 'crowns', 'spades', 'crosses', 'diamonds', 'hearts'];

HD.SUITS = {
  wheels:   { id: 'wheels',   ru: 'Колёса',  one: 'Колесо', gen: 'колёс'  },
  crowns:   { id: 'crowns',   ru: 'Короны',  one: 'Корона', gen: 'корон'  },
  spades:   { id: 'spades',   ru: 'Пики',    one: 'Пика',   gen: 'пик'    },
  crosses:  { id: 'crosses',  ru: 'Кресты',  one: 'Крест',  gen: 'крестов'},
  diamonds: { id: 'diamonds', ru: 'Бубны',   one: 'Бубна',  gen: 'бубён'  },
  hearts:   { id: 'hearts',   ru: 'Черви',   one: 'Червь',  gen: 'червей' }
};

/* ── Номиналы ───────────────────────────────────────────────────────
   1..10, Валет(11), Башня(12), Дама(13), Король(14), Туз(15).
   Башня стоит между Валетом и Дамой, Король — между Дамой и Тузом.  */

HD.RANK_MIN = 1;
HD.RANK_MAX = 15;
HD.ACE      = 15;
HD.KING     = 14;
HD.QUEEN    = 13;
HD.TOWER    = 12;
HD.JACK     = 11;

HD.RANKS = (function () { var a = []; for (var r = 1; r <= 15; r++) a.push(r); return a; })();

var RANK_LABEL = { 11: 'В', 12: 'Б', 13: 'Д', 14: 'К', 15: 'Т' };
var RANK_NAME  = { 11: 'Валет', 12: 'Башня', 13: 'Дама', 14: 'Король', 15: 'Туз' };

HD.rankLabel = function (r) { return RANK_LABEL[r] || String(r); };
HD.rankName  = function (r) { return RANK_NAME[r]  || String(r); };

HD.cardName = function (card) {
  var e = HD.eff(card);
  if (card.joker && !card.as) return 'Джокер';
  var n = HD.rankName(e.rank) + ' ' + HD.SUITS[e.suit].gen;
  return card.joker ? 'Джокер в обличье: ' + n : n;
};

/* ── Карта ─────────────────────────────────────────────────────────── */
/* { id, suit, rank, joker, as:{suit,rank}|null }
   `as` — объявленное обличье джокера, живёт до конца хода.            */

function makeCard(suit, rank) {
  return { id: suit + '-' + rank, suit: suit, rank: rank, joker: false, as: null };
}
function makeJoker(n) {
  return { id: 'joker-' + n, suit: null, rank: 0, joker: true, as: null };
}

/** Действующие масть и номинал карты (с учётом обличья джокера). */
HD.eff = function (card) {
  return card.as ? card.as : { suit: card.suit, rank: card.rank };
};

/** Сбросить обличье — вызывается, когда карта покидает стол. */
HD.strip = function (card) { card.as = null; return card; };

HD.buildDeck = function () {
  var deck = [], i, j;
  for (i = 0; i < HD.SUIT_ORDER.length; i++) {
    for (j = HD.RANK_MIN; j <= HD.RANK_MAX; j++) deck.push(makeCard(HD.SUIT_ORDER[i], j));
  }
  deck.push(makeJoker(1), makeJoker(2));
  return deck; // 84 + 2 = 86
};

/* ── Тасование: Фишер–Йетс, по возможности на крипто-энтропии ──────── */

function randInt(n) {
  if (window.crypto && window.crypto.getRandomValues) {
    // отсечение по модулю, чтобы распределение осталось равномерным
    var limit = Math.floor(0x100000000 / n) * n, buf = new Uint32Array(1), v;
    do { window.crypto.getRandomValues(buf); v = buf[0]; } while (v >= limit);
    return v % n;
  }
  return Math.floor(Math.random() * n);
}

HD.shuffle = function (arr) {
  for (var i = arr.length - 1; i > 0; i--) {
    var j = randInt(i + 1), t = arr[i];
    arr[i] = arr[j]; arr[j] = t;
  }
  return arr;
};

/* ── Правила боя ───────────────────────────────────────────────────── */

/** Бьёт ли `def` карту `atk` при козыре `trump`. */
HD.beats = function (def, atk, trump) {
  var d = HD.eff(def), a = HD.eff(atk);
  if (!d.suit || !a.suit) return false;      // необъявленный джокер не бьёт
  if (d.suit === a.suit) return d.rank > a.rank;
  return d.suit === trump && a.suit !== trump;
};

/* ── Джокер ────────────────────────────────────────────────────────── */

/** СТРОГОЕ ИСКЛЮЧЕНИЕ: джокер не может стать козырным Тузом. */
HD.jokerAllowed = function (suit, rank, trump) {
  if (!suit || !rank) return false;
  if (rank < HD.RANK_MIN || rank > HD.RANK_MAX) return false;
  if (!HD.SUITS[suit]) return false;
  return !(suit === trump && rank === HD.ACE);
};

HD.JOKER_BAN_REASON = 'Козырный Туз джокеру не даётся.';

/**
 * Может ли джокер в принципе побить карту `atk`.
 * Следствие запрета: козырных Короля и Туза джокером не покрыть — для
 * этого потребовался бы козырный Туз, а он джокеру заказан.
 */
HD.jokerCanBeat = function (atk, trump) {
  return HD.minimalJokerBeat(atk, trump) !== null;
};

/** Минимальное законное обличье, которым джокер побьёт `atk`. */
HD.minimalJokerBeat = function (atk, trump) {
  var a = HD.eff(atk);
  if (!a.suit) return null;
  if (a.suit !== trump) {
    // любой козырь кроет некозырную карту; козырная единица заведомо разрешена
    return { suit: trump, rank: HD.RANK_MIN };
  }
  // против козыря нужен старший козырь, а Туз под запретом:
  // потолок джокера в козырной масти — Король
  if (a.rank >= HD.KING) return null;
  return { suit: trump, rank: a.rank + 1 };
};

/* ── Сортировка руки: масти по порядку, козырь в хвост, джокеры последние ── */

HD.sortHand = function (hand, trump) {
  var order = {};
  HD.SUIT_ORDER.forEach(function (s, i) { order[s] = i; });
  hand.sort(function (a, b) {
    if (a.joker !== b.joker) return a.joker ? 1 : -1;
    if (a.joker) return a.id < b.id ? -1 : 1;
    var at = a.suit === trump, bt = b.suit === trump;
    if (at !== bt) return at ? 1 : -1;
    if (a.suit !== b.suit) return order[a.suit] - order[b.suit];
    return a.rank - b.rank;
  });
  return hand;
};

/* ═══════════════════════════════════════════════════════════════════
   ВЕКТОРНЫЕ ЗНАКИ МАСТЕЙ
   Собираем один <svg> со <symbol> и дальше пользуемся <use>.
   Шестерня и звезда считаются, а не рисуются руками.
   ═══════════════════════════════════════════════════════════════════ */

function pt(cx, cy, r, a) {
  return (cx + Math.cos(a) * r).toFixed(2) + ',' + (cy + Math.sin(a) * r).toFixed(2);
}

/** Замкнутый контур шестерни с `teeth` зубьями. */
function gearPath(cx, cy, rO, rI, teeth) {
  var step = Math.PI * 2 / teeth, ow = step * 0.17, iw = step * 0.17, d = '', i, a;
  for (i = 0; i < teeth; i++) {
    a = -Math.PI / 2 + i * step;
    d += (i ? 'L' : 'M') + pt(cx, cy, rO, a - ow) +
         'L' + pt(cx, cy, rO, a + ow) +
         'L' + pt(cx, cy, rI, a + step / 2 - iw) +
         'L' + pt(cx, cy, rI, a + step / 2 + iw);
  }
  return d + 'Z';
}

/** Окружность как две дуги — нужна для отверстия по правилу evenodd. */
function ringPath(cx, cy, r) {
  return 'M' + (cx - r) + ',' + cy +
         'a' + r + ',' + r + ' 0 1,0 ' + (r * 2) + ',0' +
         'a' + r + ',' + r + ' 0 1,0 ' + (-r * 2) + ',0Z';
}

function starPath(cx, cy, rO, rI, points) {
  var step = Math.PI * 2 / points, d = '', i, a;
  for (i = 0; i < points; i++) {
    a = -Math.PI / 2 + i * step;
    d += (i ? 'L' : 'M') + pt(cx, cy, rO, a) + 'L' + pt(cx, cy, rI, a + step / 2);
  }
  return d + 'Z';
}

var GLYPHS = {
  spades:
    '<path d="M50 6C50 6 16 33 16 55c0 13 9 22 20 22 6 0 11-2 14-6-2 13-6 20-14 25h28c-8-5-12-12-14-25 3 4 8 6 14 6 11 0 20-9 20-22C84 33 50 6 50 6Z"/>',

  hearts:
    '<path d="M50 93C50 93 9 62 9 37 9 21 21 11 34 11c8 0 13 4 16 9 3-5 8-9 16-9 13 0 25 10 25 26 0 25-41 56-41 56Z"/>',

  diamonds:
    '<path d="M50 5 87 50 50 95 13 50Z"/>',

  crosses:
    '<circle cx="50" cy="28" r="19"/><circle cx="27" cy="60" r="19"/><circle cx="73" cy="60" r="19"/>' +
    '<path d="M45 58c1 16-2 27-9 36h28c-7-9-10-20-9-36Z"/>',

  crowns:
    '<path d="M12 60 5 21l25 18L50 8l20 31 25-18-7 39Z"/>' +
    '<rect x="11" y="68" width="78" height="13" rx="3"/>' +
    '<circle cx="5" cy="17" r="6"/><circle cx="50" cy="5" r="6"/><circle cx="95" cy="17" r="6"/>',

  wheels:
    '<path fill-rule="evenodd" d="' + gearPath(50, 50, 47, 34, 9) + ' ' + ringPath(50, 50, 15) + '"/>' +
    '<circle cx="50" cy="50" r="7"/>',

  joker:
    '<path d="' + starPath(50, 50, 47, 17, 8) + '"/>' +
    '<circle cx="50" cy="50" r="8" fill="none" stroke="currentColor" stroke-width="4"/>'
};

HD.installSprite = function () {
  if (document.getElementById('hd-sprite')) return;
  var parts = ['<svg id="hd-sprite" aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden">'];
  Object.keys(GLYPHS).forEach(function (k) {
    parts.push('<symbol id="g-' + k + '" viewBox="0 0 100 100">' + GLYPHS[k] + '</symbol>');
  });
  parts.push('</svg>');
  var host = document.createElement('div');
  host.innerHTML = parts.join('');
  document.body.insertBefore(host.firstChild, document.body.firstChild);
};

HD.glyph = function (suitOrJoker) {
  return '<svg class="pip" viewBox="0 0 100 100" aria-hidden="true"><use href="#g-' + suitOrJoker + '"/></svg>';
};

})();
