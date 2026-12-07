// Включает анимации появления до первой отрисовки, чтобы блоки не мигали. Если page.js не загрузится — через 4 с всё покажем как есть.
(function () {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  var root = document.documentElement;
  root.classList.add("anim");
  setTimeout(function () { if (!root.classList.contains("anim-ready")) root.classList.remove("anim"); }, 4000);
})();
