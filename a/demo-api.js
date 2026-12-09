// Демо-версия сервера для копии сайтов на GitHub Pages (там нет своего сервера и базы).
// Подменяет запросы к /<сайт>/api/... и отвечает так же, как functions/ на Cloudflare, но хранит заявки
// в браузере (localStorage). Заявка с формы сразу видна в кабинете на этом же устройстве, кабинет открывается без входа.
// Подключается первым скриптом на каждой странице сборкой tools/build-github.py. Код форм и кабинета не меняется.
(function () {
  "use strict";
  const html = document.documentElement;
  const SITE = html.dataset.site;
  if (!SITE || !window.fetch) return;
  const PREFIX = "/" + SITE + "/api/";
  const KEY = "demo-leads:" + SITE;
  const UTC = { "Europe/Kaliningrad": 2, "Europe/Astrakhan": 4, "Asia/Yekaterinburg": 5 }[html.dataset.tz] || 3;
  const STATUSES = ["new", "work", "done", "cancelled"];
  const PAGE = 50;
  const OWNER = { email: "demo@example.ru", name: "Владелец" };
  const realFetch = window.fetch.bind(window);

  const reply = (status, body) => Promise.resolve(new Response(JSON.stringify(body), {
    status, headers: { "Content-Type": "application/json; charset=utf-8" }
  }));
  const ok = (body, status) => reply(status || 200, Object.assign({ ok: true }, body));
  const fail = (status, error) => reply(status, { ok: false, error });
  const clean = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, n);

  // ——— хранилище: примеры для показа + заявки, отправленные с этого устройства ———
  function read() {
    try { const d = JSON.parse(localStorage.getItem(KEY)); if (d && Array.isArray(d.leads)) return d; } catch (e) { /* испорчено — начнём заново */ }
    return null;
  }
  function write(d) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) { /* приватный режим: работает до перезагрузки */ } }
  let mem = null;
  async function db() {
    if (mem) return mem;
    mem = read();
    if (mem) return mem;
    // примеры заявок лежат рядом с кабинетом; время у них — «столько-то назад», считаем от первого открытия
    let samples = [];
    try {
      const r = await realFetch("/" + SITE + "/kabinet/demo.json", { cache: "no-cache" });
      if (r.ok) samples = await r.json();
    } catch (e) { /* без примеров тоже работает */ }
    const now = Date.now();
    const leads = samples.map((s, i) => Object.assign({}, s, {
      id: i + 1, created_at: now - s.ago, updated_at: now - s.ago, sample: true
    })).map((l) => { delete l.ago; return l; });
    mem = { next: leads.length + 1, leads };
    write(mem);
    return mem;
  }
  const save = () => write(mem);

  function dayStart(now) {
    const off = UTC * 3600000;
    return Math.floor((now + off) / 86400000) * 86400000 - off;
  }
  function stats(leads) {
    const today = dayStart(Date.now()), week = today - 6 * 86400000;
    return {
      total: leads.length,
      new: leads.filter((l) => l.status === "new").length,
      work: leads.filter((l) => l.status === "work").length,
      today: leads.filter((l) => l.created_at >= today).length,
      week: leads.filter((l) => l.created_at >= week).length
    };
  }
  const pub = (l) => ({
    id: l.id, name: l.name, phone: l.phone, car: l.car, year: l.year, services: l.services || [],
    note: l.note, status: l.status, owner_note: l.owner_note || "", created_at: l.created_at, updated_at: l.updated_at,
    sample: !!l.sample
  });
  const text = (l) => [l.name, l.phone, String(l.phone || "").replace(/\D/g, ""), l.car, l.year, l.note, l.owner_note].filter(Boolean).join(" | ").toLowerCase();

  // ——— услуги и цены (как lib/catalog.js на сервере); исходный список сборка кладёт в /<сайт>/catalog.json ———
  const CAT_KEY = "demo-catalog:" + SITE;
  const ZONES = ["engine", "susp", "gear", "elec", "ac", "oil", "diag", "exhaust", "body", "tire", "glass"];
  function readCatalog() {
    try { const d = JSON.parse(localStorage.getItem(CAT_KEY)); if (d && Array.isArray(d.items)) return d; } catch (e) { /* нет или испорчено */ }
    return null;
  }
  async function baseCatalog() {
    try { const r = await realFetch("/" + SITE + "/catalog.json", { cache: "no-cache" }); if (r.ok) return await r.json(); } catch (e) { /* нет файла */ }
    return [];
  }
  function catPrice(v) {
    if (v === null || v === undefined || v === "") return null;
    const n = Math.round(Number(String(v).replace(/[\s ]/g, "")));
    return isFinite(n) && n >= 0 && n <= 10000000 ? n : NaN;
  }
  function checkCatalog(input) {
    if (!Array.isArray(input)) return { error: "Неверный формат списка услуг" };
    if (input.length > 20) return { error: "Не больше 20 услуг" };
    const items = [];
    for (let i = 0; i < input.length; i++) {
      const raw = input[i];
      if (!raw || typeof raw !== "object") return { error: "Неверный формат списка услуг" };
      const title = clean(raw.title, 60);
      if (!title) return { error: "У услуги №" + (i + 1) + " нет названия" };
      const from = catPrice(raw.from), to = catPrice(raw.to);
      if (isNaN(from) || isNaN(to)) return { error: "«" + title + "»: цена — целое число рублей" };
      if (from !== null && to !== null && to < from) return { error: "«" + title + "»: цена «до» меньше, чем «от»" };
      const zone = ZONES.indexOf(raw.zone) >= 0 ? raw.zone : "";
      items.push({ title, text: clean(raw.text, 220), from, to, zone, label: zone ? clean(raw.label, 24) || title.slice(0, 24) : "" });
    }
    if (items.filter((x) => x.zone).length > 6) return { error: "На машине помещается не больше 6 кнопок" };
    return { items };
  }

  async function body(init) {
    try { return JSON.parse(init && init.body ? init.body : "{}") || {}; } catch (e) { return null; }
  }

  async function handle(path, method, init, url) {
    // услуги и цены: владелец правит их в демо-кабинете, сайт на этом устройстве сразу показывает новые
    if (path === "catalog") {
      const limits = { zones: ZONES, max_items: 20, max_on_car: 6 };
      if (method === "GET") {
        const own = readCatalog();
        return ok(Object.assign(own ? { items: own.items, updated_at: own.updated_at, custom: true } : { items: await baseCatalog(), updated_at: 0, custom: false }, limits));
      }
      if (method === "PUT") {
        const b = await body(init); if (!b) return fail(400, "Не получилось прочитать список услуг");
        const r = checkCatalog(b.items);
        if (r.error) return fail(400, r.error);
        const rec = { items: r.items, updated_at: Date.now() };
        try { localStorage.setItem(CAT_KEY, JSON.stringify(rec)); } catch (e) { /* приватный режим */ }
        return ok(Object.assign({ items: rec.items, updated_at: rec.updated_at, custom: true }, limits));
      }
      return fail(405, "Метод не поддерживается");
    }
    const d = await db();
    // заявка с формы сайта — те же проверки, что на сервере
    if (path === "lead") {
      if (method !== "POST") return fail(405, "Заявка отправляется POST-запросом");
      const b = await body(init); if (!b) return fail(400, "Не получилось прочитать заявку");
      if (clean(b.website, 100) || Number(b.elapsed) < 3) return ok({});
      const phone = clean(b.phone, 20), digits = phone.replace(/\D/g, ""), car = clean(b.car, 80), year = clean(b.year, 4);
      if (!car) return fail(400, "Напишите марку и модель машины");
      if (year && !(/^\d{4}$/.test(year) && +year >= 1950 && +year <= new Date().getFullYear() + 1)) return fail(400, "Проверьте год выпуска");
      if (digits.length < 10 || digits.length > 11) return fail(400, "Проверьте телефон: нужно 10–11 цифр");
      if (b.consent !== true) return fail(400, "Нужно согласие на обработку имени и телефона");
      const services = (Array.isArray(b.services) ? b.services : []).map((s) => clean(s, 40)).filter((s, i, a) => s && a.indexOf(s) === i).slice(0, 12);
      const now = Date.now();
      const lead = { id: d.next++, name: clean(b.name, 60), phone, car, year, services, note: clean(b.note, 500),
        status: "new", owner_note: "", created_at: now, updated_at: now, sample: false };
      d.leads.push(lead); save();
      return ok({ id: lead.id, demo: true }, 201);
    }
    // вход: в демо кабинет открыт сразу, пароль не нужен
    if (path === "auth/me" || path === "auth/login" || path === "auth/invite" || path === "auth/setup") return ok({ owner: OWNER, csrf: "demo" });
    if (path === "auth/logout") return ok({});
    if (path === "account") return ok({ owner: OWNER, other_sessions: 0, min_password: 10 });
    if (path.indexOf("account/") === 0) return fail(400, "Это демо-кабинет: почта и пароль появятся, когда сайт заработает по-настоящему.");

    if (path === "leads" && method === "GET") {
      const status = url.searchParams.get("status") || "";
      const q = clean(url.searchParams.get("q"), 80).toLowerCase();
      const qd = q.replace(/\D/g, "");
      const offset = Math.min(Math.max(0, parseInt(url.searchParams.get("offset"), 10) || 0), 10000);
      let list = d.leads.slice();
      if (STATUSES.indexOf(status) >= 0) list = list.filter((l) => l.status === status);
      if (q) list = list.filter((l) => text(l).indexOf(q) >= 0 || (qd.length >= 3 && String(l.phone || "").replace(/\D/g, "").indexOf(qd) >= 0));
      list.sort((a, b) => b.created_at - a.created_at || b.id - a.id);
      return ok({ leads: list.slice(offset, offset + PAGE).map(pub), more: list.length > offset + PAGE, found: list.length, stats: stats(d.leads) });
    }
    const m = path.match(/^leads\/(\d{1,12})$/);
    if (m) {
      const lead = d.leads.find((l) => l.id === Number(m[1]));
      if (!lead) return fail(404, "Заявка не найдена");
      if (method === "GET") return ok({ lead: pub(lead) });
      if (method === "PATCH") {
        const b = await body(init); if (!b) return fail(400, "Не получилось прочитать запрос");
        let changed = false;
        if ("status" in b) { if (STATUSES.indexOf(b.status) < 0) return fail(400, "Неизвестный статус"); lead.status = b.status; changed = true; }
        if ("owner_note" in b) { lead.owner_note = clean(b.owner_note, 1000); changed = true; }
        if (!changed) return fail(400, "Нечего менять");
        lead.updated_at = Date.now(); save();
        return ok({ lead: pub(lead), stats: stats(d.leads) });
      }
    }
    return fail(404, "Не найдено");
  }

  window.fetch = function (input, init) {
    let url;
    try { url = new URL(typeof input === "string" ? input : input.url, location.href); } catch (e) { return realFetch(input, init); }
    if (url.origin !== location.origin || url.pathname.indexOf(PREFIX) !== 0) return realFetch(input, init);
    const method = String((init && init.method) || "GET").toUpperCase();
    return handle(url.pathname.slice(PREFIX.length).replace(/\/$/, ""), method, init, url);
  };

  // Плашка в кабинете: это демо, заявки хранятся только в этом браузере
  if (/\/kabinet\/?$/.test(location.pathname)) {
    document.addEventListener("DOMContentLoaded", function () {
      const bar = document.createElement("p");
      bar.className = "demo-note";
      bar.textContent = "Демо-кабинет. Здесь примеры заявок и те, что вы сами отправили с сайта на этом устройстве. Настоящие заявки клиентов появятся, когда сайт запустим.";
      bar.setAttribute("role", "status");
      document.body.append(bar);
      const hide = () => bar.classList.add("is-gone");
      setTimeout(hide, 12000);
      document.addEventListener("pointerdown", () => setTimeout(hide, 4000), { once: true });
    });
  }
})();
