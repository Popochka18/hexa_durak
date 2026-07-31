/* ═══════════════════════════════════════════════════════════════════════
   Гекса-Дурак · САМОПРОВЕРКА ДВИЖКА
   Гоняет партии без браузера и стережёт инварианты: карты не плодятся и
   не пропадают, ход всегда за кем-то, покрывающая карта действительно
   бьёт, джокер никогда не становится козырным Тузом.

     node tools/selftest.js          # 4000 партий
     node tools/selftest.js 500      # столько, сколько скажете
   ═══════════════════════════════════════════════════════════════════════ */
'use strict';
global.window = global;
const path = require('path');
const JS = f => require(path.join(__dirname, '..', 'js', f));
JS('cards.js'); JS('engine.js'); JS('ai.js');
const HD = global.HD;

const DECK = 92;                       // 6 мастей × 15 рангов + 2 джокера
let fails = 0;
function ok(cond, msg) { if (!cond) { fails++; console.error('  ✗ ' + msg); } }

/* ── 1. Колода ─────────────────────────────────────────────────────── */
{
  const d = HD.buildDeck();
  ok(d.length === DECK, `колода ${d.length}, ожидалось ${DECK}`);
  ok(d.filter(c => c.joker).length === 2, 'джокеров не 2');
  ok(new Set(d.map(c => c.id)).size === DECK, 'дубликаты id');
  HD.SUIT_ORDER.forEach(s => {
    const n = d.filter(c => c.suit === s).length;
    ok(n === 15, `${s}: ${n} карт вместо 15`);
  });
  console.log(`колода: ${DECK} карты — 6 мастей × 15 рангов + 2 джокера`);
}

/* ── 2. Старшинство ────────────────────────────────────────────────── */
{
  ok(HD.JACK === 11 && HD.TOWER === 12 && HD.QUEEN === 13 && HD.KING === 14 && HD.ACE === 15,
     'порядок рангов сбит');
  const c = (r) => ({ suit: 'spades', rank: r, joker: false, as: null });
  const T = 'hearts';
  ok(HD.beats(c(12), c(11), T), 'Башня не бьёт Валета');
  ok(HD.beats(c(13), c(12), T), 'Дама не бьёт Башню');
  ok(HD.beats(c(14), c(13), T), 'Король не бьёт Даму');
  ok(HD.beats(c(15), c(14), T), 'Туз не бьёт Короля');
  ok(!HD.beats(c(14), c(15), T), 'Король бьёт Туза');
  ok(HD.rankName(12) === 'Башня' && HD.rankName(14) === 'Король', 'подписи рангов сбиты');
  console.log('старшинство: … Валет < Башня < Дама < Король < Туз');
}

/* ── 3. Запрет для джокера ─────────────────────────────────────────── */
{
  const T = 'hearts';
  let banned = 0;
  HD.SUIT_ORDER.forEach(s => {
    for (let r = HD.RANK_MIN; r <= HD.RANK_MAX; r++) {
      const allowed = HD.jokerAllowed(s, r, T);
      const shouldBan = (s === T && r === HD.ACE);
      ok(allowed === !shouldBan, `валидация сбоит на ${s}/${r}`);
      if (!allowed) banned++;
    }
  });
  ok(banned === 1, `запрещено ${banned} комбинаций вместо одной`);
  console.log('джокер: из 90 обличий запрещено ровно одно — козырный Туз');

  const card = (s, r) => ({ suit: s, rank: r, joker: false, as: null });
  ok(!HD.jokerCanBeat(card(T, HD.ACE),  T), 'козырного Туза джокер покрыл');
  ok(!HD.jokerCanBeat(card(T, HD.KING), T), 'козырного Короля джокер покрыл');
  ok(HD.jokerCanBeat(card(T, HD.QUEEN), T), 'козырную Даму джокер не покрыл');
  ok(HD.jokerCanBeat(card('spades', HD.ACE), T), 'некозырного Туза джокер не покрыл');
  console.log('следствие: козырные Король и Туз джокером непокрываемы');
}

/* ── 4. Партии ─────────────────────────────────────────────────────── */

/** Простейший жадный игрок за вторую сторону. */
function greedy(g, who) {
  if (g.demand() === 'defend') {
    const slot = g.table.findIndex(p => !p.def);
    const atk = g.table[slot].atk;
    for (const c of g.hands[who])
      if (!c.joker && HD.beats(c, atk, g.trump)) return g.defend(who, c, slot) && 'defend';
    for (const c of g.hands[who]) {
      if (!c.joker) continue;
      const face = HD.minimalJokerBeat(atk, g.trump);
      if (face && g.defend(who, c, slot, face)) return 'defend';
    }
    return g.take(who) && 'take';
  }
  for (const c of g.hands[who])
    if (!c.joker && g.canPlayAttack(c) && g.attack(who, c)) return 'attack';
  if (g.table.length) return g.endBout(who) && 'end';
  for (const c of g.hands[who])
    if (c.joker && g.attack(who, c, { suit: g.trump, rank: HD.KING })) return 'attack';
  return null;
}

function census(g) {
  const all = [].concat(g.deck, g.hands.player, g.hands.ai, g.discard);
  g.table.forEach(p => { all.push(p.atk); if (p.def) all.push(p.def); });
  return all;
}

const GAMES = parseInt(process.argv[2], 10) || 4000;
const res = { player: 0, ai: 0, draw: 0 };
let stalls = 0, maxSteps = 0, jokerOnTable = 0, banViolations = 0;

for (let n = 0; n < GAMES && fails === 0; n++) {
  const g = new HD.Game({});
  g.deal();
  ok(g.hands.player.length === 6 && g.hands.ai.length === 6, 'раздали не по 6');
  ok(!g.trumpCard.joker, 'козырем вскрылся джокер');
  ok(g.deck.length === DECK - 12, 'после раздачи в колоде не ' + (DECK - 12));

  let steps = 0;
  while (g.phase === 'bout' && steps < 3000) {
    steps++;
    const who = g.actor();
    if (!who) { ok(false, 'фаза bout, но ходить некому'); break; }
    if (!(who === 'ai' ? HD.aiMove(g) : greedy(g, who))) { stalls++; break; }

    const all = census(g);
    if (all.length !== DECK) { ok(false, `карт стало ${all.length}`); break; }
    if (new Set(all.map(c => c.id)).size !== DECK) { ok(false, 'карта задвоилась'); break; }
    if (g.table.length > 6) { ok(false, 'на столе больше 6 пар'); break; }

    for (const p of g.table) {
      if (p.def && !HD.beats(p.def, p.atk, g.trump)) { ok(false, 'покрыто картой, которая не бьёт'); break; }
      for (const c of [p.atk, p.def]) {
        if (c && c.joker && c.as) {
          jokerOnTable++;
          if (c.as.suit === g.trump && c.as.rank === HD.ACE) banViolations++;
        }
      }
    }
    for (const c of [].concat(g.hands.player, g.hands.ai, g.discard, g.deck))
      if (c.joker && c.as) { ok(false, 'джокер унёс обличье со стола'); break; }
  }

  maxSteps = Math.max(maxSteps, steps);
  if (g.phase !== 'over') { stalls++; continue; }
  res[g.result]++;
  ok(census(g).length === DECK, 'на финале карт не ' + DECK);
}

ok(stalls === 0, `партий зависло: ${stalls}`);
ok(banViolations === 0, `джокер стал козырным Тузом ${banViolations} раз`);

console.log(`партий: ${GAMES} · зависаний: ${stalls} · макс. ходов: ${maxSteps}`);
console.log(`исходы — бот выиграл ${res.ai}, жадный игрок ${res.player}, ничьих ${res.draw}`);
console.log(`джокер выходил на стол ${jokerOnTable} раз, запрет нарушен ${banViolations} раз`);

if (fails) { console.error(`\nПРОВАЛЕНО: ${fails}`); process.exit(1); }
console.log('\nвсе проверки пройдены');
