// Первый экран «машина по зонам»: кнопка услуги подсвечивает её место на машине и показывает, что делаем и сколько стоит.
// Услуги и цены владелец ведёт в кабинете (/<сайт>/api/catalog). В HTML уже стоит список из сборки, чтобы страница
// была готова сразу; если владелец что-то менял, здесь подставляем его версию.
(function () {
  "use strict";
  const box = document.getElementById("svBox");
  if (!box) return;
  const pickBox = box.querySelector(".sv-pick");
  const what = document.getElementById("svWhat");
  const tag = document.getElementById("svTag");
  let buttons = [];
  let active = null;   // услуга, которую выбрал сам посетитель: повторное нажатие на неё снимает выбор

  const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  function priceText(it) {   // так же считает tools/build.py → price_text
    const a = it.from, b = it.to;
    if (a != null && b != null) return a === b ? fmt(a) + " ₽" : fmt(a) + "–" + fmt(b) + " ₽";
    if (a != null) return "от " + fmt(a) + " ₽";
    if (b != null) return "до " + fmt(b) + " ₽";
    return "после осмотра";
  }

  function pick(btn, user) {
    const z = btn.dataset.z;
    active = user ? btn : null;
    buttons.forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
    box.querySelectorAll(".zone").forEach((g) => g.classList.toggle("on", g.dataset.z === z));
    const b = document.createElement("b"); b.textContent = btn.dataset.label + ".";
    const parts = [b, " " + btn.dataset.text];
    const price = btn.dataset.price;
    if (price && price !== "после осмотра") { const s = document.createElement("span"); s.className = "sv-price"; s.textContent = price; parts.push(" ", s); }
    what.replaceChildren(...parts);
    // подпись у светящейся метки на 3D-машине: что это и сколько стоит
    if (tag) {
      const n = document.createElement("b"); n.textContent = btn.dataset.label;
      tag.replaceChildren(n);
      if (price && price !== "после осмотра") { const s = document.createElement("span"); s.textContent = price; tag.append(s); }
    }
    // 3D-машина (car3d.js) подлетает камерой к зоне; без нажатия — только метка, машина продолжает поворачиваться
    box.dispatchEvent(new CustomEvent("g:zone", { detail: { z, user: !!user } }));
  }
  // второе нажатие на ту же услугу: выбор снимается, машина возвращается к общему виду
  function unpick() {
    active = null;
    buttons.forEach((b) => b.setAttribute("aria-pressed", "false"));
    box.querySelectorAll(".zone").forEach((g) => g.classList.remove("on"));
    what.textContent = "Выберите услугу, и машина покажет, где мы это делаем.";
    if (tag) tag.replaceChildren();
    box.dispatchEvent(new CustomEvent("g:zone", { detail: { z: null, user: true } }));
  }
  // новая услуга — сразу на нажатии (pointerdown); снятие выбора и клавиатура — на click
  function bind() {
    buttons = [...pickBox.querySelectorAll("button")];
    buttons.forEach((b) => {
      b.addEventListener("pointerdown", (e) => { if (e.button === 0 && b !== active) { pick(b, true); b.dataset.pd = "1"; } });
      b.addEventListener("click", () => {
        if (b.dataset.pd) { delete b.dataset.pd; return; }
        if (b === active) unpick(); else pick(b, true);
      });
    });
    pickBox.hidden = !buttons.length;
    if (buttons.length) pick(buttons[0], false); else what.replaceChildren();
  }
  bind();
  // нажали на саму машину (капот, колесо, узел): выбираем первую подходящую услугу из тех, что есть на сайте
  box.addEventListener("g:want", (e) => {
    for (const z of e.detail) { const b = buttons.find((x) => x.dataset.z === z); if (b) { pick(b, true); return; } }
  });
  box.addEventListener("g:ready", () => { const on = buttons.find((b) => b.getAttribute("aria-pressed") === "true"); if (on) pick(on, false); });

  // ---------- услуги и цены из кабинета
  function apply(items) {
    const on = items.filter((it) => it.zone);
    const was = buttons.find((b) => b.getAttribute("aria-pressed") === "true");
    const wasKey = was ? was.dataset.z + "|" + was.dataset.label : "";
    pickBox.replaceChildren(...on.map((it) => {
      const b = document.createElement("button");
      b.type = "button"; b.dataset.z = it.zone; b.dataset.text = it.text || ""; b.dataset.price = priceText(it);
      b.setAttribute("aria-pressed", "false"); b.dataset.label = it.label || it.title;
      const n = document.createElement("span"); n.className = "n"; n.textContent = b.dataset.label;
      const p = document.createElement("span"); p.className = "p"; p.textContent = b.dataset.price;
      b.append(n); if (it.from != null || it.to != null) b.append(p);   // без цены — только название
      return b;
    }));
    bind();
    const again = buttons.find((b) => b.dataset.z + "|" + b.dataset.label === wasKey);
    if (again && (was === active || again !== buttons[0])) pick(again, was === active && !!was);

    const rows = document.getElementById("svcRows");
    if (rows) {
      rows.replaceChildren(...items.map((it) => {
        const li = document.createElement("li");
        const h = document.createElement("h3"); h.textContent = it.title;
        const p = document.createElement("p"); p.textContent = it.text || "";
        const s = document.createElement("span"); s.textContent = priceText(it); s.className = it.from == null && it.to == null ? "price is-tbd" : "price";
        li.append(h, p, s);
        return li;
      }));
      const sec = document.getElementById("svc");
      if (sec) sec.hidden = !items.length;
    }
  }
  const site = document.documentElement.dataset.site;
  if (site && window.fetch) {
    fetch("/" + site + "/api/catalog", { headers: { Accept: "application/json" }, cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d && d.ok && d.custom && Array.isArray(d.items)) apply(d.items); })
      .catch(() => { /* нет связи — остаётся список из сборки */ });
  }
})();
