(function () {
  const THEME_KEY = "theme"; // "light" | "dark"
  const btnId = "themeToggle";

  function setTheme(theme) {
    // Nuestra bandera de tema propia (para variables custom)
    document.documentElement.setAttribute("data-theme", theme);
    // ⚡️ Indicar a Bootstrap el tema activo (ajusta variables internas)
    document.documentElement.setAttribute("data-bs-theme", theme === "dark" ? "dark" : "light");

    localStorage.setItem(THEME_KEY, theme);
    updateButton(theme);
  }

  function updateButton(theme) {
    const btn = document.getElementById(btnId);
    if (!btn) return;
    btn.textContent = (theme === "dark") ? "☀️ Light" : "🌙 Dark";
  }

  function init() {
    const saved = localStorage.getItem(THEME_KEY);
    const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    const initial = saved || (prefersDark ? "dark" : "light");
    setTheme(initial);

    const btn = document.getElementById(btnId);
    if (btn) {
      btn.addEventListener("click", () => {
        const current = document.documentElement.getAttribute("data-theme") || "light";
        setTheme(current === "dark" ? "light" : "dark");
      });
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
