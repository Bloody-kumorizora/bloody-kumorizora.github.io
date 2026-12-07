// Кабинет владельца (общий для всех сайтов): вход, первый вход по приглашению, заявки по дням, карточка, статус-дорожка, аккаунт.
// Всё, что пришло с сервера, выводится только через textContent — HTML из заявки не исполнится.
// Движение — на пружинах: анимация всегда стартует с текущего положения и подхватывает скорость пальца,
// поэтому её можно перехватить в любой момент (карточку — свайпом, бегунок статуса — рукой).
"use strict";
(() => {
  const $ = (id) => document.getElementById(id);
  const STATUS_LABEL = { new: "новая", work: "в работе", done: "готово", cancelled: "отменена" };
  const STOPS = ["new", "work", "done"];
  const ROOT = document.documentElement, SITE = ROOT.dataset.site, BRAND = ROOT.dataset.brand, TZ = ROOT.dataset.tz || "Europe/Moscow";
  const REFRESH_MS = 30000;
  const wide = matchMedia("(min-width: 900px)");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");

  let csrf = "", owner = null;
  const filter = { status: "", q: "" };
  let leads = [], offset = 0, current = null;
  let timer = 0, searchTimer = 0, loadSeq = 0, lastLoad = 0, lastSig = "";

  // ================= пружина =================
  // Параметры как у Apple: damping (1 — без отскока, меньше — с отскоком) и response (сек, чем меньше — тем резче).
  function spring({ from, to, velocity = 0, damping = 1, response = 0.35, onUpdate, onDone }) {
    if (reduce.matches) { onUpdate(to); if (onDone) onDone(); return { stop: () => ({ x: to, v: 0 }) }; }
    const k = Math.pow((2 * Math.PI) / response, 2), c = (4 * Math.PI * damping) / response;
    let x = from, v = velocity, last = performance.now(), raf = 0, live = true;
    const step = (now) => {
      const dt = Math.min(0.25, (now - last) / 1000); last = now;   // на медленном устройстве не растягиваем движение
      const n = Math.max(1, Math.ceil(dt * 240)), h = dt / n;
      for (let i = 0; i < n; i++) { const a = -k * (x - to) - c * v; v += a * h; x += v * h; }
      if (Math.abs(v) < 2 && Math.abs(x - to) < 0.4) { live = false; onUpdate(to); if (onDone) onDone(); return; }
      onUpdate(x); raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return { stop() { if (live) { cancelAnimationFrame(raf); live = false; } return { x, v }; } };
  }
  // Куда долетит жест, если его отпустить (формула замедления прокрутки, как в iOS)
  const project = (v, rate = 0.998) => ((v / 1000) * rate) / (1 - rate);
  // Сопротивление за краем: чем дальше тянут, тем меньше элемент следует за пальцем
  const rubber = (over, dim, c = 0.55) => (over * dim * c) / (dim + c * Math.abs(over));

  // Скорость пальца по последним точкам (px/с)
  function tracker() {
    let pts = [];
    return {
      add(x) { const t = performance.now(); pts.push({ x, t }); pts = pts.filter((p) => t - p.t < 100); },
      velocity() { if (pts.length < 2) return 0; const a = pts[0], b = pts[pts.length - 1]; return b.t > a.t ? ((b.x - a.x) / (b.t - a.t)) * 1000 : 0; },
      reset() { pts = []; }
    };
  }

  // ================= сервер =================
  async function api(path, { method = "GET", body } = {}) {
    const headers = { Accept: "application/json" };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (method !== "GET") headers["X-CSRF-Token"] = csrf;
    let res;
    try {
      res = await fetch("/" + SITE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), credentials: "same-origin", cache: "no-store" });
    } catch {
      throw new Error("Нет связи с сервером. Проверьте интернет.");
    }
    let data = {};
    try { data = await res.json(); } catch { /* не JSON */ }
    if (res.status === 401 && path !== "/api/auth/login") { showLogin(); throw new Error(data.error || "Войдите в кабинет"); }
    if (!res.ok || !data.ok) throw new Error(data.error || "Сервер не ответил. Попробуйте ещё раз.");
    return data;
  }

  // ================= мелочи =================
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  const plural = (n, one, few, many) => {
    const m10 = n % 10, m100 = n % 100;
    return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
  };
  const fmtTime = new Intl.DateTimeFormat("ru-RU", { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
  const fmtDay = new Intl.DateTimeFormat("ru-RU", { timeZone: TZ, day: "numeric", month: "long" });
  const fmtDayYear = new Intl.DateTimeFormat("ru-RU", { timeZone: TZ, day: "numeric", month: "long", year: "numeric" });
  const fmtWeekday = new Intl.DateTimeFormat("ru-RU", { timeZone: TZ, weekday: "long" });
  const dayKey = (ms) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(ms);
  function dayTitle(ms) {
    const k = dayKey(ms), now = Date.now();
    if (k === dayKey(now)) return "Сегодня";
    if (k === dayKey(now - 86400000)) return "Вчера";
    if (now - ms < 6 * 86400000) { const w = fmtWeekday.format(ms); return w[0].toUpperCase() + w.slice(1); }
    return fmtDay.format(ms);
  }
  function whenLong(ms) {
    const k = dayKey(ms), now = Date.now();
    const day = k === dayKey(now) ? "сегодня" : k === dayKey(now - 86400000) ? "вчера" : fmtDayYear.format(ms);
    return `Пришла ${day} в ${fmtTime.format(ms)}`;
  }
  const carLine = (l) => [l.car, l.year].filter(Boolean).join(", ");
  const telHref = (phone) => {
    let d = String(phone).replace(/\D/g, "");
    if (d.length === 11 && d[0] === "8") d = "7" + d.slice(1);
    if (d.length === 10) d = "7" + d;
    return "tel:+" + d;
  };

  let toastTimer = 0, toastHandler = null;
  function toast(text, { bad = false, action = "", onAction = null } = {}) {
    const t = $("toast"), a = $("toastAction");
    $("toastText").textContent = text;
    t.classList.toggle("bad", bad);
    a.hidden = !action; a.textContent = action; toastHandler = onAction;
    t.classList.add("on");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("on"), action ? 6000 : 3200);
  }
  $("toastAction").addEventListener("click", () => {
    $("toast").classList.remove("on");
    const h = toastHandler; toastHandler = null; if (h) h();
  });

  // ================= экраны =================
  function showLogin() {
    stopRefresh();
    csrf = ""; current = null; owner = null;
    if ($("sheetHost").open) $("sheetHost").close();
    $("appView").hidden = true; $("setupView").hidden = true; $("loginView").hidden = false;
    document.title = "Вход — кабинет " + BRAND;
    setTimeout(() => $("lEmail").focus(), 0);
  }
  function showApp() {
    $("loginView").hidden = true; $("setupView").hidden = true; $("appView").hidden = false;
    paintOwner();
    $("lPass").value = ""; $("lErr").textContent = "";
    layout();
    placeSeg(false);
    loadList(true);
    startRefresh();
  }

  // ================= вход и выход =================
  $("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = $("lEmail").value.trim(), password = $("lPass").value;
    const err = $("lErr");
    if (!email || !password) { err.textContent = email ? "Введите пароль." : "Введите почту."; (email ? $("lPass") : $("lEmail")).focus(); return; }
    const btn = $("lSend");
    btn.disabled = true; btn.textContent = "Проверяем…"; err.textContent = "";
    try {
      const data = await api("/api/auth/login", { method: "POST", body: { email, password } });
      csrf = data.csrf; owner = data.owner;
      showApp();
    } catch (ex) {
      err.textContent = ex.message;
      const f = $("lFields"); f.classList.remove("shake"); void f.offsetWidth; f.classList.add("shake");
      $("lPass").select();
    } finally {
      btn.disabled = false; btn.textContent = "Войти";
    }
  });
  $("lFields").addEventListener("animationend", () => $("lFields").classList.remove("shake"));
  function eye(btn, input) {
    btn.addEventListener("click", () => setShown(btn, input, input.type === "password"));
  }
  function setShown(btn, input, show) {
    input.type = show ? "text" : "password";
    if (!btn) return;
    btn.setAttribute("aria-pressed", String(show));
    btn.setAttribute("aria-label", show ? "Скрыть пароль" : "Показать пароль");
  }
  eye($("lEye"), $("lPass"));
  $("logoutBtn").addEventListener("click", async () => {
    await flushMemo();
    closeSheet(true);
    try { await api("/api/auth/logout", { method: "POST", body: {} }); } catch { /* сессии уже нет — всё равно на вход */ }
    leads = []; $("groups").replaceChildren(); closeDetail(true);
    showLogin();
  });

  // ================= пароль за владельца: три слова и число — легко запомнить и продиктовать =================
  const WORDS = ("ветер сосна мост гора река поле лес море снег берег камень облако рассвет закат маяк парус якорь компас " +
    "фонарь окно крыша сад тропа холм остров залив волна песок звезда луна радуга туман гроза иней ручей озеро " +
    "кедр клён липа ель дуб ива рябина малина вишня слива груша орех мёд чай хлеб сыр каша пирог " +
    "ключ замок дверь стол лампа книга карта глобус часы перо краска кисть мяч гитара барабан труба скрипка " +
    "лиса волк медведь заяц ёж сова орёл чайка дельфин кит олень бобр енот барсук филин аист журавль " +
    "мотор руль фара колесо шина кузов салон багажник капот бампер дорога трасса гараж бокс").split(" ");
  function makePassword() {
    const r = crypto.getRandomValues(new Uint32Array(4)), pick = (i) => WORDS[r[i] % WORDS.length];
    return `${pick(0)}-${pick(1)}-${pick(2)}-${10 + (r[3] % 90)}`;
  }
  const MIN_PASS = 10;

  // ================= первый вход по ссылке-приглашению =================
  // Код в адресе после «#invite=»: на сервер он уходит только в теле запроса, в журналы и Referer не попадает
  let inviteCode = "";
  const DEAD_TEXT = $("deadText").textContent;
  function showDead(text) {
    $("loginView").hidden = true; $("appView").hidden = true; $("setupView").hidden = false;
    $("setupForm").hidden = true; $("setupDead").hidden = false;
    // «устарела» — обычный случай, для него текст уже в разметке; иначе показываем, что ответил сервер (нет связи и т. п.)
    $("deadText").textContent = text && !/устарела/.test(text) ? text : DEAD_TEXT;
    document.title = "Ссылка не работает — кабинет " + BRAND;
  }
  async function showSetup(code) {
    inviteCode = code;
    stopRefresh();
    $("loginView").hidden = true; $("appView").hidden = true; $("setupView").hidden = false;
    $("setupForm").hidden = true; $("setupDead").hidden = true;
    let data;
    try { data = await api("/api/auth/invite", { method: "POST", body: { code } }); }
    catch (ex) { showDead(ex.message); return; }
    const reset = data.mode === "reset";
    $("sTitle").textContent = reset ? "Новый пароль" : "Придумайте вход";
    $("sLead").textContent = reset
      ? "Задайте новый пароль. Почту можно оставить прежней или сменить. Старый пароль перестанет работать."
      : "Почту и пароль будете знать только вы. По ним входите в кабинет с телефона и с компьютера.";
    $("sEmail").value = data.email || "";
    $("setupForm").hidden = false;
    document.title = (reset ? "Новый пароль" : "Первый вход") + " — кабинет " + BRAND;
    setTimeout(() => (data.email ? $("sPass") : $("sEmail")).focus(), 0);
  }
  eye($("sEye"), $("sPass"));
  $("sGen").addEventListener("click", () => {
    $("sPass").value = makePassword(); setShown($("sEye"), $("sPass"), true);
    $("sHint").textContent = "Запишите его или сохраните в браузере, когда он предложит.";
    $("sPass").focus();
  });
  $("setupForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = $("sEmail").value.trim(), password = $("sPass").value, err = $("sErr");
    if (!email) { err.textContent = "Введите почту."; $("sEmail").focus(); return; }
    if (password.length < MIN_PASS) { err.textContent = `Пароль должен быть не короче ${MIN_PASS} знаков.`; $("sPass").focus(); return; }
    const btn = $("sSend");
    btn.disabled = true; btn.textContent = "Сохраняем…"; err.textContent = "";
    try {
      const data = await api("/api/auth/setup", { method: "POST", body: { code: inviteCode, email, password } });
      csrf = data.csrf; owner = data.owner; inviteCode = "";
      $("sPass").value = "";
      showApp();
      toast("Готово. Теперь входите с этой почтой и паролем");
    } catch (ex) {
      if (/устарела|использована/.test(ex.message)) { showDead(ex.message); return; }
      err.textContent = ex.message;
      const f = $("sFields"); f.classList.remove("shake"); void f.offsetWidth; f.classList.add("shake");
    } finally {
      btn.disabled = false; btn.textContent = "Сохранить и войти";
    }
  });
  $("sFields").addEventListener("animationend", () => $("sFields").classList.remove("shake"));

  // ================= аккаунт =================
  const initial = (o) => ((o && (o.name || o.email)) || "?").trim().charAt(0).toUpperCase();
  function paintOwner() {
    $("avatarLetter").textContent = initial(owner);
    $("shAvatar").textContent = initial(owner);
    $("shName").textContent = (owner && owner.name) || "Владелец";
    $("shMail").textContent = (owner && owner.email) || "";
  }
  function paintOthers(n) {
    $("othersVal").textContent = n ? `ещё ${n}` : "нет";
    $("actOthers").disabled = !n;
  }

  // Шторка: на пружине, тянется за пальцем вниз; отпустили — летит туда, куда направлен жест
  const host = $("sheetHost"), sheet = $("sheet"), sheetScrim = $("sheetScrim");
  let sheetP = 0, sheetSpring = null;
  const sheetH = () => sheet.offsetHeight || 420;
  function setSheet(p) {
    sheetP = p;
    const q = Math.min(1, Math.max(0, p));
    if (wide.matches) {
      sheet.style.transform = `translate3d(0,${((1 - p) * 24).toFixed(1)}px,0) scale(${(0.97 + 0.03 * q).toFixed(4)})`;
      sheet.style.opacity = q.toFixed(3);
    } else {
      sheet.style.transform = `translate3d(0,${((1 - p) * sheetH()).toFixed(1)}px,0)`;
      sheet.style.opacity = "";
    }
    sheetScrim.style.opacity = (0.32 * q).toFixed(3);
  }
  function moveSheet(to, velocity = 0, damping = 1, done) {
    if (sheetSpring) sheetSpring.stop();
    sheetSpring = spring({ from: sheetP, to, velocity, damping, response: 0.4, onUpdate: setSheet, onDone: () => { sheetSpring = null; if (done) done(); } });
  }
  async function openSheet() {
    if (host.open) return;
    collapseForms();
    paintOwner(); paintOthers(0);
    host.showModal();
    setSheet(0);
    moveSheet(1);
    try {
      const data = await api("/api/account");
      owner = data.owner; paintOwner(); paintOthers(data.other_sessions);
    } catch (ex) { if (host.open) toast(ex.message, { bad: true }); }
  }
  function closeSheet(instant, velocity = 0) {
    if (!host.open) return;
    const finish = () => { host.close(); collapseForms(); sheet.style.transform = ""; if (!$("appView").hidden) $("accountBtn").focus({ preventScroll: true }); };
    if (instant) { if (sheetSpring) { sheetSpring.stop(); sheetSpring = null; } setSheet(0); finish(); return; }
    moveSheet(0, velocity, 1, finish);
  }
  $("accountBtn").addEventListener("click", openSheet);
  $("shDone").addEventListener("click", () => closeSheet());
  sheetScrim.addEventListener("click", () => closeSheet());
  host.addEventListener("cancel", (e) => { e.preventDefault(); closeSheet(); });   // Esc
  wide.addEventListener("change", () => { if (host.open) setSheet(sheetP); });

  (() => {
    const vt = tracker();
    let start = null;
    $("sheetTop").addEventListener("pointerdown", (e) => {
      if (wide.matches || e.button !== 0 || e.target.closest("button")) return;
      start = { y: e.clientY, id: e.pointerId, p: sheetP, dragging: false };
      vt.reset();
      // полоса — только ручка шторки, поэтому указатель держим сразу: быстрый рывок не потеряется
      try { $("sheetTop").setPointerCapture(e.pointerId); } catch { /* указатель уже отпущен */ }
    });
    $("sheetTop").addEventListener("pointermove", (e) => {
      if (!start || e.pointerId !== start.id) return;
      const dy = e.clientY - start.y;
      if (!start.dragging) {
        if (Math.abs(dy) < 6) return;
        start.dragging = true; start.shift = Math.sign(dy) * 6;
        if (sheetSpring) { start.p = sheetSpring.stop().x; sheetSpring = null; }   // перехват на лету
      }
      follow(e);
    });
    function follow(e) {
      const H = sheetH();
      let y = (1 - start.p) * H + (e.clientY - start.y) - start.shift;   // насколько шторка опущена, px
      if (y < 0) y = -rubber(-y, H);                                       // вверх — только с сопротивлением
      setSheet(1 - y / H); vt.add(e.clientY);
    }
    const end = (e) => {
      if (!start || e.pointerId !== start.id) return;
      if (start.dragging && e.type === "pointerup") follow(e);
      const was = start.dragging; start = null;
      if (!was) return;
      const H = sheetH(), v = vt.velocity(), y = (1 - sheetP) * H;
      if (y + project(v) > H * 0.4) closeSheet(false, -v / H);
      else moveSheet(1, -v / H, Math.abs(v) > 150 ? 0.82 : 1);
    };
    $("sheetTop").addEventListener("pointerup", end);
    $("sheetTop").addEventListener("pointercancel", end);
  })();

  // Строки «Почта» и «Пароль» раскрываются в форму прямо в шторке; открыта только одна
  const FORMS = { actEmail: "formEmail", actPass: "formPass" };
  function collapseForms(except) {
    for (const [btn, form] of Object.entries(FORMS)) {
      if (btn === except) continue;
      $(btn).setAttribute("aria-expanded", "false"); $(form).hidden = true; $(form).reset();
      $(form).querySelectorAll(".sf-err").forEach((n) => { n.textContent = ""; });
    }
    setShown(null, $("pNew"), false);
    $("pHint").firstChild.textContent = `Не короче ${MIN_PASS} знаков. `;
  }
  for (const btn of Object.keys(FORMS)) {
    $(btn).addEventListener("click", () => {
      const open = $(btn).getAttribute("aria-expanded") === "true";
      collapseForms(btn);
      $(btn).setAttribute("aria-expanded", String(!open));
      $(FORMS[btn]).hidden = open;
      if (!open) $(FORMS[btn]).querySelector("input").focus();
    });
  }
  async function submitForm(form, btn, errBox, label, run) {
    errBox.textContent = "";
    btn.disabled = true; btn.textContent = "Сохраняем…";
    try { await run(); }
    catch (ex) { errBox.textContent = ex.message; }
    finally { btn.disabled = false; btn.textContent = label; }
  }
  $("formEmail").addEventListener("submit", (e) => {
    e.preventDefault();
    const email = $("eNew").value.trim(), current = $("eCur").value;
    if (!email) { $("eErr").textContent = "Введите новую почту."; $("eNew").focus(); return; }
    if (!current) { $("eErr").textContent = "Введите текущий пароль: так мы убедимся, что это вы."; $("eCur").focus(); return; }
    submitForm($("formEmail"), $("eSave"), $("eErr"), "Сменить почту", async () => {
      const data = await api("/api/account/email", { method: "POST", body: { email, current } });
      owner = data.owner; paintOwner(); collapseForms();
      toast("Почта изменена. Входите с новой почтой");
    });
  });
  $("pGen").addEventListener("click", () => {
    $("pNew").value = makePassword(); setShown(null, $("pNew"), true);
    $("pHint").firstChild.textContent = "Запишите его или сохраните в браузере. ";
    $("pNew").focus();
  });
  $("formPass").addEventListener("submit", (e) => {
    e.preventDefault();
    const current = $("pCur").value, password = $("pNew").value;
    if (!current) { $("pErr").textContent = "Введите текущий пароль."; $("pCur").focus(); return; }
    if (password.length < MIN_PASS) { $("pErr").textContent = `Новый пароль должен быть не короче ${MIN_PASS} знаков.`; $("pNew").focus(); return; }
    submitForm($("formPass"), $("pSave"), $("pErr"), "Сменить пароль", async () => {
      await api("/api/account/password", { method: "POST", body: { current, password } });
      collapseForms(); paintOthers(0);
      toast("Пароль изменён. На других устройствах войдите заново");
    });
  });
  $("actOthers").addEventListener("click", async () => {
    try {
      const data = await api("/api/account/signout-others", { method: "POST", body: {} });
      paintOthers(0);
      toast(data.signed_out ? `Вышли на ${data.signed_out} ${plural(data.signed_out, "устройстве", "устройствах", "устройствах")}` : "Других устройств нет");
    } catch (ex) { toast(ex.message, { bad: true }); }
  });

  // ================= полоса сверху: проявляется, когда под неё уходит текст =================
  function edge(scroller, bar, titleFrom) {
    let raf = 0;
    const update = () => {
      raf = 0;
      const y = scroller.scrollTop;
      bar.style.setProperty("--bar", Math.min(1, Math.max(0, (y - 2) / 20)).toFixed(3));
      bar.style.setProperty("--title", Math.min(1, Math.max(0, (y - titleFrom()) / 18)).toFixed(3));
    };
    scroller.addEventListener("scroll", () => { if (!raf) raf = requestAnimationFrame(update); }, { passive: true });
    return update;
  }
  const listEdge = edge($("listScroll"), $("listBar"), () => $("bigTitle").offsetTop + $("bigTitle").offsetHeight - $("listScroll").offsetTop - 52);
  const detailEdge = edge($("detailScroll"), $("detailBar"), () => { const n = $("dName"); return n.offsetTop + n.offsetHeight - 52; });

  // ================= сводка фразой =================
  function renderStats(s) {
    const n = s.new;
    const sum = $("summary");
    sum.textContent = n ? `${n} ${plural(n, "новая заявка ждёт", "новые заявки ждут", "новых заявок ждут")} звонка` : "Новых заявок нет";
    sum.classList.toggle("is-calm", !n);
    const today = s.today
      ? `Сегодня ${plural(s.today, "пришла", "пришло", "пришло")} ${s.today} ${plural(s.today, "заявка", "заявки", "заявок")}`
      : "Сегодня заявок не было";
    // неразрывные пробелы: число не отрывается от слова, «В» не висит в конце строки
    $("summarySub").textContent = `${today}, за неделю ${s.week}.` + (s.work ? ` В работе ${s.work}.` : "");
    document.title = (n ? `(${n}) ` : "") + "Заявки — кабинет " + BRAND;
  }

  // ================= переключатель статусов =================
  let segSpring = null, segX = 0;
  function placeSeg(animate = true) {
    const btn = $("seg").querySelector('[aria-pressed="true"]'), thumb = $("segThumb");
    if (!btn) return;
    thumb.style.width = btn.offsetWidth + "px";
    const to = btn.offsetLeft;
    if (segSpring) { segX = segSpring.stop().x; segSpring = null; }
    const set = (x) => { segX = x; thumb.style.transform = `translate3d(${x}px,0,0)`; };
    if (!animate) { set(to); return; }
    segSpring = spring({ from: segX, to, damping: 1, response: 0.3, onUpdate: set, onDone: () => { segSpring = null; } });
  }
  $("seg").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b || b.getAttribute("aria-pressed") === "true") return;
    $("seg").querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    placeSeg(true);
    filter.status = b.dataset.status;
    loadList(true);
  });
  $("q").addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => { filter.q = $("q").value.trim(); loadList(true); }, 250);
  });

  // ================= список по дням =================
  function leadRow(l) {
    const li = el("li");
    const b = el("button", "row" + (l.status === "new" ? " row-new" : ""));
    b.type = "button"; b.dataset.id = l.id;
    if (current && current.id === l.id) b.setAttribute("aria-current", "true");
    const lamp = el("span", "lamp lamp-" + l.status);
    const st = el("span", "sr", "Статус: " + STATUS_LABEL[l.status] + ".");
    b.append(lamp, st,
      el("span", "row-name", l.name || "Без имени"),
      el("span", "row-time", fmtTime.format(l.created_at)),
      el("span", "row-car", carLine(l) || "Машина не указана"),
      el("span", "row-svc", l.services.length ? l.services.join(", ") : (l.note || "Без пожеланий")));
    if (l.status !== "new") b.append(el("span", "row-state row-state-" + l.status, STATUS_LABEL[l.status]));
    li.append(b);
    return li;
  }

  function renderList(data) {
    const box = $("groups");
    box.replaceChildren();
    let ul = null, lastKey = "";
    for (const l of leads) {
      const k = dayKey(l.created_at);
      if (k !== lastKey) {
        lastKey = k;
        const sec = el("section");
        sec.append(el("h3", "group-day", dayTitle(l.created_at)));
        ul = el("ul", "rows");
        sec.append(ul); box.append(sec);
      }
      ul.append(leadRow(l));
    }
    $("moreBtn").hidden = !data.more;
    const empty = !leads.length;
    $("empty").hidden = !empty;
    if (empty) {
      if (filter.q) {
        $("emptyTitle").textContent = `По запросу «${filter.q}» ничего нет`;
        $("emptyText").textContent = "Проверьте написание или поищите по номеру телефона.";
      } else if (filter.status) {
        const names = { new: "Новых заявок нет", work: "В работе ничего нет", done: "Готовых заявок пока нет", cancelled: "Отменённых заявок нет" };
        $("emptyTitle").textContent = names[filter.status];
        $("emptyText").textContent = "Все заявки — в разделе «Все».";
      } else {
        $("emptyTitle").textContent = "Заявок пока нет";
        $("emptyText").textContent = "Когда клиент отправит форму на сайте, она появится здесь, а наверху загорится счётчик.";
      }
    }
  }

  async function loadList(reset, quiet) {
    const seq = ++loadSeq;
    const params = new URLSearchParams();
    if (filter.status) params.set("status", filter.status);
    if (filter.q) params.set("q", filter.q);
    params.set("offset", reset ? 0 : offset);
    if (!quiet) $("groups").setAttribute("aria-busy", "true");
    try {
      const data = await api("/api/leads?" + params);
      if (seq !== loadSeq) return;            // пришёл ответ на старый запрос — пропускаем
      lastLoad = Date.now();
      // фоновое обновление: если ничего не изменилось, список не трогаем (не сбиваем фокус и нажатие)
      const sig = JSON.stringify([data.leads, data.stats, data.more]);
      if (quiet && reset && sig === lastSig) return;
      lastSig = sig;
      leads = reset ? data.leads : leads.concat(data.leads);
      offset = leads.length;
      renderStats(data.stats);
      renderList(data);
      listEdge();
    } catch (ex) {
      if (!$("appView").hidden && !quiet) toast(ex.message, { bad: true });
    } finally {
      $("groups").removeAttribute("aria-busy");
    }
  }
  $("moreBtn").addEventListener("click", () => loadList(false));
  $("groups").addEventListener("click", (e) => {
    const b = e.target.closest("button.row"); if (!b) return;
    openDetail(Number(b.dataset.id), b);
  });

  // ================= карточка: на телефоне въезжает справа =================
  const detail = $("detailPane"), listPane = $("listPane"), scrim = $("scrim");
  let detailX = 0, detailSpring = null, isOpen = false, returnFocus = null;
  const W = () => detail.clientWidth || window.innerWidth;

  function setDetailX(x) {
    detailX = x;
    detail.style.transform = `translate3d(${x}px,0,0)`;
    const p = Math.min(1, Math.max(0, 1 - x / W()));      // 0 — закрыта, 1 — открыта
    listPane.style.transform = `translate3d(${(-0.28 * W() * p).toFixed(1)}px,0,0)`;
    scrim.style.opacity = (0.16 * p).toFixed(3);
  }
  function moveDetail(to, velocity = 0, damping = 1, done) {
    if (detailSpring) detailSpring.stop();
    detailSpring = spring({ from: detailX, to, velocity, damping, response: 0.38, onUpdate: setDetailX, onDone: () => { detailSpring = null; if (done) done(); } });
  }
  function layout() {
    if (detailSpring) { detailSpring.stop(); detailSpring = null; }
    if (wide.matches) {
      detail.style.transform = ""; listPane.style.transform = ""; scrim.style.opacity = "";
      detail.classList.remove("is-closed"); detail.inert = false;
    } else if (isOpen) {
      detail.classList.remove("is-closed"); detail.inert = false; listPane.inert = true; setDetailX(0);
    } else {
      setDetailX(W()); detail.classList.add("is-closed"); detail.inert = true; listPane.inert = false;
    }
    if (wide.matches) listPane.inert = false;
    placeSeg(false);
  }
  wide.addEventListener("change", layout);
  window.addEventListener("resize", () => { if (!wide.matches && !isOpen) setDetailX(W()); placeSeg(false); if (current) placeThumb(current.status, false); });

  async function openDetail(id, fromRow) {
    await flushMemo();
    let data;
    try { data = await api("/api/leads/" + id); } catch (ex) { toast(ex.message, { bad: true }); return; }
    fillDetail(data.lead);
    returnFocus = fromRow || null;
    $("detailScroll").scrollTop = 0; detailEdge();
    if (!wide.matches && !isOpen) {
      isOpen = true;
      detail.classList.remove("is-closed"); detail.inert = false; listPane.inert = true;
      moveDetail(0);
      history.pushState({ lead: id }, "");
    }
    isOpen = true;
    $("dName").focus({ preventScroll: true });
  }

  function closeDetail(instant) {
    const wasId = current && current.id;
    if (wide.matches) {
      current = null; $("lead").hidden = true; $("placeholder").hidden = false; markCurrent();
      return;
    }
    if (!isOpen) return;
    isOpen = false;
    listPane.inert = false;
    if (instant) { setDetailX(W()); finishClose(wasId); } else moveDetail(W(), 0, 1, () => finishClose(wasId));
  }
  // карточка уехала: прячем её от клавиатуры и экранного диктора, фокус — на строку, с которой пришли
  function finishClose(id) {
    detail.classList.add("is-closed"); detail.inert = true;
    current = null; markCurrent();
    const row = id && $("groups").querySelector(`button.row[data-id="${id}"]`);
    if (row) row.focus({ preventScroll: true });
  }
  // Назад — кнопкой, жестом, клавишей Esc или системной кнопкой «назад» на Android
  function goBack() { flushMemo(); if (!wide.matches && history.state && history.state.lead) history.back(); else closeDetail(); }
  $("backBtn").addEventListener("click", goBack);
  window.addEventListener("popstate", () => { if (isOpen && !wide.matches) closeDetail(); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && current && !host.open && !$("appView").hidden && document.activeElement !== $("q")) goBack();
  });

  // Свайп вправо закрывает карточку: тянется за пальцем 1:1, отпустили — летит туда, куда направлен жест
  (() => {
    const vt = tracker();
    let start = null, dragging = false, suppressClick = false;
    detail.addEventListener("pointerdown", (e) => {
      if (wide.matches || !isOpen || e.button !== 0) return;
      if (e.target.closest(".track, textarea, input")) return;
      start = { x: e.clientX, y: e.clientY, id: e.pointerId };
      dragging = false; vt.reset();
    });
    detail.addEventListener("pointermove", (e) => {
      if (!start || e.pointerId !== start.id) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (!dragging) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { start = null; return; }   // это прокрутка
        if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
        dragging = true; suppressClick = true;
        try { detail.setPointerCapture(e.pointerId); } catch { /* указатель уже отпущен */ }
        detail.classList.add("is-dragging"); window.getSelection().removeAllRanges();
        if (detailSpring) { detailSpring.stop(); detailSpring = null; }   // перехват на лету — с текущего места
        start.base = detailX; start.shift = Math.sign(dx) * 10;          // порог не превращаем в рывок
      }
      follow(e);
    });
    function follow(e) {
      let x = start.base + (e.clientX - start.x) - start.shift;
      if (x < 0) x = -rubber(-x, W());
      setDetailX(x); vt.add(e.clientX);
    }
    const end = (e) => {
      if (!start || e.pointerId !== start.id) return;
      if (dragging && e.type === "pointerup") follow(e);   // последняя точка могла прийти только с отпусканием
      const was = dragging; start = null; dragging = false;
      detail.classList.remove("is-dragging");
      if (!was) return;
      const v = vt.velocity(), target = detailX + project(v) > W() / 2 ? W() : 0;
      if (target === 0) moveDetail(0, v, 0.86);
      else {
        flushMemo(); isOpen = false; listPane.inert = false;
        const id = current && current.id;
        moveDetail(W(), v, 1, () => { finishClose(id); if (history.state && history.state.lead) history.back(); });
      }
    };
    detail.addEventListener("pointerup", end);
    detail.addEventListener("pointercancel", end);
    detail.addEventListener("click", (e) => { if (suppressClick) { e.preventDefault(); e.stopPropagation(); suppressClick = false; } }, true);
    detail.addEventListener("pointerdown", () => { suppressClick = false; }, true);
  })();
  function markCurrent() {
    $("groups").querySelectorAll("button.row").forEach((b) => {
      if (current && Number(b.dataset.id) === current.id) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
    });
  }

  function fillDetail(l) {
    current = l;
    $("placeholder").hidden = true; $("lead").hidden = false;
    $("dWhen").textContent = whenLong(l.created_at);
    $("dName").textContent = l.name || "Без имени";
    $("dBarTitle").textContent = l.name || "Заявка №" + l.id;
    $("dCar").textContent = carLine(l) || "Машина не указана";
    $("dPhone").textContent = l.phone;
    $("dCall").href = telHref(l.phone);
    $("dCall").setAttribute("aria-label", "Позвонить " + (l.name || "клиенту") + ", " + l.phone);
    $("dServices").textContent = l.services.length ? l.services.join(", ") : "Клиент ничего не выбрал";
    $("dServices").classList.toggle("is-empty", !l.services.length);
    $("dNote").textContent = l.note || "Без комментария";
    $("dNote").classList.toggle("is-empty", !l.note);
    $("dOwnerNote").value = l.owner_note || "";
    memoDirty = false; setMemoState("");
    $("dFoot").textContent = `Заявка №${l.id} с сайта` + (l.sample ? ". Это пример для показа кабинета." : ".");
    renderStatus(l.status, false);
    markCurrent();
  }

  // ================= статус: дорожка с бегунком =================
  const track = $("track"), thumb = $("thumb"), fill = $("railFill");
  const R = 14;   // радиус бегунка
  let thumbX = R, thumbSpring = null;
  const stopX = (i) => R + i * (track.clientWidth - 2 * R) / 2;
  const nearest = (x) => { let best = 0; STOPS.forEach((_, i) => { if (Math.abs(stopX(i) - x) < Math.abs(stopX(best) - x)) best = i; }); return best; };
  function setThumb(x) {
    thumbX = x;
    thumb.style.transform = `translate3d(${(x - R).toFixed(2)}px,0,0)`;
    fill.style.width = Math.max(0, x - R).toFixed(2) + "px";
    track.dataset.near = STOPS[nearest(x)];
  }
  function placeThumb(status, animate, velocity = 0, damping = 1, done) {
    const i = STOPS.indexOf(status); if (i < 0) return;
    if (thumbSpring) { thumbSpring.stop(); thumbSpring = null; }
    if (!animate) { setThumb(stopX(i)); return; }
    thumbSpring = spring({ from: thumbX, to: stopX(i), velocity, damping, response: 0.32, onUpdate: setThumb, onDone: () => { thumbSpring = null; if (done) done(); } });
  }
  function renderStatus(status, animate) {
    const cancelled = status === "cancelled";
    $("statusBox").classList.toggle("is-cancelled", cancelled);
    $("cancelNote").hidden = !cancelled;
    $("dCancel").hidden = cancelled;
    $("stops").querySelectorAll("button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.status === status)));
    if (!cancelled) placeThumb(status, animate);
  }

  async function setStatus(status, { undo = true } = {}) {
    if (!current || status === current.status) return;
    const before = current.status, id = current.id;
    renderStatus(status, true);                     // сразу показываем, сервер догоняет
    try {
      const data = await api("/api/leads/" + id, { method: "PATCH", body: { status } });
      applyLead(data);
      if (status === "cancelled" && undo) toast("Заявка отменена", { action: "Вернуть", onAction: () => { if (current && current.id === id) setStatus(before, { undo: false }); } });
    } catch (ex) {
      if (current && current.id === id) renderStatus(before, true);
      toast(ex.message, { bad: true });
    }
  }
  function applyLead(data) {
    renderStats(data.stats);
    const i = leads.findIndex((x) => x.id === data.lead.id);
    if (i >= 0) leads[i] = data.lead;
    if (current && current.id === data.lead.id) current = data.lead;
    if (filter.status && data.lead.status !== filter.status) loadList(true, true);
    else {
      const row = $("groups").querySelector(`button.row[data-id="${data.lead.id}"]`);
      if (row) row.parentElement.replaceWith(leadRow(data.lead));
    }
  }

  $("stops").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b || trackDragged) return;
    setStatus(b.dataset.status);
  });
  $("stops").addEventListener("keydown", (e) => {   // стрелки двигают по дорожке, как в группе переключателей
    if (!current || !["ArrowLeft", "ArrowRight"].includes(e.key)) return;
    e.preventDefault();
    const i = Math.max(0, STOPS.indexOf(current.status));
    const next = STOPS[Math.min(2, Math.max(0, i + (e.key === "ArrowRight" ? 1 : -1)))];
    $("stops").querySelector(`[data-status="${next}"]`).focus();
    setStatus(next);
  });
  $("dCancel").addEventListener("click", () => setStatus("cancelled"));

  // Бегунок тянется пальцем: держится за то место, где его взяли; отпустили — встаёт на остановку,
  // к которой летел (с учётом скорости), с лёгким отскоком только если его бросили
  let trackDragged = false;
  (() => {
    const vt = tracker();
    let start = null;
    track.addEventListener("pointerdown", (e) => {
      if (!current || current.status === "cancelled" || e.button !== 0) return;
      start = { x: e.clientX, y: e.clientY, id: e.pointerId, dragging: false };
      trackDragged = false; vt.reset();
    });
    track.addEventListener("pointermove", (e) => {
      if (!start || e.pointerId !== start.id) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (!start.dragging) {
        if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx)) { start = null; return; }
        if (Math.abs(dx) < 6) return;
        start.dragging = true; trackDragged = true;
        try { track.setPointerCapture(e.pointerId); } catch { /* указатель уже отпущен */ }
        track.classList.add("is-dragging"); window.getSelection().removeAllRanges();
        if (thumbSpring) { thumbSpring.stop(); thumbSpring = null; }
        start.base = thumbX; start.shift = Math.sign(dx) * 6;
      }
      follow(e);
    });
    function follow(e) {
      const min = stopX(0), max = stopX(2);
      let x = start.base + (e.clientX - start.x) - start.shift;
      if (x < min) x = min - rubber(min - x, track.clientWidth);
      if (x > max) x = max + rubber(x - max, track.clientWidth);
      setThumb(x); vt.add(e.clientX);
    }
    const end = (e) => {
      if (!start || e.pointerId !== start.id) return;
      if (start.dragging && e.type === "pointerup") follow(e);
      const was = start.dragging; start = null; track.classList.remove("is-dragging");
      if (!was) return;
      const v = vt.velocity();
      const i = nearest(thumbX + project(v, 0.99));
      const status = STOPS[i];
      placeThumb(status, true, v, Math.abs(v) > 150 ? 0.78 : 1);
      if (current && status !== current.status) setStatus(status);
      else renderStatus(current.status, true);
      setTimeout(() => { trackDragged = false; }, 0);
    };
    track.addEventListener("pointerup", end);
    track.addEventListener("pointercancel", end);
  })();

  // ================= телефон и заметка =================
  $("dCopy").addEventListener("click", async () => {
    if (!current) return;
    try { await navigator.clipboard.writeText(current.phone); toast("Номер скопирован"); }
    catch { toast("Не получилось скопировать. Нажмите на номер и удерживайте.", { bad: true }); }
  });

  // Заметка сохраняется сама: через секунду после того, как перестали печатать, и при уходе с карточки
  let memoDirty = false, memoTimer = 0, memoSaving = null;
  function setMemoState(text, ok) { const s = $("dSaved"); s.textContent = text; s.classList.toggle("is-ok", !!ok); }
  async function saveMemo() {
    clearTimeout(memoTimer);
    if (!memoDirty || !current) return;
    memoDirty = false;
    const id = current.id, value = $("dOwnerNote").value;
    setMemoState("Сохраняем…");
    memoSaving = api("/api/leads/" + id, { method: "PATCH", body: { owner_note: value } })
      .then((data) => {
        const i = leads.findIndex((x) => x.id === id); if (i >= 0) leads[i] = data.lead;
        if (current && current.id === id) { current = data.lead; if (!memoDirty) setMemoState("Сохранено", true); }
      })
      .catch((ex) => { if (current && current.id === id) { memoDirty = true; setMemoState("Не сохранено"); } toast(ex.message, { bad: true }); })
      .finally(() => { memoSaving = null; });
    return memoSaving;
  }
  async function flushMemo() { if (memoDirty) await saveMemo(); else if (memoSaving) await memoSaving; }
  $("dOwnerNote").addEventListener("input", () => {
    memoDirty = true; setMemoState("");
    clearTimeout(memoTimer); memoTimer = setTimeout(saveMemo, 1000);
  });
  $("dOwnerNote").addEventListener("blur", saveMemo);

  // ================= автообновление: раз в 30 секунд, пока вкладка открыта =================
  function startRefresh() {
    stopRefresh();
    timer = setInterval(() => { if (!document.hidden && !$("appView").hidden) loadList(true, true); }, REFRESH_MS);
  }
  function stopRefresh() { clearInterval(timer); timer = 0; }
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && !$("appView").hidden && Date.now() - lastLoad > 10000) loadList(true, true);
  });
  window.addEventListener("pagehide", () => { if (memoDirty) saveMemo(); });

  // ================= старт: уже вошли — сразу в кабинет =================
  if (history.state && history.state.lead) history.replaceState(null, "");   // после перезагрузки карточка закрыта
  const fromLink = (location.hash.match(/^#invite=([A-Za-z0-9_-]{20,100})$/) || [])[1];
  if (location.hash) history.replaceState(null, "", location.pathname + location.search);   // код не остаётся в адресе и истории
  (async () => {
    if (fromLink) { showSetup(fromLink); return; }
    try {
      const data = await api("/api/auth/me");
      csrf = data.csrf; owner = data.owner;
      showApp();
    } catch {
      showLogin();
    }
  })();
})();
