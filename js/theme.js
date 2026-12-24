// Light / dark mode. Loaded at the top of <head> (not deferred) so the page
// paints in the right colours straight away. Until someone presses the toggle,
// the site follows their device's setting; after that, their choice is kept
// in this browser (localStorage, key "xotic-theme").
(function () {
  'use strict';
  var KEY = 'xotic-theme';
  var root = document.documentElement;
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  // Parts that fade in while scrolling start hidden, but only when scripts work (.js in style.css).
  // If js/main.js hasn't arrived after a few seconds, everything is shown anyway.
  root.classList.add('js');
  setTimeout(function () { if (!root.classList.contains('ready')) root.classList.remove('js'); }, 4000);

  function saved() {
    try { var v = localStorage.getItem(KEY); return v === 'dark' || v === 'light' ? v : null; } catch (e) { return null; }
  }
  function device() { return mq && mq.matches ? 'dark' : 'light'; }

  function apply(t) {
    root.setAttribute('data-theme', t);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#1A1714' : '#E9E3D5');
    var btns = document.querySelectorAll('[data-theme-toggle]');
    for (var i = 0; i < btns.length; i++) btns[i].setAttribute('aria-pressed', String(t === 'dark'));
  }

  apply(saved() || device());

  // the device switches (e.g. at sunset) while nobody has picked one here
  if (mq) {
    var onDevice = function () { if (!saved()) apply(device()); };
    if (mq.addEventListener) mq.addEventListener('change', onDevice);
    else if (mq.addListener) mq.addListener(onDevice);
  }
  // another tab of this site changed it
  window.addEventListener('storage', function (e) { if (e.key === KEY) apply(saved() || device()); });

  document.addEventListener('DOMContentLoaded', function () {
    var btns = document.querySelectorAll('[data-theme-toggle]');
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener('click', function () {
        var t = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        try { localStorage.setItem(KEY, t); } catch (e) { /* private mode: still switches for this page */ }
        apply(t);
      });
    }
    apply(root.getAttribute('data-theme') || device());
  });
})();
