document.documentElement.classList.add('ready'); // tells js/theme.js that this file arrived
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Mobile nav toggle
const navToggle = document.querySelector('.nav-toggle');
const navLinks = document.querySelector('.nav-links');

if (navToggle && navLinks) {
  const setOpen = (open) => {
    navLinks.classList.toggle('open', open);
    navToggle.setAttribute('aria-expanded', open);
    navToggle.textContent = open ? 'Close' : 'Menu';
  };
  navToggle.addEventListener('click', () => setOpen(!navLinks.classList.contains('open')));
  navLinks.querySelectorAll('a').forEach(link => link.addEventListener('click', () => setOpen(false)));
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !navLinks.classList.contains('open')) return;
    setOpen(false);
    navToggle.focus();
  });
  // a tap on the page beside the open menu closes it
  document.addEventListener('click', e => {
    if (navLinks.classList.contains('open') && !e.target.closest('.nav-links, .nav-toggle')) { e.preventDefault(); setOpen(false); }
  }, true);
}

// Scroll reveal. The large margin on top counts everything above the screen as seen, so parts that
// were jumped over (a fast flick, the End key, the back button, a #link) are there when you scroll up.
const revealEls = document.querySelectorAll('.reveal, .mark-wait, .roll-head');
if ('IntersectionObserver' in window && !reduceMotion) {
  const observer = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12, rootMargin: '100000px 0px -40px 0px' });
  revealEls.forEach(el => observer.observe(el));
} else {
  revealEls.forEach(el => el.classList.add('is-visible'));
}

// Mark the current page in the menu (Hayu lives under Games, a single photo under Photos)
let currentPath = window.location.pathname.replace(/\.html$/, '').replace(/\/(index)?$/, '') || '/';
if (currentPath === '/hayu') currentPath = '/games';
if (currentPath.startsWith('/photos/')) currentPath = '/photos';
document.querySelectorAll('.nav-links a').forEach(link => {
  if (link.getAttribute('href') !== currentPath) return;
  link.classList.add('active');
  link.setAttribute('aria-current', 'page');
});

// Scroll progress bar
const progress = document.querySelector('.scroll-progress');
if (progress) {
  const update = () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    progress.style.transform = 'scaleX(' + (max > 0 ? window.scrollY / max : 0) + ')';
  };
  window.addEventListener('scroll', update, { passive: true });
  update();
}

// Contact form: sends through Web3Forms once a key is set in contact.html.
// Until then it opens the visitor's email app with the message filled in.
const contactForm = document.querySelector('#contact-form');
if (contactForm) {
  const EMAIL = 'mehmet.xeyd@xotic.dev';
  const status = contactForm.querySelector('#form-status');
  const button = contactForm.querySelector('button[type="submit"]');
  const key = contactForm.querySelector('input[name="access_key"]').value;
  const viaEmail = !key || key === 'YOUR_WEB3FORMS_ACCESS_KEY_HERE';
  const label = viaEmail ? 'Write the email' : 'Send message';
  const show = (msg, type) => {
    status.textContent = msg;
    status.className = 'form-status is-' + type;
  };

  // The envelope: today's date is its number, and it is closed and stamped once a message was sent
  const envelope = contactForm.closest('.envelope');
  const today = new Date();
  envelope.querySelectorAll('[data-env-no]').forEach(el => { el.textContent = [today.getFullYear() % 100, today.getMonth() + 1, today.getDate()].map(n => String(n).padStart(2, '0')).join(''); });
  envelope.querySelector('[data-env-date]').textContent = today.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  contactForm.addEventListener('input', () => envelope.classList.remove('is-sent'));
  // /contact?about=photos ticks that box
  const about = [...contactForm.querySelectorAll('[data-about]')].find(el => el.dataset.about === new URLSearchParams(location.search).get('about'));
  if (about) about.checked = true;

  if (viaEmail) {
    // Nothing goes through Web3Forms, so its consent box doesn't apply
    const consent = contactForm.querySelector('.consent');
    consent.hidden = true;
    consent.querySelector('input').required = false;
    const hint = contactForm.querySelector('.form-hint');
    if (hint) hint.hidden = false;
    button.textContent = label;
  }

  contactForm.addEventListener('submit', async (e) => {
    e.preventDefault();

    if (!contactForm.checkValidity()) {
      contactForm.reportValidity();
      return;
    }

    const data = Object.fromEntries(new FormData(contactForm));

    if (viaEmail) {
      const subject = (data.project_type || 'Hello') + ', from ' + data.name.trim();
      const body = data.message.trim() + '\n\n' + data.name.trim() + '\n' + data.email.trim();
      window.location.href = 'mailto:' + EMAIL + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
      show('Your email app should open with the message ready to send. If it doesn’t, write to ' + EMAIL + '.', 'success');
      return;
    }

    data.replyto = data.email;
    button.disabled = true;
    button.textContent = 'Sending…';

    try {
      const res = await fetch(contactForm.action, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(data)
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || 'Send failed');
      contactForm.reset();
      envelope.classList.add('is-sent');
      show('Thanks, your message was sent. I’ll reply soon.', 'success');
    } catch (err) {
      show('Something went wrong. Please email ' + EMAIL + ' instead.', 'error');
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  });
}

// "Save as PDF" on the CV page
const printBtn = document.querySelector('#print-cv');
if (printBtn) printBtn.addEventListener('click', () => window.print());
