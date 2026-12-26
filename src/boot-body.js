// Sync body dataset from documentElement dataset (run after body tag)
(function () {
  var r = document.documentElement.dataset;
  if (r.resolvedTheme) document.body.dataset.resolvedTheme = r.resolvedTheme;
  if (r.themePref) document.body.dataset.theme = r.themePref;
  if (r.bootGlass) { document.body.dataset.glass = r.bootGlass; document.body.dataset.sidebarStyle = r.bootGlass; }
  if (r.bootAccent) document.body.dataset.accentShade = r.bootAccent;
  if (r.bootLayout) document.body.dataset.layout = r.bootLayout;
})();
