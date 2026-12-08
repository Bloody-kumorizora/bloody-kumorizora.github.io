// Первый экран «машина по зонам»: кнопка услуги подсвечивает её место на машине и показывает, что делаем.
(function () {
  "use strict";
  const box = document.getElementById("svBox");
  if (!box) return;
  const buttons = [...box.querySelectorAll(".sv-pick button")];
  const what = document.getElementById("svWhat");
  function pick(btn, user) {
    const z = btn.dataset.z;
    buttons.forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
    box.querySelectorAll(".zone").forEach((g) => g.classList.toggle("on", g.dataset.z === z));
    const b = document.createElement("b"); b.textContent = btn.textContent + ".";
    what.replaceChildren(b, " " + btn.dataset.text);
    // 3D-машина (car3d.js) подлетает камерой к зоне; без нажатия — только метка, машина продолжает поворачиваться
    box.dispatchEvent(new CustomEvent("g:zone", { detail: { z, user: !!user } }));
  }
  // отклик на нажатие, а не на отпускание; click — для клавиатуры
  buttons.forEach((b) => {
    b.addEventListener("pointerdown", (e) => { if (e.button === 0) pick(b, true); });
    b.addEventListener("click", () => { if (b.getAttribute("aria-pressed") !== "true" || !box.classList.contains("g-touched")) pick(b, true); });
  });
  pick(buttons[0], false);
  box.addEventListener("g:ready", () => { const on = buttons.find((b) => b.getAttribute("aria-pressed") === "true"); if (on) pick(on, false); });
})();
