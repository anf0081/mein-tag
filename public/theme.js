// Erscheinungsbild: hell, dunkel oder wie das Gerät. Wird im <head> geladen, damit nichts aufblitzt.
// Die Wahl gilt pro Gerät (localStorage), weil Handy und Laptop oft unterschiedlich eingestellt sind.
(function () {
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  function pref() { try { return localStorage.getItem('theme') || 'system'; } catch (e) { return 'system'; } }
  function apply() {
    var p = pref();
    var dark = p === 'dark' || (p === 'system' && !!(mq && mq.matches));
    document.documentElement.classList.toggle('dark', dark);
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', dark ? '#141613' : '#FBF9F4');
  }
  window.meintagTheme = {
    get: pref,
    set: function (v) { try { if (v === 'system') localStorage.removeItem('theme'); else localStorage.setItem('theme', v); } catch (e) {} apply(); },
  };
  if (mq) { if (mq.addEventListener) mq.addEventListener('change', apply); else if (mq.addListener) mq.addListener(apply); }
  apply();
})();
