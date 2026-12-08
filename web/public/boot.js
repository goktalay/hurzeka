// İlk boyamadan önce temayı ve dili uygular (parlama olmasın diye ayrı dosya; CSP satır içi betiğe izin vermez).
(function () {
  var t, l;
  try { t = localStorage.getItem("hz-theme"); l = localStorage.getItem("hz-lang"); } catch (e) {}
  document.documentElement.dataset.theme = t || (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
  document.documentElement.lang = l || ((navigator.language || "tr").toLowerCase().indexOf("tr") === 0 ? "tr" : "en");
})();
