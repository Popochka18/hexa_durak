/* Гекса-Дурак · точка входа */
(function () {
'use strict';
function go() { window.HD.boot(); }
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go);
else go();
})();
