// Кабинет: «Услуги и цены». Владелец сам ведёт список услуг сайта: название, что входит, цену «от» и «до»
// и к какому месту 3D-машины на первом экране подлетает кнопка услуги. Сохраняет весь список одним запросом
// PUT /<сайт>/api/catalog (проверки — lib/catalog.js), сайт подхватывает его при следующем открытии (stage.js).
// Подключается сборкой tools/build.py только на сайтах с машиной на первом экране; kabinet.js не меняется.
(function () {
  "use strict";
  const ROOT = document.documentElement, SITE = ROOT.dataset.site;
  const app = document.getElementById("appView"), listHead = document.querySelector("#listPane .head");
  if (!SITE || !app || !listHead) return;

  const API = "/" + SITE + "/api/";
  const ZONE_NAMES = {
    engine: "Двигатель", susp: "Ходовая и подвеска", gear: "Коробка передач", elec: "Электрика", ac: "Кондиционер",
    oil: "Масло и фильтры", diag: "Диагностика", exhaust: "Выхлоп", body: "Кузов", tire: "Колёса", glass: "Стёкла"
  };
  let zones = Object.keys(ZONE_NAMES), maxItems = 20, maxOnCar = 6;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");

  // ---------- деньги: так же, как на сайте (tools/build.py → price_text, stage.js)
  const fmt = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  function priceText(it) {
    const a = it.from, b = it.to;
    if (a != null && b != null) return a === b ? fmt(a) + " ₽" : fmt(a) + "–" + fmt(b) + " ₽";
    if (a != null) return "от " + fmt(a) + " ₽";
    if (b != null) return "до " + fmt(b) + " ₽";
    return "после осмотра";
  }
  function parsePrice(v) {
    const s = String(v || "").replace(/[\s  ₽]/g, "");
    if (!s) return null;
    if (!/^\d{1,8}$/.test(s)) return NaN;
    const n = Number(s);
    return n <= 10000000 ? n : NaN;
  }
  function plural(n, one, few, many) {
    const a = n % 10, b = n % 100;
    return a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many;
  }

  // ---------- состояние: saved — как на сервере, items — черновик на экране
  let saved = [], items = [], loaded = false, loading = null, csrf = "", uid = 0, busy = false;
  const key = (list) => JSON.stringify(list.map(({ title, text, from, to, zone, label }) => ({ title: title.trim(), text: text.trim(), from, to, zone, label: zone ? label.trim() : "" })));
  const dirty = () => loaded && key(items) !== key(saved);
  const withId = (it) => Object.assign({ id: ++uid, title: "", text: "", from: null, to: null, zone: "", label: "" }, it, { id: ++uid, fromRaw: undefined, toRaw: undefined });
  const onCar = () => items.filter((it) => it.zone).length;

  async function req(path, opts) {
    const o = opts || {};
    const headers = { Accept: "application/json" };
    if (o.body !== undefined) headers["Content-Type"] = "application/json";
    if (o.method && o.method !== "GET") headers["X-CSRF-Token"] = csrf;
    let res, data = null;
    try {
      res = await fetch(API + path, { method: o.method || "GET", headers, body: o.body === undefined ? undefined : JSON.stringify(o.body), credentials: "same-origin", cache: "no-store" });
    } catch (e) { throw new Error("Нет связи с сервером. Проверьте интернет и попробуйте ещё раз."); }
    try { data = await res.json(); } catch (e) { /* пустой ответ */ }
    if (!res.ok || !data || data.ok === false) {
      const err = new Error((data && data.error) || "Не получилось. Попробуйте ещё раз через минуту.");
      err.status = res.status; throw err;
    }
    return data;
  }

  function load() {
    if (loading) return loading;
    loading = req("catalog").then((d) => {
      if (Array.isArray(d.zones)) zones = d.zones.filter((z) => ZONE_NAMES[z]);
      maxItems = d.max_items || maxItems; maxOnCar = d.max_on_car || maxOnCar;
      saved = (d.items || []).map(withId);
      items = saved.map(withId);
      loaded = true; render(); entry();
    }).catch((e) => { loading = null; throw e; });
    return loading;
  }

  // ---------- разметка: строка-вход над поиском и отдельная панель
  const el = (tag, cls, attrs) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (attrs) for (const k in attrs) { if (k === "text") n.textContent = attrs[k]; else n.setAttribute(k, attrs[k]); }
    return n;
  };
  const ICON_TAG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 12.6V4.8c0-.7.6-1.3 1.3-1.3h7.8l8 8a1.3 1.3 0 0 1 0 1.8l-7.8 7.8a1.3 1.3 0 0 1-1.8 0z"/><circle cx="8.3" cy="8.3" r="1.5"/></svg>';
  const ICON_UP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 14.5 12 8.5l6 6"/></svg>';
  const ICON_DOWN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9.5l6 6 6-6"/></svg>';
  const ICON_BACK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.5 5 7.5 12l7 7"/></svg>';

  const entryBtn = el("button", "pr-entry", { type: "button", id: "prEntry", "aria-controls": "prPane", "aria-expanded": "false" });
  entryBtn.innerHTML = '<span class="pr-entry-ico">' + ICON_TAG + '</span><span class="pr-entry-t"><span class="pr-entry-name">Услуги и цены</span><span class="pr-entry-sub" id="prEntrySub">Что видят клиенты на сайте</span></span><i class="chev" aria-hidden="true"></i>';
  const search = listHead.querySelector(".search");
  listHead.insertBefore(entryBtn, search || null);

  const pane = el("section", "pane pane-prices", { id: "prPane", "aria-labelledby": "prH", hidden: "" });
  pane.innerHTML =
    '<header class="bar" id="prBar">' +
      '<button class="bar-back pr-back" type="button" id="prBack">' + ICON_BACK + '<span>Заявки</span></button>' +
      '<span class="bar-title" aria-hidden="true">Услуги и цены</span>' +
      '<a class="bar-btn pr-site" id="prSite" href="../#svc" target="_blank" rel="noopener">На сайте</a>' +
    '</header>' +
    '<div class="scroll" id="prScroll">' +
      '<div class="pr-wrap">' +
        '<div class="pr-head">' +
          '<h1 id="prH" tabindex="-1">Услуги и цены</h1>' +
          '<p class="pr-lead">Всё, что здесь, клиенты видят на сайте в разделе «Что делаем и сколько стоит». Если цену не указать, на сайте будет написано «после осмотра».</p>' +
        '</div>' +
        '<section class="pr-car" aria-labelledby="prCarH">' +
          '<div class="pr-car-top"><h2 id="prCarH">Кнопки на 3D-машине</h2><span class="pr-car-count" id="prCarCount"></span></div>' +
          '<p class="pr-car-text">Клиент нажимает кнопку на первом экране, и камера подлетает к этому месту машины. Кнопку можно поставить любой услуге ниже.</p>' +
          '<div class="pr-chips" id="prChips"></div>' +
        '</section>' +
        '<p class="pr-state" id="prState" role="status"></p>' +
        '<ol class="pr-list" id="prList"></ol>' +
        '<button class="pr-add" type="button" id="prAdd"><span aria-hidden="true">+</span>Добавить услугу</button>' +
        '<p class="pr-foot" id="prFoot"></p>' +
      '</div>' +
    '</div>' +
    '<div class="pr-save" id="prSave" aria-hidden="true">' +
      '<p class="pr-save-text" id="prSaveText" role="status">Изменения ещё не на сайте</p>' +
      '<button class="pr-discard" type="button" id="prDiscard">Отменить</button>' +
      '<button class="btn-primary btn-small pr-save-btn" type="button" id="prSaveBtn">Сохранить</button>' +
    '</div>';
  app.append(pane);
  const toastEl = el("div", "toast", { id: "prToast", role: "status", "aria-live": "polite" });
  toastEl.innerHTML = '<span id="prToastText"></span><button type="button" id="prToastAct" hidden></button>';
  document.body.append(toastEl);

  const $ = (id) => document.getElementById(id);
  const list = $("prList"), scroll = $("prScroll"), bar = $("prBar"), saveBar = $("prSave");
  // ссылка «На сайте» ведёт на сайт этого сервиса, где бы ни открыли кабинет
  $("prSite").href = new URL("../#svc", location.href).href;

  // ---------- всплывающее сообщение с действием «Вернуть»
  let toastTimer = 0, toastAction = null;
  function toast(text, opts) {
    const o = opts || {};
    $("prToastText").textContent = text;
    toastEl.classList.toggle("bad", !!o.bad);
    const a = $("prToastAct");
    a.hidden = !o.action; a.textContent = o.action || ""; toastAction = o.onAction || null;
    toastEl.classList.toggle("pr-up", saveBar.classList.contains("on") && !pane.hidden);
    toastEl.classList.add("on");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove("on"), o.action ? 6000 : 3200);
  }
  $("prToastAct").addEventListener("click", () => {
    toastEl.classList.remove("on");
    const h = toastAction; toastAction = null; if (h) h();
  });

  // ---------- строка-вход: сколько услуг и кнопок на машине
  function entry() {
    const sub = $("prEntrySub");
    if (!loaded) { sub.textContent = "Что видят клиенты на сайте"; return; }
    const n = items.length, k = onCar();
    sub.textContent = dirty() ? "Есть несохранённые изменения"
      : n ? n + " " + plural(n, "услуга", "услуги", "услуг") + ", " + k + " " + plural(k, "кнопка", "кнопки", "кнопок") + " на машине" : "Пока пусто";
    entryBtn.classList.toggle("is-dirty", dirty());
  }

  // ---------- карточка услуги
  function zoneSelect(it) {
    const s = el("select", "pr-select");
    const none = el("option", "", { value: "", text: "Без кнопки" }); s.append(none);
    const full = onCar() >= maxOnCar && !it.zone;
    zones.forEach((z) => {
      const o = el("option", "", { value: z, text: ZONE_NAMES[z] });
      if (full) o.disabled = true;
      s.append(o);
    });
    s.value = it.zone;
    return s;
  }
  function field(label, control, cls) {
    const l = el("label", "pr-f" + (cls ? " " + cls : ""));
    l.append(el("span", "pr-f-name", { text: label }), control);
    return l;
  }
  function money(it, k) {
    const wrap = el("span", "pr-money");
    const raw = it[k + "Raw"] !== undefined ? it[k + "Raw"] : it[k] == null ? "" : fmt(it[k]);
    const inp = el("input", "", { type: "text", inputmode: "numeric", autocomplete: "off", maxlength: "11", placeholder: "—", "data-k": k });
    inp.value = raw;
    wrap.append(inp, el("i", "", { text: "₽", "aria-hidden": "true" }));
    return wrap;
  }

  function card(it, i) {
    const li = el("li", "pr-card", { "data-id": String(it.id) });
    const top = el("div", "pr-top");
    const title = el("input", "pr-title", { type: "text", maxlength: "60", placeholder: "Название услуги", "aria-label": "Название услуги", "data-k": "title", autocomplete: "off" });
    title.value = it.title;
    const move = el("div", "pr-move");
    const up = el("button", "pr-icon", { type: "button", "data-act": "up", "aria-label": "Поднять выше" }); up.innerHTML = ICON_UP; up.disabled = i === 0;
    const down = el("button", "pr-icon", { type: "button", "data-act": "down", "aria-label": "Опустить ниже" }); down.innerHTML = ICON_DOWN; down.disabled = i === items.length - 1;
    move.append(up, down);
    top.append(title, move);

    const text = el("textarea", "pr-text", { rows: "2", maxlength: "220", placeholder: "Что входит в работу. Например: диагностика, замена, проверка после ремонта", "aria-label": "Что входит", "data-k": "text" });
    text.value = it.text;

    const prices = el("div", "pr-prices");
    prices.append(field("Цена от", money(it, "from")), field("до", money(it, "to")));
    const shows = el("p", "pr-shows");
    shows.append("На сайте: ", el("b", "", { text: priceText(it) }));

    const zone = field("Кнопка на машине", zoneSelect(it), "pr-zone");
    zone.querySelector("select").dataset.k = "zone";
    const lab = el("input", "", { type: "text", maxlength: "24", placeholder: it.title.slice(0, 24) || "Как на кнопке", "data-k": "label", autocomplete: "off" });
    lab.value = it.label;
    const labF = field("Надпись на кнопке", lab, "pr-label");
    labF.hidden = !it.zone;

    const err = el("p", "pr-err", { role: "alert" });
    const del = el("button", "pr-del", { type: "button", "data-act": "del", text: "Удалить услугу" });
    li.append(top, text, prices, shows, zone, labF, err, del);
    autosize(text);
    return li;
  }

  function autosize(t) {
    requestAnimationFrame(() => { t.style.height = "auto"; t.style.height = t.scrollHeight + 2 + "px"; });
  }

  // ---------- перестройка списка; карточки переезжают плавно (FLIP), фокус остаётся на месте
  function render(focusSel) {
    const before = new Map();
    list.querySelectorAll(".pr-card").forEach((c) => before.set(c.dataset.id, c.getBoundingClientRect().top));
    list.replaceChildren(...items.map(card));
    if (!reduce.matches && before.size) {
      list.querySelectorAll(".pr-card").forEach((c) => {
        const was = before.get(c.dataset.id);
        if (was === undefined) { c.classList.add("is-new"); return; }
        const dy = was - c.getBoundingClientRect().top;
        if (Math.abs(dy) < 1) return;
        c.style.transform = "translateY(" + dy + "px)"; c.style.transition = "none";
        requestAnimationFrame(() => requestAnimationFrame(() => { c.style.transition = ""; c.style.transform = ""; }));
      });
    }
    if (focusSel) { const f = list.querySelector(focusSel); if (f) f.focus({ preventScroll: false }); }
    chips(); state();
  }

  function chips() {
    const box = $("prChips"), k = onCar();
    $("prCarCount").textContent = k + " из " + maxOnCar;
    const on = items.filter((it) => it.zone);
    if (!on.length) { box.replaceChildren(el("span", "pr-chips-empty", { text: "Кнопок нет. Выберите место машины у нужной услуги." })); return; }
    box.replaceChildren(...on.map((it) => {
      const c = el("button", "pr-chip", { type: "button", title: ZONE_NAMES[it.zone] });
      c.append(el("span", "pr-chip-z", { text: ZONE_NAMES[it.zone] }), el("span", "pr-chip-l", { text: (it.label || it.title).trim() || "Без названия" }));
      c.addEventListener("click", () => {
        const cardEl = list.querySelector('.pr-card[data-id="' + it.id + '"]');
        if (cardEl) { cardEl.scrollIntoView({ behavior: reduce.matches ? "auto" : "smooth", block: "center" }); cardEl.querySelector(".pr-select").focus({ preventScroll: true }); }
      });
      return c;
    }));
  }

  // строка состояния, кнопка «Добавить», полоса «Сохранить»
  function state() {
    const d = dirty();
    $("prAdd").disabled = items.length >= maxItems;
    $("prFoot").textContent = items.length >= maxItems ? "Больше " + maxItems + " услуг на сайт не поместится." : "";
    $("prState").textContent = loaded && !items.length ? "Услуг пока нет. Добавьте первую: название и цену, остальное по желанию." : "";
    saveBar.classList.toggle("on", d || busy);
    saveBar.setAttribute("aria-hidden", String(!(d || busy)));
    $("prSaveBtn").tabIndex = d ? 0 : -1; $("prDiscard").tabIndex = d ? 0 : -1;
    if (!busy && !saveBar.classList.contains("is-bad")) $("prSaveText").textContent = "Изменения ещё не на сайте";
    pane.classList.toggle("has-save", d || busy);
    toastEl.classList.toggle("pr-up", (d || busy) && !pane.hidden);   // сообщение не прячется за полосой «Сохранить»
    entry();
  }

  function itemOf(node) {
    const c = node.closest(".pr-card");
    return c ? items.find((it) => String(it.id) === c.dataset.id) : null;
  }

  // ---------- ввод: правим черновик на месте, без перестройки (иначе сбивается курсор)
  list.addEventListener("input", (e) => {
    const t = e.target, it = itemOf(t), k = t.dataset.k;
    if (!it || !k) return;
    const c = t.closest(".pr-card");
    if (k === "from" || k === "to") {
      it[k + "Raw"] = t.value;
      const n = parsePrice(t.value);
      it[k] = Number.isNaN(n) ? it[k] : n;
      it[k + "Bad"] = Number.isNaN(n);
    } else if (k === "zone") {
      it.zone = t.value;
      c.querySelector(".pr-label").hidden = !it.zone;
      // кнопок больше нельзя — у остальных карточек выключаем выбор места
      list.querySelectorAll(".pr-card").forEach((other) => {
        const o = itemOf(other); if (!o) return;
        const full = onCar() >= maxOnCar && !o.zone;
        other.querySelectorAll(".pr-select option").forEach((op) => { if (op.value) op.disabled = full; });
      });
    } else {
      it[k] = t.value;
      if (k === "title") c.querySelector(".pr-label input").placeholder = t.value.slice(0, 24) || "Как на кнопке";
      if (k === "text") autosize(t);
    }
    c.querySelector(".pr-shows b").textContent = priceText(it);
    checkCard(c, it, false);
    if (k === "zone" || k === "label" || k === "title") chips();
    saveBar.classList.remove("is-bad");
    state();
  });
  // цена красиво с пробелами, когда поле отпустили
  list.addEventListener("focusout", (e) => {
    const t = e.target, it = itemOf(t), k = t.dataset && t.dataset.k;
    if (!it || (k !== "from" && k !== "to")) return;
    const n = parsePrice(t.value);
    if (!Number.isNaN(n)) { it[k] = n; it[k + "Raw"] = undefined; t.value = n == null ? "" : fmt(n); }
  });

  function problem(it) {
    if (!it.title.trim()) return "Напишите название услуги";
    if (it.fromBad || it.toBad) return "Цена — целое число рублей, например 2 500";
    if (it.from != null && it.to != null && it.to < it.from) return "Цена «до» меньше, чем «от»";
    return "";
  }
  function checkCard(c, it, loud) {
    const p = problem(it), err = c.querySelector(".pr-err");
    // пустое название не ругаем, пока владелец его набирает; при сохранении — да
    const show = p && (loud || p !== "Напишите название услуги" || c.classList.contains("is-bad"));
    err.textContent = show ? p : "";
    c.classList.toggle("is-bad", !!show);
    return !p;
  }

  // ---------- кнопки в карточке
  list.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-act]"); if (!b) return;
    const it = itemOf(b); if (!it) return;
    const i = items.indexOf(it), act = b.dataset.act;
    if (act === "up" || act === "down") {
      const j = act === "up" ? i - 1 : i + 1;
      if (j < 0 || j >= items.length) return;
      items.splice(i, 1); items.splice(j, 0, it);
      render('.pr-card[data-id="' + it.id + '"] [data-act="' + (j === 0 ? "down" : j === items.length - 1 ? "up" : act) + '"]');
    } else if (act === "del") {
      items.splice(i, 1);
      render();
      const name = it.title.trim();
      toast(name ? "«" + name + "» удалена" : "Услуга удалена", {
        action: "Вернуть", onAction: () => { items.splice(Math.min(i, items.length), 0, it); render('.pr-card[data-id="' + it.id + '"] .pr-title'); }
      });
      const next = list.querySelectorAll(".pr-card")[Math.min(i, items.length - 1)];
      (next ? next.querySelector(".pr-title") : $("prAdd")).focus({ preventScroll: true });
    }
  });

  $("prAdd").addEventListener("click", () => {
    if (items.length >= maxItems) return;
    const it = withId({});
    items.push(it);
    render('.pr-card[data-id="' + it.id + '"] .pr-title');
    const c = list.lastElementChild;
    if (c) c.scrollIntoView({ behavior: reduce.matches ? "auto" : "smooth", block: "center" });
  });

  // ---------- сохранить / отменить
  async function save() {
    if (busy || !dirty()) return;
    let first = null;
    list.querySelectorAll(".pr-card").forEach((c) => { const it = itemOf(c); if (it && !checkCard(c, it, true) && !first) first = c; });
    if (first) {
      first.scrollIntoView({ behavior: reduce.matches ? "auto" : "smooth", block: "center" });
      const bad = first.querySelector(".pr-title");
      if (bad && !bad.value.trim()) bad.focus({ preventScroll: true });
      saveBar.classList.add("is-bad"); $("prSaveText").textContent = "Поправьте отмеченную услугу";
      return;
    }
    busy = true; state();
    const btn = $("prSaveBtn"); btn.disabled = true; btn.textContent = "Сохраняем…";
    $("prSaveText").textContent = "Отправляем на сайт";
    try {
      if (!csrf) csrf = (await req("auth/me")).csrf || "";
      const body = { items: items.map(({ title, text, from, to, zone, label }) => ({ title: title.trim(), text: text.trim(), from, to, zone, label: label.trim() })) };
      let d;
      try { d = await req("catalog", { method: "PUT", body }); }
      catch (e) {
        if (e.status !== 403) throw e;
        csrf = (await req("auth/me")).csrf || "";   // токен сменился (вход с другого устройства) — берём новый и пробуем ещё раз
        d = await req("catalog", { method: "PUT", body });
      }
      saved = d.items.map(withId);
      // в черновике оставляем те же карточки (и фокус), только с тем, что сохранил сервер
      items.forEach((it, i) => Object.assign(it, d.items[i], { fromRaw: undefined, toRaw: undefined, fromBad: false, toBad: false }));
      busy = false; btn.disabled = false; btn.textContent = "Сохранить";
      saveBar.classList.remove("is-bad");
      render();
      toast("Сохранено. На сайте уже новые цены");
    } catch (e) {
      busy = false; btn.disabled = false; btn.textContent = "Сохранить";
      saveBar.classList.add("is-bad");
      $("prSaveText").textContent = e.status === 401 ? "Вход истёк. Обновите страницу и войдите снова" : e.message;
      state();
    }
  }
  $("prSaveBtn").addEventListener("click", save);
  pane.addEventListener("keydown", (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") { e.preventDefault(); save(); } });

  $("prDiscard").addEventListener("click", () => {
    const draft = items;
    items = saved.map(withId);
    saveBar.classList.remove("is-bad");
    render();
    toast("Изменения отменены", { action: "Вернуть", onAction: () => { items = draft; render(); } });
  });

  // ---------- открыть / закрыть: адрес …/kabinet/#prices, кнопка «Назад» браузера закрывает панель
  let pushed = false;
  async function open(fromHistory) {
    if (!pane.hidden) return;
    if (!fromHistory && location.hash !== "#prices") { history.pushState({ prices: 1 }, "", "#prices"); pushed = true; }
    pane.hidden = false;
    entryBtn.setAttribute("aria-expanded", "true"); entryBtn.setAttribute("aria-current", "true");
    pane.classList.remove("is-in");
    requestAnimationFrame(() => requestAnimationFrame(() => pane.classList.add("is-in")));
    scroll.scrollTop = 0; onScroll();
    document.title = "Услуги и цены — кабинет " + (ROOT.dataset.brand || "");
    $("prH").focus({ preventScroll: true });
    if (!loaded) {
      $("prState").textContent = "Загружаем услуги…";
      try { await load(); } catch (e) { $("prState").textContent = e.message; }
    }
  }
  function close(fromHistory) {
    if (pane.hidden) return;
    if (!fromHistory && pushed && location.hash === "#prices") { history.back(); return; }   // закроется в popstate
    if (!fromHistory && location.hash === "#prices") history.replaceState(null, "", location.pathname + location.search);
    pushed = false;
    pane.classList.remove("is-in");
    entryBtn.setAttribute("aria-expanded", "false"); entryBtn.removeAttribute("aria-current");
    const done = () => { pane.hidden = true; };
    if (reduce.matches || innerWidth >= 900) done(); else setTimeout(done, 340);
    entryBtn.focus({ preventScroll: true });
  }
  entryBtn.addEventListener("click", () => (pane.hidden ? open(false) : close(false)));
  $("prBack").addEventListener("click", () => close(false));
  addEventListener("popstate", () => { if (location.hash === "#prices") open(true); else close(true); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !pane.hidden && !document.querySelector("dialog[open]") && !(e.target.matches && e.target.matches("input, textarea, select"))) close(false);
  });
  // пока список не сохранён, браузер переспросит перед уходом со страницы
  addEventListener("beforeunload", (e) => { if (dirty()) { e.preventDefault(); e.returnValue = ""; } });

  // полоса сверху проявляется, когда под неё уходит заголовок
  function onScroll() {
    const y = scroll.scrollTop;
    bar.style.setProperty("--bar", Math.min(1, Math.max(0, (y - 2) / 20)).toFixed(3));
    bar.style.setProperty("--title", Math.min(1, Math.max(0, (y - 40) / 18)).toFixed(3));
  }
  scroll.addEventListener("scroll", onScroll, { passive: true });

  // кабинет показывается после входа: тогда же подгружаем счётчик для строки-входа и открываем #prices
  function whenApp() {
    if (app.hidden) return;
    load().catch(() => {});
    if (location.hash === "#prices") open(true);
  }
  new MutationObserver(whenApp).observe(app, { attributes: true, attributeFilter: ["hidden"] });
  whenApp();
})();
