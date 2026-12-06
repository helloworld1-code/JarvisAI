// After the website is updated, a page that was opened before the update can ask for script files that no longer
// exist, and the app stays blank. When one of this site's own scripts fails to load, reload once to get the new
// version. Loaded as a file (not inline) so the page's Content-Security-Policy needs no change.
(function () {
  var KEY = 'jarvis.reloadedForUpdate';
  var WAIT_MS = 60 * 1000;

  window.addEventListener(
    'error',
    function (event) {
      var el = event.target;
      if (!el || el.tagName !== 'SCRIPT' || !el.src) return;
      // only this site's scripts (not Turnstile), and not when the device is offline
      if (el.src.indexOf(location.origin + '/') !== 0 || navigator.onLine === false) return;
      try {
        // reloaded less than a minute ago: the new version is broken too, so don't loop
        var last = Number(sessionStorage.getItem(KEY) || 0);
        if (Date.now() - last < WAIT_MS) return;
        sessionStorage.setItem(KEY, String(Date.now()));
      } catch (e) {
        // storage blocked: reloading without a way to stop a loop isn't safe
        return;
      }
      location.reload();
    },
    // load errors don't bubble, so listen while the event travels down to the script
    true,
  );
})();
