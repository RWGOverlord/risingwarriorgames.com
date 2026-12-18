/* ============================================================
   store.js — the Zombie Overlord order panel.

   Every price, MSRP, stock count, shipping amount and date shown here comes
   from GET /api/catalog on the checkout service. Nothing is hardcoded in
   this file: taking the Core Edition to $35 after the convention is a config
   change on the service, not an edit here and a deploy there. This page
   once shipped a hardcoded promotional deadline and it went stale in
   public, which is the mistake this arrangement exists to prevent.

   The site holds no Stripe key of any kind, publishable included. It posts
   item IDs to POST /api/checkout, which prices the order server-side and
   hands back a Stripe Checkout URL. Nothing in this file is trusted by the
   server, and nothing in this file needs to be.
   ============================================================ */
(function () {
  'use strict';

  var root = document.getElementById('order');
  if (!root) return;

  var API = root.getAttribute('data-api');
  if (!API) return;

  var MAIL = 'overlord@risingwarriorgames.com';
  var PAY_LABEL = 'Continue to payment';

  /* "I already have the game" is a choice about the order, so it belongs in
     step 1 beside the two editions rather than in a second form further down
     the page. The service has no such bundle: this id never leaves the page,
     and checkout() sends bundle: null for it (SPEC §3a).

     It is given the same shape as a real bundle on purpose. Everything after
     step 1 then works on it unchanged: what can be added, the running total,
     the limit, the summary. Only the three places where a mats-only order is
     genuinely different, its shipping, its regions and its empty price, know
     this id at all. */
  var MATS_ID = 'mats';

  /* Descriptions only. Every number lives in the catalog response. */
  var BUNDLE_COPY = {
    core: {
      items: ['194-card core game', '48 unique characters', 'Every stretch goal unlocked in the campaign']
    },
    horde: {
      tag: 'Best value',
      items: ['194-card core game, all stretch goals', 'Misfits Mini Expansion, so all 68 Survivors are unique', 'Cheaper than buying the two separately']
    },
    /* Unlisted since 2026-11-26, so the catalog no longer sends it. Kept so
       it renders again if RWGStore lists it again. */
    overlord: {
      tag: 'Everything',
      items: ['Everything in the Horde Bundle', 'Board Mat for the middle of the table', 'Player mats can be added below']
    }
  };

  /* Mat descriptions and display order. Page copy, like BUNDLE_COPY: the
     catalog sends names, prices and stock in its own order, and the panel
     shows them in this one. Ids not listed here keep the catalog's order,
     after the listed ones. The Board Mat leads: it is the one every table
     uses, holding the Purchase Row and the Wasteland. */
  var MAT_COPY = {
    mat_board: 'Sits in the middle of the table and holds the Purchase Row, the Wasteland, and the Action and Scavenger cards.',
    mini_expansion: '20 new Survivors: 9 Holiday Horde built on US holidays, 8 Misfits suggested by backers, and 3 based on real backers. Comes with a card explaining the swap.'
  };
  /* The expansion leads: it is the cheapest thing here, it posts free, and
     it is what someone who already owns the game is most likely after. */
  var MAT_ORDER = ['mini_expansion', 'mat_board', 'mat_night_1', 'mat_night_2', 'mat_night_3', 'mat_night_4'];

  function orderAddons(list) {
    var rank = function (a) { var i = MAT_ORDER.indexOf(a.id); return i < 0 ? MAT_ORDER.length : i; };
    return (list || []).map(function (a, i) { return { a: a, i: i }; })
      .sort(function (x, y) { return (rank(x.a) - rank(y.a)) || (x.i - y.i); })
      .map(function (x) { return x.a; });
  }

  /* Artwork. Page assets rather than catalog data, so it is mapped here and
     not sent down /api/catalog. Widths must exist in images/opt/, which
     tools/build-images.sh generates from the masters in images/.

     An item with no entry here gets no picture, and an entry whose file
     fails to load has its frame removed rather than left as a broken image.
     Both cases are normal: artwork arrives one file at a time. */
  var ART = {
    core: {
      base: 'Core_Edition', ext: 'png', w: [400, 700],
      alt: 'The Zombie Overlord box'
    },
    horde: {
      base: 'Horde_Edition', ext: 'png', w: [400, 700],
      alt: 'The box with the Misfits Mini Expansion'
    },
    overlord: {
      base: 'Overlord_Bundle', ext: 'png', w: [400, 700],
      alt: 'The box, the Misfits Mini Expansion, the Life Point Trackers and the Board Mat'
    },
    /* The mats card. Without this the card is the only one in the row with
       no picture, so its text starts where the others' artwork does and the
       three stop lining up. The frame letterboxes a wide image, which is
       what this one is. */
    mats: {
      base: 'Playmats', ext: 'png', w: [360, 620],
      alt: 'The playmats'
    },
    /* No zoom: the close-up viewer steps through the mats, and dropping a
       card fan into that sequence would make the arrows jump between two
       different kinds of thing. */
    mini_expansion: {
      base: 'Mini_Expansion_Holiday', ext: 'png', w: [400, 700],
      alt: ''
    },

    /* The mats carry no alt text on purpose. Each thumbnail sits beside its
       own name, so describing it again only makes a screen reader say
       everything twice. */
    mat_night_1: { base: 'Mat_Night_1', ext: 'jpg', w: [240, 480], zoom: [900, 1400], alt: '' },
    mat_night_2: { base: 'Mat_Night_2', ext: 'jpg', w: [240, 480], zoom: [900, 1400], alt: '' },
    mat_night_3: { base: 'Mat_Night_3', ext: 'jpg', w: [240, 480], zoom: [900, 1400], alt: '' },
    mat_night_4: { base: 'Mat_Night_4', ext: 'jpg', w: [240, 480], zoom: [900, 1400], alt: '' },
    mat_board:   { base: 'Mat_Board',   ext: 'jpg', w: [240, 480], zoom: [900, 1400], alt: '' }
  };

  /* Pictures appear for a group only when every item in it has one. A row of
     cards where some have art and some do not reads as broken rather than
     sparse, and both groups fill in on their own as masters land. */
  var showBundleArt = false;
  var showMatArt = false;

  var MAGNIFIER =
    '<svg viewBox="0 0 16 16" width="12" height="12" focusable="false">'
    + '<circle cx="6.6" cy="6.6" r="4.4" fill="none" stroke="currentColor" stroke-width="1.7"/>'
    + '<path d="M10.1 10.1 L14 14" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>'
    + '</svg>';

  /* Close-up viewer state: the add-on ids that have a close-up, in the order
     they appear, and which one is showing. */
  var zoomIds = [];
  var zoomAt = 0;

  var cat = null;
  var sel = { bundle: null, addons: {}, delivery: null, region: null, confirm: false };

  /* Step 1 folds to a one-line summary once an edition is picked, so the
     steps that still need an answer are what is on screen. Reopened by the
     Change button, and that choice sticks until the panel is rebuilt: a step
     that re-folded under someone comparing two editions would fight them. */
  var step1Open = true;
  var els = {};

  /* ---------- formatting ---------- */

  function money(cents) {
    return '$' + (cents / 100).toFixed(2).replace(/\.00$/, '');
  }

  /* A shipping amount. The sale's free tier quotes 0, which reads as
     "Free", never "$0". */
  function shipMoney(cents) {
    return cents === 0 ? 'Free' : money(cents);
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  /* "2026-11-14" as a local date. new Date() on a bare date string parses it
     as UTC midnight, which reads as the day before across the Americas. */
  function ymd(s) {
    var p = String(s).split('-');
    return new Date(+p[0], (+p[1]) - 1, +p[2]);
  }

  function dateLong(s) {
    try {
      return ymd(s).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
    } catch (e) { return s; }
  }

  function dateShort(s) {
    try {
      return ymd(s).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
    } catch (e) { return s; }
  }

  /* The catalog sends a time range as "4:00 – 6:00 pm". House style keeps
     the dash out of running prose, so spell it for sentences. */
  function windowWords(w) {
    var parts = String(w).split(/\s*[–—-]\s*/);
    return parts.length === 2 ? parts[0] + ' and ' + parts[1] : String(w);
  }

  /* ---------- lookups ---------- */

  function noGameCfg() {
    return (cat && (cat.no_game || cat.mats_only)) || null;
  }

  /* Only mats decide what shipping costs. The Mini Expansion is a handful
     of cards that rides along in whatever the mats already needed, so it
     must not count toward the free-shipping tier. The service enforces the
     same split; this is the page agreeing with it. */
  function isMat(a) {
    return !a || a.kind !== 'extra';
  }

  /* The no-game option as a bundle-shaped object, or null when the service
     is not listing it. Built fresh each call so its `available` and its
     item list follow the catalog, like any real bundle. */
  function matsBundle() {
    /* no_game from 2026-12-02; mats_only was its name until then. Reading
       both means this page can deploy before the service does, which is how
       it ships without a window where the card points at nothing. */
    var m = noGameCfg();
    if (!m) return null;
    var where = (m.regions || []).map(function (r) { return r.label; }).join(' and ');
    /* The bullets are built from the catalog, not written here: they state
       the free tier and the one region it ships to, and both are config. */
    var items = ['No game in the box, for anyone who already has one'];
    var expansion = addon('mini_expansion');
    if (expansion && (m.addable_addons || []).indexOf('mini_expansion') >= 0) {
      items.push('The Mini Expansion ships free on its own');
    }
    items.push(noGameFreeNow(m)
      ? 'Free shipping on every order right now'
      : 'Free shipping on ' + m.free_from_mats + ' playmats or more');
    items.push(where ? 'Ships to ' + where + ' only' : 'Limited shipping');
    return {
      id: MATS_ID,
      isMats: true,
      name: 'Extras only',
      price_cents: 0,
      msrp_cents: 0,
      available: !!m.available,
      max_added_mats: m.max_mats,
      addable_addons: m.addable_addons || [],
      items: items
    };
  }

  function bundle(id) {
    if (id === MATS_ID) return matsBundle();
    var found = null;
    (cat.bundles || []).forEach(function (b) { if (b.id === id) found = b; });
    return found;
  }

  function addon(id) {
    var found = null;
    (cat.addons || []).forEach(function (a) { if (a.id === id) found = a; });
    return found;
  }

  function art(id, sizes) {
    var a = ART[id];
    if (!a) return '';
    var small = '/images/opt/' + a.base + '-' + a.w[0] + '.' + a.ext;
    var large = '/images/opt/' + a.base + '-' + a.w[1] + '.' + a.ext;
    return '<img src="' + esc(large) + '" srcset="' + esc(small) + ' ' + a.w[0] + 'w, '
         + esc(large) + ' ' + a.w[1] + 'w" sizes="' + esc(sizes) + '" alt="'
         + esc(a.alt || '') + '" loading="lazy" decoding="async" data-art>';
  }

  function haveArtForAll(ids) {
    for (var i = 0; i < ids.length; i++) { if (!ART[ids[i]]) return false; }
    return ids.length > 0;
  }

  /* Mats ticked. Not every add-on: the expansion is not a mat and must not
     count toward the mat cap or the free-shipping tier. */
  function matCount() {
    var n = 0;
    Object.keys(sel.addons).forEach(function (k) { if (sel.addons[k] && isMat(addon(k))) n++; });
    return n;
  }

  /* Anything ticked at all, mats or extras. What makes an order an order. */
  function itemCount() {
    var n = 0;
    Object.keys(sel.addons).forEach(function (k) { if (sel.addons[k]) n++; });
    return n;
  }

  /* shipping_quotes[bundle][addedMats][region]. The page never computes a
     weight: the service already did, for every valid combination. */
  function quote(region) {
    if (!sel.bundle || !region) return null;
    if (sel.bundle === MATS_ID) {
      /* no_game.shipping_quotes[mats in the order][region]: flat, and each free
         tier arrives as a 0. Nothing here works out where free starts. */
      var m = noGameCfg();
      /* Keyed by mats in the order, 0 upward. Only mats move the price: the
         expansion rides along, and "0" is the extras-only parcel. */
      var row = m && m.shipping_quotes && m.shipping_quotes[String(matCount())];
      return row && typeof row[region] === 'number' ? row[region] : null;
    }
    var byBundle = cat.shipping_quotes && cat.shipping_quotes[sel.bundle];
    if (!byBundle) return null;
    var row = byBundle[String(matCount())];
    if (!row) return null;
    return typeof row[region] === 'number' ? row[region] : null;
  }

  function cheapestAnywhere() {
    var min = null;
    var q = cat.shipping_quotes || {};
    Object.keys(q).forEach(function (b) {
      Object.keys(q[b]).forEach(function (n) {
        Object.keys(q[b][n]).forEach(function (r) {
          var v = q[b][n][r];
          /* Before an edition is picked, "from" means what shipping
             usually costs, not the free tier only one order reaches. */
          if (typeof v === 'number' && v > 0 && (min === null || v < min)) min = v;
        });
      });
    });
    return min;
  }

  /* True when a mats-only order is already quoted at 0, which is what a
     free-region shipping sale does to the flat rate.

     Read from the quote rather than from promo, deliberately. The amounts on
     this page always come from shipping_quotes, so asking the same source
     the price comes from is the one way this copy cannot contradict what
     checkout charges. It also needs no new catalog key: a sale that ends
     puts the rate back and this goes false on its own. */
  function noGameFreeNow(m) {
    if (!m || !m.shipping_quotes || !m.regions) return false;
    var one = m.shipping_quotes['1'];
    return !!one && one[(m.regions[0] || {}).id] === 0;
  }

  /* The free-shipping tier, from the catalog's promo: which game, how many
     playmats, and where it applies. Wording only; every amount still comes
     from shipping_quotes, which already prices the tier at 0.

     `bundle: null` means any listed game qualifies, which is how the
     standing offer is expressed. A sale may instead name one edition, so
     both shapes have to work here or the banner silently renders nothing. */
  function freeTier() {
    var f = cat.promo && cat.promo.free_shipping;
    if (!f || !(f.min_mats > 0)) return null;
    var regions = f.regions || [];
    if (!regions.length) return null;
    if (f.bundle === null || f.bundle === undefined) {
      return { bundle: null, min: f.min_mats, regions: regions };
    }
    var fb = bundle(f.bundle);
    if (!fb || !fb.available) return null;
    return { bundle: fb, min: f.min_mats, regions: regions };
  }

  /* Region names for copy, taken from the catalog's own labels so this file
     never spells a region itself. */
  function regionLabels(ids) {
    var all = cat.regions || [];
    return (ids || []).map(function (id) {
      for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i].label;
      return id;
    }).join(' and ');
  }

  /* " (United States only)" when the tier stops short of everywhere it is
     possible to ship, and nothing when it does not. Free shipping that ends
     at the border has to say so wherever it is claimed: a Canadian reader
     seeing a bare "ships free" would be right to expect it. */
  function tierOnly(f) {
    var all = cat.regions || [];
    if (!f || !all.length || f.regions.length >= all.length) return '';
    return ' (' + regionLabels(f.regions) + ' only)';
  }

  function mats(n) {
    return n === 1 ? 'playmat' : 'playmats';
  }

  /* One line under the playmats saying how far this order is from free
     shipping, or that it has arrived. Silent when it could not get there. */
  function freeNudge() {
    var b = bundle(sel.bundle);
    if (!b) return '';
    var n = matCount();

    /* Mats on their own have their own free tier, from the catalog, and the
       shipping sale does not apply to it. Only nudge toward a tier there are
       actually enough mats left to reach. */
    if (b.isMats) {
      var m = noGameCfg();
      if (!m) return '';
      /* Nothing ticked, or extras only: shipping is already free, and
         "add 4 more and it is free" beside a free order reads as a bug. */
      if (!n) return itemCount() ? 'Shipping is free on this order.' : '';
      /* While a sale ships this rate free, every count is free, so the
         "add 2 more" nudge would sit under an order already quoted at 0. */
      if (noGameFreeNow(m)) return 'Shipping is free on this order.';
      if (n >= m.free_from_mats) return 'Shipping is free on this order.';
      var need = m.free_from_mats - n;
      var spare = 0;
      (cat.addons || []).forEach(function (a) {
        if (!isMat(a)) return; // an extra will not get anyone to the tier
        if (a.available && !sel.addons[a.id] && (b.addable_addons || []).indexOf(a.id) >= 0) spare++;
      });
      if (spare < need) return '';
      return 'Add ' + need + ' more ' + mats(need) + ' and shipping is free.';
    }

    var f = freeTier();
    if (!f) return '';

    /* The tier may not reach where this order is going. Once a region is
       chosen, say nothing at all rather than promise free shipping that
       stops at a border it has already crossed. */
    if (sel.region && f.regions.indexOf(sel.region) < 0) return '';
    /* Before a region is chosen the claim still has to be true as written,
       so it carries the limit with it. */
    var only = sel.region ? '' : tierOnly(f);

    /* A tier naming no bundle is not tied to an edition, so whatever is
       selected already qualifies and there is nothing to switch to. */
    if (!f.bundle || b.id === f.bundle.id) {
      if (n >= f.min) return 'Shipping is free on this order' + only + '.';
      var left = f.min - n;
      return 'Add ' + (n ? left + ' more ' : left + ' ') + mats(left)
        + ' and shipping is free' + only + '.';
    }
    if (n >= f.min) {
      var diff = f.bundle.price_cents - b.price_cents;
      return 'Switch to the ' + f.bundle.name + (diff > 0 ? ' (+' + money(diff) + ')' : '')
        + ' and shipping is free' + only + '.';
    }
    return '';
  }

  function itemsTotal() {
    var b = bundle(sel.bundle);
    if (!b) return 0;
    var t = b.price_cents;
    (cat.addons || []).forEach(function (a) { if (sel.addons[a.id]) t += a.price_cents; });
    return t;
  }

  function canAdd(id) {
    var b = bundle(sel.bundle);
    var a = addon(id);
    if (!b || !a) return false;
    if (!a.available) return false;
    if ((b.addable_addons || []).indexOf(id) < 0) return false;
    /* The cap is on mats. An extra is never what fills it up. */
    if (isMat(a) && !sel.addons[id] && matCount() >= b.max_added_mats) return false;
    return true;
  }

  function ready() {
    if (!sel.bundle) return false;
    /* The other two cards are an order on their own. This one is not: the
       add-ons are the whole of it, and any one of them will do. */
    if (sel.bundle === MATS_ID && itemCount() === 0) return false;
    if (sel.delivery === 'pickup') return !!sel.confirm;
    if (sel.delivery === 'ship') return !!sel.region;
    return false;
  }

  /* ---------- the unavailable state ---------- */

  function down(message) {
    /* The signup link stays on this page. Jumping to the homepage form drops
       the campaign tags in the address and files the lead under /index.html,
       which is the attribution the store page's own form exists to keep. */
    root.innerHTML =
      '<div class="ord-down">' +
      '<h3>Ordering is temporarily unavailable</h3>' +
      '<p>' + esc(message) + ' Email <a href="mailto:' + MAIL + '">' + MAIL + '</a> ' +
      'and we will take your order by hand, or <a href="#news">join the list</a> ' +
      'and you will hear when it is back.</p>' +
      '</div>';
  }

  /* ---------- markup ---------- */

  function bundleCard(b) {
    /* The mats option carries its own bullets, built from the catalog, since
       they state the free tier and the region it ships to. Everything else
       on the card is shared. */
    var copy = b.isMats ? { items: b.items } : (BUNDLE_COPY[b.id] || { items: [] });
    var save = b.msrp_cents && b.msrp_cents > b.price_cents ? b.msrp_cents - b.price_cents : 0;
    var h = '';
    h += '<label class="opick' + (b.available ? '' : ' is-out') + '">';
    h += '<span class="opick-in">';
    if (showBundleArt) {
      h += '<span class="opick-art">'
         + art(b.id, '(max-width:619px) calc(100vw - 90px), (max-width:899px) calc(50vw - 56px), 330px')
         + '</span>';
    }
    h += '<span class="opick-txt">';
    h += '<input type="radio" name="ord-bundle" value="' + esc(b.id) + '"' + (b.available ? '' : ' disabled') + '>';
    /* The tag and the Selected chip share one row so the chip costs no
       vertical space on the two cards that already carry a tag, and never
       collides with a long edition name. It is in the markup on every
       available card and revealed by CSS, so switching edition costs no
       JavaScript and the chip cannot disagree with the radio driving it. */
    h += '<span class="opick-top">';
    h += '<span class="opick-tag mono">' + (copy.tag ? esc(copy.tag) : '') + '</span>';
    if (b.available) h += '<span class="opick-on mono">Selected</span>';
    h += '</span>';
    h += '<span class="opick-name">' + esc(b.name) + '</span>';
    /* The mats card has no price of its own: what it costs depends entirely
       on which mats get ticked in step 2. "$0" would be a lie and an empty
       price line would leave a hole where the other two cards show one. */
    h += '<span class="opick-price">';
    if (b.isMats) {
      h += '<span class="opick-from">Priced by the mat</span>';
    } else {
      h += money(b.price_cents);
      if (b.msrp_cents) h += ' <s>' + money(b.msrp_cents) + '</s>';
    }
    h += '</span>';
    if (save) h += '<span class="opick-save">Save ' + money(save) + '</span>';
    var free = b.isMats ? null : freeTier();
    if (free && (!free.bundle || free.bundle.id === b.id)) {
      h += '<span class="opick-free">Free shipping with ' + free.min + ' or more ' + mats(free.min)
         + esc(tierOnly(free)) + '</span>';
    }
    h += '<span class="opick-list">';
    copy.items.forEach(function (i) { h += '<span>' + esc(i) + '</span>'; });
    h += '</span>';
    if (!b.available) h += '<span class="opick-out mono">Sold out</span>';
    h += '</span></span></label>';
    return h;
  }

  function matRow(a) {
    var h = '';
    /* The thumbnail is a button, not part of the label. A <label> may not
       contain another interactive control, and clicking the picture should
       enlarge it rather than tick the box: the mats are what a buyer most
       needs to look at closely, and four of them are dark city streets that
       are hard to tell apart at this size. The rest of the row still picks. */
    h += '<div class="omat" data-mat="' + esc(a.id) + '">';
    h += '<div class="omat-in">';
    /* The magnifier needs close-up widths in ART. The Mini Expansion has
       none: the viewer steps through the mats with arrow keys, and dropping
       a card fan into that sequence would make them jump between two
       different kinds of thing. It still gets a thumbnail. */
    if (showMatArt && ART[a.id] && ART[a.id].zoom) {
      h += '<button class="omat-zoom" type="button" data-zoom="' + esc(a.id) + '"'
         + ' aria-label="' + esc('View ' + a.name + ' close up') + '">'
         + art(a.id, '132px')
         + '<span class="omat-mag" aria-hidden="true">' + MAGNIFIER + '</span>'
         + '</button>';
    } else if (showMatArt) {
      h += '<span class="omat-still">' + art(a.id, '132px') + '</span>';
    }
    h += '<label class="omat-pick">';
    h += '<input type="checkbox" name="ord-addon" value="' + esc(a.id) + '">';
    h += '<span class="omat-body">';
    h += '<span class="omat-name">' + esc(a.name) + '</span>';
    h += '<span class="omat-price">' + money(a.price_cents);
    if (a.msrp_cents) h += ' <s>' + money(a.msrp_cents) + '</s>';
    h += '</span>';
    if (MAT_COPY[a.id]) h += '<span class="omat-desc">' + esc(MAT_COPY[a.id]) + '</span>';
    h += '<span class="omat-state mono"></span>';
    h += '</span></label>';
    h += '</div></div>';
    return h;
  }

  function deliverStep() {
    var p = cat.pickup || {};
    var h = '';

    h += '<fieldset class="ord-step">';
    h += '<legend><span class="ord-num">3</span> ' + (p.available ? 'Are you picking up locally?' : 'Shipping') + '</legend>';
    h += '<div class="ord-body ord-body--deliver">';

    if (p.available) {
      h += '<p class="ord-hint ord-hint--loud">Pick one. We do not want anyone paying for shipping when they could collect the box in person for nothing.</p>';
      h += '<div class="odels">';

      h += '<label class="odel odel--pickup">';
      h += '<input type="radio" name="ord-delivery" value="pickup">';
      h += '<span class="odel-in">';
      h += '<span class="odel-head"><b>Yes, I will pick it up</b>';
      h += '<span class="odel-amt" id="ord-pickup-amt">Free</span></span>';
      h += '<span class="odel-meta">';
      if (p.location) h += '<span class="odel-where">' + esc(p.location) + '</span>';
      if (p.date) h += '<span>' + esc(dateLong(p.date)) + '</span>';
      if (p.window) h += '<span>' + esc(p.window) + '</span>';
      if (p.area_note) h += '<span>' + esc(p.area_note) + '</span>';
      h += '</span>';
      if (p.orders_close) {
        h += '<span class="odel-note">Pickup orders close ' + esc(dateShort(p.orders_close)) +
             '. Checkout asks for a phone number on pickup orders, so we can reach you on the day.</span>';
      }
      h += '</span></label>';

      h += '<label class="odel odel--ship">';
      h += '<input type="radio" name="ord-delivery" value="ship">';
      h += '<span class="odel-in">';
      h += '<span class="odel-head"><b>No, ship it to me</b>';
      h += '<span class="odel-amt" id="ord-ship-amt"></span></span>';
      h += '<span class="odel-meta"><span>Posted from Chattanooga</span><span>Posted within 2 business days</span></span>';
      h += '</span></label>';

      h += '</div>';
    } else {
      /* No pickup: shipping is the only way, so it arrives already chosen
         (see load()) and the panel goes straight to the region. */
      h += '<div class="odels odels--one">';
      h += '<label class="odel odel--ship">';
      h += '<input type="radio" name="ord-delivery" value="ship" checked>';
      h += '<span class="odel-in">';
      h += '<span class="odel-head"><b>Ship it to me</b>';
      h += '<span class="odel-amt" id="ord-ship-amt"></span></span>';
      h += '<span class="odel-meta"><span>Posted from Chattanooga</span><span>Posted within 2 business days</span></span>';
      h += '</span></label>';
      h += '</div>';
    }

    /* Revealed by choosing pickup. Unskippable: the pay button stays off
       until it is ticked. */
    if (p.available) {
      h += '<div class="ord-confirm" id="ord-confirm-row" hidden>';
      h += '<label><input type="checkbox" id="ord-confirm"><span>';
      h += 'Yes, I can collect it on <b>' + esc(dateLong(p.date)) + '</b>';
      if (p.window) h += ' between <b>' + esc(windowWords(p.window)) + '</b>';
      if (p.location) h += ', at ' + esc(p.location);
      h += '.</span></label>';
      h += '</div>';
    }

    /* Revealed by choosing shipping. */
    h += '<div class="ord-region" id="ord-region-row" hidden>';
    h += '<label for="ord-region">Where are we shipping to?</label>';
    h += '<select id="ord-region"><option value="">Choose a region</option>';
    (cat.regions || []).forEach(function (r) {
      h += '<option value="' + esc(r.id) + '">' + esc(r.label) + '</option>';
    });
    h += '</select>';
    /* Filled by sync(): a mats order ships fewer places than a game, and
       says so here instead of repeating the UK and EU line. */
    h += '<p class="ord-excluded" id="ord-excluded">' + esc(cat.excluded_note || '') + '</p>';
    h += '</div>';

    h += '</div></fieldset>';
    return h;
  }

  function panel() {
    var h = '';

    /* The mats option last: the two editions are what most of this page is
       about, and someone who already owns the game knows to look past them. */
    var cards = (cat.bundles || []).slice();
    var mb = matsBundle();
    if (mb) cards.push(mb);

    /* Every card in the row, not just the real bundles: one card without a
       picture in a row that has them is worse than none of them having one. */
    showBundleArt = haveArtForAll(cards.map(function (b) { return b.id; }));
    showMatArt = haveArtForAll((cat.addons || []).map(function (a) { return a.id; }));

    /* Filled by deepLink() when a QR code picked the edition. A scanned
       arrival lands on a form that already has an answer in it, so the panel
       has to say why: unexplained, a pre-ticked radio reads as a glitch, or
       is missed altogether and the buyer never learns they can change it. */
    h += '<p class="ord-scan" id="ord-scan" hidden></p>';

    if (cat.promo && cat.promo.label) {
      /* One line per offer. Run together on one line, the free tier read as
         a condition of the percentage ("free with what?"), so each offer
         gets its own row and says in full what it is off. */
      var ft = freeTier();
      h += '<div class="ord-promo">';
      h += '<ul class="ord-promo-list">';
      /* "on every order" belongs to a percentage-off sale, where the label
         names a discount that needs a scope. A standing offer's label is a
         whole sentence already and appending to it would garble it. `ends`
         is what tells the two apart: only a sale carries a deadline. */
      h += '<li><b>' + esc(cat.promo.label) + '</b>' + (cat.promo.ends ? ' on every order' : '') + '</li>';
      /* Only when the tier names one edition. A tier open to any game is
         already what the label above says, and repeating it reads as two
         different offers. */
      if (ft && ft.bundle) {
        h += '<li><b>Free shipping</b> on the ' + esc(ft.bundle.name) + ' with '
           + ft.min + ' or more ' + mats(ft.min) + esc(tierOnly(ft)) + '</li>';
      }
      h += '</ul>';
      if (cat.promo.ends) h += '<p class="ord-promo-ends mono">Through ' + esc(dateShort(cat.promo.ends)) + '</p>';
      h += '</div>';
    }

    h += '<form class="ord-form" id="ord-form" novalidate>';

    h += '<fieldset class="ord-step">';
    h += '<legend><span class="ord-num">1</span> <span id="ord-s1-label">Choose your edition</span></legend>';
    h += '<div class="ord-body" id="ord-s1-body">';
    h += '<div class="opicks" id="ord-picks">' + cards.map(bundleCard).join('') + '</div>';
    /* The radios stay in the DOM when this is showing, so the selection is
       never rebuilt and never lost. Only which of the two is visible moves. */
    h += '<div class="ochosen" id="ord-chosen" hidden>';
    h += '<span class="ochosen-txt"><b id="ord-chosen-name"></b><span id="ord-chosen-price" class="mono"></span></span>';
    h += '<button type="button" class="ochosen-btn" id="ord-change">Change</button>';
    h += '</div>';
    h += '</div></fieldset>';

    h += '<fieldset class="ord-step">';
    h += '<legend><span class="ord-num">2</span> <span id="ord-s2-label">Add playmats</span>'
       + ' <span class="ord-opt" id="ord-s2-opt">optional</span></legend>';
    h += '<div class="ord-body">';
    h += '<p class="ord-hint" id="ord-mat-hint"></p>';
    h += '<div class="omats">' + (cat.addons || []).map(matRow).join('') + '</div>';
    h += '<p class="ord-free" id="ord-free" aria-live="polite" hidden></p>';
    h += '</div></fieldset>';

    h += deliverStep();

    h += '<div class="ord-sum">';
    h += '<dl class="ord-lines" id="ord-lines"></dl>';
    h += '<p class="ord-total"><span>Total</span><b id="ord-total">Choose an edition</b></p>';

    /* Sales tax. The wording and whether it appears at all come from the
       service, so the page never states a rate or a jurisdiction and never
       goes stale when either changes. The total above stays pre-tax: Stripe
       adds tax on its own checkout page, and this line is what stops the
       figure reading as final for a buyer who will be charged it. */
    if (cat.tax && cat.tax.enabled && cat.tax.note) {
      h += '<p class="ord-tax">' + esc(cat.tax.note) + '</p>';
    }

    h += '<p class="ord-err" id="ord-err" role="alert" hidden></p>';
    h += '<button class="btn ord-pay" id="ord-pay" type="submit" disabled>' + PAY_LABEL + '</button>';
    h += '<p class="ord-fine">Card payment is handled by Stripe on their own secure page. We never see your card details.</p>';
    h += '<p class="ord-fine">Need more than one copy? Email <a href="mailto:' + MAIL + '">' + MAIL + '</a> and we will sort it out so you are not charged shipping twice.</p>';
    h += '</div>';

    h += '</form>';

    if (showMatArt) h += zoomDialog();

    return h;
  }

  /* A native <dialog>, so Escape, the backdrop and focus trapping are the
     browser's job rather than ours. */
  function zoomDialog() {
    var h = '';
    h += '<dialog class="zoom" id="ord-zoom" aria-label="Playmat close-up">';
    h += '<div class="zoom-in">';
    h += '<button class="zoom-close" type="button" id="zoom-close" aria-label="Close">&times;</button>';
    h += '<div class="zoom-stage">';
    h += '<button class="zoom-nav zoom-prev" type="button" id="zoom-prev" aria-label="Previous playmat">&#8249;</button>';
    h += '<img id="zoom-img" alt="">';
    h += '<button class="zoom-nav zoom-next" type="button" id="zoom-next" aria-label="Next playmat">&#8250;</button>';
    h += '</div>';
    h += '<div class="zoom-foot">';
    h += '<p class="zoom-cap" id="zoom-cap"></p>';
    h += '<button class="btn btn--sm zoom-add" type="button" id="zoom-add"></button>';
    h += '</div>';
    h += '</div></dialog>';
    return h;
  }

  /* ---------- the published rate table ----------
     The same numbers that price the order, so the table on the page and the
     amount charged at checkout cannot drift apart. Adjacent mat counts that
     cost the same everywhere are merged into one column, which is what turns
     six columns into four. */

  function matLabel(from, to) {
    if (from === 0 && to === 0) return 'Game only';
    if (from === to) return '+ ' + from + (from === 1 ? ' playmat' : ' playmats');
    return '+ ' + from + '\u2013' + to + ' playmats';
  }

  function rateTable() {
    var host = document.getElementById('shipping-rates');
    if (!host) return;

    var regions = cat.regions || [];
    var rows = (cat.shipping_quotes || {}).core;
    if (!rows || !regions.length) return;

    var counts = Object.keys(rows).map(Number).sort(function (a, b) { return a - b; });
    var groups = [];
    counts.forEach(function (n) {
      var key = regions.map(function (r) { return rows[String(n)][r.id]; }).join('|');
      var last = groups[groups.length - 1];
      if (last && last.key === key) { last.to = n; return; }
      groups.push({ from: n, to: n, key: key, vals: rows[String(n)] });
    });

    var h = '';
    h += '<table>';
    h += '<caption class="vh">Shipping cost in US dollars by region and the number of playmats in the order</caption>';
    h += '<thead><tr><th scope="col">Region</th>';
    groups.forEach(function (g) { h += '<th scope="col">' + esc(matLabel(g.from, g.to)) + '</th>'; });
    h += '</tr></thead><tbody>';
    regions.forEach(function (r) {
      h += '<tr><th scope="row">' + esc(r.label) + '</th>';
      groups.forEach(function (g) {
        var v = g.vals[r.id];
        /* "Free", not "$0". A zero in a column of prices reads as a glitch
           or an unfinished page, and the pickup row below has always said
           Free for the same amount. From 2026-12-18 this is most of the US
           row rather than a passing sale, so it is worth saying properly. */
        h += '<td>' + (typeof v === 'number' ? (v === 0 ? 'Free' : money(v)) : '&mdash;') + '</td>';
      });
      h += '</tr>';
    });
    if (cat.pickup && cat.pickup.available) {
      h += '<tr><th scope="row">Local pickup, ' + esc((cat.pickup.area_note || 'Chattanooga')) + '</th>';
      groups.forEach(function () { h += '<td>Free</td>'; });
      h += '</tr>';
    }
    h += '</tbody></table>';
    var ftr = freeTier();
    if (ftr) {
      h += '<p class="shipping-foot"><b>'
         + (ftr.bundle ? esc(ftr.bundle.name) : 'Any game')
         + ' with ' + ftr.min + ' or more ' + mats(ftr.min) + ' ships free</b>'
         + esc(tierOnly(ftr))
         + (cat.promo.ends ? ' through ' + esc(dateShort(cat.promo.ends)) : '') + '.</p>';
    }
    if ((cat.bundles || []).some(function (b) { return b.id === 'overlord'; })) {
      h += '<p class="shipping-foot">The Overlord Bundle already contains the Board Mat, so it starts one column along.</p>';
    }
    /* The table above prices a box built around a game. Mats on their own go
       in a mailer at a flat rate, so they would be wrong in every column of
       it and get a line of their own instead. Both numbers come from the
       catalog, so this cannot drift from what checkout charges. */
    var mo = noGameCfg();
    if (mo) {
      /* Key "1" is one mat, present in both the old and the new shape. */
      var one = mo.shipping_quotes && mo.shipping_quotes['1'];
      var rate = one && one[(mo.regions[0] || {}).id];
      if (typeof rate === 'number') {
        /* Name the expansion only while it is actually on sale on its own:
           the catalog decides, not this file. */
        var hasExtra = (mo.addable_addons || []).some(function (id) { return !isMat(addon(id)); });
        var where = esc((mo.regions || []).map(function (r) { return r.label; }).join(' and '));
        /* A sale that takes this rate to 0 makes the flat-rate sentence
           nonsense: it would read "a flat $0.00 for playmats, free with 4 or
           more". Say the simple true thing instead. */
        if (noGameFreeNow(mo)) {
          h += '<p class="shipping-foot"><b>Add-ons with no game</b> post free in a mailer'
             + (hasExtra ? ', the Mini Expansion included' : '') + '. ' + where + ' only.</p>';
        } else {
          /* "from", not "a flat": the rate climbs with the mats from
             2026-12-18. The number is still read from the catalog, and key
             "1" is the cheapest rung, so this says the true lowest price. */
          h += '<p class="shipping-foot"><b>Add-ons with no game</b> post in a mailer: from '
             + esc(money(rate)) + ' for playmats, free with ' + mo.free_from_mats + ' or more'
             + (hasExtra ? ', and free for the Mini Expansion on its own' : '') + '. '
             + where + ' only.</p>';
        }
      }
    }

    host.innerHTML = h;
  }

  /* ---------- sync: everything that changes as they choose ---------- */

  function sync() {
    var b = bundle(sel.bundle);
    var p = cat.pickup || {};

    /* step 1: folded to a line once there is something to fold */
    var folded = !!b && !step1Open;
    if (els.picks) els.picks.hidden = folded;
    if (els.chosen) els.chosen.hidden = !folded;
    if (folded) {
      els.chosenName.textContent = b.name;
      /* The mats option has no price until step 2 is answered, so the line
         shows what is in the order instead of a figure that is not one. */
      els.chosenPrice.textContent = b.isMats
        ? (itemCount() ? itemCount() + (itemCount() === 1 ? ' item' : ' items') : 'Nothing picked yet')
        : money(b.price_cents);
    }
    if (els.s1Label) {
      els.s1Label.textContent = b && b.isMats ? 'Your order' : 'Choose your edition';
    }

    /* step 2: optional beside a game, the whole order without one */
    if (els.s2Label) {
      els.s2Label.textContent = b && b.isMats ? 'Pick what you want' : 'Add playmats and extras';
    }
    if (els.s2Opt) els.s2Opt.hidden = !!(b && b.isMats);

    /* what can be added, and why not */
    if (els.matHint) {
      els.matHint.textContent = !b
        ? 'Choose an edition first, and these will open up.'
        : 'Playmats are full size 24" × 10", rubber backed. One of each.'
          + (b.isMats ? ' Pick at least one thing.' : '');
    }

    Array.prototype.forEach.call(root.querySelectorAll('.omat'), function (row) {
      var id = row.getAttribute('data-mat');
      var box = row.querySelector('input');
      var state = row.querySelector('.omat-state');
      var a = addon(id);
      var note = '';

      box.disabled = !canAdd(id) && !sel.addons[id];
      /* Dim a mat only once an edition is chosen and it genuinely cannot be
         added. Before that every mat in this panel is disabled, because this
         panel sells a game, and dimming the lot would read as though they
         were all sold out. The mats-only section below has its own rows. */
      row.classList.toggle('is-off', !!b && box.disabled && !sel.addons[id]);

      if (!a) {
        note = '';
      } else if (!a.available) {
        note = 'Sold out';
        row.classList.add('is-out');
      } else if (b && (b.addable_addons || []).indexOf(id) < 0) {
        note = 'Already in this bundle';
      } else if (b && box.disabled) {
        note = 'Limit reached';
      } else if (typeof a.remaining === 'number') {
        /* Shown before an edition is picked too. How few are left is
           exactly what someone deciding wants to know. */
        note = a.remaining + ' left';
      }
      if (state) state.textContent = note;
    });

    /* step 3: what each delivery choice costs right now */
    if (els.pickupAmt) {
      var saved = quote('us');
      els.pickupAmt.textContent = saved ? 'Free, save ' + money(saved) : 'Free';
    }
    if (els.shipAmt) {
      if (sel.region) {
        var exact = quote(sel.region);
        els.shipAmt.textContent = exact === null ? '' : shipMoney(exact);
      } else {
        var from = b ? quote('us') : cheapestAnywhere();
        els.shipAmt.textContent = from === null ? '' : from === 0 ? 'Free' : 'from ' + money(from);
      }
    }

    if (els.free) {
      var nudge = freeNudge();
      els.free.textContent = nudge;
      els.free.hidden = !nudge;
    }

    if (els.confirmRow) els.confirmRow.hidden = sel.delivery !== 'pickup';
    if (els.regionRow) els.regionRow.hidden = sel.delivery !== 'ship';

    /* Mats on their own go fewer places than a game does. The service
       refuses the rest outright, so offering them here would only produce a
       rejection at the last click. Hidden AND disabled: hidden alone still
       leaves the option selectable from the keyboard in some browsers. */
    var allowed = null;
    if (b && b.isMats && noGameCfg()) {
      allowed = (noGameCfg().regions || []).map(function (r) { return r.id; });
    }
    var picker = document.getElementById('ord-region');
    if (picker) {
      Array.prototype.forEach.call(picker.options, function (o) {
        var ok = !o.value || !allowed || allowed.indexOf(o.value) >= 0;
        o.hidden = !ok;
        o.disabled = !ok;
      });
      /* Switching to mats with a now-impossible region already chosen. */
      if (allowed && sel.region && allowed.indexOf(sel.region) < 0) {
        sel.region = null;
        picker.value = '';
      }
    }
    if (els.excluded) {
      els.excluded.textContent = allowed && noGameCfg()
        ? noGameCfg().note
        : (cat.excluded_note || '');
    }

    /* the running total */
    var lines = '';
    if (b) {
      /* No line for the mats option: it is a choice, not an item, and a
         "$0" row above the mats it is made of reads as a bug. */
      if (!b.isMats) {
        lines += '<div><dt>' + esc(b.name) + '</dt><dd>' + money(b.price_cents) + '</dd></div>';
      }
      (cat.addons || []).forEach(function (a) {
        if (sel.addons[a.id]) {
          lines += '<div><dt>' + esc(a.name) + '</dt><dd>' + money(a.price_cents) + '</dd></div>';
        }
      });
      if (sel.delivery === 'pickup') {
        lines += '<div><dt>Local pickup, ' + esc(p.location || 'Chattanooga') + '</dt><dd>Free</dd></div>';
      } else if (sel.delivery === 'ship') {
        var label = 'Shipping';
        (cat.regions || []).forEach(function (r) { if (r.id === sel.region) label = 'Shipping to ' + r.label; });
        var s = sel.region ? quote(sel.region) : null;
        lines += '<div><dt>' + esc(label) + '</dt><dd>' + (s === null ? 'Choose a region' : shipMoney(s)) + '</dd></div>';
      }
    }
    if (els.lines) els.lines.innerHTML = lines;

    if (els.total) {
      if (!b) {
        els.total.innerHTML = '<small>Choose an edition to start</small>';
      } else if (b.isMats && !itemCount()) {
        els.total.innerHTML = '<small>Pick something to start</small>';
      } else if (sel.delivery === 'ship' && !sel.region) {
        els.total.innerHTML = money(itemsTotal()) + '<small>plus shipping</small>';
      } else if (sel.delivery === 'ship') {
        els.total.textContent = money(itemsTotal() + (quote(sel.region) || 0));
      } else if (sel.delivery === 'pickup') {
        els.total.textContent = money(itemsTotal());
      } else {
        els.total.innerHTML = money(itemsTotal()) + '<small>plus pickup or shipping</small>';
      }
    }

    if (els.pay) els.pay.disabled = !ready();
  }

  /* ---------- the close-up ---------- */

  function zoomOpen(id) {
    var i = zoomIds.indexOf(id);
    if (i < 0 || !els.zoom) return;
    zoomAt = i;
    zoomPaint();
    if (els.zoom.showModal) els.zoom.showModal();
    else els.zoom.setAttribute('open', '');
  }

  function zoomStep(by) {
    if (!zoomIds.length) return;
    zoomAt = (zoomAt + by + zoomIds.length) % zoomIds.length;
    zoomPaint();
  }

  function zoomPaint() {
    var id = zoomIds[zoomAt];
    var a = ART[id];
    var item = addon(id);
    if (!a || !a.zoom || !item) return;

    var small = '/images/opt/' + a.base + '-' + a.zoom[0] + '.' + a.ext;
    var large = '/images/opt/' + a.base + '-' + a.zoom[1] + '.' + a.ext;
    els.zoomImg.src = large;
    els.zoomImg.srcset = small + ' ' + a.zoom[0] + 'w, ' + large + ' ' + a.zoom[1] + 'w';
    els.zoomImg.sizes = '(max-width:900px) 92vw, 820px';
    els.zoomImg.alt = item.name;

    var cap = item.name + ' · ' + money(item.price_cents);
    if (!item.available) cap += ' · sold out';
    else if (typeof item.remaining === 'number') cap += ' · ' + item.remaining + ' left';
    els.zoomCap.textContent = cap;

    /* The add button mirrors the row behind the dialog, including why it
       cannot be used here: this panel sells a game, and a bundle may already
       hold the mat. Mats on their own are the section below. */
    var box = root.querySelector('.omat[data-mat="' + id + '"] input');
    var on = !!(box && box.checked);
    var b = bundle(sel.bundle);
    els.zoomAdd.hidden = false;
    if (on) {
      els.zoomAdd.textContent = 'Remove from order';
      els.zoomAdd.disabled = false;
    } else if (!item.available) {
      els.zoomAdd.textContent = 'Sold out';
      els.zoomAdd.disabled = true;
    } else if (!b) {
      els.zoomAdd.textContent = 'Choose an edition first';
      els.zoomAdd.disabled = true;
    } else if (!canAdd(id)) {
      els.zoomAdd.textContent = (b.addable_addons || []).indexOf(id) < 0
        ? 'Already in this bundle' : 'Limit reached';
      els.zoomAdd.disabled = true;
    } else {
      els.zoomAdd.textContent = 'Add to order';
      els.zoomAdd.disabled = false;
    }
  }

  function zoomToggle() {
    var id = zoomIds[zoomAt];
    var box = root.querySelector('.omat[data-mat="' + id + '"] input');
    if (!box || (box.disabled && !box.checked)) return;
    box.checked = !box.checked;
    box.dispatchEvent(new Event('change', { bubbles: true }));
    zoomPaint();
  }

  /* The name comes from the catalog, not from the query string, so a
     doctored ?bundle= cannot put text of its own choosing on the page. */
  function showScan(name) {
    if (!els.scan) return;
    if (!name) { els.scan.hidden = true; els.scan.innerHTML = ''; return; }
    els.scan.hidden = false;
    els.scan.innerHTML =
      '<b>' + esc(name) + ' selected</b>' +
      '<span>That is what the code you scanned points to. Change it below if you want a different edition.</span>';
  }

  function showError(msg) {
    if (!els.err) return;
    if (!msg) { els.err.hidden = true; els.err.textContent = ''; return; }
    els.err.hidden = false;
    els.err.textContent = msg;
  }

  /* ---------- events ---------- */

  function wire() {
    els.form = document.getElementById('ord-form');
    els.picks = document.getElementById('ord-picks');
    els.chosen = document.getElementById('ord-chosen');
    els.chosenName = document.getElementById('ord-chosen-name');
    els.chosenPrice = document.getElementById('ord-chosen-price');
    els.change = document.getElementById('ord-change');
    els.s1Label = document.getElementById('ord-s1-label');
    els.s2Label = document.getElementById('ord-s2-label');
    els.s2Opt = document.getElementById('ord-s2-opt');
    els.excluded = document.getElementById('ord-excluded');
    els.matHint = document.getElementById('ord-mat-hint');
    els.free = document.getElementById('ord-free');
    els.pickupAmt = document.getElementById('ord-pickup-amt');
    els.shipAmt = document.getElementById('ord-ship-amt');
    els.confirmRow = document.getElementById('ord-confirm-row');
    els.regionRow = document.getElementById('ord-region-row');
    els.lines = document.getElementById('ord-lines');
    els.total = document.getElementById('ord-total');
    els.err = document.getElementById('ord-err');
    els.scan = document.getElementById('ord-scan');
    els.pay = document.getElementById('ord-pay');
    els.zoom = document.getElementById('ord-zoom');
    els.zoomImg = document.getElementById('zoom-img');
    els.zoomCap = document.getElementById('zoom-cap');
    els.zoomAdd = document.getElementById('zoom-add');

    zoomIds = [];
    Array.prototype.forEach.call(root.querySelectorAll('.omat-zoom'), function (b) {
      zoomIds.push(b.getAttribute('data-zoom'));
    });

    if (els.zoom) {
      document.getElementById('zoom-close').addEventListener('click', function () {
        els.zoom.close();
      });
      document.getElementById('zoom-prev').addEventListener('click', function () { zoomStep(-1); });
      document.getElementById('zoom-next').addEventListener('click', function () { zoomStep(1); });
      els.zoomAdd.addEventListener('click', zoomToggle);

      /* Clicking the backdrop lands on the dialog itself, never on .zoom-in. */
      els.zoom.addEventListener('click', function (e) {
        if (e.target === els.zoom) els.zoom.close();
      });
      els.zoom.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowLeft') { e.preventDefault(); zoomStep(-1); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); zoomStep(1); }
      });
    }

    root.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.omat-zoom') : null;
      if (!btn) return;
      e.preventDefault();
      zoomOpen(btn.getAttribute('data-zoom'));
    });

    /* A picture whose file is not there yet takes its frame with it, so a
       half-built images/opt/ never shows a broken-image box on the page.
       The complete check catches one that failed before this ran. */
    Array.prototype.forEach.call(root.querySelectorAll('img[data-art]'), function (img) {
      function drop() {
        var frame = img.parentNode;
        if (frame && frame.parentNode) frame.parentNode.removeChild(frame);
      }
      img.addEventListener('error', drop);
      if (img.complete && img.naturalWidth === 0) drop();
    });

    root.addEventListener('change', function (e) {
      var t = e.target;
      if (!t || !t.name && t.id !== 'ord-confirm' && t.id !== 'ord-region') return;

      if (t.name === 'ord-bundle') {
        sel.bundle = t.value;
        step1Open = false;
        /* Once they have chosen for themselves the scan notice is either
           redundant or, if they switched edition, untrue. */
        showScan(null);
        /* A bundle that already contains a mat cannot also have it added,
           and a narrower bundle may allow fewer mats than are ticked. */
        Object.keys(sel.addons).forEach(function (id) {
          if (sel.addons[id] && !canAdd(id)) {
            sel.addons[id] = false;
            var box = root.querySelector('.omat[data-mat="' + id + '"] input');
            if (box) box.checked = false;
          }
        });
        showError('');
      } else if (t.name === 'ord-addon') {
        if (t.checked && !canAdd(t.value)) { t.checked = false; return; }
        sel.addons[t.value] = t.checked;
      } else if (t.name === 'ord-delivery') {
        sel.delivery = t.value;
        if (t.value === 'pickup') { sel.region = null; }
        if (t.value === 'ship') { sel.confirm = false; }
        var cb = document.getElementById('ord-confirm');
        if (cb && t.value === 'ship') cb.checked = false;
        var rs = document.getElementById('ord-region');
        if (rs && t.value === 'pickup') rs.value = '';
        showError('');
      } else if (t.id === 'ord-confirm') {
        sel.confirm = t.checked;
      } else if (t.id === 'ord-region') {
        sel.region = t.value || null;
      }
      sync();
      if (els.zoom && els.zoom.open) zoomPaint();
    });

    if (els.change) {
      els.change.addEventListener('click', function () {
        step1Open = true;
        sync();
        /* Focus the card that is already chosen, so reopening lands on the
           current answer rather than at the top of the list. */
        var on = root.querySelector('input[name="ord-bundle"]:checked')
              || root.querySelector('input[name="ord-bundle"]:not(:disabled)');
        if (on) on.focus();
      });
    }

    els.form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!ready()) return;
      checkout();
    });
  }

  /* ---------- checkout ---------- */

  function checkout() {
    /* The service has no "mats" bundle. An explicit null says this is a
       mats-only order on purpose, rather than a bundle we forgot to send. */
    var body = {
      bundle: sel.bundle === MATS_ID ? null : sel.bundle,
      addons: {},
      delivery: sel.delivery
    };
    Object.keys(sel.addons).forEach(function (id) { if (sel.addons[id]) body.addons[id] = 1; });
    if (sel.delivery === 'ship') body.region = sel.region;

    /* The page-view counter answers asynchronously, so it can land after
       this file has run. Read the ref at click time, never at load.
       Optional by contract (RWGStore SPEC "view_ref", T-21): a valid one
       becomes the Stripe session's client_reference_id, and a missing or
       malformed one is dropped there rather than refused. No ref, no key:
       attribution must never cost or delay a sale. */
    var viewRef = document.documentElement.dataset.rwgViewRef;
    if (typeof viewRef === 'string' && viewRef) body.view_ref = viewRef;

    showError('');
    els.pay.disabled = true;
    els.pay.textContent = 'Opening checkout…';

    if (typeof gtag === 'function') {
      gtag('event', 'begin_checkout', { items: [{ item_id: sel.bundle }] });
    }

    fetch(API + '/api/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        return { status: res.status, ok: res.ok, data: data };
      });
    }).then(function (r) {
      if (r.ok && r.data && r.data.url) {
        window.location.href = r.data.url;
        return;
      }
      resetPay();
      handleError(r.data || {});
    }).catch(function () {
      resetPay();
      showError('We could not reach the store. Check your connection and try again, or email ' + MAIL + '.');
    });
  }

  function resetPay() {
    els.pay.textContent = PAY_LABEL;
    els.pay.disabled = !ready();
  }

  function handleError(data) {
    var code = data.error;

    if (code === 'out_of_stock') {
      var name = (data.item && addon(data.item) && addon(data.item).name) || 'One of those playmats';
      var left = typeof data.remaining === 'number'
        ? (data.remaining === 0 ? ' There are none left.' : ' Only ' + data.remaining + ' left.')
        : '';
      reload(name + ' sold out while you were choosing.' + left + ' The counts below are up to date now.');
      return;
    }
    if (code === 'bundle_unavailable') {
      reload('That edition has just sold out. The list below is up to date now.');
      return;
    }
    if (code === 'no_game_unavailable') {
      reload('Add-ons are no longer sold on their own. You can still add them to a game.');
      return;
    }
    if (code === 'pickup_closed') {
      reload('Local pickup has closed. Choose shipping instead.');
      return;
    }
    if (code === 'checkout_unavailable') {
      showError('Ordering is temporarily unavailable. Email ' + MAIL + ' and we will take your order by hand.');
      return;
    }
    /* invalid_selection, invalid_region: the server rejected something this
       page should never have sent. Say nothing about the detail, which would
       only describe our own bug. */
    showError('Something went wrong putting that order together. Email ' + MAIL + ' and we will take it by hand.');
  }

  /* Refetch the catalog and rebuild, keeping whatever is still valid. */
  function reload(message) {
    var keep = { bundle: sel.bundle, addons: sel.addons, delivery: sel.delivery, region: sel.region };
    load(keep, message);
  }

  function restore(keep) {
    if (!keep) return;

    var b = bundle(keep.bundle);
    if (b && b.available) {
      sel.bundle = keep.bundle;
      var radio = root.querySelector('input[name="ord-bundle"][value="' + keep.bundle + '"]');
      if (radio) radio.checked = true;
    }

    Object.keys(keep.addons || {}).forEach(function (id) {
      if (keep.addons[id] && canAdd(id)) {
        sel.addons[id] = true;
        var box = root.querySelector('.omat[data-mat="' + id + '"] input');
        if (box) box.checked = true;
      }
    });

    if (keep.delivery === 'pickup' && (cat.pickup || {}).available) {
      sel.delivery = 'pickup';
      var pr = root.querySelector('input[name="ord-delivery"][value="pickup"]');
      if (pr) pr.checked = true;
    } else if (keep.delivery === 'ship' || keep.delivery === 'pickup') {
      sel.delivery = 'ship';
      var sr = root.querySelector('input[name="ord-delivery"][value="ship"]');
      if (sr) sr.checked = true;
      if (keep.region) {
        sel.region = keep.region;
        var rs = document.getElementById('ord-region');
        if (rs) rs.value = keep.region;
      }
    }
    /* The pickup confirmation is deliberately never restored. Anyone who
       gets here again has to tick it again. */
  }

  /* ---------- arriving from a QR code ----------

     A code printed on the Horde Bundle sign at the convention points at

       https://risingwarriorgames.com/zombieoverlord.html?bundle=horde#preorder

     and lands with that edition already chosen. This is not the kind of
     default the panel otherwise refuses: scanning the code on the sign in
     front of you is itself the choice, made in the physical world a second
     earlier. Everything that stops an accidental purchase is untouched.
     Delivery still has no default, the pickup confirmation is still
     required, and the total is still shown before the pay button works.

     ?src=<anything> is passed to analytics only, so several codes can point
     at the same edition and still be told apart afterwards.

     A printed code outlives the page it points at, so an unknown edition is
     ignored rather than treated as an error, and one that has sold out says
     so instead of silently selecting nothing. */

  function deepLink() {
    var q;
    try { q = new URLSearchParams(window.location.search); } catch (e) { return; }

    var want = q.get('bundle');
    var applied = false;

    if (want) {
      var b = bundle(want);
      if (b && b.available) {
        sel.bundle = want;
        var radio = root.querySelector('input[name="ord-bundle"][value="' + want + '"]');
        if (radio) radio.checked = true;
        showScan(b.name);
        applied = true;
      } else if (b) {
        showError(b.name + ' has sold out. Pick one of the others below.');
        applied = true;
      }
    }

    if (typeof gtag === 'function' && (want || q.get('src'))) {
      gtag('event', 'select_promotion', {
        promotion_id: q.get('src') || ('qr-' + (want || 'panel')),
        item_id: want || ''
      });
    }

    /* The browser scrolls to #preorder before this panel exists, so by the
       time it does the page has grown underneath and the anchor is no longer
       where the viewport was left. Put it back. */
    if (applied || window.location.hash === '#preorder') {
      var target = document.getElementById('preorder');
      if (target) {
        window.requestAnimationFrame(function () {
          /* html{scroll-behavior:smooth} turns this into an animated run down
             the whole page, which from a QR code is a long lurch past content
             the buyer never asked to see. A scan is an arrival, not a
             navigation, so it should land rather than travel. Set on the
             element and restored, so in-page anchor links keep their easing. */
          var html = document.documentElement;
          var prev = html.style.scrollBehavior;
          html.style.scrollBehavior = 'auto';
          target.scrollIntoView({ block: 'start' });
          html.style.scrollBehavior = prev;
        });
      }
    }
  }

  /* ---------- load ---------- */

  function load(keep, message) {
    root.innerHTML = '<p class="ord-boot">Loading the store…</p>';

    fetch(API + '/api/catalog', { headers: { Accept: 'application/json' } })
      .then(function (res) {
        if (!res.ok) throw new Error('catalog ' + res.status);
        return res.json();
      })
      .then(function (data) {
        if (!data || !data.bundles || !data.bundles.length) throw new Error('empty catalog');
        cat = data;
        /* One order everywhere: the rows, the close-up's prev/next and the
           order summary all read cat.addons. */
        cat.addons = orderAddons(cat.addons);
        sel = { bundle: null, addons: {}, delivery: null, region: null, confirm: false };
        step1Open = true;
        /* Delivery has no default while pickup is offered. With pickup off
           there is nothing to choose, so it starts as shipping. */
        if (!(cat.pickup || {}).available) sel.delivery = 'ship';
        root.innerHTML = panel();
        wire();
        if (keep) restore(keep); else deepLink();
        sync();
        rateTable();
        if (message) showError(message);
      })
      .catch(function () {
        down('The store is not responding right now.');
      });
  }

  load();

  /* Coming back from Stripe through the back button restores this page from
     the bfcache with the pay button still disabled and stock counts from
     before the order. Rebuild rather than hand back a stale panel. */
  window.addEventListener('pageshow', function (e) {
    if (e.persisted) load();
  });
})();
