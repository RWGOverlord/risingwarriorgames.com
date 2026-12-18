/* Shared analytics layer for GA4 and the Meta Pixel.
 *
 * The base code (gtag config, fbq init, PageView) is NOT here. It lives in
 * consent.js, which every page pulls into its <head> ahead of this file and
 * which does not fetch either vendor script until it is allowed to. This file
 * is the layer above: one way to send an event, one place UTMs are kept, and
 * one place event IDs are minted.
 *
 * Nothing here writes to the device unless consent.js says analytics storage
 * is allowed. Outside the UK and the EEA that is always. Inside, it is only
 * after the visitor has said yes, and until then the same values are held in
 * memory for the life of the page instead. Events still send: with storage
 * refused the vendor scripts are never loaded, so the calls queue up against
 * a stub and go nowhere, which is the intended end of it.
 *
 * Loaded synchronously, on purpose. Page scripts sit at the end of <body> and
 * run while the document is still parsing, which is before a deferred script
 * would. Making this one defer would mean RWG was undefined at the moment
 * those pages call it.
 *
 * Nothing in here fires on its own except the UTM capture. Pages ask for
 * their own events.
 */
(function (w, d) {
  'use strict';

  var UTM_KEY   = 'rwg_utm';
  var EVENT_KEY = 'rwg_events';
  var EVENT_CAP = 50;
  var UTM_FIELDS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];

  /* ---- event ids -------------------------------------------------------
     Every event carries one, passed to fbq as eventID and to GA4 as
     event_id. A Conversions API call made later for the same action can send
     the same id and Meta will collapse the pair into one event instead of
     counting it twice. Nothing sends server-side yet. This is the hook for
     when something does. */
  function uuid() {
    try {
      if (w.crypto && typeof w.crypto.randomUUID === 'function') {
        return w.crypto.randomUUID();
      }
      if (w.crypto && typeof w.crypto.getRandomValues === 'function') {
        var b = new Uint8Array(16);
        w.crypto.getRandomValues(b);
        b[6] = (b[6] & 0x0f) | 0x40;   /* version 4 */
        b[8] = (b[8] & 0x3f) | 0x80;   /* variant 10 */
        var h = [];
        for (var i = 0; i < 16; i++) h.push((b[i] + 0x100).toString(16).slice(1));
        var s = h.join('');
        return s.slice(0, 8) + '-' + s.slice(8, 12) + '-' + s.slice(12, 16) +
               '-' + s.slice(16, 20) + '-' + s.slice(20);
      }
    } catch (e) {}
    /* Not a real UUID, and it does not need to be. It needs to be unique
       enough that two events never collide in a dedup window. */
    return 'rwg-' + Date.now().toString(16) + '-' +
           Math.random().toString(16).slice(2, 10);
  }

  /* ---- what we are allowed to keep -------------------------------------
     consent.js is loaded first and answers this. If it is somehow missing,
     the answer is no: a missing consent layer must fail closed, or the one
     page that forgets the include quietly becomes the page that tracks
     people who said no. */
  function mayStore() {
    return !!(w.RWGConsent && w.RWGConsent.allows('analytics'));
  }

  /* Stand-ins used while storage is not allowed. Page lifetime only: they go
     when the tab navigates, which is exactly the point. */
  var memUtms  = {};
  var memOnce  = {};

  /* ---- the event log ---------------------------------------------------
     A capped ring of what the browser has sent. A future Conversions API
     function reads this to reuse an id for dedup. It is deliberately small
     and carries no email, no name and no order contents. */
  function remember(rec) {
    if (!mayStore()) return;
    try {
      var list = JSON.parse(w.localStorage.getItem(EVENT_KEY) || '[]');
      if (!(list instanceof Array)) list = [];
      list.push(rec);
      if (list.length > EVENT_CAP) list = list.slice(list.length - EVENT_CAP);
      w.localStorage.setItem(EVENT_KEY, JSON.stringify(list));
    } catch (e) {}
  }

  /* ---- UTMs ------------------------------------------------------------
     Captured on every page so a tag that arrived on one page is still known
     on the next. Session scoped, so it dies with the tab rather than
     following somebody around for weeks and misattributing a later visit. */
  function readStored() {
    if (!mayStore()) return memUtms;
    try {
      var v = JSON.parse(w.sessionStorage.getItem(UTM_KEY) || '{}');
      return (v && typeof v === 'object') ? v : {};
    } catch (e) { return {}; }
  }

  function captureUtms() {
    var q, found = {}, any = false;
    try { q = new w.URLSearchParams(w.location.search); } catch (e) { return readStored(); }

    UTM_FIELDS.forEach(function (k) {
      var v = q.get(k);
      if (v) { found[k] = String(v).slice(0, 128); any = true; }
    });

    /* The printed QR codes predate UTMs and carry ?s=flyer | con | card.
       Treated as a source when no real UTM came with the visit. */
    if (!any) {
      var s = (q.get('s') || '').slice(0, 32);
      if (s) {
        found.utm_source = s;
        found.utm_medium = 'print';
        found.utm_campaign = 'zo2';
        any = true;
      }
    }

    if (!any) return readStored();          /* keep what the tab already had */
    memUtms = found;
    if (mayStore()) {
      try { w.sessionStorage.setItem(UTM_KEY, JSON.stringify(found)); } catch (e) {}
    }
    return found;
  }

  /* ---- sending ---------------------------------------------------------
     opts: { meta, metaCustom, params, ga, gaParams, beacon } */
  function track(opts) {
    opts = opts || {};
    var id = uuid();
    var params = opts.params || {};

    if (opts.meta && typeof w.fbq === 'function') {
      try {
        w.fbq(opts.metaCustom ? 'trackCustom' : 'track', opts.meta, params, { eventID: id });
      } catch (e) {}
    }

    if (opts.ga && typeof w.gtag === 'function') {
      var g = {};
      var src = opts.gaParams || {};
      for (var k in src) {
        if (Object.prototype.hasOwnProperty.call(src, k)) g[k] = src[k];
      }
      g.event_id = id;
      /* Used on links that navigate away, so the request is not cancelled. */
      if (opts.beacon) g.transport_type = 'beacon';
      try { w.gtag('event', opts.ga, g); } catch (e) {}
    }

    remember({
      id: id,
      meta: opts.meta || null,
      ga: opts.ga || null,
      params: params,
      path: w.location.pathname,
      ts: Date.now()
    });

    return id;
  }

  /* ---- fire once per browser -------------------------------------------
     The signup API answers ?signup=ok for a new subscriber, a repeat submit,
     a suppressed address, a rate limited request and a submission that failed
     the bot checks, all identically, so that the endpoint cannot be used to
     test whether an address is on the list. The page therefore cannot tell a
     real conversion from a replay.

     This does not fix that. It stops the cheapest and most common inflation:
     the same person submitting twice, or reloading the thank-you page. The
     real fix is a server-side Conversions API call from the newsletter app,
     which is the only place the true outcome is known.

     If localStorage is unavailable the guard throws and the event fires. That
     is the right way round: better a duplicate than a lost conversion. */
  function trackOnce(guard, opts) {
    var key = 'rwg_once_' + guard;
    if (!mayStore()) {
      /* No device storage allowed, so the guard only reaches as far as this
         page. A reload would fire again. That is the correct trade: the
         alternative is writing a marker somebody has refused. */
      if (memOnce[key]) return null;
      memOnce[key] = true;
      return track(opts);
    }
    try {
      if (w.localStorage.getItem(key)) return null;
    } catch (e) {}
    try { w.localStorage.setItem(key, String(Date.now())); } catch (e) {}
    return track(opts);
  }

  /* ---- outbound links --------------------------------------------------
     Appends the visit's UTMs to a URL, plus ref= for Kickstarter, whose own
     referrer report reads that parameter and not ours. Existing parameters on
     the URL are kept and never overwritten. */
  function decorate(url, opts) {
    opts = opts || {};
    var tags = readStored();
    var parts = [];

    UTM_FIELDS.forEach(function (k) {
      if (k === 'utm_content' && opts.content) return;   /* caller names the step */
      if (tags[k]) parts.push(k + '=' + encodeURIComponent(tags[k]));
    });

    if (!tags.utm_source)   parts.push('utm_source=rwg_site');
    if (!tags.utm_medium)   parts.push('utm_medium=referral');
    if (!tags.utm_campaign) parts.push('utm_campaign=' + encodeURIComponent(opts.campaign || 'rwg'));
    if (opts.content)       parts.push('utm_content=' + encodeURIComponent(opts.content));

    /* Kickstarter shows this in its own referrer breakdown. */
    if (opts.ref) parts.push('ref=' + encodeURIComponent(tags.utm_source || 'rwg_site'));

    if (!parts.length) return url;

    /* Split the fragment off first. Appending to a URL that already has one
       would bury the parameters inside it, where they are not parameters at
       all. Stripe's checkout URLs carry a fragment, which is how this was
       found. */
    var hash = '';
    var h = url.indexOf('#');
    if (h !== -1) { hash = url.slice(h); url = url.slice(0, h); }

    return url + (url.indexOf('?') === -1 ? '?' : '&') + parts.join('&') + hash;
  }

  /* Outbound Kickstarter links, decorated once the document is parsed.
     The two Cursed Awakened follow buttons are excluded: those pages tag
     their own with a utm_content naming the step, and a second pass here
     would append a duplicate set. */
  function decorateKickstarterLinks() {
    var sel = 'a[href*="kickstarter.com"]:not(.js-ks-follow):not(#ks-follow)';
    var links;
    try { links = d.querySelectorAll(sel); } catch (e) { return; }
    Array.prototype.forEach.call(links, function (a) {
      if (a.getAttribute('data-rwg-tagged')) return;
      a.setAttribute('data-rwg-tagged', '1');
      a.href = decorate(a.href, { campaign: 'rwg_site', content: 'site_link', ref: true });
    });
  }

  /* ---- internal promo clicks -------------------------------------------
     Any link carrying data-promo reports a GA4 select_promo naming the block
     it sits in. This is what tells us whether the Cursed Awakened band on
     the home page and the one on the game page are earning their place,
     which referrer reporting alone cannot: both send people to the same
     /zo2/ and GA4 groups internal referrers by page, not by block.

     GA4 only, on purpose. These are navigations inside the site, not
     conversions. Sending them to Meta would teach the pixel that clicking a
     band is worth what joining the list is worth, and the landing page
     fires its own ViewContent the moment it loads anyway.

     Delegated from the document, so markup added later is covered without
     rewiring, and with beacon transport so the hit survives the navigation
     the click is about to start. */
  function wirePromoClicks() {
    d.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || typeof t.closest !== 'function') return;
      var a = t.closest('[data-promo]');
      if (!a) return;
      track({
        ga: 'select_promo',
        gaParams: {
          promotion_name: String(a.getAttribute('data-promo')).slice(0, 64),
          creative_slot: d.location.pathname
        },
        beacon: true
      });
    });
  }

  captureUtms();
  wirePromoClicks();

  if (d.readyState === 'loading') {
    d.addEventListener('DOMContentLoaded', decorateKickstarterLinks);
  } else {
    decorateKickstarterLinks();
  }

  /* Whatever was held in memory while storage was refused gets written the
     moment it is allowed, which may be several pages into the visit. Runs
     straight away outside the consent regions. */
  if (w.RWGConsent && typeof w.RWGConsent.whenAllowed === 'function') {
    w.RWGConsent.whenAllowed('analytics', function () {
      if (Object.keys(memUtms).length) {
        try { w.sessionStorage.setItem(UTM_KEY, JSON.stringify(memUtms)); } catch (e) {}
      }
      Object.keys(memOnce).forEach(function (k) {
        try { w.localStorage.setItem(k, String(Date.now())); } catch (e) {}
      });
    });
  }

  w.RWG = {
    uuid: uuid,
    track: track,
    trackOnce: trackOnce,
    decorate: decorate,
    utms: function () { return readStored(); },
    events: function () {
      try { return JSON.parse(w.localStorage.getItem(EVENT_KEY) || '[]'); }
      catch (e) { return []; }
    }
  };
})(window, document);
