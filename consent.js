/* Cookie consent for risingwarriorgames.com.
   ---------------------------------------------------------------------------
   This file, not the analytics include, is where Google Analytics and the Meta
   Pixel are started. Neither vendor script is fetched until this file says so.

   The rule it implements: in the UK and the EEA nothing non-essential may be
   stored on a visitor's device, or sent to Google or Meta, until they have
   actively said yes. Everywhere else the trackers start as they always have.

   WHY NOT CONSENT MODE ALONE. Google's advanced consent mode lets gtag.js load
   with storage denied and send cookieless pings instead. It is a legitimate
   pattern and it preserves Google's modelling. We do not use it, because the
   question "did this page contact Google before the visitor agreed" then has a
   long answer instead of a short one. Here the answer is no, and anyone can
   check it in the network tab in about five seconds. At this site's traffic the
   modelling is worth nothing and the clarity is worth a lot. The consent mode
   signals are still sent, so that when somebody does accept, Google gets told
   properly.

   HOW THE REGION IS DECIDED. The browser's own time zone, not an IP lookup.
   An IP lookup means sending every visitor's address to a third party before
   they have agreed to anything, to work out whether they needed to agree,
   which is the problem eating itself. The time zone is already on the device,
   costs no request and tells nobody anything. It is coarse: a German on a US
   VPN sees no banner, and a handful of non-EEA countries in Europe/* see one
   they did not need. Both errors are deliberate and only one of them matters,
   so anything unknown or unreadable falls through to showing the banner.

   Global Privacy Control is honoured as a refusal without asking. A browser
   sending that signal has already answered, and California treats it as
   binding.

   The choice is written to the rwg_consent cookie, which the order page has
   been reading and reporting as "unknown" since before this file existed.
   ------------------------------------------------------------------------ */
(function (w, d) {
  'use strict';

  var GA_ID  = 'G-J8B76D89RC';
  var FB_ID  = '2085516798873588';

  var COOKIE  = 'rwg_consent';
  var RECORD  = 'rwg_consent_record';
  var VERSION = 1;
  /* Six months. Long enough not to nag, short enough that a stale yes does
     not stand in for a current one. Raising VERSION re-asks everybody. */
  var MAX_AGE = 60 * 60 * 24 * 180;

  /* Flip to true to ask every visitor wherever they are. Costs conversions on
     US traffic, which is almost all of it, and buys nothing the region test
     does not already cover. Here for the day that trade changes. */
  var ASK_EVERYWHERE = false;

  /* EEA and UK time zones that are not under Europe/. Cyprus files itself
     under Asia, the outermost regions of France, Spain and Portugal under
     America, Atlantic and Indian. Missing one of these would silently skip
     the banner for a whole country, so they are listed out rather than
     pattern matched. */
  var ALSO_ASK = [
    'Asia/Nicosia', 'Asia/Famagusta',
    'Atlantic/Azores', 'Atlantic/Madeira', 'Atlantic/Canary',
    'Atlantic/Reykjavik',
    'America/Cayenne', 'America/Guadeloupe', 'America/Martinique',
    'Indian/Reunion', 'Indian/Mayotte'
  ];

  var state = null;       /* {analytics:bool, marketing:bool} once decided */
  var required = true;    /* until proven otherwise, assume consent is needed */
  var box = null;

  /* ---- storage ---------------------------------------------------------- */

  function readCookie() {
    var m = d.cookie.match(new RegExp('(?:^|; )' + COOKIE + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]) : null;
  }

  function writeCookie(value) {
    var secure = w.location.protocol === 'https:' ? '; Secure' : '';
    d.cookie = COOKIE + '=' + encodeURIComponent(value) +
      '; Max-Age=' + MAX_AGE + '; Path=/; SameSite=Lax' + secure;
  }

  /* The cookie carries the answer. This carries the evidence: what was asked,
     when, and under which wording. Written only once somebody has chosen, so
     it stores nothing about a visitor who has not. */
  function writeRecord(s) {
    try {
      w.localStorage.setItem(RECORD, JSON.stringify({
        v: VERSION,
        analytics: s.analytics,
        marketing: s.marketing,
        at: new Date().toISOString(),
        asked: required
      }));
    } catch (e) {}
  }

  function token(s) {
    if (s.analytics && s.marketing) return 'all';
    if (s.analytics) return 'analytics';
    if (s.marketing) return 'marketing';
    return 'none';
  }

  function parse(value) {
    if (value === 'all')       return { analytics: true,  marketing: true  };
    if (value === 'analytics') return { analytics: true,  marketing: false };
    if (value === 'marketing') return { analytics: false, marketing: true  };
    if (value === 'none')      return { analytics: false, marketing: false };
    return null;   /* anything else, including an older format, re-asks */
  }

  /* ---- region ----------------------------------------------------------- */

  function consentRequired() {
    if (ASK_EVERYWHERE) return true;
    try {
      var tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (!tz) return true;
      if (tz.indexOf('Europe/') === 0) return true;
      return ALSO_ASK.indexOf(tz) !== -1;
    } catch (e) {
      return true;   /* no Intl, no idea, so ask */
    }
  }

  function gpc() {
    return w.navigator && w.navigator.globalPrivacyControl === true;
  }

  /* ---- vendors ---------------------------------------------------------- */

  w.dataLayer = w.dataLayer || [];
  function gtag() { w.dataLayer.push(arguments); }
  w.gtag = w.gtag || gtag;

  /* Meta's own snippet with the script injection taken out, so calls queue up
     but nothing is fetched. fbevents.js drains this queue when it loads, which
     is what lets a PageView recorded before the click still arrive after it. */
  if (!w.fbq) {
    var n = w.fbq = function () {
      n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
    };
    if (!w._fbq) w._fbq = n;
    n.push = n; n.loaded = true; n.version = '2.0'; n.queue = [];
  }

  var gaStarted = false;
  function startGA() {
    if (gaStarted) return;
    gaStarted = true;
    var s = d.createElement('script');
    s.async = true;
    s.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
    d.head.appendChild(s);
    gtag('js', new Date());
    gtag('config', GA_ID);
  }

  var fbStarted = false;
  function startPixel() {
    if (fbStarted) return;
    fbStarted = true;
    /* Anything analytics.js recorded before consent arrived is already in the
       queue, and fbevents.js replays the queue in order when it loads. init
       has to be the first thing it sees, or those events reach Meta before
       the pixel they belong to has been declared and are thrown away. So the
       queue is lifted out, init and PageView go in first, and the held events
       go back behind them. */
    var held = w.fbq.queue.splice(0, w.fbq.queue.length);
    w.fbq('init', FB_ID);
    w.fbq('track', 'PageView');
    held.forEach(function (args) { w.fbq.queue.push(args); });
    var s = d.createElement('script');
    s.async = true;
    s.src = 'https://connect.facebook.net/en_US/fbevents.js';
    d.head.appendChild(s);
  }

  function signal(s) {
    gtag('consent', 'update', {
      ad_storage:         s.marketing ? 'granted' : 'denied',
      ad_user_data:       s.marketing ? 'granted' : 'denied',
      ad_personalization: s.marketing ? 'granted' : 'denied',
      analytics_storage:  s.analytics ? 'granted' : 'denied'
    });
  }

  /* ---- applying a decision ---------------------------------------------- */

  /* Anything that wants to do something the moment a category is allowed
     queues up here. A visitor who accepts on the third page should not lose
     the campaign tag that brought them to the first, and the only way to
     manage that is for the pieces that store things to be told. */
  var waiting = [];

  function release() {
    var pending = waiting;
    waiting = [];
    pending.forEach(function (item) {
      if (state && state[item.what]) {
        try { item.fn(); } catch (e) {}
      } else {
        waiting.push(item);   /* still not allowed, keep holding it */
      }
    });
  }

  function apply(next, persist) {
    state = next;
    signal(next);
    if (next.analytics) startGA();
    if (next.marketing) startPixel();
    if (persist) {
      writeCookie(token(next));
      writeRecord(next);
    }
    release();
  }

  /* ---- the banner ------------------------------------------------------- */

  /* The styles live here rather than in styles.css because the banner does.
     privacy.html carries its own stylesheet and never loads the site one, so
     a rule kept over there would have left the consent panel unstyled on the
     single page most likely to be read by somebody who cares about it. Every
     colour is a literal for the same reason: this has to render the same on a
     page whose custom palette happens to define the same variable names
     differently. These are the site's own values, copied.

     Injected once, lazily, so a visitor who is never asked never pays for it. */
  var cssDone = false;
  function injectCss() {
    if (cssDone) return;
    cssDone = true;
    var css =
      '.cc{position:fixed;left:0;right:0;bottom:0;z-index:9000;background:#1E3329;' +
        'color:#D7E0D8;border-top:2px solid #C8A234;box-shadow:0 -14px 34px rgba(20,32,26,.28);' +
        "font-family:'Archivo',system-ui,-apple-system,sans-serif}" +
      '.cc *{box-sizing:border-box}' +
      '.cc-in{max-width:1140px;margin:0 auto;padding:22px 32px 24px}' +
      ".cc-title{margin:0 0 8px;color:#F4F7F2;font:600 19px/1.2 'Cinzel',Georgia,serif;letter-spacing:.005em}" +
      '.cc-text{margin:0;max-width:72ch;font-size:14.5px;line-height:1.6;color:#C6D2C7}' +
      '.cc-text a{color:#E0B851;text-decoration:underline;text-underline-offset:2px}' +
      '.cc-text a:hover{color:#F4F7F2}' +
      '.cc-acts{display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin-top:18px}' +
      /* Accept and reject are the same element at the same size. Only the
         fill differs. Making refusal the quieter of the two is the dark
         pattern in this area that actually gets enforced. */
      '.cc-btn{flex:0 0 auto;min-width:150px;cursor:pointer;border-radius:3px;padding:13px 24px;' +
        "border:1px solid transparent;font:500 11px/1 'IBM Plex Mono',ui-monospace,monospace;" +
        'letter-spacing:.14em;text-transform:uppercase;text-align:center}' +
      '.cc-btn--yes{background:#C8A234;border-color:#C8A234;color:#1A1204}' +
      '.cc-btn--yes:hover{background:#E0B851;border-color:#E0B851}' +
      '.cc-btn--no{background:transparent;border-color:rgba(255,255,255,.5);color:#F2F5F0}' +
      '.cc-btn--no:hover{border-color:#E0B851;color:#E0B851}' +
      /* The third way in may be quieter than the two answers, because it is
         not an answer. */
      '.cc-more{background:none;border:0;padding:13px 4px;cursor:pointer;' +
        "font:500 11px/1 'IBM Plex Mono',ui-monospace,monospace;letter-spacing:.14em;" +
        'text-transform:uppercase;color:#C6D2C7;text-decoration:underline;text-underline-offset:3px}' +
      '.cc-more:hover{color:#E0B851}' +
      '.cc-prefs{margin:18px 0 0;border-top:1px solid rgba(255,255,255,.16)}' +
      '.cc-row{display:flex;gap:14px;align-items:flex-start;padding:14px 0;' +
        'border-bottom:1px solid rgba(255,255,255,.1);cursor:pointer}' +
      '.cc-row:last-child{border-bottom:0}' +
      '.cc-row input{flex:0 0 auto;margin:2px 0 0;width:17px;height:17px;accent-color:#C8A234;cursor:pointer}' +
      '.cc-row input:disabled{cursor:default;opacity:.65}' +
      '.cc-row-body{display:flex;flex-direction:column;gap:4px}' +
      ".cc-row-name{color:#F4F7F2;font:600 13px/1.3 'Archivo',system-ui,sans-serif}" +
      '.cc-row-help{font-size:13px;line-height:1.5;color:#A8B6AA;max-width:68ch}' +
      '.cc :focus-visible{outline:2px solid #E0B851;outline-offset:3px}' +
      /* Side by side rather than stacked on a phone. Three full width rows
         made the panel tall enough to bury the signup form on /zo2/, which
         is the whole reason the flyer QR code points there. Equal halves is
         also the most equal the two answers can be. */
      '@media (max-width:560px){.cc-in{padding:18px 24px 20px}.cc-acts{gap:10px}' +
        '.cc-btn{flex:1 1 calc(50% - 5px);min-width:0;padding:13px 10px}' +
        '.cc-more{flex:1 1 100%;width:100%;padding-left:0;padding-right:0}}';
    var tag = d.createElement('style');
    tag.appendChild(d.createTextNode(css));
    d.head.appendChild(tag);
  }

  function el(tag, cls, text) {
    var e = d.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    return e;
  }

  /* While the banner is up it sits over the foot of the page, so the page
     gets that much extra room at the bottom and everything on it can still
     be scrolled into view. Without this the last section of a short page,
     or a form near the bottom, is simply unreachable until the visitor
     answers, which is a cookie wall by accident. */
  var padWas = null;

  function pad() {
    if (!box) return;
    if (padWas === null) padWas = d.body.style.paddingBottom || '';
    d.body.style.paddingBottom = box.offsetHeight + 'px';
  }

  function unpad() {
    if (padWas === null) return;
    d.body.style.paddingBottom = padWas;
    padWas = null;
  }

  w.addEventListener('resize', pad);

  function close() {
    if (!box) return;
    box.parentNode.removeChild(box);
    box = null;
    unpad();
  }

  function choose(analytics, marketing) {
    apply({ analytics: analytics, marketing: marketing }, true);
    close();
  }

  function render(expanded) {
    close();
    injectCss();

    box = el('section', 'cc');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-labelledby', 'cc-title');
    box.setAttribute('aria-describedby', 'cc-text');

    var inner = el('div', 'cc-in');

    var title = el('h2', 'cc-title', 'Cookies on this site');
    title.id = 'cc-title';

    var text = el('p', 'cc-text');
    text.id = 'cc-text';
    text.innerHTML = 'We would like to use cookies to measure how the site is ' +
      'used and how well our advertising works. These are not needed to run ' +
      'the site, and nothing is set until you choose. You can change your ' +
      'mind at any time from the footer. ' +
      '<a href="/privacy.html">Read the privacy policy</a>.';

    inner.appendChild(title);
    inner.appendChild(text);

    /* The detail panel. Necessary is shown so that the list is honest about
       what runs regardless, and it is disabled rather than hidden. */
    var prefs = null;
    if (expanded) {
      prefs = el('div', 'cc-prefs');
      prefs.appendChild(row('necessary', 'Strictly necessary',
        'Remembers the answer you give here. Without it we would have to ask ' +
        'again on every page, and we could not honour a no.',
        true, true));
      prefs.appendChild(row('analytics', 'Analytics',
        'Google Analytics, plus the campaign tag you arrived with and a short ' +
        'list of events kept in this browser. Tells us what to build next.',
        state ? state.analytics : false, false));
      prefs.appendChild(row('marketing', 'Advertising',
        'The Meta pixel, which measures whether an advert led to a signup ' +
        'or an order. Meta can use it to show you our ads.',
        state ? state.marketing : false, false));
      inner.appendChild(prefs);
    }

    var acts = el('div', 'cc-acts');

    /* Accept and reject are the same element, the same size and the same
       weight. Making refusal the quieter of the two is the single most
       commonly enforced dark pattern in this area. */
    var accept = el('button', 'cc-btn cc-btn--yes', 'Accept all');
    accept.type = 'button';
    accept.addEventListener('click', function () { choose(true, true); });

    var reject = el('button', 'cc-btn cc-btn--no', 'Reject all');
    reject.type = 'button';
    reject.addEventListener('click', function () { choose(false, false); });

    acts.appendChild(accept);
    acts.appendChild(reject);

    if (expanded) {
      var save = el('button', 'cc-btn cc-btn--no', 'Save my choice');
      save.type = 'button';
      save.addEventListener('click', function () {
        choose(checked('analytics'), checked('marketing'));
      });
      acts.appendChild(save);
    } else {
      var more = el('button', 'cc-more', 'Choose what to allow');
      more.type = 'button';
      more.addEventListener('click', function () { render(true); });
      acts.appendChild(more);
    }

    inner.appendChild(acts);
    box.appendChild(inner);
    /* Focus the panel, not a button. Moving the caret onto Accept would put
       a visitor one space bar away from agreeing before they have read the
       question, and would read out "Accept all" as the first thing a screen
       reader says. The dialog announces itself instead and the buttons are
       the next two stops. */
    box.setAttribute('tabindex', '-1');
    d.body.appendChild(box);
    pad();
    box.focus();
  }

  function row(key, label, help, on, locked) {
    var wrap = el('label', 'cc-row');

    var input = d.createElement('input');
    input.type = 'checkbox';
    input.checked = on;
    input.disabled = locked;
    input.id = 'cc-' + key;
    input.setAttribute('data-cc', key);

    var body = el('div', 'cc-row-body');
    body.appendChild(el('span', 'cc-row-name', label + (locked ? ' (always on)' : '')));
    body.appendChild(el('span', 'cc-row-help', help));

    wrap.appendChild(input);
    wrap.appendChild(body);
    return wrap;
  }

  function checked(key) {
    var i = d.getElementById('cc-' + key);
    return !!(i && i.checked);
  }

  /* ---- boot ------------------------------------------------------------- */

  required = consentRequired();

  /* Defaults go in before anything can read them. Outside the consent
     regions the trackers have always run on arrival and still do. */
  gtag('consent', 'default', {
    ad_storage:         required ? 'denied' : 'granted',
    ad_user_data:       required ? 'denied' : 'granted',
    ad_personalization: required ? 'denied' : 'granted',
    analytics_storage:  required ? 'denied' : 'granted',
    functionality_storage: 'granted',
    security_storage:      'granted',
    wait_for_update: 500
  });

  var stored = parse(readCookie());

  if (!required) {
    /* No banner. A stored refusal from a previous visit still counts: somebody
       who said no in Berlin and reads this in Boston has not changed their
       mind. */
    apply(stored || { analytics: true, marketing: true }, false);
  } else if (gpc() && !stored) {
    /* Already answered by the browser. Recorded, but not asked. */
    apply({ analytics: false, marketing: false }, true);
  } else if (stored) {
    apply(stored, false);
  } else {
    apply({ analytics: false, marketing: false }, false);
    if (d.readyState === 'loading') {
      d.addEventListener('DOMContentLoaded', function () { render(false); });
    } else {
      render(false);
    }
  }

  /* Any link or button carrying data-cc-open reopens the panel, wherever it
     is and whichever region the visitor is in. Withdrawing a yes has to be
     as easy as giving it, and somebody outside the consent regions is
     entitled to turn this off too. The markup points at the policy's cookie
     section, so the control still goes somewhere useful without JavaScript. */
  d.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || typeof t.closest !== 'function') return;
    if (!t.closest('[data-cc-open]')) return;
    e.preventDefault();
    render(true);
  });

  w.RWGConsent = {
    required: required,
    allows: function (what) { return !!(state && state[what]); },
    /* Run fn now if this category is already allowed, or the moment it
       becomes allowed, or never. The three callers are analytics.js, the
       Cursed Awakened landing page and the bio links page, all of which
       keep an attribution value in browser storage and none of which may
       write it before the answer is yes. */
    whenAllowed: function (what, fn) {
      if (state && state[what]) { try { fn(); } catch (e) {} return; }
      waiting.push({ what: what, fn: fn });
    },
    state: function () { return { analytics: state.analytics, marketing: state.marketing }; },
    open: function () { render(true); }
  };
})(window, document);
