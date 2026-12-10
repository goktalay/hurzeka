// İlk boyamadan önce temayı ve dili uygular (parlama olmasın diye ayrı dosya; CSP satır içi betiğe izin vermez).
(function () {
  var t, l, s;
  try { t = localStorage.getItem("hz-theme"); l = localStorage.getItem("hz-lang"); s = localStorage.getItem("hz-skin"); } catch (e) {}
  document.documentElement.dataset.theme = t || (matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
  document.documentElement.dataset.skin = /^(yilbasi|okyanus|gunbatimi|lavanta|grafit)$/.test(s) ? s : "hurzeka";
  document.documentElement.lang = l || ((navigator.language || "tr").toLowerCase().indexOf("tr") === 0 ? "tr" : "en");
})();
