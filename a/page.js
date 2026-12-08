// 3D: разрез двигателя, кнопки услуг и форма записи.
(function () {
  const $ = (id) => document.getElementById(id);
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  const root = document.documentElement;
  const anim = root.classList.contains("anim");

  // ---------- шапка: линия снизу, когда под неё уходит текст, и полоса прочитанного
  const top = $("top"), progress = $("progress");
  const onScroll = () => {
    top.classList.toggle("scrolled", scrollY > 8);
    const max = root.scrollHeight - innerHeight;
    progress.style.transform = `scaleX(${max > 0 ? Math.min(1, scrollY / max).toFixed(4) : 0})`;
  };
  addEventListener("scroll", onScroll, { passive: true }); onScroll();

  // ---------- заголовок по словам: каждое слово выезжает из-под строки
  const h1 = document.querySelector("h1");
  const words = h1.textContent.trim().split(/\s+/);
  h1.replaceChildren(...words.flatMap((w, i) => {
    const outer = document.createElement("span"), inner = document.createElement("span");
    outer.className = "w"; inner.textContent = w; inner.style.setProperty("--d", 120 + i * 90 + "ms"); outer.append(inner);
    return i ? [document.createTextNode(" "), outer] : [outer];
  }));
  h1.setAttribute("aria-label", words.join(" "));
  h1.classList.add("split");

  // ---------- цены считаются от нуля, когда строка появляется
  const countUp = (el) => {
    const src = el.textContent, nums = [...src.matchAll(/\d[\d  ]*\d|\d/g)];
    if (!nums.length) return;
    const fmt = (n, like) => /[  ]/.test(like) ? String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ") : String(n);
    const t0 = performance.now(), dur = 1100;
    const step = (now) => {
      const k = Math.min(1, Math.max(0, (now - t0) / dur)), e = 1 - Math.pow(1 - k, 4);
      let out = "", at = 0;
      for (const m of nums) {
        const v = +m[0].replace(/\D/g, "");
        out += src.slice(at, m.index) + fmt(Math.round(v * e), m[0]); at = m.index + m[0].length;
      }
      el.textContent = out + src.slice(at);
      if (k < 1) requestAnimationFrame(step); else el.textContent = src;
    };
    requestAnimationFrame(step);
  };

  // ---------- появление блоков при прокрутке
  const REVEAL = ".where, .sub, .cta, .engine figcaption, .prices h2, .prices .head p, .motors li, .other-motor, .list li, " +
    ".how h2, .steps li, .rating, .book-copy > *, .form-box, .contacts h2, .addr > *, .facts > div, .foot-in > *";
  if (anim && "IntersectionObserver" in window) {
    // первый экран — одна собранная последовательность сразу после загрузки
    const hero = [[".where", 0], ["h1", 0], [".sub", 420], [".cta", 540], [".engine", 200], [".engine figcaption", 900]];
    const heroEls = hero.map(([sel, d]) => [document.querySelector(sel), d]).filter(([el]) => el);
    for (const [el, d] of heroEls) el.style.setProperty("--d", d + "ms");
    requestAnimationFrame(() => requestAnimationFrame(() => heroEls.forEach(([el]) => el.classList.add("in"))));
    // остальное — когда доезжает до экрана; соседи по группе идут с шагом 80 мс.
    // Проверяем по положению, а не по пересечению: при быстрой прокрутке или переходе по якорю
    // блок мог проскочить экран целиком, и он всё равно должен появиться.
    const pending = [];
    document.querySelectorAll(REVEAL).forEach((el) => {
      if (el.closest(".hero")) return;
      const sibs = [...el.parentElement.children].filter((c) => c.matches(REVEAL));
      el.style.setProperty("--d", Math.min(sibs.indexOf(el), 6) * 80 + "ms");
      pending.push(el);
    });
    const show = (el) => {
      el.classList.add("in");
      el.querySelectorAll(".cost").forEach(countUp);
      if (el.matches(".list li")) countUp(el.lastElementChild);
    };
    const check = () => {
      const line = innerHeight * 0.94;
      // Внизу страницы показываем всё оставшееся: подвал до линии 94% может так и не доехать
      const atEnd = scrollY + innerHeight >= document.documentElement.scrollHeight - 4;
      for (let i = pending.length - 1; i >= 0; i--) {
        if (atEnd || pending[i].getBoundingClientRect().top < line) { show(pending[i]); pending.splice(i, 1); }
      }
      if (!pending.length) { removeEventListener("scroll", onReveal); removeEventListener("resize", onReveal); }
    };
    const onReveal = () => check();   // ~40 замеров на прокрутку — дёшево, и работает даже в фоновой вкладке
    addEventListener("scroll", onReveal, { passive: true }); addEventListener("resize", onReveal);
    check();
  }
  root.classList.add("anim-ready");

  // ---------- двигатель: кривошипно-шатунный механизм первого цилиндра
  const svg = $("engineSvg");
  if (svg) {
  const C = { x: 200, y: 410 }, R = 62, L = 170, PIN = 52, HEAD = 118;
  const STROKES = ["впуск", "сжатие", "рабочий ход", "выпуск"];
  const el = {
    piston: $("piston"), rod: $("rod"), crank: $("crank"), crankpin: $("crankpin"), gas: $("gas"),
    spark: $("spark"), vin: $("valveIn"), vex: $("valveEx")
  };
  const phases = [...$("phases").children].map((li) => ({ li, off: +li.dataset.off, label: li.querySelector("span") }));
  let angle = 0;          // угол цикла 0–720°, 0 — начало впуска в первом цилиндре
  let shownDeg = -1;

  const wrap720 = (a) => ((a % 720) + 720) % 720;
  const strokeOf = (p) => Math.floor(p / 180);

  function draw() {
    const a = wrap720(angle), th = (a % 360) * Math.PI / 180;
    const s = Math.sin(th), c = Math.cos(th);
    const pinY = C.y - (R * c + Math.sqrt(L * L - R * R * s * s));
    const cx = C.x + R * s, cy = C.y - R * c;
    el.piston.setAttribute("transform", `translate(0 ${(pinY - PIN).toFixed(2)})`);
    el.rod.setAttribute("transform", `translate(${C.x} ${pinY.toFixed(2)}) rotate(${(-Math.asin((cx - C.x) / L) * 180 / Math.PI).toFixed(2)})`);
    el.crank.setAttribute("transform", `translate(${C.x} ${C.y}) rotate(${(a % 360).toFixed(2)})`);
    el.crankpin.setAttribute("cx", cx.toFixed(2)); el.crankpin.setAttribute("cy", cy.toFixed(2));
    // газ над поршнем: смесь при впуске и сжатии, вспышка в начале рабочего хода
    const top = pinY - PIN;
    el.gas.setAttribute("height", Math.max(0, top - HEAD).toFixed(2));
    let gas = 0;
    if (a < 180) gas = 0.1 * (a / 180);
    else if (a < 360) gas = 0.1 + 0.18 * ((a - 180) / 180);
    else if (a < 540) gas = 0.55 * Math.exp(-(a - 360) / 55);
    el.gas.setAttribute("opacity", gas.toFixed(3));
    const spark = a > 352 && a < 400 ? Math.max(0, 1 - Math.abs(a - 362) / 30) : 0;
    el.spark.setAttribute("opacity", spark.toFixed(3));
    // клапаны: впускной открыт на впуске, выпускной — на выпуске
    const lift = (from) => (a >= from && a < from + 180 ? 7 * Math.sin(Math.PI * (a - from) / 180) : 0);
    el.vin.setAttribute("transform", `translate(0 ${lift(0).toFixed(2)})`);
    el.vex.setAttribute("transform", `translate(0 ${lift(540).toFixed(2)})`);
    // такты по цилиндрам 1-3-4-2
    for (const p of phases) {
      const k = strokeOf(wrap720(a + p.off));
      if (p.k !== k) { p.k = k; p.label.textContent = STROKES[k][0].toUpperCase() + STROKES[k].slice(1); p.li.classList.toggle("power", k === 2); }
    }
    const deg = Math.round(a);
    if (deg !== shownDeg) {
      shownDeg = deg;
      svg.setAttribute("aria-valuenow", String(deg));
      svg.setAttribute("aria-valuetext", `Цилиндр 1, ${STROKES[strokeOf(a)]}`);
    }
  }

  // перерисовка не чаще кадра
  let queued = false;
  const request = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; draw(); }); } };

  // инерция после броска и вступительный оборот — один цикл анимации, который прерывается касанием
  let spin = 0, raf = 0, last = 0, intro = null;
  function tick(t) {
    const dt = Math.min(0.05, (t - (last || t)) / 1000); last = t;
    if (intro) {
      const k = Math.min(1, (t - intro.t0) / intro.dur), e = 1 - Math.pow(1 - k, 3);
      angle = intro.from + 720 * e;
      if (k >= 1) intro = null;
    } else {
      angle += spin * dt;
      spin *= Math.exp(-dt * 1.6);          // трение: бросок затихает за пару секунд
      if (Math.abs(spin) < 6) spin = 0;
    }
    draw();
    if (intro || spin) raf = requestAnimationFrame(tick); else { raf = 0; last = 0; }
  }
  const run = () => { if (!raf) raf = requestAnimationFrame(tick); };
  const stop = () => { cancelAnimationFrame(raf); raf = 0; last = 0; spin = 0; intro = null; };

  // угол точки касания вокруг оси коленвала, в координатах рисунка
  const local = (e) => {
    const m = svg.getScreenCTM(); if (!m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return { x: p.x - C.x, y: p.y - C.y };
  };
  const polar = (v) => Math.atan2(v.x, -v.y) * 180 / Math.PI;   // 0° — вверх, по часовой стрелке
  let drag = null;
  svg.addEventListener("pointerdown", (e) => {
    const v = local(e); if (!v) return;
    stop(); hintDone();
    svg.setPointerCapture(e.pointerId); svg.classList.add("grabbing");
    drag = { id: e.pointerId, prev: polar(v), hist: [{ t: e.timeStamp, a: angle }] };
  });
  svg.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const v = local(e); if (!v || Math.hypot(v.x, v.y) < 18) return;   // у самой оси угол скачет — пропускаем
    const cur = polar(v);
    let d = cur - drag.prev; if (d > 180) d -= 360; if (d < -180) d += 360;
    drag.prev = cur; angle += d;
    drag.hist.push({ t: e.timeStamp, a: angle }); if (drag.hist.length > 6) drag.hist.shift();
    request();
  });
  const release = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    svg.classList.remove("grabbing");
    const h = drag.hist, a = h[0], b = h[h.length - 1];
    drag = null;
    const dt = (b.t - a.t) / 1000;
    if (!reduce && dt > 0 && e.timeStamp - b.t < 80) { spin = Math.max(-1440, Math.min(1440, (b.a - a.a) / dt)); if (Math.abs(spin) > 30) run(); else spin = 0; }
  };
  svg.addEventListener("pointerup", release);
  svg.addEventListener("pointercancel", release);
  svg.addEventListener("keydown", (e) => {
    const step = e.shiftKey ? 90 : 15;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") angle += step;
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") angle -= step;
    else if (e.key === "Home") angle = 0;
    else return;
    e.preventDefault(); stop(); hintDone(); request();
  });

  const hint = $("hint");
  let hinted = false;
  function hintDone() { if (hinted) return; hinted = true; hint.textContent = "В разрезе первый цилиндр. Порядок работы 1-3-4-2: синим отмечен цилиндр, в котором сейчас рабочий ход."; }

  draw();
  // прокрутка страницы проворачивает коленвал, пока разрез виден
  let lastY = scrollY, heroOn = true;
  if ("IntersectionObserver" in window) new IntersectionObserver((l) => { heroOn = l[0].isIntersecting; }).observe(svg);
  if (!reduce) addEventListener("scroll", () => {
    const dy = scrollY - lastY; lastY = scrollY;
    if (!heroOn || drag || intro || spin) return;
    angle += dy * 0.9; request();
  }, { passive: true });
  // один оборот цикла, когда разрез впервые попадает на экран: показывает, что механизм живой
  if (!reduce && "IntersectionObserver" in window) {
    const io = new IntersectionObserver((list) => {
      if (!list.some((x) => x.isIntersecting)) return;
      io.disconnect();
      if (drag || hinted) return;
      intro = { from: angle, t0: performance.now(), dur: 2600 }; run();
    }, { threshold: 0.5 });
    io.observe(svg);
  }

  }

  // ---------- форма записи
  const pick = $("fPick");
  pick.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    b.setAttribute("aria-pressed", b.getAttribute("aria-pressed") === "true" ? "false" : "true");
  });

  const showErr = (msg) => {
    const el = $("fErr"); el.textContent = msg; el.classList.remove("shake");
    if (msg) { void el.offsetWidth; el.classList.add("shake"); }
  };
  $("askForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const car = $("fCar").value.trim(), phone = $("fPhone").value.trim(), name = $("fName").value.trim();
    const digits = phone.replace(/\D/g, ""), year = $("fYear").value.trim();
    let msg = "";
    if (!car) { msg = "Напишите марку и модель машины."; $("fCar").focus(); }
    else if (year && !(/^\d{4}$/.test(year) && +year >= 1950 && +year <= new Date().getFullYear() + 1)) { msg = "Проверьте год выпуска: четыре цифры, например 2016. Можно оставить пустым."; $("fYear").focus(); }
    else if (digits.length < 10 || digits.length > 11) { msg = "Проверьте телефон: в номере должно быть 10–11 цифр."; $("fPhone").focus(); }
    else if (!$("fConsent").checked) { msg = "Отметьте согласие на обработку имени и телефона, без него заявку не принять."; $("fConsent").focus(); }
    showErr(msg); if (msg) return;
    const chosen = [...pick.querySelectorAll('[aria-pressed="true"]')].map((b) => b.textContent);
    const btn = $("fSend");
    Lead.busy(btn, true, "Отправляем…");
    const res = await Lead.send({
      name, phone, car, year, services: chosen, note: $("fNote").value, consent: true, website: $("fHp").value
    });
    Lead.busy(btn, false);
    if (!res.ok) { showErr(res.error); return; }
    // ответ собираем из элементов: имя и машина из формы попадают только как текст
    const done = document.createElement("div");
    done.className = "done"; done.tabIndex = -1; done.id = "doneBox";
    const NS = "http://www.w3.org/2000/svg", tick = document.createElementNS(NS, "svg");
    tick.setAttribute("viewBox", "0 0 52 52"); tick.setAttribute("class", "tick"); tick.setAttribute("aria-hidden", "true");
    const circle = document.createElementNS(NS, "circle"); circle.setAttribute("cx", "26"); circle.setAttribute("cy", "26"); circle.setAttribute("r", "26");
    const path = document.createElementNS(NS, "path"); path.setAttribute("d", "M16 27l7 7 13-15");
    tick.append(circle, path);
    const h = document.createElement("h3"); h.textContent = "Заявка отправлена";
    const p = document.createElement("p");
    p.textContent = `${name ? name + ", перезвоним" : "Перезвоним"} в рабочее время, с 9 до 19, и договоримся, когда привезти ${car}.`;
    done.append(tick, h, p);
    if (res.demo) { const d = document.createElement("p"); d.textContent = "Это демо: заявка сохранилась только в этом браузере. Её видно в кабинете владельца, ссылка внизу страницы."; done.append(d); }
    $("formBox").replaceChildren(done);
    done.focus();
  });
})();
