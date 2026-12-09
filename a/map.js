// Карта в «Как нас найти». Пока посетитель не нажал «Показать карту», к Яндексу не ходим:
// страница грузится быстрее и не ставит чужих cookie. Координаты — из карточки 2ГИС (tools/geo.json).
(function () {
  "use strict";
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest(".geo-load");
    if (!b) return;
    var box = b.closest(".geo-map"), ll = (box.dataset.ll || "").split(",");
    var lon = Number(ll[0]), lat = Number(ll[1]);
    if (!isFinite(lon) || !isFinite(lat)) return;
    var f = document.createElement("iframe");
    f.src = "https://yandex.ru/map-widget/v1/?ll=" + lon + "%2C" + lat + "&z=16&pt=" + lon + "%2C" + lat + "%2Cpm2rdm";
    f.title = box.dataset.title || "Карта";
    f.referrerPolicy = "strict-origin-when-cross-origin";
    f.addEventListener("load", function () { box.classList.add("is-on"); });
    b.disabled = true; b.textContent = "Загружаем карту…";
    box.appendChild(f);
  });
})();
