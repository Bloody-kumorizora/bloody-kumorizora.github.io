// Отправка заявки с формы на сервер сайта (/api/lead → база D1, её видно в кабинете владельца).
window.Lead = (function () {
  const endpoint = "/" + document.documentElement.dataset.site + "/api/lead";
  const openedAt = Date.now();

  async function send(data) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    let res;
    try {
      res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ ...data, elapsed: Math.round((Date.now() - openedAt) / 1000) }),
        credentials: "same-origin",
        signal: ctrl.signal
      });
    } catch (e) {
      return { ok: false, error: e.name === "AbortError"
        ? "Сервер долго не отвечает. Попробуйте ещё раз через минуту или позвоните."
        : "Не получилось отправить: нет связи с сервером. Проверьте интернет или позвоните." };
    } finally {
      clearTimeout(timer);
    }
    let body = {};
    try { body = await res.json(); } catch { /* пустой или не JSON-ответ */ }
    if (res.ok && body.ok) return body;
    return { ok: false, error: body.error || "Сервер не принял заявку. Попробуйте ещё раз или позвоните." };
  }

  // Кнопка отправки: блокируем на время запроса и пишем, что происходит
  function busy(button, on, label) {
    if (on) { button.dataset.label = button.textContent; button.textContent = label || "Отправляем…"; button.disabled = true; button.setAttribute("aria-busy", "true"); }
    else { button.textContent = button.dataset.label || button.textContent; button.disabled = false; button.removeAttribute("aria-busy"); }
  }

  return { send, busy };
})();
