// Full-screen photo viewer for the frames on the home page and on /photos.
//
// Every photo has its own address (/photos/sandstone), so one photo can be shared, a shared link
// opens it straight away, and the Back button closes it. The small photo shows at once and the
// sharp one replaces it when it has arrived. Without this script the links still lead to /photos.
(function () {
  'use strict';
  const links = [...document.querySelectorAll('a[data-full]')];
  if (!links.length || !window.HTMLDialogElement) return;
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const pageTitle = location.pathname.startsWith('/photos/') ? 'Photos: cars in Berlin and the city at night — XOTIC' : document.title;
  const two = n => String(n).padStart(2, '0');

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  };
  const button = (cls, text, label) => {
    const b = el('button', cls, text);
    b.type = 'button';
    if (label) b.setAttribute('aria-label', label);
    return b;
  };

  // ---- the dialog ----
  const box = el('dialog', 'viewer darkroom');
  box.setAttribute('aria-label', 'Photo viewer');
  box.tabIndex = -1;
  const track = el('div', 'vw-track');
  track.tabIndex = -1;
  const closeBtn = button('vw-close', 'Close ✕');
  const prevBtn = button('vw-nav vw-prev', '←', 'Previous photo');
  const nextBtn = button('vw-nav vw-next', '→', 'Next photo');
  const bar = el('div', 'vw-bar');
  const cap = el('p', 'vw-cap');
  cap.setAttribute('aria-live', 'polite');
  const name = el('span', 'shot-title'), meta = el('span', 'shot-meta');
  cap.append(name, meta);
  const side = el('div', 'vw-side');
  const count = el('span', 'mono-caption vw-count');
  const shareBtn = button('vw-share', 'Share');
  side.append(count, shareBtn);
  bar.append(cap, side);
  box.append(closeBtn, track, prevBtn, nextBtn, bar);

  const frames = links.map(a => {
    const shot = a.closest('.shot'), thumb = a.querySelector('img');
    const slide = el('div', 'vw-slide'), fit = el('div', 'vw-fit'), photo = el('div', 'vw-photo');
    const picture = el('picture'), avif = el('source'), img = el('img');
    avif.type = 'image/avif';
    img.alt = thumb.alt;
    img.decoding = 'async';
    img.addEventListener('load', () => { if (img.getAttribute('src')) photo.classList.add('is-sharp'); });
    photo.style.setProperty('--r', (a.dataset.w / a.dataset.h).toFixed(4));
    picture.append(avif, img);
    photo.append(picture);
    fit.append(photo);
    slide.append(fit);
    track.append(slide);
    return {
      a, thumb, photo, avif, img,
      path: a.getAttribute('href'),
      full: a.dataset.full,
      title: shot.querySelector('.shot-title').textContent,
      meta: shot.querySelector('.shot-meta').textContent
    };
  });

  // ---- only the photo on screen and its neighbours are kept in memory ----
  function load(f) {
    if (!f || f.on) return;
    f.on = true;
    if (f.thumb.complete && f.thumb.currentSrc) f.photo.style.backgroundImage = 'url("' + f.thumb.currentSrc + '")';
    f.avif.srcset = f.full + '-1600.avif';
    f.img.src = f.full + '.jpg';
  }
  function unload(f) {
    if (!f.on) return;
    f.on = false;
    f.photo.classList.remove('is-sharp', 'is-new');
    f.avif.removeAttribute('srcset');
    f.img.removeAttribute('src');
  }

  let cur = -1;        // the photo on screen
  let aim = 0;         // the photo we are scrolling to
  let first = 0;       // the one that was opened
  let behind = false;  // is the page with the grid the previous step in the browser's history?

  function current(i) {
    if (i === cur) return;
    cur = i;
    const f = frames[i];
    name.textContent = f.title;
    meta.textContent = f.meta;
    count.textContent = two(i + 1) + ' / ' + two(frames.length);
    shareBtn.textContent = 'Share';
    document.title = f.title + ' — XOTIC';
    history.replaceState({ photo: f.path }, '', f.path);
    load(f);
    load(frames[i + 1]);
    load(frames[i - 1]);
    frames.forEach((g, k) => { if (Math.abs(k - i) > 2) unload(g); });
  }

  // the arrows count from the photo we are heading for; once the row rests, that is the one on screen
  let rest = 0;
  const settle = ms => { clearTimeout(rest); rest = setTimeout(() => { aim = cur; }, ms); };

  const at = i => track.children[i].offsetLeft - track.offsetLeft;
  function go(i) {
    aim = (i + frames.length) % frames.length;
    const far = Math.abs(aim - cur) > 1;
    load(frames[aim]);
    track.scrollTo({ left: at(aim), behavior: reduce || far ? 'instant' : 'smooth' });
    settle(600);
  }

  let queued = false;
  track.addEventListener('scroll', () => {
    if (queued || !box.open) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      if (!box.open) return;
      current(Math.max(0, Math.min(frames.length - 1, Math.round(track.scrollLeft / track.clientWidth))));
      settle(150);
    });
  }, { passive: true });
  window.addEventListener('resize', () => { if (box.open) track.scrollTo({ left: at(cur), behavior: 'instant' }); });

  // ---- open and close ----
  let closing = 0;
  function open(i) {
    clearTimeout(closing);
    box.classList.remove('is-closing');
    if (!box.isConnected) document.body.append(box);
    if (!box.open) { box.showModal(); box.focus({ preventScroll: true }); }     // Tab goes to Close, then the arrows
    document.body.style.overflow = 'hidden';
    first = aim = i;
    cur = -1;
    current(i);
    track.scrollTo({ left: at(i), behavior: 'instant' });
    const p = frames[i].photo;
    p.classList.remove('is-new');
    void p.offsetWidth;          // restart the animation
    p.classList.add('is-new');
  }
  function hide() {
    if (!box.open || box.classList.contains('is-closing')) return;
    box.classList.add('is-closing');
    document.body.style.overflow = '';
    document.title = pageTitle;
    const f = frames[cur], moved = cur !== first;
    closing = setTimeout(() => {
      box.classList.remove('is-closing');
      box.close();
      frames.forEach(unload);
      // land on the photo that was looked at last
      if (moved) f.a.scrollIntoView({ block: 'center', behavior: 'instant' });
      f.a.focus({ preventScroll: true });
    }, reduce ? 0 : 180);
  }
  function close() {
    if (behind) { history.back(); return; }       // popstate does the rest
    history.replaceState(null, '', '/photos');    // came in through a shared link
    hide();
  }

  links.forEach((a, i) => a.addEventListener('click', e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;   // a new tab stays a new tab
    e.preventDefault();
    history.pushState({ photo: frames[i].path }, '', frames[i].path);
    behind = true;
    open(i);
  }));

  const find = path => frames.findIndex(f => f.path === path);
  window.addEventListener('popstate', () => {
    const i = history.state && history.state.photo ? find(history.state.photo) : -1;
    if (i >= 0) { behind = true; open(i); } else { behind = false; hide(); }
  });

  closeBtn.addEventListener('click', close);
  prevBtn.addEventListener('click', () => go(aim - 1));
  nextBtn.addEventListener('click', () => go(aim + 1));
  box.addEventListener('cancel', e => { e.preventDefault(); close(); });      // Escape
  box.addEventListener('click', e => { if (!e.target.closest('.vw-photo, .vw-bar, button')) close(); });
  box.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight') { e.preventDefault(); go(aim + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(aim - 1); }
  });

  // pulling a photo down closes it (not while it's zoomed in)
  let from = null;
  track.addEventListener('touchstart', e => { from = e.touches.length === 1 ? e.touches[0] : null; }, { passive: true });
  track.addEventListener('touchend', e => {
    if (!from) return;
    const to = e.changedTouches[0], down = to.clientY - from.clientY, across = Math.abs(to.clientX - from.clientX);
    from = null;
    const zoomed = window.visualViewport && window.visualViewport.scale > 1.05;
    if (down > 110 && across < 60 && !zoomed) close();
  }, { passive: true });

  // ---- share: the phone's own share sheet, or the link on the clipboard ----
  shareBtn.addEventListener('click', async () => {
    const f = frames[cur], url = location.origin + f.path;
    if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ title: f.title + ' · XOTIC', url }); } catch (e) { /* closed again */ }
      return;
    }
    try { await navigator.clipboard.writeText(url); shareBtn.textContent = 'Link copied'; }
    catch (e) { shareBtn.textContent = 'Copy the address above'; }
    setTimeout(() => { shareBtn.textContent = 'Share'; }, 2200);
  });

  // a shared link: open that photo straight away
  const linked = find(location.pathname.replace(/\/$/, ''));
  if (linked >= 0) open(linked);
})();
