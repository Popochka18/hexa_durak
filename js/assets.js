/* ═══════════════════════════════════════════════════════════════════════
   Гекса-Дурак · АССЕТЫ
   Карты — готовые PNG (см. tools/make_cards.py). На колоду 92 файла:
   6 мастей × 15 рангов + джокер + рубашка.
   ═══════════════════════════════════════════════════════════════════════ */
(function () {
'use strict';
var HD = window.HD;

var BASE = 'assets/cards/';
var loaded = {};                       // тема → Promise
var progress = {};                     // тема → [готово, всего]

/* Прозрачный пиксель: им гасим лицо карты, лежащей рубашкой вверх. */
HD.BLANK_PX = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

function facePath(theme, suit, rank) { return BASE + theme + '/' + suit + '_' + rank + '.png'; }

HD.assets = {
  /** Путь к лицу карты — с учётом обличья, если это джокер. */
  face: function (theme, card) {
    if (card.joker && !card.as) return BASE + theme + '/joker.png';
    var e = HD.eff(card);
    return facePath(theme, e.suit, e.rank);
  },

  back: function (theme) { return BASE + theme + '/back.png'; },

  /** Все файлы колоды. */
  list: function (theme) {
    var out = [BASE + theme + '/back.png', BASE + theme + '/joker.png'];
    HD.SUIT_ORDER.forEach(function (s) {
      HD.RANKS.forEach(function (r) { out.push(facePath(theme, s, r)); });
    });
    return out;
  },

  /**
   * Прогрев колоды. Раздача не должна ждать сети, поэтому партия
   * стартует только после того, как все 92 картинки осели в кеше.
   */
  preload: function (theme, onProgress) {
    if (loaded[theme]) {
      if (onProgress) onProgress(progress[theme][0], progress[theme][1]);
      return loaded[theme];
    }
    var urls = HD.assets.list(theme), left = urls.length, done = 0;
    progress[theme] = [0, urls.length];

    loaded[theme] = new Promise(function (resolve) {
      urls.forEach(function (u) {
        var im = new Image();
        function step() {
          progress[theme][0] = ++done;
          if (onProgress) onProgress(done, urls.length);
          if (--left === 0) resolve(theme);
        }
        im.onload = step;
        im.onerror = step;          // битый файл партию не остановит
        im.src = u;
      });
    });
    return loaded[theme];
  },

  isReady: function (theme) { return !!loaded[theme] && progress[theme][0] === progress[theme][1]; }
};

})();
