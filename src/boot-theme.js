// Synchronous pre-paint theme & material bootstrap (prevents flash of wrong theme)
(function () {
  try {
    var p = new URLSearchParams(location.search);
    var t = p.get("theme") || "system";
    var sysDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    var resolved = t === "light" ? "light" : (t === "dark" ? "dark" : (sysDark ? "dark" : "light"));
    var glass = p.get("glass") || "liquid";
    var accent = p.get("accent") || "blue-gray";
    var layout = p.get("layout") || "sidebar";
    var ambient = p.get("ambient") || "pc-wallpaper";
    var root = document.documentElement;
    root.dataset.resolvedTheme = resolved;
    root.dataset.themePref = t;
    root.dataset.bootGlass = glass;
    root.dataset.bootAccent = accent;
    root.dataset.bootLayout = layout;
    root.dataset.bootAmbient = ambient;
  } catch (e) {}
})();
