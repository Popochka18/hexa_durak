/* ═══════════════════════════════════════════════════════════════════════
   Гекса-Дурак · СОПЕРНИК
   Один ход за вызов. Решения строятся на «цене» карты: расстаться с
   некозырной двойкой дёшево, с козырной Дамой — дорого, с джокером — дороже
   всего. Уровни сложности двигают пороги, а не логику.
   ═══════════════════════════════════════════════════════════════════════ */
(function () {
'use strict';
var HD = window.HD;

var PROFILES = {
  calm:     { trumpCeil: 10, jokerNeed: 'desperate', dump: 'shy',   pressure: 2 },
  sharp:    { trumpCeil: 12, jokerNeed: 'losing',    dump: 'full',  pressure: 3 },
  ruthless: { trumpCeil: 14, jokerNeed: 'winning',   dump: 'full',  pressure: 4 }
};

HD.aiProfile = 'sharp';
function P() { return PROFILES[HD.aiProfile] || PROFILES.sharp; }

/** Во что обходится расставание с картой. */
function cost(card, trump) {
  if (card.joker) return 400;
  if (card.suit === trump) return 100 + card.rank * 4;
  return card.rank;
}

function cheapest(cards, trump) {
  return cards.slice().sort(function (a, b) { return cost(a, trump) - cost(b, trump); })[0] || null;
}

/* ── Атака ─────────────────────────────────────────────────────────── */

function aiAttack(game) {
  var trump = game.trump, hand = game.hands.ai, p = P();
  var plain = hand.filter(function (c) { return !c.joker && game.canPlayAttack(c); });
  var jokers = hand.filter(function (c) { return c.joker && game.canPlayAttack(c); });
  var opening = game.table.length === 0;

  if (opening) {
    if (plain.length) return doAttack(game, cheapest(plain, trump));
    // на руках только джокеры — заходим сильным обличьем
    if (jokers.length) return doAttack(game, jokers[0], openingJokerFace(game));
    return null;
  }

  /* Подкидка. Если соперник берёт — сгружаем всё некозырное. */
  if (game.taking) {
    var junk = plain.filter(function (c) {
      if (c.suit === trump) return game.deck.length === 0 && c.rank <= 5;
      return p.dump === 'full' || c.rank <= 10;
    });
    if (junk.length) return doAttack(game, cheapest(junk, trump));
    return game.endBout('ai') ? 'end' : null;
  }

  /* Обычная подкидка: давим, пока это дёшево. */
  var defLeft = game.hands.player.length;
  var pick = cheapest(plain, trump);
  if (pick) {
    var c = cost(pick, trump);
    var worth = c <= 10                       // некозырная мелочь — всегда
             || defLeft <= p.pressure         // соперник на исходе — дожимаем
             || (game.deck.length === 0 && c < 100);
    if (worth) return doAttack(game, pick);
  }
  // джокером подкидываем только чтобы добить
  if (jokers.length && defLeft <= 1 && p.jokerNeed !== 'desperate') {
    var face = addJokerFace(game);
    if (face) return doAttack(game, jokers[0], face);
  }
  return game.endBout('ai') ? 'end' : null;
}

function doAttack(game, card, as) {
  return game.attack('ai', card, as) ? 'attack' : null;
}

/** Заход джокером: козырный Король — потолок дозволенного. */
function openingJokerFace(game) {
  return { suit: game.trump, rank: HD.KING };
}

/** Подкидка джокером: ранг обязан лежать на столе, масть — любая законная. */
function addJokerFace(game) {
  var ranks = Object.keys(game.tableRanks()).map(Number).sort(function (a, b) { return b - a; });
  for (var i = 0; i < ranks.length; i++) {
    var r = ranks[i];
    if (HD.jokerAllowed(game.trump, r, game.trump)) return { suit: game.trump, rank: r };
    var alt = HD.SUIT_ORDER.filter(function (s) { return s !== game.trump; })[0];
    if (HD.jokerAllowed(alt, r, game.trump)) return { suit: alt, rank: r };
  }
  return null;
}

/* ── Защита ────────────────────────────────────────────────────────── */

function aiDefend(game) {
  var trump = game.trump, hand = game.hands.ai, p = P();
  var slot = game.table.findIndex(function (x) { return !x.def; });
  if (slot < 0) return null;
  var atk = game.table[slot].atk, a = HD.eff(atk);

  var beaters = hand.filter(function (c) { return !c.joker && HD.beats(c, atk, trump); });
  var best = cheapest(beaters, trump);
  var endgame = game.deck.length === 0;

  if (best) {
    var spendsTrump = best.suit === trump && a.suit !== trump;
    if (spendsTrump && !endgame) {
      // не режем мелочь дорогим козырем, пока колода жива
      var tooDear = best.rank > p.trumpCeil && a.rank <= 9;
      if (tooDear && game.hands.ai.length >= 4) return game.take('ai') ? 'take' : null;
    }
    return game.defend('ai', best, slot) ? 'defend' : null;
  }

  /* Обычных карт нет. Остаётся джокер — если он вообще способен покрыть. */
  var joker = hand.filter(function (c) { return c.joker; })[0];
  if (joker && HD.jokerCanBeat(atk, trump)) {
    var need = p.jokerNeed;
    var desperate = endgame || hand.length <= 2;
    var losing    = endgame || hand.length <= 4 || game.deck.length <= 6;
    var use = need === 'desperate' ? desperate
            : need === 'losing'    ? losing
            : true;                                    // ruthless жжёт сразу
    if (use) {
      var face = HD.minimalJokerBeat(atk, trump);
      if (face && game.defend('ai', joker, slot, face)) return 'defend';
    }
  }

  return game.take('ai') ? 'take' : null;
}

/* ── Точка входа: ровно одно действие ──────────────────────────────── */

HD.aiMove = function (game) {
  if (game.phase !== 'bout' || game.actor() !== 'ai') return null;
  var d = game.demand();
  if (d === 'defend') return aiDefend(game);
  if (d === 'attack' || d === 'add') return aiAttack(game);
  return null;
};

})();
