/* ═══════════════════════════════════════════════════════════════════════
   Гекса-Дурак · ДВИЖОК
   Чистая логика: состояние, правила, машина фаз. Ничего не знает про DOM.
   ═══════════════════════════════════════════════════════════════════════ */
(function () {
'use strict';
var HD = window.HD;

var HAND_SIZE  = 6;
var MAX_ATTACK = 6;   // не больше шести карт за один ход

/* Фазы: 'idle' → 'deal' → 'bout' ⇄ 'bout' → 'over' */

function Game(opts) {
  opts = opts || {};
  this.onEvent = opts.onEvent || function () {};
  this.log = [];
}

/* ── Раздача ───────────────────────────────────────────────────────── */

Game.prototype.deal = function () {
  var deck = HD.shuffle(HD.buildDeck()), i;

  // Карты тянем с конца массива, поэтому «низ» колоды — индекс 0.
  // Козырь вскрывается нижней картой: джокеру там делать нечего.
  if (deck[0].joker) {
    for (i = 1; i < deck.length; i++) {
      if (!deck[i].joker) { var t = deck[0]; deck[0] = deck[i]; deck[i] = t; break; }
    }
  }

  this.deck      = deck;
  this.trumpCard = deck[0];
  this.trump     = deck[0].suit;
  this.hands     = { player: [], ai: [] };
  this.discard   = [];
  this.table     = [];          // [{ atk, def }]
  this.taking    = false;       // защищающийся объявил «беру»
  this.boutLimit = MAX_ATTACK;
  this.phase     = 'deal';
  this.result    = null;
  this.log       = [];

  for (i = 0; i < HAND_SIZE; i++) {
    this.hands.player.push(deck.pop());
    this.hands.ai.push(deck.pop());
  }
  HD.sortHand(this.hands.player, this.trump);

  // Первым ходит тот, у кого младший козырь; если козырей нет — игрок.
  var lowP = this.lowestTrump('player'), lowA = this.lowestTrump('ai');
  if (lowA !== null && (lowP === null || lowA < lowP)) this.attacker = 'ai';
  else this.attacker = 'player';

  this.phase = 'bout';
  this.note(this.attacker === 'player'
    ? 'Козырь — ' + HD.SUITS[this.trump].ru + '. Первый ход ваш.'
    : 'Козырь — ' + HD.SUITS[this.trump].ru + '. Соперник заходит первым.');
  return this;
};

Game.prototype.lowestTrump = function (who) {
  var best = null, self = this;
  this.hands[who].forEach(function (c) {
    if (!c.joker && c.suit === self.trump && (best === null || c.rank < best)) best = c.rank;
  });
  return best;
};

/* ── Опрос состояния ───────────────────────────────────────────────── */

Game.prototype.defender = function () { return this.attacker === 'player' ? 'ai' : 'player'; };
Game.prototype.opponentOf = function (w) { return w === 'player' ? 'ai' : 'player'; };
Game.prototype.undefended = function () {
  return this.table.filter(function (p) { return !p.def; });
};

/** Чей сейчас ход: 'player' | 'ai' | null. */
Game.prototype.actor = function () {
  if (this.phase !== 'bout') return null;
  if (this.taking) return this.attacker;                 // добираем в подкидку
  return this.undefended().length ? this.defender() : this.attacker;
};

/** Что от него требуется: 'attack' | 'defend' | 'add' | null. */
Game.prototype.demand = function () {
  if (this.phase !== 'bout') return null;
  if (this.taking) return 'add';
  if (this.undefended().length) return 'defend';
  return this.table.length ? 'add' : 'attack';
};

/** Ранги, лежащие на столе, — только их и можно подкидывать. */
Game.prototype.tableRanks = function () {
  var set = {};
  this.table.forEach(function (p) {
    set[HD.eff(p.atk).rank] = true;
    if (p.def) set[HD.eff(p.def).rank] = true;
  });
  return set;
};

/** Есть ли ещё место для подкидываемой карты. */
Game.prototype.canAddMore = function () {
  if (this.table.length >= this.boutLimit) return false;
  if (this.taking) return true;
  // защищающемуся должно остаться чем крыть
  return this.hands[this.defender()].length > this.undefended().length;
};

/* ── Законность хода ───────────────────────────────────────────────── */

/** Можно ли зайти/подкинуть этой картой (для джокера — хотя бы одним обличьем). */
Game.prototype.canPlayAttack = function (card) {
  if (this.actor() !== this.cardOwnerRole(card)) return false;
  var d = this.demand();
  if (d !== 'attack' && d !== 'add') return false;
  if (d === 'attack') return true;                       // стол пуст — заходим чем угодно
  if (!this.canAddMore()) return false;
  var ranks = this.tableRanks();
  // джокер подстроится под любой ранг: запрещена лишь пара «козырь + Туз»,
  // а мастей шесть, так что законное обличье найдётся всегда
  if (card.joker) return Object.keys(ranks).length > 0;
  return !!ranks[card.rank];
};

/** Индексы пар на столе, которые эта карта способна покрыть. */
Game.prototype.beatableSlots = function (card) {
  var out = [], self = this;
  this.table.forEach(function (p, i) {
    if (p.def) return;
    if (card.joker) { if (HD.jokerCanBeat(p.atk, self.trump)) out.push(i); }
    else if (HD.beats(card, p.atk, self.trump)) out.push(i);
  });
  return out;
};

Game.prototype.canPlayDefense = function (card) {
  if (this.demand() !== 'defend') return false;
  return this.beatableSlots(card).length > 0;
};

/** Единый ответ для подсветки руки. */
Game.prototype.isPlayable = function (card, who) {
  if (this.actor() !== who) return false;
  var d = this.demand();
  if (d === 'defend') return this.canPlayDefense(card);
  return this.canPlayAttack(card);
};

Game.prototype.cardOwnerRole = function (card) {
  return this.hands.player.indexOf(card) >= 0 ? 'player'
       : this.hands.ai.indexOf(card) >= 0 ? 'ai' : null;
};

/* ── Ходы ──────────────────────────────────────────────────────────── */

function pull(hand, card) {
  var i = hand.indexOf(card);
  if (i < 0) return false;
  hand.splice(i, 1);
  return true;
}

/**
 * Зайти или подкинуть. `as` — обличье для джокера {suit, rank}.
 * Возвращает false, если ход незаконен.
 */
Game.prototype.attack = function (who, card, as) {
  if (this.actor() !== who) return false;
  var d = this.demand();
  if (d !== 'attack' && d !== 'add') return false;

  if (card.joker) {
    if (!as || !HD.jokerAllowed(as.suit, as.rank, this.trump)) return false;
    if (d === 'add') {
      if (!this.canAddMore() || !this.tableRanks()[as.rank]) return false;
    }
    card.as = { suit: as.suit, rank: as.rank };
  } else {
    if (!this.canPlayAttack(card)) return false;
  }

  if (!pull(this.hands[who], card)) { card.as = null; return false; }

  // предел хода фиксируем по руке защищающегося в момент захода
  if (this.table.length === 0) {
    this.boutLimit = Math.min(MAX_ATTACK, this.hands[this.defender()].length);
  }

  this.table.push({ atk: card, def: null });
  this.note((who === 'player' ? 'Вы' : 'Соперник') +
            (d === 'attack' ? ' заходит: ' : ' подкидывает: ') + HD.cardName(card), who);
  this.onEvent({ type: 'attack', who: who, card: card });

  if (this.hands[who].length === 0 && !this.taking) this.onEvent({ type: 'handout', who: who });
  return true;
};

/** Покрыть пару `slot`. */
Game.prototype.defend = function (who, card, slot, as) {
  if (this.actor() !== who || this.demand() !== 'defend') return false;
  var pair = this.table[slot];
  if (!pair || pair.def) return false;

  if (card.joker) {
    if (!as || !HD.jokerAllowed(as.suit, as.rank, this.trump)) return false;
    card.as = { suit: as.suit, rank: as.rank };
    if (!HD.beats(card, pair.atk, this.trump)) { card.as = null; return false; }
  } else if (!HD.beats(card, pair.atk, this.trump)) {
    return false;
  }

  if (!pull(this.hands[who], card)) { card.as = null; return false; }

  pair.def = card;
  var isTrump = HD.eff(card).suit === this.trump;
  this.note((who === 'player' ? 'Вы кроете' : 'Соперник кроет') + ': ' +
            HD.cardName(card) + (isTrump ? ' (козырь)' : ''), who);
  this.onEvent({ type: 'defend', who: who, card: card, slot: slot, trump: isTrump });
  return true;
};

/** «Беру» — защищающийся сдаётся, но подкидка ещё возможна. */
Game.prototype.take = function (who) {
  if (this.phase !== 'bout' || this.taking) return false;
  if (who !== this.defender() || !this.undefended().length) return false;
  this.taking = true;
  this.note((who === 'player' ? 'Вы берёте' : 'Соперник берёт'), who);
  this.onEvent({ type: 'take', who: who });
  return true;
};

/** «Бито» / «Хватит» — атакующий закрывает ход. */
Game.prototype.endBout = function (who) {
  if (this.phase !== 'bout' || who !== this.attacker || !this.table.length) return false;
  if (!this.taking && this.undefended().length) return false;
  this.resolveBout();
  return true;
};

/* ── Разбор хода ───────────────────────────────────────────────────── */

Game.prototype.resolveBout = function () {
  var self = this, took = this.taking, defender = this.defender(), moved = [];

  if (took) {
    this.table.forEach(function (p) {
      moved.push(p.atk); if (p.def) moved.push(p.def);
    });
    moved.forEach(function (c) { HD.strip(c); self.hands[defender].push(c); });
    this.onEvent({ type: 'sweep', to: defender, cards: moved.slice() });
  } else {
    this.table.forEach(function (p) {
      moved.push(HD.strip(p.atk)); if (p.def) moved.push(HD.strip(p.def));
    });
    this.discard = this.discard.concat(moved);
    this.onEvent({ type: 'sweep', to: 'discard', cards: moved.slice() });
    this.note('Бито.');
  }

  this.table  = [];
  this.taking = false;

  this.refill();
  HD.sortHand(this.hands.player, this.trump);

  if (this.checkOver()) return;

  // отбился — переходит в атаку; взял — пропускает свой заход
  if (!took) this.attacker = defender;
  this.boutLimit = MAX_ATTACK;

  this.onEvent({ type: 'bout', attacker: this.attacker, took: took });
};

/** Добор до шести: сначала атакующий, затем защищающийся. */
Game.prototype.refill = function () {
  var order = [this.attacker, this.defender()], self = this, drawn = [];
  order.forEach(function (who) {
    while (self.hands[who].length < HAND_SIZE && self.deck.length) {
      var c = self.deck.pop();
      self.hands[who].push(c);
      drawn.push({ who: who, card: c });
    }
  });
  if (drawn.length) this.onEvent({ type: 'draw', drawn: drawn });
};

/* ── Конец партии ──────────────────────────────────────────────────── */

Game.prototype.checkOver = function () {
  if (this.deck.length) return false;
  var p = this.hands.player.length, a = this.hands.ai.length;
  if (p && a) return false;

  if (!p && !a)      this.finish('draw');
  else if (!p)       this.finish('player');
  else               this.finish('ai');
  return true;
};

Game.prototype.finish = function (winner) {
  this.phase  = 'over';
  this.result = winner;                    // 'player' | 'ai' | 'draw'
  this.note(winner === 'draw' ? 'Ничья — оба вышли вчистую.'
          : winner === 'player' ? 'Соперник остался дураком.'
          : 'Дурак — вы.');
  this.onEvent({ type: 'over', winner: winner });
};

/* ── Журнал ────────────────────────────────────────────────────────── */

Game.prototype.note = function (text, who) {
  this.log.push({ text: text, who: who || null });
  if (this.log.length > 60) this.log.shift();
};

/* ── Автопас: ходить нечем — ход закрывается сам ───────────────────── */

/** Есть ли у атакующего хоть одна карта для подкидки. */
Game.prototype.attackerStuck = function () {
  var d = this.demand();
  if (d !== 'add') return false;
  if (!this.canAddMore()) return true;
  var self = this, who = this.attacker;
  return !this.hands[who].some(function (c) { return self.canPlayAttack(c); });
};

HD.Game = Game;
HD.HAND_SIZE = HAND_SIZE;

})();
