// Раздел «примерочная»: кнопки работают сразу, а тяжёлая 3D (three.js + модель, ~3 МБ) грузится,
// только когда раздел подходит к экрану. Кнопки шлют события в car3d.js; «Добавить в заявку» пишет выбор в форму.
const root = document.getElementById("garage");
if (root) {
  const fire = (type, detail) => root.dispatchEvent(new CustomEvent(type, { detail }));
  const initial = {};
  for (const el of root.querySelectorAll("[data-opt]:checked")) initial[el.name] = el.value;

  root.addEventListener("change", (e) => {
    const el = e.target.closest("[data-opt]"); if (!el) return;
    fire("g:set", { name: el.name.slice(2), value: el.value });
  });
  const toggle = (b) => {
    const on = b.getAttribute("aria-pressed") !== "true";
    b.setAttribute("aria-pressed", String(on));
    fire("g:set", { name: b.dataset.toggle, value: on });
  };
  root.addEventListener("click", (e) => {
    const t = e.target.closest("[data-toggle]"); if (t) return toggle(t);
    const v = e.target.closest("[data-view]"); if (!v) return;
    for (const b of root.querySelectorAll("[data-view]")) b.setAttribute("aria-pressed", String(b === v));
    fire("g:view", v.dataset.view);
  });
  root.addEventListener("g:toggle", (e) => { const b = root.querySelector(`[data-toggle="${e.detail}"]`); if (b) toggle(b); });

  // выбор → текст в поле «Что происходит с машиной» и подходящая услуга в форме
  const label = (name) => root.querySelector(`[name="${name}"]:checked`)?.dataset.label || "";
  const CHIPS = {
    paint: ["Покраска", "Кузов", "Полировка", "Детейлинг", "Тюнинг"],
    rims: ["Шины и диски", "Шиномонтаж", "Тюнинг", "Детейлинг"],
    tint: ["Автостекло", "Стёкла и фары", "Тюнинг", "Детейлинг"],
  };
  const press = (names) => {
    const btns = [...document.querySelectorAll("#fPick button")];
    const b = names.map((n) => btns.find((x) => x.textContent.trim() === n)).find(Boolean);
    if (b) b.setAttribute("aria-pressed", "true");
  };
  document.getElementById("gSend")?.addEventListener("click", () => {
    const changed = (n) => root.querySelector(`[name="${n}"]:checked`)?.value !== initial[n];
    const parts = [`кузов ${label("g-color")}, ${label("g-finish")}`, `диски ${label("g-rims")}`, `суппорты ${label("g-calipers")}`, label("g-tint")];
    const line = "Выбор в 3D: " + parts.join("; ") + ".";
    const note = document.getElementById("fNote");
    if (note) {
      const rest = note.value.split("\n").filter((l) => !l.startsWith("Выбор в 3D:")).join("\n").trim();
      note.value = (line + (rest ? "\n" + rest : "")).slice(0, 500);
    }
    if (changed("g-color") || changed("g-finish")) press(CHIPS.paint);
    if (changed("g-rims") || changed("g-calipers")) press(CHIPS.rims);
    if (changed("g-tint")) press(CHIPS.tint);
    const status = document.getElementById("gSent");
    if (status) status.textContent = "Добавили в заявку. Осталось указать машину и телефон.";
    document.getElementById("book")?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    setTimeout(() => document.getElementById("fCar")?.focus({ preventScroll: true }), 600);
  });

  // 3D: без WebGL не грузим вовсе
  const gl = (() => { try { const c = document.createElement("canvas"); return !!(c.getContext("webgl2") || c.getContext("webgl")); } catch { return false; } })();
  const off = () => {
    root.classList.add("g-off");
    const s = document.querySelector("#gLoading span"); if (s) s.textContent = "На этом устройстве 3D не открылась. Цвет и диски можно обсудить по телефону.";
  };
  if (!gl) off();
  else {
    let started = false;
    const go = () => { if (started) return; started = true; import("./car3d.js?v=4").catch((e) => { console.warn(e); off(); }); };
    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting)) { io.disconnect(); go(); } }, { rootMargin: "700px 0px" });
      io.observe(root);
    } else go();
  }
}
