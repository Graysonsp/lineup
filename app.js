/* Lineup screens. Reads data only through SceneData (data-source.js),
   does all money math through SceneBudget (budget.js), and uses the tested
   helpers in LineupUtils (lineup-utils.js). */
(function () {
  "use strict";
  var D = window.SceneData;
  var B = window.SceneBudget;
  var Social = window.SceneSocial;
  var U = window.LineupUtils;
  var main = document.getElementById("main");

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function uid() { return Math.random().toString(36).slice(2, 9); }

  // Browser storage is a convenience only; the app works if it's blocked.
  var store = {
    get: function (k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } }
  };
  var PLAN_KEY = "scene.plan.v1"; // older one-plan format, read once to carry plans over
  var LOC_KEY = "scene.area.v1";
  var HERE_KEY = "scene.here.v1"; // your spot from "Use my location", rounded to about 500 feet
  var LIBRARY_KEY = "scene.plans.v1"; // older saved plans, read once
  var PLANS_KEY = "scene.plans.v2";

  /* ---------- Constants ---------- */
  var CATS = { music: "Live music", sports: "Sports", shows: "Theater and comedy", arts: "Arts", food: "Food and drink", outdoors: "Outdoors", family: "Family" };
  var MOODS = [
    { id: "all", label: "All events", reason: null, test: function () { return true; } },
    { id: "music", label: "Hear live music", reason: "live music", test: function (e) { return e.category === "music" || e.tags.indexOf("jazz") !== -1; } },
    { id: "laugh", label: "Laugh a lot", reason: "comedy", test: function (e) { return e.tags.indexOf("comedy") !== -1; } },
    { id: "outside", label: "Get outside", reason: "outdoors", test: function (e) { return e.category === "outdoors" || e.tags.indexOf("walking tour") !== -1 || e.venue === "bandshell"; } },
    { id: "eat", label: "Eat and drink", reason: "food and drink", test: function (e) { return e.category === "food"; } },
    { id: "show", label: "See a show", reason: "a live show", test: function (e) { return e.category === "shows" || e.tags.indexOf("puppets") !== -1; } },
    { id: "cheer", label: "Cheer for a team", reason: "sports", test: function (e) { return e.category === "sports"; } },
    { id: "make", label: "Make something", reason: "hands-on", test: function (e) { return e.tags.indexOf("hands-on") !== -1; } },
    { id: "kids", label: "Bring the kids", reason: "good for kids", test: function (e) { return e.minAge === 0 && (["family", "sports", "outdoors", "arts"].indexOf(e.category) !== -1 || e.tags.indexOf("family") !== -1); } }
  ];
  var WHEN = { any: "Any day", tonight: "Tonight", tomorrow: "Tomorrow", weekend: "This weekend", custom: "Pick dates" };
  var PRICE_MAX = 55; // slider stops in dollars; the top stop means "any price"
  function priceLabel(c) { return c == null ? "Any price" : c === 0 ? "Free only" : "Up to " + B.formatMoney(c, D.currency); }
  var AGES = { all: "All ages only", "13": "Teens (13+) welcome", "18": "18+ is fine", "21": "21+ is fine" };
  var TYPES = { adult: "Adult", child: "Child", senior: "Senior", student: "Student" };
  var MODES = {
    drive: { label: "Drive", mph: 20, extra: 5, note: "assumes ~20 mph city driving plus ~5 min to park" },
    rideshare: { label: "Rideshare", mph: 20, extra: 8, note: "assumes ~20 mph plus ~8 min pickup wait" },
    transit: { label: "Bus", mph: 12, extra: 10, note: "assumes ~12 mph plus ~10 min walking and waiting" }
  };

  /* ---------- State ---------- */
  var S = {
    delOpen: false, delText: "",
    tab: "home",
    view: "list",
    events: { status: "loading", items: [], error: "" },
    meals: D.listMeals(),
    area: store.get(LOC_KEY) || "downtown",
    here: store.get(HERE_KEY),
    locNote: "",
    F: { mood: null, when: "any", from: "", to: "", cats: [], maxMi: null, maxPrice: null, age: null, q: "" },
    home: { mood: "music", max: 2500 },
    filtersOpen: window.matchMedia("(min-width: 900px)").matches,
    me: "m1",
    itin: "A",
    ob: 1,
    pd: null,
    inviteEvent: null,
    inviteSel: [],
    inviteNote: "",
    prevTab: "discover",
    inviteMode: "scene",
    shareOpen: false,
    planSel: null,
    ct: { q: "", sel: [], phone: [], msg: "", out: null },
    shared: null,
    errors: {}
  };
  // Every plan is built around one event. The older format held several
  // options per plan; each carries over as a plan around its main event.
  function carryOver() {
    var seen = {};
    return [store.get(PLAN_KEY)].concat(store.get(LIBRARY_KEY) || []).filter(Boolean).map(function (p) {
      var a = (p.itineraries || [])[0] || {}, first = (a.items || []).filter(function (i) { return i.kind === "event"; })[0];
      var evId = a.main || (first && first.ref) || (p.options || [])[0];
      if (!evId || seen[evId]) return null;
      seen[evId] = true;
      return { id: p.id || uid(), eventId: evId, dayOffset: p.dayOffset || 0, area: p.area || "downtown", currency: p.currency || "USD",
        budget: p.budget || { totalCents: null, perPersonCents: null }, transport: p.transport || "drive", members: p.members || [], createdAt: Date.now(),
        itineraries: [{ id: "A", main: evId, start: a.start || "17:00", items: a.items || [], overrides: a.overrides || {}, manualLines: a.manualLines || [], actuals: a.actuals || {}, extraActuals: a.extraActuals || [] }] };
    }).filter(Boolean);
  }
  // Drafts (plans nobody saved) are dropped between visits.
  var plans = U.plansOnLoad(store.get(PLANS_KEY) || carryOver());
  var plan = null; // the plan that's open, if any
  var evById = {};
  var mealById = {};
  S.meals.forEach(function (m) { mealById[m.id] = m; });

  function save() { store.set(PLANS_KEY, plans); }
  // A plan is a draft until someone taps Save plan.
  var isDraft = U.isDraft;
  function savedPlans() { return U.savedPlans(plans); }

  /* ---------- Formatting ---------- */
  var cur = function () { return (plan && plan.currency) || D.currency; };
  function money(c, est) { return B.formatMoney(c, cur(), { estimate: !!est }); }
  function toMin(hhmm) { var p = String(hhmm || "0:0").split(":"); return (+p[0]) * 60 + (+p[1] || 0); }
  function toHHMM(min) { var h = Math.floor(min / 60) % 24, m = min % 60; return (h < 10 ? "0" : "") + h + ":" + (m < 10 ? "0" : "") + m; }
  function fmtTime(min) { return new Date(2000, 0, 1, Math.floor(min / 60) % 24, min % 60).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); }
  function dayLabel(offset) {
    if (offset === 0) return "Today";
    if (offset === 1) return "Tomorrow";
    return D.dayStart(offset).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
  }
  function isoDate(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  function statusBadge(st) {
    var mark = { confirmed: "✓ ", estimate: "~ ", missing: "? ", manual: "✎ ", sample: "" }[st] || "";
    return '<span class="st st-' + st + '">' + mark + B.STATUSES[st] + "</span>";
  }
  function isEst(st) { return st === "estimate" || st === "sample"; }
  function member(id) { return plan ? plan.members.filter(function (m) { return m.id === id; })[0] : null; }
  function householdName(h) {
    var adults = plan.members.filter(function (m) { return m.household === h && m.kind !== "child"; }).map(function (m) { return m.name; });
    return adults.length ? adults.join(" and ") + (adults.length > 1 ? "\u2019s household" : "\u2019s household") : "no adult listed";
  }

  /* ---------- Discover logic ---------- */
  // Distances start from your real spot if you shared it, otherwise from the area you picked.
  function areaPoint() { return S.here || D.area(S.area); }
  function nearLabel() { return S.here ? "you" : D.area(S.area).name; }
  function distOf(e) { return D.distanceMi(areaPoint(), e.venueInfo); }
  function adultPrice(e) { return e.prices.adult != null ? e.prices.adult : Math.min.apply(null, Object.values(e.prices)); }

  function weekendOffsets() {
    var dow = D.dayStart(0).getDay();
    if (dow === 0) return [0];
    if (dow === 6) return [0, 1];
    var fri = 5 - dow;
    return [fri, fri + 1, fri + 2];
  }

  function matches(e, skip) {
    var F = S.F, s = toMin(e.start);
    if (skip !== "when") {
      if (F.when === "tonight" && !(e.dayOffset === 0 && s >= 17 * 60)) return false;
      if (F.when === "tomorrow" && e.dayOffset !== 1) return false;
      if (F.when === "weekend") {
        var w = weekendOffsets();
        if (w.indexOf(e.dayOffset) === -1) return false;
        if (D.dayStart(e.dayOffset).getDay() === 5 && s < 17 * 60) return false;
      }
      if (F.when === "custom") {
        var day = isoDate(e.date);
        if (F.from && day < F.from) return false;
        if (F.to && day > F.to) return false;
      }
    }
    if (F.mood && !moodById(F.mood).test(e)) return false;
    if (F.cats.length && F.cats.indexOf(e.category) === -1) return false;
    if (F.maxMi != null && distOf(e) > F.maxMi) return false;
    if (skip !== "price" && F.maxPrice != null && adultPrice(e) > F.maxPrice) return false;
    if (F.age === "all" && e.minAge !== 0) return false;
    if (F.age === "13" && e.minAge > 13) return false;
    if (F.age === "18" && e.minAge > 18) return false;
    if (F.q) {
      var hay = (e.title + " " + e.venueInfo.name + " " + e.tags.join(" ") + " " + CATS[e.category]).toLowerCase();
      if (hay.indexOf(F.q.toLowerCase()) === -1) return false;
    }
    return true;
  }
  function moodById(id) { return MOODS.filter(function (m) { return m.id === id; })[0]; }

  function reasons(e) {
    var r = [], mood = S.F.mood && moodById(S.F.mood), p = adultPrice(e);
    if (mood && mood.reason) r.push(mood.reason);
    if (S.F.cats.length) r.push(CATS[e.category].toLowerCase());
    if (p === 0) r.push("free entry");
    else if (p <= 2000) r.push("under $20");
    if (S.F.when !== "any") r.push({ tonight: "tonight", tomorrow: "tomorrow", weekend: "this weekend", custom: "in your dates" }[S.F.when]);
    if (S.F.age === "all") r.push("all ages");
    if (!mood && !S.F.cats.length && myLikes().indexOf(e.category) !== -1) r.unshift("you like " + CATS[e.category].toLowerCase());
    return r;
  }
  function score(e) {
    var mood = S.F.mood && moodById(S.F.mood);
    return (mood && mood.reason && mood.test(e) ? 4 : 0) + (myLikes().indexOf(e.category) !== -1 ? 2 : 0) + (e.local ? 2 : 0) + Math.max(0, 3 - distOf(e) / 2) + (adultPrice(e) <= 2000 ? 1 : 0) - e.dayOffset * 0.15;
  }

  function activeFilters() {
    var F = S.F, out = [];
    if (F.mood) out.push({ key: "mood", label: moodById(F.mood).label });
    if (F.when !== "any") out.push({ key: "when", label: F.when === "custom" ? "Dates: " + (F.from || "any") + " to " + (F.to || "any") : WHEN[F.when] });
    F.cats.forEach(function (c) { out.push({ key: "cat:" + c, label: CATS[c] }); });
    if (F.maxMi != null) out.push({ key: "maxMi", label: "Within " + F.maxMi + " mi" });
    if (F.maxPrice != null) out.push({ key: "maxPrice", label: priceLabel(F.maxPrice) });
    if (F.age) out.push({ key: "age", label: AGES[F.age] });
    if (F.q) out.push({ key: "q", label: "“" + F.q + "”" });
    return out;
  }
  function clearFilter(key) {
    var F = S.F;
    if (key === "mood") F.mood = null;
    else if (key === "when") { F.when = "any"; F.from = F.to = ""; }
    else if (key.indexOf("cat:") === 0) F.cats = F.cats.filter(function (c) { return c !== key.slice(4); });
    else if (key === "maxMi") F.maxMi = null;
    else F[key] = key === "q" ? "" : null;
  }

  /* ---------- Plan logic ---------- */
  function ticketLine(e) {
    return { id: "t", label: "Tickets", category: "tickets", kind: "perPerson", unitCents: e.prices, status: "sample" };
  }
  function personCap(m) {
    var caps = [plan.budget.perPersonCents, m.budgetCents].filter(function (c) { return c != null; });
    return caps.length ? Math.min.apply(null, caps) : null;
  }

  // Everything about one option that clashes with someone's needs.
  function conflicts(e) {
    var out = [], v = e.venueInfo, s = toMin(e.start), end = s + e.durationMin;
    plan.members.forEach(function (m) {
      if (m.kind === "child" && e.minAge > (m.age || 0)) out.push(m.name + " (" + m.age + ") is under the " + e.minAge + "+ age limit");
      if ((m.needs || []).indexOf("step-free") !== -1 && v.access.indexOf("step-free") === -1) out.push("Not listed as step-free, and " + m.name + " needs step-free access");
      if (m.availFrom && s < toMin(m.availFrom)) out.push("Starts " + fmtTime(s) + ", before " + m.name + " is free at " + fmtTime(toMin(m.availFrom)));
      if (m.availUntil && end > toMin(m.availUntil)) out.push("Ends " + fmtTime(end) + ", after " + m.name + "\u2019s " + fmtTime(toMin(m.availUntil)) + " cutoff");
    });
    var tickets = B.summarize([ticketLine(e)], plan.members);
    plan.members.forEach(function (m) {
      if (m.kind === "child") return;
      var cap = personCap(m), share = tickets.people[m.id].cents;
      if (cap != null && share > cap) out.push("Tickets alone are ~" + money(share) + " for " + m.name + (share !== B.lineTotal(Object.assign(ticketLine(e), { includes: [m.id] }), plan.members) ? " (with their household\u2019s kids)" : "") + ", over their " + money(cap) + " budget by ~" + money(share - cap));
    });
    if (e.dayOffset !== plan.dayOffset) out.push("It\u2019s on " + dayLabel(e.dayOffset) + ", not the plan day (" + dayLabel(plan.dayOffset) + ")");
    return out;
  }

  function placeOf(it) {
    if (it.kind === "event" && evById[it.ref]) return evById[it.ref].venueInfo;
    if (it.kind === "meal" && mealById[it.ref]) return mealById[it.ref].venueInfo;
    return null;
  }
  function durationOf(it) {
    if (it.kind === "event" && evById[it.ref]) return evById[it.ref].durationMin;
    if (it.kind === "meal") return it.durationMin || 75;
    return it.durationMin || 30;
  }
  function titleOf(it) {
    if (it.kind === "event" && evById[it.ref]) return evById[it.ref].title;
    if (it.kind === "meal" && mealById[it.ref]) return mealById[it.ref].name;
    return it.title || "Stop";
  }
  function travelMin(a, b) {
    var mode = MODES[plan.transport] || MODES.drive;
    var mi = D.distanceMi(a, b);
    return { mi: mi, min: mi === 0 ? 0 : Math.round(mi / mode.mph * 60) + mode.extra };
  }

  // Times and travel for each stop, starting from the plan's meeting area.
  function schedule(itin) {
    var cursor = toMin(itin.start), prev = D.area(plan.area), out = [], legs = [];
    itin.items.forEach(function (it) {
      var place = placeOf(it) || prev;
      var t = travelMin(prev, place);
      if (t.mi > 0) legs.push(t.mi);
      cursor += t.min;
      var start = cursor, warn = null, wait = 0;
      if (it.kind === "event" && evById[it.ref]) {
        var e = evById[it.ref], es = toMin(e.start);
        if (cursor <= es) { wait = es - cursor; start = es; }
        else warn = "You\u2019d arrive about " + (cursor - es) + " min after the " + fmtTime(es) + " start";
        if (e.dayOffset !== plan.dayOffset && e.id !== itin.main) warn = (warn ? warn + ". " : "") + "This event is on " + dayLabel(e.dayOffset) + ", not the plan day";
      }
      var end = start + durationOf(it);
      out.push({ it: it, start: start, end: end, travel: t, wait: wait, warn: warn, place: place });
      cursor = end;
      prev = place;
    });
    var home = travelMin(prev, D.area(plan.area));
    if (out.length && home.mi > 0) legs.push(home.mi);
    return { stops: out, legs: legs, home: home, end: cursor };
  }

  function itinById(id) { return plan ? plan.itineraries.filter(function (i) { return i.id === id; })[0] : null; }

  /* ---------- Budget lines for one itinerary ---------- */
  function priceBasis(prices) {
    return Object.keys(prices).map(function (k) { return TYPES[k] + " " + money(prices[k]); }).join(", ") + " (sample listing)";
  }
  function buildLines(itin) {
    var all = plan.members.map(function (m) { return m.id; });
    var n = plan.members.length, lines = [], sch = schedule(itin);
    itin.items.forEach(function (it) {
      if (it.kind === "event" && evById[it.ref]) {
        var e = evById[it.ref];
        // Kids under the age limit can't go, so they're left off this event's tickets by default.
        var tooYoung = plan.members.filter(function (m) { return m.kind === "child" && (m.age || 0) < e.minAge; });
        var allowed = all.filter(function (id) { return tooYoung.indexOf(member(id)) === -1; });
        var youngNote = tooYoung.length ? ". " + tooYoung.map(function (m) { return m.name; }).join(", ") + " left off (" + e.minAge + "+ event)" : "";
        lines.push({ id: it.id + ":tickets", label: e.title + " tickets", category: "tickets", kind: "perPerson", unitCents: e.prices, status: "sample",
          basis: priceBasis(e.prices) + (e.priceNote ? ". " + e.priceNote : "") + youngNote, defaultIncludes: allowed });
        if (e.feeCents) lines.push({ id: it.id + ":fees", label: e.title + " fees", category: "fees", kind: "perPerson", unitCents: { adult: e.feeCents }, status: "sample", basis: money(e.feeCents) + " per ticket (sample listing)", defaultIncludes: allowed });
        else if (e.feeUnknown) lines.push({ id: it.id + ":fees", label: e.title + " fees", category: "fees", kind: "shared", amountCents: null, status: "missing", basis: "The listing shows ticket fees but not the amount" });
      }
      if (it.kind === "meal" && mealById[it.ref]) {
        var m = mealById[it.ref];
        lines.push({ id: it.id + ":food", label: "Meal at " + m.name, category: "food", kind: "perPerson", unitCents: { adult: m.adultCents, child: m.childCents }, status: "estimate",
          basis: "~" + money(m.adultCents) + "/adult, ~" + money(m.childCents) + "/child before tip" });
      }
    });

    if (itin.items.length) {
      var cars = Math.ceil(n / 4) || 1;
      var miles = Math.round(sch.legs.reduce(function (a, b) { return a + b; }, 0) * 10) / 10;
      var rides = sch.legs.length;
      var carsText = cars + (cars === 1 ? " car" : " cars");
      if (plan.transport === "drive") {
        var seen = {}, parking = 0;
        itin.items.forEach(function (it) {
          var p = placeOf(it);
          if (it.kind === "event" && p && !seen[p.id]) { seen[p.id] = 1; parking += p.parkingCents; }
        });
        lines.push({ id: "parking", label: "Parking", category: "parking", kind: "shared", amountCents: parking * cars, status: "sample",
          basis: parking ? "Venue lot rates (sample) × " + carsText : "Free or street parking at these venues (sample)" });
        lines.push({ id: "fuel", label: "Gas", category: "travel", kind: "shared", amountCents: Math.round(miles * 14) * cars, status: "estimate",
          basis: "~" + miles + " mi per car × " + carsText + ", at 25 mpg and ~$3.50/gal" });
      } else if (plan.transport === "rideshare") {
        var cost = sch.legs.reduce(function (a, mi) { return a + 300 + Math.round(200 * mi); }, 0) * cars;
        lines.push({ id: "ride", label: "Rideshare", category: "travel", kind: "shared", amountCents: cost, status: "estimate",
          basis: "~$3 + $2/mi per ride, " + rides + " rides × " + carsText });
      } else {
        lines.push({ id: "bus", label: "Bus fares", category: "travel", kind: "perPerson", unitCents: { adult: 200 * rides, child: 100 * rides }, status: "estimate",
          basis: "Assumed $2 adult, $1 child per ride, " + rides + " rides" });
      }
    }

    (itin.manualLines || []).forEach(function (l) {
      lines.push({ id: l.id, label: l.label, category: l.category, kind: "shared", amountCents: l.amountCents, status: l.amountCents == null ? "missing" : "manual",
        basis: l.amountCents == null ? "Amount not entered yet" : "Entered by your group", manual: true });
    });

    lines.forEach(function (l) {
      var o = (itin.overrides || {})[l.id] || {};
      l.includes = (o.includes || l.defaultIncludes || all).filter(function (id) { return member(id); });
      if (l.kind === "shared") l.split = o.split || { mode: "even" };
    });

    // Estimated tax: each person pays the rate on their own tickets and food.
    var pct = taxPct(), tax = U.taxShares(lines, plan.members, pct, B.splitLine);
    if (tax.baseCents > 0) {
      lines.push({ id: "tax", label: "Estimated tax", category: "taxes", kind: "shared", amountCents: tax.totalCents, status: "estimate", locked: true,
        basis: "~" + pct + "% on tickets and food. Charleston-area sales tax is about 9%; restaurants often add more, and some ticket prices already include it",
        includes: Object.keys(tax.values), split: { mode: "amount", values: tax.values } });
    }
    return lines;
  }

  function taxPct() { return plan.taxPct == null ? U.DEFAULT_TAX_PCT : plan.taxPct; }

  function budgetFor(itin) {
    var lines = buildLines(itin);
    var sum = B.summarize(lines, plan.members);
    var lim = B.checkLimits(sum, plan.members, plan.budget);
    return { lines: lines, sum: sum, lim: lim };
  }

  /* ---------- Views ---------- */
  var lastTab = null;
  function render() {
    var a = document.activeElement, focusId = a && a.id, sel = a && a.selectionStart;
    var openDetails = Array.prototype.map.call(main.querySelectorAll("details[open][id]"), function (d) { return d.id; });
    // Redrawing the same screen keeps the page and any scrolling panels exactly where they were.
    var sameScreen = S.tab === lastTab, pageY = window.scrollY, panels = {};
    Array.prototype.forEach.call(main.querySelectorAll("[data-keep-scroll][id]"), function (el) { panels[el.id] = [el.scrollTop, el.scrollLeft]; });
    main.style.minHeight = "";
    if (S.events.status === "ready") plans.forEach(syncPeople);
    if (S.tab !== "plans") S.planSel = null; // select mode ends when you leave My plans
    if (S.tab !== "friends") S.delOpen = false;
    var views = { home: viewHome, discover: viewDiscover, welcome: viewWelcome, profile: viewProfile, friends: viewFriends, inbox: viewInbox };
    var planViews = { plans: viewPlans, planView: viewPlanPage, invite: viewInvite, shared: viewShared };
    main.innerHTML = views[S.tab] ? views[S.tab]() : S.events.status !== "ready" ? viewWaiting() : (planViews[S.tab] || viewPlans)();
    openDetails.forEach(function (id) { var d = document.getElementById(id); if (d && id !== "moreFilters" && id !== "optManage") d.open = true; });
    if (sameScreen) {
      Object.keys(panels).forEach(function (id) { var el = document.getElementById(id); if (el) { el.scrollTop = panels[id][0]; el.scrollLeft = panels[id][1]; } });
      // If fewer results made the page shorter, hold its height so the view doesn't jump up.
      var needed = pageY + window.innerHeight - (document.documentElement.scrollHeight - main.offsetHeight);
      if (main.offsetHeight < needed) main.style.minHeight = needed + "px";
      window.scrollTo(window.scrollX, pageY);
    }
    lastTab = S.tab;
    if (S.tab === "discover" && S.view === "map") mountMap(S.mapEvents || []);
    if (focusId) {
      var el = document.getElementById(focusId);
      if (el) { el.focus({ preventScroll: true }); try { if (sel != null && el.setSelectionRange) el.setSelectionRange(sel, sel); } catch (e) { /* not a text input */ } }
    }
    document.body.classList.toggle("on-home", S.tab === "home");
    document.body.classList.toggle("no-tabs", S.tab === "home" || S.tab === "welcome" || S.tab === "shared");
    var shown = S.tab === "invite" ? S.prevTab : S.tab;
    var current = shown === "profile" ? "friends" : shown === "planView" || shown === "contacts" ? "plans" : shown;
    document.querySelectorAll(".tab").forEach(function (t) {
      if (t.dataset.tab === current) t.setAttribute("aria-current", "page"); else t.removeAttribute("aria-current");
    });
    var count = document.getElementById("planCount");
    var nSaved = savedPlans().length;
    count.textContent = nSaved || "";
    count.setAttribute("aria-label", nSaved + (nSaved === 1 ? " plan" : " plans"));
    document.getElementById("locBtn").innerHTML = S.here ? "Near you" : '<span class="hide-sm">Near </span>' + esc(D.area(S.area).name);
    updateBell();
    // Opening the inbox marks everything read once it's been shown.
    if (S.tab === "inbox" && Social.unread()) { Social.markAllRead(); updateBell(); }
  }

  // Plan and Budget need event details, so they wait for the events to load.
  function viewWaiting() {
    if (S.events.status === "error") return '<div class="state" role="alert"><h3>Couldn’t load events</h3><p class="muted small">' + esc(S.events.error) + '</p><button class="btn btn-primary" data-act="retry">Try again</button></div>';
    return '<h2>Loading your plan…</h2><div class="list" style="margin-top:12px" aria-hidden="true"><div class="skeleton"></div></div>';
  }

  /* A price slider in $5 steps. The top stop means any price. */
  function priceSlider(id, cents, label) {
    var v = cents == null ? PRICE_MAX : Math.round(cents / 100);
    return '<div class="slider"><div class="slider-head"><label for="' + id + '">' + label + '</label><output id="' + id + 'Out" for="' + id + '">' + priceLabel(cents) + "</output></div>" +
      '<input type="range" id="' + id + '" min="0" max="' + PRICE_MAX + '" step="5" value="' + v + '" aria-valuetext="' + priceLabel(cents) + '">' +
      ticks(PRICE_MAX, [[0, "Free"], [25, "$25"], [50, "$50"], [PRICE_MAX, "Any"]]) + "</div>";
  }
  // Tick labels placed where their value sits on the track (the thumb is 30px wide).
  function ticks(max, list) {
    return '<div class="ticks" aria-hidden="true">' + list.map(function (t) {
      var f = t[0] / max;
      return '<span style="left:calc(' + (f * 100) + '% + ' + (15 - f * 30) + 'px)">' + t[1] + "</span>";
    }).join("") + "</div>";
  }
  function sliderCents(el) { return +el.value >= PRICE_MAX ? null : +el.value * 100; }
  function setSliderText(el, cents) {
    var out = document.getElementById(el.id + "Out");
    if (out) out.textContent = priceLabel(cents);
    el.setAttribute("aria-valuetext", priceLabel(cents));
  }

  /* ---------- Home ---------- */
  function homeList() {
    var mood = moodById(S.home.mood);
    return S.events.items.filter(function (e) {
      return e.dayOffset <= 7 && mood.test(e) && (S.home.max == null || adultPrice(e) <= S.home.max);
    }).sort(function (a, b) {
      return ((b.local ? 2 : 0) - distOf(b) / 2 - b.dayOffset * 0.2) - ((a.local ? 2 : 0) - distOf(a) / 2 - a.dayOffset * 0.2);
    });
  }
  function homePicks() {
    if (S.events.status === "loading") return '<div class="posters" aria-hidden="true"><div class="skeleton" style="aspect-ratio:4/5;height:auto"></div><div class="skeleton" style="aspect-ratio:4/5;height:auto"></div><div class="skeleton" style="aspect-ratio:4/5;height:auto"></div></div>';
    if (S.events.status === "error") return '<div class="state" role="alert"><h3>Couldn’t load events</h3><button class="btn btn-primary" data-act="retry">Try again</button></div>';
    var list = homeList(), mood = moodById(S.home.mood);
    var h = '<p class="kicker" style="color:var(--soft)">' + list.length + (list.length === 1 ? " match" : " matches") + " in the next week</p>";
    if (!list.length) return h + '<div class="state"><h3>Nothing at that price</h3><p class="muted">Slide the price up a little, or try another mood.</p></div>';
    h += '<ul class="posters">' + list.slice(0, 3).map(function (e) {
      var p = adultPrice(e), why = [mood.reason, p === 0 ? "free entry" : p <= 2000 ? "under $20" : null, distOf(e) <= 3 ? distOf(e) + " mi away" : null].filter(Boolean);
      return '<li class="poster">' + imageSlot(e.id, "c-" + e.category, e.title) +
        '<p class="card-meta"><span>' + dayLabel(e.dayOffset) + '</span><span class="price">' + (p === 0 ? "Free" : money(p)) + "</span></p>" +
        "<strong>" + esc(e.title) + '</strong><span class="small muted">' + esc(e.venueInfo.name) + "</span>" +
        (why.length ? '<p class="small" style="margin:6px 0 0;color:var(--orange)">' + esc(why.join(" · ")) + "</p>" : "") + "</li>";
    }).join("") + "</ul>";
    return h + '<button class="btn btn-primary" style="margin-top:16px;width:100%" data-act="homeSeeAll">See all ' + list.length + " in Discover</button>";
  }

  // Your next plan, or a nudge to make one.
  function homePlanCard() {
    if (S.events.status !== "ready") return '<div class="skeleton" aria-hidden="true"></div>';
    var next = sortedPlans()[0];
    if (!next) return '<div class="group-card"><p class="kicker" style="margin:0">Your plans</p><h3>Nothing planned yet</h3><p class="muted">Find an event, tap Plan this, and invite your friends.</p><button class="btn btn-primary" data-act="tab" data-tab="discover">Find an event</button></div>';
    var e = evById[next.eventId];
    return '<div class="group-card"><p class="kicker" style="margin:0">Your next plan</p><h3>' + esc(e.title) + '</h3><p class="small muted">' + dayLabel(e.dayOffset) + " " + fmtTime(toMin(e.start)) + " \u00B7 " + esc(e.venueInfo.name) + "</p>" +
      '<p class="tally">' + whoText(next) + '</p><button class="btn btn-primary" data-act="openPlan" data-id="' + next.id + '">Open plan</button></div>';
  }

  function viewHome() {
    var tonight = S.events.status === "ready" ? S.events.items.filter(function (e) { return e.dayOffset === 0; }).length : 0;
    var h = '<section class="hero dark bleed bleed-pad" aria-labelledby="heroHead"><div class="hero-copy">' +
      '<p class="hero-live">' + ((Social.profile() || {}).name ? "Hi " + esc(firstName(Social.profile().name)) + " \u00B7 tonight in " : "Tonight in ") + esc(D.city) + (tonight ? " · " + tonight + " things on" : "") + "</p>" +
      '<h1 id="heroHead">What do you feel like <span class="hl">doing?</span></h1>' +
      '<p class="lead" style="margin-top:22px">Lineup finds things to do nearby, from big games to tiny gigs. Pick one, make it a plan, and bring your friends along.</p>' +
      '<div class="ctas" style="margin-top:26px"><button class="btn btn-primary" data-act="tab" data-tab="discover">Start exploring</button><button class="btn" data-act="tab" data-tab="plans">My plans</button></div>' +
      '<p class="small" style="margin-top:20px"><a href="#tryHead" data-act="toTry">Try it right here ↓</a></p></div>' +
      '<div class="collage">' + imageSlot("hero-1", "c-hero c1", "A pickleball player lunging for a shot at the net") + imageSlot("hero-2", "c-music c2", "A concert crowd with hands raised under blue stage lights") + imageSlot("hero-3", "c-arts c3", "A mother and daughter buying eggs at a farmers market") + "</div></section>";

    var words = ["Live music", "Comedy", "Roller derby", "Night markets", "Lantern walks", "Sunset paddles", "Gallery nights", "Jazz brunch", "Trivia", "Bluegrass", "Puppet shows"];
    h += '<div class="ticker bleed" aria-hidden="true"><div class="ticker-track">' + words.concat(words).map(function (w) { return "<span>" + w + "</span>"; }).join("") + "</div></div>";

    h += '<section class="band" style="border-top:0" aria-labelledby="tryHead"><div class="try"><div><p class="kicker">Try it</p><h2 id="tryHead" tabindex="-1">Pick a mood. Set a price.</h2>' +
      '<p class="muted">No typing, no artist names. Start from how you feel, then drag the price and watch the picks change.</p>' +
      '<div class="row" role="group" aria-label="Pick a mood" style="margin-top:18px">' + MOODS.filter(function (m) { return m.reason; }).map(function (m) {
        return '<button class="chip mood-mini" id="hm-' + m.id + '" data-act="homeMood" data-id="' + m.id + '" aria-pressed="' + (S.home.mood === m.id) + '">' + esc(m.label) + "</button>";
      }).join("") + "</div>" +
      priceSlider("hPrice", S.home.max, "Spend up to (per adult)") +
      '</div><div id="homePicks" aria-live="polite">' + homePicks() + "</div></div></section>";

    h += '<section class="band dark bleed bleed-pad" aria-labelledby="planBandHead"><div class="plan-band"><div><p class="kicker">Plan it together</p><h2 id="planBandHead">See it. Plan it. Bring people.</h2>' +
      '<p class="muted">Tap Plan this on any event and it becomes your plan. Invite friends and get a notification when they say yes. Add a place to eat nearby, or keep it simple. Lineup shows the time, travel, and what it might cost.</p>' +
      '<button class="btn" style="margin-top:12px" data-act="tab" data-tab="plans">My plans</button></div>' + homePlanCard() + "</div></section>";

    h += '<section class="band" aria-labelledby="howHead"><p class="kicker">How it works</p><h2 id="howHead">From “what now?” to a plan</h2><ol class="steps">' +
      '<li class="step"><h3>Find something</h3><p>Pick a mood, a day, and a price. Every pick says why it matched, and small local events get a fair shot next to the big ones.</p><button class="linkish" data-act="tab" data-tab="discover">Browse events</button></li>' +
      '<li class="step"><h3>Make it a plan</h3><p>Tap Plan this on an event you like. Add a place to eat or something else nearby, or leave it at just the event.</p><button class="linkish" data-act="tab" data-tab="plans">See your plans</button></li>' +
      '<li class="step"><h3>Bring your people</h3><p>Invite friends and get a notification when they say yes. Lineup estimates the cost and each person\u2019s share.</p><button class="linkish" data-act="tab" data-tab="friends">Find friends</button></li></ol></section>';

    if (S.events.status === "ready") {
      h += '<section class="band" aria-labelledby="onHead"><p class="kicker">This week in ' + esc(D.city) + '</p><h2 id="onHead">What’s on</h2><div class="tiles">' + Object.keys(CATS).map(function (c) {
        var n = S.events.items.filter(function (e) { return e.category === c && e.dayOffset <= 7; }).length;
        return '<button class="tile" data-act="homeCat" data-id="' + c + '">' + imageSlot("cat-" + c, "c-" + c, "") + '<span class="tile-text"><strong>' + CATS[c] + '</strong><span class="small">' + n + (n === 1 ? " event" : " events") + "</span></span></button>";
      }).join("") + "</div></section>";
    }

    h += '<section class="band" aria-labelledby="honestHead"><p class="kicker">Honest numbers</p><h2 id="honestHead">Every price says how sure it is</h2><ul class="legend">' +
      "<li>" + statusBadge("confirmed") + "<span>From a live or official source at a known time. None yet, because no live sources are connected.</span></li>" +
      "<li>" + statusBadge("estimate") + "<span>Worked out from an assumption, and the assumption is shown with it.</span></li>" +
      "<li>" + statusBadge("missing") + "<span>A cost we know about but can’t put a number on yet. Totals that include it say so.</span></li>" +
      "<li>" + statusBadge("manual") + "<span>Entered by someone in your group.</span></li>" +
      "<li>" + statusBadge("sample") + "<span>Demo data, like every event and price in this preview.</span></li></ul>" +
      '<p class="note" style="margin-top:22px">Lineup is a planning tool. It estimates and splits costs, but it doesn’t take payments or connect to any accounts.</p>' +
      '<button class="btn btn-primary" style="margin-top:22px" data-act="tab" data-tab="discover">Start exploring</button></section>';
    return h;
  }

  /* ---------- Discover ---------- */
  function viewDiscover() {
    var F = S.F, h = '<div class="layout layout-discover"><aside class="sticky" id="filterSide" data-keep-scroll aria-label="What and when">';
    h += '<p class="kicker">' + esc(D.city) + ", SC \u00B7 sample events</p>";
    h += '<h1>What do you feel like <span class="hl">doing?</span></h1>';
    h += '<div class="scroll-row mood-row" id="moodRow" data-keep-scroll role="group" aria-label="Pick a mood">' + MOODS.map(function (m) {
      return '<button class="chip" id="mood-' + m.id + '" data-act="mood" data-id="' + m.id + '" aria-pressed="' + (m.id === "all" ? !activeFilters().length : F.mood === m.id) + '">' + esc(m.label) + "</button>";
    }).join("") + "</div>";

    h += '<div style="margin-top:10px"><div class="scroll-row" id="whenRow" data-keep-scroll role="group" aria-label="When">' + Object.keys(WHEN).map(function (k) {
      return '<button class="chip" id="when-' + k + '" data-act="when" data-id="' + k + '" aria-pressed="' + (F.when === k) + '">' + WHEN[k] + "</button>";
    }).join("") + "</div>";
    if (F.when === "custom") {
      var today = isoDate(D.dayStart(0));
      h += '<div class="two" style="margin-top:8px"><div class="field"><label for="fFrom">From</label><input type="date" id="fFrom" data-change="from" min="' + today + '" value="' + esc(F.from) + '"></div>' +
        '<div class="field"><label for="fTo">To</label><input type="date" id="fTo" data-change="to" min="' + (F.from || today) + '" value="' + esc(F.to) + '"></div></div>';
    }
    var inPanel = (F.maxPrice != null) + F.cats.length + (F.maxMi != null) + !!F.age + !!F.q;
    h += '<details class="panel" id="moreFilters"' + (S.filtersOpen ? " open" : "") + "><summary>Filters" + (inPanel ? " \u00B7 " + inPanel + " on" : "") + '</summary><div class="panel-body">';
    h += priceSlider("fPrice", F.maxPrice, "Price per adult");
    h += '<div class="field"><label for="fQ">Search (optional)</label><input type="search" id="fQ" data-change="q" placeholder="Band, venue, or kind of event" value="' + esc(F.q) + '"></div>';
    h += '<fieldset><legend>Category</legend><div class="row">' + Object.keys(CATS).map(function (c) {
      return '<button class="chip" id="cat-' + c + '" data-act="cat" data-id="' + c + '" aria-pressed="' + (F.cats.indexOf(c) !== -1) + '">' + CATS[c] + "</button>";
    }).join("") + "</div></fieldset>";
    h += '<div class="two"><div class="field"><label for="fDist">Distance</label><select id="fDist" data-change="maxMi">' +
      opt("", "Any distance", F.maxMi == null) + [1, 3, 5, 10].map(function (d) { return opt(d, "Within " + d + " mi", F.maxMi === d); }).join("") + "</select></div>" +
      '<div class="field"><label for="fAge">Who’s coming</label><select id="fAge" data-change="age">' + opt("", "Any age limit", !F.age) +
      Object.keys(AGES).map(function (a) { return opt(a, AGES[a], F.age === a); }).join("") + "</select></div></div>";
    h += "</div></details>";

    var act = activeFilters();
    if (act.length) {
      h += '<div class="active-bar" aria-label="Filters on">' + act.map(function (f) {
        return '<button class="active-chip" data-act="clear" data-id="' + esc(f.key) + '" aria-label="Remove filter: ' + esc(f.label) + '">' + esc(f.label) + ' <span aria-hidden="true">×</span></button>';
      }).join("") + '<button class="linkish" data-act="reset">Reset all</button></div>';
    }
    h += "</div></aside>";

    h += '<section class="sec" aria-labelledby="resultsHead">';
    if (S.events.status === "loading") {
      h += '<h2 id="resultsHead">Finding things to do…</h2><div class="list cards" style="margin-top:12px" aria-hidden="true"><div class="skeleton"></div><div class="skeleton"></div></div>';
    } else if (S.events.status === "error") {
      h += '<h2 id="resultsHead" class="sr-only">Results</h2><div class="state" role="alert"><h3>Couldn’t load events</h3><p class="muted small">' + esc(S.events.error) + '</p><button class="btn btn-primary" data-act="retry">Try again</button></div>';
    } else {
      // Everything that passes the other filters; the price slider only dims or splits these.
      var base = S.events.items.filter(function (e) { return matches(e, "price"); }).sort(function (a, b) { return score(b) - score(a) || a.dayOffset - b.dayOffset || toMin(a.start) - toMin(b.start); });
      var within = base.filter(function (e) { return F.maxPrice == null || adultPrice(e) <= F.maxPrice; });
      var over = base.filter(function (e) { return within.indexOf(e) === -1; });
      var title = F.mood || act.length ? "Picked for you" : "Coming up near " + nearLabel();
      h += '<div class="sec-head"><h2 id="resultsHead">' + title + '</h2><p class="muted small" id="resultCount" role="status" aria-live="polite" style="margin:0">' + countText(within.length, over.length) + "</p></div>";
      h += '<div class="seg view-switch" role="group" aria-label="Show results as"><button data-act="view" data-id="list" aria-pressed="' + (S.view !== "map") + '">List</button><button data-act="view" data-id="map" aria-pressed="' + (S.view === "map") + '">Map</button></div>';
      S.mapEvents = within;
      if (S.view === "map" && base.length) {
        h += '<div id="map" class="map" role="region" aria-label="Map of ' + within.length + ' events"><p class="map-msg">Loading the map\u2026</p></div>' +
          '<p class="small muted" style="margin:8px 0 0">Tap a pin to see what\u2019s on there. Venues are made up, so pins mark the neighborhood, not a real address.' + (over.length ? " Events over your price aren\u2019t pinned." : "") + "</p>";
      } else if (!base.length) {
        var whenOnly = S.events.items.filter(function (e) { return matches(e, "when"); }).length;
        h += '<div class="state"><h3>Nothing matches these filters</h3><p class="muted">Try a wider distance' + (whenOnly ? " or another day (" + whenOnly + " match on other days)" : " or fewer filters") + '.</p><button class="btn" data-act="reset">Reset filters</button></div>';
      } else {
        if (!within.length) h += '<div class="state"><h3>Nothing at this price</h3><p class="muted">Slide the price up to see the ' + over.length + " below.</p></div>";
        else h += '<ul class="list cards">' + within.map(function (e) { return eventCard(e, false); }).join("") + "</ul>";
        if (over.length) h += '<h3 class="over-head">Over your price (' + over.length + ')</h3><ul class="list cards">' + over.map(function (e) { return eventCard(e, true); }).join("") + "</ul>";
      }
    }
    h += "</section></div>";
    h += '<footer class="fine">The neighborhoods are real parts of Charleston, but every event, venue, and price here is made up for the demo. Nothing is a live listing, and ticket availability isn’t known. Map pins mark the neighborhood, not a real address. Map images by Esri. <a href="privacy.html">Privacy</a> · <a href="terms.html">Terms</a></footer>';
    return h;
  }
  function countText(n, over) {
    return n + (n === 1 ? " event" : " events") + (over ? " · " + over + " over your price" : "");
  }
  // While the slider moves, dim cards in place; on release, render() regroups them.
  function dimByPrice(cents) {
    var n = 0, over = 0;
    main.querySelectorAll(".card[data-price]").forEach(function (c) {
      var out = cents != null && +c.dataset.price > cents;
      c.classList.toggle("priced-out", out);
      if (out) over++; else n++;
    });
    var rc = document.getElementById("resultCount");
    if (rc) rc.textContent = countText(n, over);
  }
  /* An image slot: the photo if one is listed in sample-data.js (images),
     otherwise a solid color block that names the file it expects. */
  function imageSlot(key, cls, alt) {
    var src = D.image(key);
    if (src) return '<div class="img ' + cls + '"><img src="' + esc(src) + '" alt="' + esc(alt) + '" loading="lazy"></div>';
    return '<div class="img ' + cls + '"' + (alt ? ' role="img" aria-label="Photo coming soon: ' + esc(alt) + '"' : "") + '><span class="path" aria-hidden="true">images/' + esc(key) + ".jpg</span></div>";
  }
  function opt(v, label, selected) { return '<option value="' + esc(v) + '"' + (selected ? " selected" : "") + ">" + esc(label) + "</option>"; }

  function eventCard(e, pricedOut) {
    var p = adultPrice(e), mine = planFor(e.id), r = reasons(e), d = distOf(e);
    var h = '<li class="card' + (e.local ? " local" : "") + (pricedOut ? " priced-out" : "") + '" data-price="' + p + '">';
    if (e.local) h += '<span class="tag-local">Local pick</span>';
    h += imageSlot(e.id, "c-" + e.category, e.title) + '<div class="card-body">';
    h += '<p class="card-meta"><span>' + esc(CATS[e.category]) + " · " + dayLabel(e.dayOffset) + " " + fmtTime(toMin(e.start)).replace(" ", "\u00A0") + '</span><span class="price">' + (p === 0 ? "Free" : money(p)) + "</span></p>";
    h += "<h3>" + esc(e.title) + "</h3>";
    h += '<p class="where">' + esc(e.venueInfo.name) + " · " + esc(D.area(e.venueInfo.area).name) + " · " + d + "\u00A0mi</p>";
    if (r.length) h += '<p class="why">' + esc(r.join(" \u00B7 ")) + "</p>";
    var rep = Social.repliesFor(e.id), invited = Object.keys(rep);
    if (invited.length) h += '<p class="small invited">' + invited.map(function (pid) { return esc(firstName(Social.person(pid).name)) + " " + { going: "is going", declined: "can\u2019t go", waiting: "invited" }[rep[pid]]; }).join(" \u00B7 ") + "</p>";
    h += '<div class="card-actions">' + (mine
      ? '<button class="btn btn-ink" id="plan-' + e.id + '" data-act="openPlan" data-id="' + mine.id + '">View your plan</button>'
      : '<button class="btn btn-primary" id="plan-' + e.id + '" data-act="planThis" data-id="' + e.id + '" aria-label="Plan this: ' + esc(e.title) + '">Plan this</button>') + "</div>";
    h += eventDetails(e, "more");
    return h + "</div></li>";
  }

  // Prices, fees, parking, and access for one event, in a collapsible panel.
  function eventDetails(e, prefix) {
    var h = '<details class="more" id="' + prefix + "-" + e.id + '"><summary>Details and prices</summary>';
    if (prefix === "more") h += "<p>" + esc(e.blurb) + "</p>";
    h += '<table class="price-table"><thead><tr><th scope="col">Ticket</th><th scope="col" class="num">Price</th><th scope="col">Status</th></tr></thead><tbody>' +
      Object.keys(e.prices).map(function (k) { return "<tr><td>" + TYPES[k] + '</td><td class="num">' + (e.prices[k] === 0 ? "Free" : money(e.prices[k])) + "</td><td>" + statusBadge("sample") + "</td></tr>"; }).join("") +
      "<tr><td>Fees</td><td class=\"num\">" + (e.feeCents ? money(e.feeCents) + " each" : e.feeUnknown ? "Unknown" : "None listed") + "</td><td>" + (e.feeUnknown ? statusBadge("missing") : statusBadge("sample")) + "</td></tr>" +
      "<tr><td>Parking</td><td class=\"num\">" + (e.venueInfo.parkingCents ? money(e.venueInfo.parkingCents) + "/car" : "Free or street") + "</td><td>" + statusBadge("sample") + "</td></tr>" +
      "</tbody></table>";
    if (e.priceNote) h += '<p class="small muted">' + esc(e.priceNote) + ".</p>";
    h += '<p class="small muted">' + (e.minAge ? "Ages " + e.minAge + "+" : "All ages") + ". Access: " + (e.venueInfo.access.length ? e.venueInfo.access.map(function (a) { return a === "step-free" ? "step-free entry" : "accessible seating"; }).join(", ") : "no access details listed") + ". Taxes aren\u2019t listed.</p>";
    return h + "</details>";
  }

  /* ---------- Map (Discover) ----------
     Real streets from OpenStreetMap, drawn with the Leaflet library. Both load
     only when someone opens the map, so the rest of Lineup works offline. */
  var leafletReady = null, mapState = null;
  function loadLeaflet() {
    if (window.L) return Promise.resolve(window.L);
    if (leafletReady) return leafletReady;
    leafletReady = new Promise(function (resolve, reject) {
      var css = document.createElement("link");
      css.rel = "stylesheet"; css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
      css.integrity = "sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY="; css.crossOrigin = "";
      document.head.appendChild(css);
      var js = document.createElement("script");
      js.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
      js.integrity = "sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo="; js.crossOrigin = "";
      js.onload = function () { resolve(window.L); };
      js.onerror = function () { leafletReady = null; reject(new Error("map library didn't load")); };
      document.head.appendChild(js);
    });
    return leafletReady;
  }
  function mapPopup(v, list) {
    return '<div class="map-pop"><strong>' + esc(v.name) + '</strong><div class="small muted">' + esc(D.area(v.area).name) + " · " + D.distanceMi(areaPoint(), v) + " mi away</div><ul>" +
      list.map(function (e) {
        var mine = planFor(e.id) && !isDraft(planFor(e.id));
        return "<li><div><strong>" + esc(e.title) + '</strong><div class="small">' + dayLabel(e.dayOffset) + " " + fmtTime(toMin(e.start)) + " · " + (adultPrice(e) === 0 ? "Free" : money(adultPrice(e))) + "</div></div>" +
          '<button class="btn btn-sm' + (mine ? "" : " btn-primary") + '" data-act="planThis" data-id="' + e.id + '">' + (mine ? "View your plan" : "Plan this") + "</button></li>";
      }).join("") + "</ul></div>";
  }
  function mountMap(list) {
    var el = document.getElementById("map");
    if (!el) return;
    loadLeaflet().then(function (L) {
      if (!document.body.contains(el)) return; // the page was redrawn while loading
      el.innerHTML = "";
      var map = L.map(el, { scrollWheelZoom: false, zoomControl: true });
      // Street map images from Esri's World Street Map (free, no key). OpenStreetMap's
      // own tile server showed "Access blocked" on some browsers and devices, and
      // CARTO's free tiles now need a key.
      L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}", {
        maxZoom: 19,
        attribution: 'Map &copy; <a href="https://www.esri.com" target="_blank" rel="noopener">Esri</a> and its data providers'
      }).addTo(map);
      var byVenue = {}, points = [];
      list.forEach(function (e) { (byVenue[e.venueInfo.id] = byVenue[e.venueInfo.id] || []).push(e); });
      Object.keys(byVenue).forEach(function (vid) {
        var evs = byVenue[vid], v = evs[0].venueInfo, ll = U.gridToLatLon(v);
        points.push([ll.lat, ll.lon]);
        L.marker([ll.lat, ll.lon], {
          title: v.name + ": " + evs.length + (evs.length === 1 ? " event" : " events"), alt: v.name, riseOnHover: true,
          icon: L.divIcon({ className: "pin", html: "<span>" + evs.length + "</span>", iconSize: [32, 32], iconAnchor: [16, 16], popupAnchor: [0, -14] })
        }).addTo(map).bindPopup(mapPopup(v, evs), { maxWidth: 260, minWidth: 200, autoPanPaddingTopLeft: [10, 64], autoPanPaddingBottomRight: [10, 16] });
      });
      if (S.here) {
        var me = U.gridToLatLon(S.here);
        points.push([me.lat, me.lon]);
        L.circleMarker([me.lat, me.lon], { radius: 8, color: "#FFFFFF", weight: 3, fillColor: "#2E6BD9", fillOpacity: 1 }).addTo(map).bindTooltip("You are here");
      }
      // Keep the view people panned to when filters redraw the same list; otherwise fit every pin.
      var key = Object.keys(byVenue).sort().join(",");
      if (mapState && mapState.key === key) map.setView(mapState.center, mapState.zoom);
      else if (points.length) map.fitBounds(points, { padding: [36, 36], maxZoom: 14 });
      else map.setView([U.ORIGIN.lat, U.ORIGIN.lon], 12);
      map.on("moveend", function () { mapState = { key: key, center: map.getCenter(), zoom: map.getZoom() }; });
    }, function () {
      el.innerHTML = '<p class="map-msg">The map couldn’t load. It needs an internet connection. <button class="linkish" data-act="view" data-id="list">Show the list</button></p>';
    });
  }

  /* ---------- Plans: one event per plan ---------- */
  function youMember() {
    var p = Social.profile();
    return { id: "m1", name: "You", kind: "adult", household: "h1", needs: p && p.stepFree ? ["step-free"] : [] };
  }
  function makePlan(e) {
    return {
      id: uid(), saved: false, eventId: e.id, dayOffset: e.dayOffset, area: S.area, currency: D.currency,
      budget: { totalCents: null, perPersonCents: null }, transport: "drive", members: [youMember()], createdAt: Date.now(),
      itineraries: [{ id: "A", main: e.id, start: toHHMM(Math.floor(Math.max(6 * 60, toMin(e.start) - 45) / 15) * 15),
        items: [{ id: uid(), kind: "event", ref: e.id }], overrides: {}, manualLines: [], actuals: {}, extraActuals: [] }]
    };
  }
  function planFor(eventId) { return plans.filter(function (p) { return p.eventId === eventId; })[0]; }
  function planById(id) { return plans.filter(function (p) { return p.id === id; })[0]; }
  function sortedPlans() {
    return savedPlans().sort(function (a, b) { return a.dayOffset - b.dayOffset || toMin(evById[a.eventId].start) - toMin(evById[b.eventId].start); });
  }

  // Once events load: drop plans whose event is gone, and keep each plan on its event's day.
  function normalizePlans() {
    plans = plans.filter(function (p) { return evById[p.eventId]; });
    plans.forEach(function (p) {
      var e = evById[p.eventId], a = p.itineraries[0];
      p.dayOffset = e.dayOffset;
      a.main = e.id;
      if (!a.items.some(function (i) { return i.kind === "event" && i.ref === e.id; })) a.items.unshift({ id: uid(), kind: "event", ref: e.id });
    });
    save();
  }

  // Friends who said yes join the plan; anyone who backs out leaves it.
  function syncPeople(p) {
    var replies = Social.repliesFor(p.eventId), changed = false;
    Object.keys(replies).forEach(function (pid) {
      var f = Social.person(pid), inPlan = p.members.filter(function (m) { return m.friendId === pid; })[0];
      if (replies[pid] === "going" && !inPlan) {
        var same = p.members.filter(function (m) { return !m.friendId && m.id !== "m1" && m.name === firstName(f.name); })[0];
        if (same) same.friendId = pid;
        else p.members.push({ id: "m" + uid(), name: firstName(f.name), kind: "adult", household: "h" + uid(), friendId: pid });
        changed = true;
      } else if (replies[pid] === "declined" && inPlan) {
        p.members = p.members.filter(function (m) { return m !== inPlan; });
        changed = true;
      }
    });
    if (changed) save();
  }
  function whoText(p) {
    var replies = Social.repliesFor(p.eventId), going = p.members.length;
    var waiting = Object.keys(replies).filter(function (k) { return replies[k] === "waiting"; }).length;
    return going + (going === 1 ? " person" : " people") + " going" + (waiting ? " · " + waiting + " waiting" : "");
  }

  function viewPlans() {
    var h = '<div class="flow"><p class="kicker">My plans</p><h1 id="pageHead" tabindex="-1">Your <span class="hl">plans</span></h1>';
    if (!savedPlans().length) {
      return h + '<div class="state"><h3>No plans yet</h3><p class="muted">Find an event you like in Discover and tap Plan this. Then you can invite friends and add a place to eat nearby.</p><button class="btn btn-primary" data-act="tab" data-tab="discover">Find events</button></div></div>';
    }
    var sel = S.planSel, list = sortedPlans();
    if (!sel) h += '<div class="sec-head plans-head"><p class="muted step-help" style="margin:0">Open a plan to see everything about it, or change it.</p><button class="btn btn-sm" id="selectPlans" data-act="selectPlans">Select</button></div>';
    else h += '<div class="sec-head plans-head"><p class="step-help" style="margin:0" role="status">' + (sel.length ? sel.length + (sel.length === 1 ? " plan" : " plans") + " selected" : "Tap plans to select them") + '</p><button class="linkish" data-act="selectAllPlans">' + (sel.length === list.length ? "Clear all" : "Select all") + "</button></div>";
    h += '<ul class="list plan-cards' + (sel ? " selecting" : "") + '">' + list.map(function (p) {
      var e = evById[p.eventId], extras = p.itineraries[0].items.length - 1, on = sel && sel.indexOf(p.id) !== -1;
      var body = '<div class="card-body"><p class="card-meta"><span>' + dayLabel(e.dayOffset) + " " + fmtTime(toMin(e.start)) + "</span></p><h3>" + esc(e.title) + "</h3>" +
        '<p class="where">' + esc(e.venueInfo.name) + " · " + esc(D.area(e.venueInfo.area).name) + '</p><p class="small" style="margin-bottom:12px">' + whoText(p) + (extras > 0 ? " · " + extras + (extras === 1 ? " more stop" : " more stops") : "") + "</p>";
      if (sel) return '<li class="card' + (on ? " is-picked" : "") + '"><label class="pick-card"><input type="checkbox" class="pick-box" id="pick-' + p.id + '" data-change="planPick" data-id="' + p.id + '"' + (on ? " checked" : "") + '><span class="sr-only">Select your plan for ' + esc(e.title) + "</span>" +
        imageSlot(e.id, "c-" + e.category + " r-16x9", "") + body + "</div></label></li>";
      return '<li class="card">' + imageSlot(e.id, "c-" + e.category + " r-16x9", "") + body +
        '<button class="btn btn-primary" id="open-' + p.id + '" data-act="openPlan" data-id="' + p.id + '" aria-label="Open your plan for ' + esc(e.title) + '">Open plan</button></div></li>';
    }).join("") + "</ul>";
    if (sel) return h + '<div class="flow-nav"><button class="btn" data-act="selectDone">Cancel</button><button class="btn btn-danger" data-act="deleteSelected"' + (sel.length ? "" : ' aria-disabled="true"') + ">" +
      (sel.length ? "Delete " + sel.length + (sel.length === 1 ? " plan" : " plans") : "Delete") + "</button></div></div>";
    return h + '<button class="btn" style="margin-top:18px" data-act="tab" data-tab="discover">Plan something new</button></div>';
  }

  function viewPlanPage() {
    if (!plan) return viewPlans();
    var e = evById[plan.eventId], c = conflicts(e);
    var h = '<div class="flow"><button class="linkish" style="padding-left:0" data-act="tab" data-tab="plans">← All plans</button>';
    h += '<p class="kicker" style="margin-top:8px">Your plan · ' + dayLabel(e.dayOffset) + (isDraft(plan) ? ' <span class="draft-pill">Not saved yet</span>' : "") + '</p><h1 id="pageHead" tabindex="-1">' + esc(e.title) + "</h1>";
    h += '<section class="card sec" aria-label="The event">' + imageSlot(e.id, "c-" + e.category + " r-16x9", e.title) + '<div class="card-body">' +
      '<p class="card-meta"><span>' + esc(CATS[e.category]) + " · " + fmtTime(toMin(e.start)) + " to " + fmtTime(toMin(e.start) + e.durationMin) + '</span><span class="price">' + (adultPrice(e) === 0 ? "Free" : money(adultPrice(e))) + "</span></p>" +
      '<p class="where">' + esc(e.venueInfo.name) + " · " + esc(D.area(e.venueInfo.area).name) + " · " + distOf(e) + " mi</p><p>" + esc(e.blurb) + "</p>" +
      (c.length ? '<ul class="flags">' + c.map(function (x) { return '<li class="flag"><strong>Heads up:</strong> ' + esc(x) + "</li>"; }).join("") + "</ul>" : "") +
      eventDetails(e, "pe") + "</div></section>";
    h += whoSection(e) + daySection(e) + costSection();
    h += saveSection();
    h += '<section class="sec plan-actions"><button class="btn" data-act="copySummary">Copy plan to share</button><button class="linkish" data-act="deletePlan" data-id="' + plan.id + '">' + (isDraft(plan) ? "Throw away this draft" : "Delete this plan") + "</button></section>";
    return h + "</div>";
  }

  function saveSection() {
    if (isDraft(plan)) return '<section class="sec save-box" aria-labelledby="saveHead"><h2 id="saveHead" tabindex="-1">Save plan</h2><p class="muted">This plan isn\u2019t saved yet. Save it to keep it in My plans, so it\u2019s there whenever you come back.</p>' +
      '<button class="btn btn-primary btn-wide" data-act="savePlan">Save plan</button></section>';
    return '<section class="sec save-box is-saved" aria-labelledby="saveHead"><h2 id="saveHead" tabindex="-1"><span class="tick" aria-hidden="true">\u2713</span> Plan saved</h2><p class="muted">It\u2019s in My plans. Changes you make now save on their own.</p>' +
      '<button class="btn" data-act="tab" data-tab="plans">Go to My plans</button></section>';
  }

  function whoSection(e) {
    var replies = Social.repliesFor(e.id);
    var h = '<section class="sec" aria-labelledby="whoHead"><div class="sec-head"><h2 id="whoHead">Who’s coming</h2><span class="small muted">' + whoText(plan) + '</span></div><ul class="people-list">';
    plan.members.forEach(function (m) {
      var note = m.id === "m1" ? "That’s you" : m.kind === "child" ? "Child, " + m.age + " · with " + householdName(m.household) : m.friendId ? "Friend on Lineup" : m.texted ? "Texted an invite · not on Lineup" : "Not on Lineup";
      var action = m.id === "m1" ? "" : m.friendId ? replyBadge("going") : '<button class="linkish" data-act="removeMember" data-id="' + m.id + '" aria-label="Remove ' + esc(m.name) + '">Remove</button>';
      h += '<li><span class="avatar' + (m.kind === "child" ? " kid" : "") + '" aria-hidden="true">' + initial(m.name) + '</span><div class="grow"><strong>' + esc(m.name) + '</strong><div class="small muted">' + esc(note) + "</div></div>" + action + "</li>";
    });
    Object.keys(replies).forEach(function (pid) {
      if (replies[pid] === "going") return; // already listed above
      var f = Social.person(pid);
      h += '<li><span class="avatar" aria-hidden="true">' + initial(f.name) + '</span><div class="grow"><strong>' + esc(f.name) + '</strong><div class="small muted">Invited</div></div>' + replyBadge(replies[pid]) + "</li>";
    });
    h += '</ul><div class="row" style="margin-top:14px"><button class="btn btn-primary" id="inv-' + e.id + '" data-act="inviteTo" data-id="' + e.id + '">Invite friends</button><button class="btn" id="contactsBtn" data-act="inviteTo" data-id="' + e.id + '" data-mode="text">Text an invite</button></div>';
    h += addPersonForm("Add someone without texting them");
    return h + '<p class="small muted" style="margin-top:10px">Costs count everyone who’s going. Friends join the plan when they accept.</p></section>';
  }

  function addPersonForm(summary) {
    var adults = plan.members.filter(function (m) { return m.kind !== "child"; });
    var e = S.errors.person || "", d = S.draft || {}, kid = d.kind === "child";
    return '<details class="panel" id="addPerson"><summary>' + summary + '</summary><form class="panel-body" data-form="person" novalidate>' +
      '<div class="two"><div class="field"><label for="npName">Name</label><input type="text" id="npName" name="name" autocomplete="off" value="' + esc(d.name) + '" required></div>' +
      '<div class="field"><label for="npKind">Age group</label><select id="npKind" name="kind">' + opt("adult", "Adult", !kid) + opt("child", "Child", kid) + "</select></div></div>" +
      '<div class="two" id="npKid"' + (kid ? "" : " hidden") + '><div class="field"><label for="npAge">Child’s age</label><input type="text" inputmode="numeric" id="npAge" name="age" placeholder="9" value="' + esc(d.age) + '"></div>' +
      '<div class="field"><label for="npWith">Comes with</label><select id="npWith" name="with">' + opt("", "Pick an adult", !d.with) +
      adults.map(function (a) { return opt(a.household, a.name, d.with === a.household); }).join("") + "</select></div></div>" +
      '<details class="more" id="npMore"><summary>Optional details</summary><div class="panel-body" style="padding:8px 0 0">' +
      '<div class="two"><div class="field"><label for="npBudget">Their budget</label><input type="text" inputmode="decimal" id="npBudget" name="budget" placeholder="40"></div>' +
      '<div class="field"><label for="npUntil">Free until</label><input type="time" id="npUntil" name="until"></div></div>' +
      '<div class="field"><label for="npSame">Shares costs with</label><select id="npSame" name="same">' + opt("", "Nobody", true) + adults.map(function (a) { return opt(a.household, a.name); }).join("") + "</select></div>" +
      '<label class="check"><input type="checkbox" name="stepfree"> Needs step-free access</label></div></details>' +
      (e ? '<p class="err" role="alert">' + esc(e) + "</p>" : "") +
      '<button class="btn btn-primary" type="submit">Add to plan</button></form></details>';
  }

  function daySection(e) {
    var itin = plan.itineraries[0], sch = schedule(itin), mode = MODES[plan.transport] || MODES.drive;
    var h = '<section class="sec" aria-labelledby="dayHead"><h2 id="dayHead" style="margin-bottom:12px">Your day</h2><ol class="stops">';
    if (sch.stops.length) h += '<li class="travel">Leave around ' + fmtTime(toMin(itin.start)) + "</li>";
    sch.stops.forEach(function (s, i) {
      var it = s.it, isMain = it.kind === "event" && it.ref === itin.main;
      if (s.travel.min > 0) h += '<li class="travel">~' + s.travel.min + " min " + (plan.transport === "drive" ? "drive" : "by " + mode.label.toLowerCase()) + "</li>";
      h += '<li class="stop"><div class="time">' + fmtTime(s.start) + "</div><div><strong>" + esc(titleOf(it)) + "</strong>" + (isMain ? ' <span class="top-pick">Main event</span>' : "") +
        (it.kind === "event" && s.place ? '<div class="small muted">' + esc(s.place.name) + "</div>" : "") +
        (s.warn ? '<p class="flag"><strong>Heads up:</strong> ' + esc(s.warn) + "</p>" : "") +
        (isMain ? "" : '<details class="stop-edit" id="edit-' + it.id + '"><summary>Edit<span class="sr-only"> ' + esc(titleOf(it)) + '</span></summary><div class="stop-tools">' +
          '<button class="icon-btn" data-act="moveStop" data-id="' + it.id + '" data-dir="-1" aria-label="Move ' + esc(titleOf(it)) + ' earlier"' + (i === 0 ? ' aria-disabled="true"' : "") + ">↑</button>" +
          '<button class="icon-btn" data-act="moveStop" data-id="' + it.id + '" data-dir="1" aria-label="Move ' + esc(titleOf(it)) + ' later"' + (i === sch.stops.length - 1 ? ' aria-disabled="true"' : "") + ">↓</button>" +
          swapSelect(it) + '<button class="btn btn-sm" data-act="removeStop" data-id="' + it.id + '">Remove</button></div></details>') + "</div></li>";
    });
    if (sch.home.min > 0) h += '<li class="travel">Home around ' + fmtTime(sch.end + sch.home.min) + "</li>";
    h += '</ol><details class="panel" id="addToDay"><summary>Add to your day</summary><div class="panel-body">' +
      '<p class="small muted" style="margin:0">Optional. Places and prices nearby are sample data.</p>' + mealSuggestions(itin, e) + nearbyEvents(itin, e) + addStopForm() + "</div></details>";
    h += '<details class="panel" id="dayMore"><summary>Start time and travel</summary><div class="panel-body">' +
      '<div class="two"><div class="field"><label for="iStart">Leave at</label><input type="time" id="iStart" data-change="itinStart" value="' + esc(itin.start) + '"></div>' +
      '<div class="field"><label for="iMode">Getting around</label><select id="iMode" data-change="transport">' + Object.keys(MODES).map(function (k) { return opt(k, MODES[k].label, plan.transport === k); }).join("") + "</select></div></div>" +
      '<p class="small muted" style="margin:0">Travel times are estimates: ' + mode.note + ".</p></div></details>";
    return h + "</section>";
  }

  // Suggestions only: the closest places to eat. Nothing joins the day until someone picks one.
  function mealSuggestions(itin, main) {
    var inDay = itin.items.filter(function (i) { return i.kind === "meal"; }).map(function (i) { return i.ref; });
    var near = S.meals.filter(function (m) { return inDay.indexOf(m.id) === -1; })
      .map(function (m) { return { m: m, mi: D.distanceMi(main.venueInfo, m.venueInfo) }; })
      .sort(function (a, b) { return a.mi - b.mi; }).slice(0, 3);
    if (!near.length) return "";
    return '<h3 class="near-head">Places to eat nearby</h3><ul class="opt-list eats">' + near.map(function (x) {
      var label = esc(x.m.name);
      return '<li><div class="grow"><strong>' + label + '</strong><div class="small muted">' + esc(x.m.style) + " · " + x.mi + " mi away · " + money(x.m.adultCents, true) + " per adult</div></div>" +
        '<div class="row"><button class="btn btn-sm" data-act="addMeal" data-id="' + x.m.id + '" data-when="before" aria-label="Add ' + label + " before " + esc(main.title) + '">Before</button>' +
        '<button class="btn btn-sm" data-act="addMeal" data-id="' + x.m.id + '" data-when="after" aria-label="Add ' + label + " after " + esc(main.title) + '">After</button></div></li>';
    }).join("") + "</ul>";
  }

  // Other events the same day, close by, that don't overlap anything already in the day.
  function nearbyEvents(itin, main) {
    var taken = itin.items.filter(function (i) { return i.kind === "event"; }).map(function (i) { return evById[i.ref]; }).filter(Boolean);
    var list = S.events.items.filter(function (e) {
      if (e.dayOffset !== main.dayOffset || taken.indexOf(e) !== -1) return false;
      var s = toMin(e.start), end = s + e.durationMin;
      return taken.every(function (t) { var ts = toMin(t.start); return end + 30 <= ts || ts + t.durationMin + 30 <= s; });
    }).map(function (e) { return { e: e, mi: D.distanceMi(main.venueInfo, e.venueInfo) }; })
      .filter(function (x) { return x.mi <= 5; }).sort(function (a, b) { return a.mi - b.mi; }).slice(0, 3);
    if (!list.length) return "";
    return '<h3 class="near-head">More to do nearby</h3><ul class="opt-list eats">' + list.map(function (x) {
      var e = x.e, p = adultPrice(e);
      return '<li><div class="grow"><strong>' + esc(e.title) + '</strong><div class="small muted">' + fmtTime(toMin(e.start)) + " · " + x.mi + " mi away · " + (p === 0 ? "Free" : money(p)) + "</div></div>" +
        '<button class="btn btn-sm" data-act="addNearby" data-id="' + e.id + '" aria-label="Add ' + esc(e.title) + ' to your day">Add</button></li>';
    }).join("") + "</ul>";
  }

  function swapSelect(it) {
    if (it.kind !== "meal") return "";
    var choices = S.meals.filter(function (m) { return m.id !== it.ref; });
    return '<label class="sr-only" for="swap-' + it.id + '">Swap ' + esc(titleOf(it)) + ' for</label><select id="swap-' + it.id + '" data-change="swap" data-id="' + it.id + '">' + opt("", "Swap for\u2026", true) +
      choices.map(function (c) { return opt(c.id, c.name); }).join("") + "</select>";
  }

  function addStopForm() {
    var e = S.errors.stop || "";
    return '<details class="panel" id="addStop"><summary>Add your own stop</summary><form class="panel-body" data-form="stop" novalidate>' +
      // "Something else" comes first and is picked, so typing a name just works.
      '<div class="field"><label for="nsWhat">What</label><select id="nsWhat" name="what">' +
      '<optgroup label="Your own">' + opt("custom", "Something else (name it below)", true) + opt("break", "Break") + "</optgroup>" +
      '<optgroup label="Places to eat">' + S.meals.map(function (m) { return opt("meal:" + m.id, m.name + " (" + m.style + ")"); }).join("") + "</optgroup></select></div>" +
      '<div class="two"><div class="field"><label for="nsTitle">Name</label><input type="text" id="nsTitle" name="title" placeholder="Walk on the waterfront"></div>' +
      '<div class="field"><label for="nsDur">Minutes</label><input type="text" inputmode="numeric" id="nsDur" name="dur" placeholder="30"></div></div>' +
      (e ? '<p class="err" role="alert">' + esc(e) + "</p>" : "") +
      '<button class="btn btn-primary" type="submit">Add stop</button></form></details>';
  }

  /* ---------- Cost step ---------- */
  var PER_MAX = 155; // per-person slider stops in dollars; the top stop means no limit
  function perLabel(c) { return c == null ? "No limit" : money(c) + " each"; }

  function costSection() {
    var itin = plan.itineraries[0], b = budgetFor(itin), s = b.sum, per = plan.budget.perPersonCents;
    var h = '<section class="sec" aria-labelledby="costHead"><h2 id="costHead" style="margin-bottom:12px">What it costs</h2>';
    h += '<div class="summary"><div class="stats">' +
      '<div><div class="big">' + money(s.people.m1.cents, true) + '</div><div class="small">Your share (estimate)</div></div>' +
      '<div><div class="big">' + money(s.totalCents, true) + '</div><div class="small">Estimated total' + (s.incomplete ? ", <strong>incomplete</strong>" : "") + "</div></div></div>" +
      '<p class="small muted" style="margin:12px 0 0">Estimate from sample prices, for ' + s.headcount + (s.headcount === 1 ? " person" : " people") + ". Includes ~" + taxPct() + "% estimated tax. Lineup doesn\u2019t take payments.</p>";
    if (s.incomplete) h += '<p class="small" style="margin:8px 0 0"><strong>Not the full cost:</strong> ' + esc(s.missing.map(function (l) { return l.label; }).concat(s.errors.map(function (e) { return e.line.label + " (split needs fixing)"; })).join(", ")) + (s.missing.length ? " " + (s.missing.length === 1 ? "is" : "are") + " missing." : ".") + "</p>";
    h += "</div>";
    h += '<div id="budgetFlags" aria-live="polite">' + budgetStatus(b) + "</div>";
    h += '<details class="panel" id="costMore"><summary>Cost details</summary><div class="panel-body">';
    h += '<div class="slider" style="margin-top:0"><div class="slider-head"><label for="bPerRange">Budget per person</label><output id="bPerRangeOut" for="bPerRange">' + perLabel(per) + "</output></div>" +
      '<input type="range" id="bPerRange" min="0" max="' + PER_MAX + '" step="5" value="' + (per == null ? PER_MAX : Math.min(PER_MAX - 5, Math.round(per / 100))) + '" aria-valuetext="' + perLabel(per) + '">' +
      ticks(PER_MAX, [[0, "$0"], [50, "$50"], [100, "$100"], [PER_MAX, "None"]]) + "</div>";
    h += '<h3 class="near-head">Who pays what</h3><ul class="lines" id="sharesLive">' + shareRows(b) + "</ul>";
    h += '<h3 class="near-head">More options</h3>' + costDetails(itin, b) + addCostForm() + groupBudget() + afterOuting(itin, b);
    return h + "</div></details></section>";
  }

  function costDetails(itin, b) {
    var s = b.sum;
    return '<details class="panel" id="moreCosts"><summary>See every cost and change splits</summary><div class="panel-body"><table class="price-table"><tbody>' +
      Object.keys(B.CATEGORIES).filter(function (c) { return s.byCategory[c]; }).map(function (c) {
        var x = s.byCategory[c];
        return "<tr><th scope=\"row\" style=\"font-size:15px;color:var(--ink)\">" + B.CATEGORIES[c] + '</th><td class="num">' + (x.incomplete && x.cents === 0 ? "Unknown" : money(x.cents, true) + (x.incomplete ? " + missing" : "")) + "</td></tr>";
      }).join("") + "</tbody></table>" +
      '<div class="field" style="max-width:240px"><label for="taxPct">Estimated tax rate (%)</label><input type="text" inputmode="decimal" id="taxPct" data-change="taxPct" value="' + taxPct() + '">' + (S.errors.tax ? '<p class="err" role="alert">' + esc(S.errors.tax) + "</p>" : "") + "</div>" +
      '<p class="small muted" style="margin:0">Every amount has a label: ' + ["confirmed", "estimate", "missing", "manual", "sample"].map(statusBadge).join(" ") + "</p>" +
      '<ul class="lines">' + b.lines.map(function (l) { return lineRow(itin, l); }).join("") + "</ul>" +
      '<p class="small muted" style="margin:0">Children’s costs go to their own household. Leftover cents go to the first people in the list.</p></div></details>';
  }

  function groupBudget() {
    var be = S.errors.budget || {};
    return '<details class="panel" id="moreGroup"><summary>Set a budget for the whole group</summary><div class="panel-body"><div class="field"><label for="bTotal">Group budget</label><input type="text" inputmode="decimal" id="bTotal" data-change="budgetTotal" placeholder="No limit" value="' + esc(plan.budget.totalCents == null ? "" : (plan.budget.totalCents / 100).toFixed(2).replace(/\.00$/, "")) + '">' + (be.total ? '<p class="err" role="alert">' + be.total + "</p>" : "") + "</div></div></details>";
  }

  function afterOuting(itin, b) {
    return '<details class="panel" id="moreActual"><summary>After the outing: enter what you spent</summary><div class="panel-body">' + viewActuals(itin, b) + "</div></details>";
  }

  // Called while the budget slider moves: patch only the parts that depend on it.
  function liveBudget(el) {
    var c = +el.value >= PER_MAX ? null : +el.value * 100;
    plan.budget.perPersonCents = c;
    save();
    var out = document.getElementById("bPerRangeOut");
    if (out) out.textContent = perLabel(c);
    el.setAttribute("aria-valuetext", perLabel(c));
    var flags = document.getElementById("budgetFlags"), shares = document.getElementById("sharesLive");
    if (!flags || !shares) return;
    var b = budgetFor(itinById(S.itin));
    var open = Array.prototype.map.call(shares.querySelectorAll("details[open]"), function (d) { return d.id; });
    flags.innerHTML = budgetStatus(b);
    shares.innerHTML = shareRows(b);
    open.forEach(function (id) { var d = document.getElementById(id); if (d) d.open = true; });
  }

  function overText(b) {
    var out = [];
    if (b.lim.total && b.lim.total.overCents > 0) out.push("The plan is over the " + money(b.lim.total.limitCents) + " group budget by ~" + money(b.lim.total.overCents) + ".");
    b.lim.people.forEach(function (p) {
      if (p.overCents > 0) {
        var m = member(p.id);
        out.push((m.id === "m1" ? "Your share" : m.name + "’s share") + " (~" + money(p.shareCents) + ") is over " + (m.id === "m1" ? "your" : "their") + " " + money(p.limitCents) + " budget by ~" + money(p.overCents) + ".");
      }
    });
    return out;
  }

  // One plain answer to "are we OK?". The amounts per person are in the list below it.
  function budgetStatus(b) {
    var over = b.lim.people.filter(function (p) { return p.overCents > 0; }), h = "";
    if (b.lim.total && b.lim.total.overCents > 0) h += '<p class="flag"><strong>Over budget:</strong> the plan is ~' + money(b.lim.total.overCents) + " over the " + money(b.lim.total.limitCents) + " group budget.</p>";
    if (over.length) {
      var names = over.map(function (p) { return member(p.id).name; });
      h += '<p class="flag"><strong>Over budget:</strong> ' + esc(names.length === 1 ? names[0] + (names[0] === "You" ? " are" : " is") + " over by ~" + money(over[0].overCents) : names.length + " people are over: " + names.join(", ")) + ".</p>";
    }
    if (!h && b.lim.people.length + (b.lim.total ? 1 : 0) > 0) h += '<p class="ok">Everyone is within budget, based on these estimates.</p>';
    if (b.sum.orphanChildren.length) h += '<p class="flag"><strong>Heads up:</strong> ' + esc(b.sum.orphanChildren.map(function (id) { return member(id).name; }).join(", ")) + " has no adult in their household, so their costs stay with them.</p>";
    return h;
  }

  // A bar showing a share against that person's budget. The tick marks the budget.
  function meter(share, cap) {
    var scale = Math.max(share, cap, 1), pct = Math.round(share / scale * 100), mark = Math.round(cap / scale * 100);
    return '<span class="meter' + (share > cap ? " over" : "") + '" aria-hidden="true"><span style="width:' + pct + '%"></span><i style="left:calc(' + mark + '% - 2px)"></i></span>';
  }

  function shareRows(b) {
    var s = b.sum;
    return plan.members.map(function (m) {
      var p = s.people[m.id];
      if (m.kind === "child" && p.cents === 0) return '<li class="line"><div class="line-top"><span>' + esc(m.name) + '</span><span class="muted">Covered by ' + esc(householdName(m.household)) + "</span></div></li>";
      var lim = b.lim.people.filter(function (x) { return x.id === m.id; })[0];
      return '<li class="line"><details id="share-' + m.id + '"><summary style="color:var(--ink);font-size:16px"><span class="share-sum"><span class="row-line"><span>' + (m.id === "m1" ? "Your share (estimate)" : esc(m.name) + "’s share (estimate)") + "</span><strong>" + money(p.cents, true) + "</strong></span>" +
        (lim ? meter(p.cents, lim.limitCents) + '<span class="small muted" style="font-weight:400">' + (lim.overCents ? "<strong>Over</strong> the " + money(lim.limitCents) + " budget by ~" + money(lim.overCents) : "Within the " + money(lim.limitCents) + " budget") + "</span>" : "") + "</span></summary>" +
        '<table class="price-table"><tbody>' + p.items.filter(function (it) { return it.cents !== 0; }).map(function (it) {
          return "<tr><td>" + esc(it.label) + '<div class="small muted">' + esc(basisText(it)) + '</div></td><td class="num">' + money(it.cents, isEst(it.status)) + "</td></tr>";
        }).join("") + "</tbody></table></details></li>";
    }).join("");
  }

  function basisText(it) {
    var b = it.basis, t;
    if (b.mode === "unit") t = TYPES[b.type] + " price";
    else if (b.mode === "even") t = "1/" + b.n + " of " + money(b.of, isEst(it.status));
    else if (b.mode === "percent") t = b.pct + "% of " + money(b.of, isEst(it.status));
    else if (b.mode === "shares") t = b.shares + " of " + b.totalShares + " shares of " + money(b.of, isEst(it.status));
    else t = "Set amount";
    if (it.forChild) t = "For " + member(it.forChild).name + ": " + t.charAt(0).toLowerCase() + t.slice(1) + (it.guardians > 1 ? ", split between " + it.guardians + " adults" : "");
    return t;
  }

  function lineRow(itin, l) {
    var total = B.lineTotal(l, plan.members), res = B.splitLine(l, plan.members);
    var h = '<li class="line"><div class="line-top"><span>' + esc(l.label) + "</span><span>" + (total == null ? "Unknown" : money(total, isEst(l.status))) + "</span></div>";
    h += '<div class="line-meta">' + B.CATEGORIES[l.category] + " · " + statusBadge(l.status) + " · " + esc(l.basis) + "</div>";
    if (!res.ok) h += '<p class="err" role="alert">' + esc(splitError(res.error)) + "</p>";
    if (l.locked) return h + '<p class="small muted" style="margin:6px 0 0">Each person pays tax on their own tickets and food. Change the rate above this list.</p></li>';
    h += '<details id="split-' + esc(l.id) + '"><summary>Who’s in and how it’s split</summary><div class="split-box">';
    h += '<fieldset><legend>Who this cost includes</legend>' + plan.members.map(function (m) {
      return '<label class="check"><input type="checkbox" data-change="include" data-line="' + esc(l.id) + '" data-member="' + m.id + '"' + (l.includes.indexOf(m.id) !== -1 ? " checked" : "") + "> " + esc(m.name) + "</label>";
    }).join("") + "</fieldset>";
    if (l.kind === "perPerson") {
      h += '<p class="small muted">Each person is counted at their own price (adult, child, and so on). Children’s amounts go to their household.</p>';
    } else if (total != null) {
      var mode = l.split.mode;
      h += '<div class="field"><label for="mode-' + esc(l.id) + '">Split</label><select id="mode-' + esc(l.id) + '" data-change="splitMode" data-line="' + esc(l.id) + '">' +
        opt("even", "Evenly", mode === "even") + opt("amount", "By amount", mode === "amount") + opt("percent", "By percent", mode === "percent") + opt("shares", "By shares", mode === "shares") + "</select></div>";
      if (mode !== "even") {
        var vals = l.split.values || {};
        h += plan.members.filter(function (m) { return l.includes.indexOf(m.id) !== -1; }).map(function (m) {
          var v = vals[m.id];
          var shown = v == null ? "" : mode === "amount" ? (v / 100).toFixed(2) : v;
          var unit = mode === "amount" ? "$" : mode === "percent" ? "%" : "shares";
          return '<div class="split-row"><label for="sv-' + esc(l.id) + m.id + '">' + esc(m.name) + " (" + unit + ')</label><input type="text" inputmode="decimal" id="sv-' + esc(l.id) + m.id + '" data-change="splitValue" data-line="' + esc(l.id) + '" data-member="' + m.id + '" value="' + esc(shown) + '"' + (mode === "shares" ? ' placeholder="1"' : "") + "></div>";
        }).join("");
      }
    }
    if (l.manual) {
      h += '<div class="split-row"><label for="amt-' + esc(l.id) + '">Amount ($)</label><input type="text" inputmode="decimal" id="amt-' + esc(l.id) + '" data-change="manualAmount" data-line="' + esc(l.id) + '" placeholder="Unknown" value="' + (l.amountCents == null ? "" : (l.amountCents / 100).toFixed(2)) + '"></div>';
      h += '<button class="btn btn-sm" data-act="removeCost" data-id="' + esc(l.id) + '">Remove this cost</button>';
    }
    return h + "</div></details></li>";
  }

  function splitError(e) {
    if (!e) return "";
    if (e.code === "amount-mismatch") return "Amounts add up to " + money(e.got) + ", not " + money(e.want) + ".";
    if (e.code === "percent-mismatch") return "Percentages add up to " + e.got + "%, not 100%.";
    if (e.code === "no-people") return "Nobody is included in this cost yet.";
    return "Check the split numbers.";
  }

  function addCostForm() {
    var e = S.errors.cost || "";
    return '<details class="panel" id="addCost"><summary>Add a cost</summary><form class="panel-body" data-form="cost" novalidate>' +
      '<div class="field"><label for="ncLabel">What it’s for</label><input type="text" id="ncLabel" name="label" placeholder="Snacks for the bleachers"></div>' +
      '<div class="two"><div class="field"><label for="ncCat">Category</label><select id="ncCat" name="category">' +
      Object.keys(B.CATEGORIES).map(function (c) { return opt(c, B.CATEGORIES[c] + (c === "lodging" ? " (overnight trips)" : ""), c === "other"); }).join("") + "</select></div>" +
      '<div class="field"><label for="ncAmt">Amount ($)</label><input type="text" inputmode="decimal" id="ncAmt" name="amount" placeholder="Leave blank if unknown"></div></div>' +
      (e ? '<p class="err" role="alert">' + esc(e) + "</p>" : "") +
      '<p class="small muted">It’s split evenly to start. Blank amounts are marked Missing.</p><button class="btn btn-primary" type="submit">Add cost</button></form></details>';
  }

  function viewActuals(itin, b) {
    var cmp = B.compareActuals(b.lines, plan.members, itin.actuals, itin.extraActuals);
    var h = '<p class="small" style="margin-top:14px">After the outing, enter what was actually spent. These amounts are ' + statusBadge("manual") + " because Lineup doesn’t check them against receipts or accounts.</p>";
    h += '<table class="price-table actuals"><thead><tr><th scope="col">Cost</th><th scope="col" class="num">Estimate</th><th scope="col" class="num" style="width:96px">Actual</th></tr></thead><tbody>';
    h += cmp.rows.map(function (r) {
      var line = b.lines.filter(function (l) { return l.id === r.id; })[0];
      var est = r.extra ? "Not planned" : r.estCents == null ? "Unknown" : money(r.estCents, line && isEst(line.status));
      return "<tr><td>" + esc(r.label) + '<div class="small muted">' + esc(diffText(r.diffCents, r.actualCents == null)) + '</div></td><td class="num">' + est + '</td><td class="num">' +
        (r.extra ? money(r.actualCents) + ' <button class="linkish" data-act="removeExtra" data-id="' + esc(r.id) + '" aria-label="Remove ' + esc(r.label) + '">Remove</button>'
          : '<label class="sr-only" for="act-' + esc(r.id) + '">Actual for ' + esc(r.label) + '</label><input type="text" inputmode="decimal" id="act-' + esc(r.id) + '" data-change="actual" data-line="' + esc(r.id) + '" placeholder="$" value="' + (r.actualCents == null ? "" : (r.actualCents / 100).toFixed(2)) + '">') + "</td></tr>";
    }).join("");
    h += '<tr><th scope="row" style="color:var(--ink);font-size:16px">Total</th><td class="num"><strong>' + money(cmp.estCents, true) + "</strong>" + (cmp.estIncomplete ? '<div class="small">+ missing</div>' : "") + '</td><td class="num"><strong>' + money(cmp.actualCents) + "</strong>" + (cmp.actualIncomplete ? '<div class="small">so far</div>' : "") + "</td></tr>";
    h += "</tbody></table>";
    var ae = S.errors.actual;
    if (ae) h += '<p class="err" role="alert">' + esc(ae) + "</p>";
    h += '<p class="summary" style="margin-top:12px"><span style="position:relative;z-index:1"><strong>Difference:</strong> ' + (cmp.comparedCount ? esc(diffText(cmp.diffCents, false)) + " on the " + cmp.comparedCount + (cmp.comparedCount === 1 ? " item" : " items") + " entered so far" : "Enter actual amounts to compare") +
      (cmp.actualIncomplete ? ". Some actual amounts aren’t entered yet, so this will change." : "") + (cmp.estIncomplete ? " The estimate had missing costs, so the comparison is rough." : "") + "</span></p>";
    var xe = S.errors.extra || "";
    h += '<details class="panel" id="addExtra"><summary>Add something you didn’t plan for</summary><form class="panel-body" data-form="extra" novalidate>' +
      '<div class="two"><div class="field"><label for="nxLabel">What</label><input type="text" id="nxLabel" name="label" placeholder="Ice cream"></div><div class="field"><label for="nxAmt">Amount ($)</label><input type="text" inputmode="decimal" id="nxAmt" name="amount" placeholder="12.50"></div></div>' +
      '<div class="field"><label for="nxCat">Category</label><select id="nxCat" name="category">' + Object.keys(B.CATEGORIES).map(function (c) { return opt(c, B.CATEGORIES[c], c === "food"); }).join("") + "</select></div>" +
      (xe ? '<p class="err" role="alert">' + esc(xe) + "</p>" : "") + '<button class="btn btn-primary" type="submit">Add</button></form></details>';
    return h;
  }
  function diffText(d, pending) {
    if (pending) return "No actual amount yet";
    if (d == null) return "Can’t compare: the estimate was unknown";
    if (d === 0) return "Same as estimated";
    return d > 0 ? money(d) + " more than estimated" : money(-d) + " less than estimated";
  }

  /* ---------- Profile, friends, invites, and notifications ---------- */
  var VIBES = ["Low-key", "Social butterfly", "Night owl", "Early bird", "Outdoorsy", "Foodie", "Always up for something new", "Budget-minded"];
  var SPEND = { "0": "Free stuff", "2000": "Under $20", "5000": "Under $50", any: "Whatever it costs" };
  var OB_STEPS = ["About you", "Your vibe", "What you like", "Friends"];
  var REPLY = { going: "✓ Going", declined: "Can’t go", waiting: "Waiting" };

  function blankProfile() { return { name: "", area: S.area, vibes: [], likes: [], spend: "any", stepFree: false }; }
  function firstName(name) { return String(name || "").trim().split(/\s+/)[0]; }
  function initial(name) { return (String(name || "").trim().charAt(0) || "?").toUpperCase(); }
  function likeText(likes) { return likes.map(function (c) { return CATS[c].toLowerCase(); }).join(", "); }
  function myLikes() { return (Social.profile() || {}).likes || []; }

  // Puts the saved profile to work: the area sets distances, and step-free access feeds plan checks.
  function applyProfile() {
    var p = Social.profile();
    if (!p) return;
    if (p.area) { S.area = p.area; store.set(LOC_KEY, S.area); }
    plans.forEach(function (pl) {
      var you = pl.members.filter(function (m) { return m.id === "m1"; })[0];
      if (you) you.needs = p.stepFree ? ["step-free"] : [];
    });
    save();
  }

  function updateBell() {
    var n = Social.unread(), c = document.getElementById("bellCount");
    c.textContent = n || "";
    document.getElementById("bellBtn").setAttribute("aria-label", n ? "Notifications, " + n + " unread" : "Notifications");
  }

  // Profile fields, shared by first-open setup and Edit profile.
  function chipGroup(field, options, selected, label, single) {
    return '<fieldset class="sec"><legend>' + label + '</legend><div class="row">' + Object.keys(options).map(function (k, i) {
      var on = single ? selected === k : selected.indexOf(k) !== -1;
      return '<button type="button" class="chip" id="pd-' + field + "-" + i + '" data-act="pdPick" data-field="' + field + '" data-id="' + esc(k) + '"' + (single ? ' data-single="1"' : "") + ' aria-pressed="' + on + '">' + esc(options[k]) + "</button>";
    }).join("") + "</div></fieldset>";
  }
  function pdAbout() {
    var d = S.pd, e = S.errors.pd || "";
    return '<div class="field"><label for="pdName">Your name</label><input type="text" id="pdName" data-input="pdName" autocomplete="name" value="' + esc(d.name) + '">' + (e ? '<p class="err" role="alert">' + esc(e) + "</p>" : "") + "</div>" +
      '<div class="field" style="margin-top:14px"><label for="pdArea">Where you usually go out</label><select id="pdArea" data-change="pdArea">' + D.areas.map(function (a) { return opt(a.id, a.name, d.area === a.id); }).join("") + "</select></div>";
  }
  function pdVibe() {
    var opts = {};
    VIBES.forEach(function (v) { opts[v] = v; });
    return chipGroup("vibes", opts, S.pd.vibes, "Pick any that sound like you");
  }
  function pdLikes() {
    return chipGroup("likes", CATS, S.pd.likes, "Events you like") +
      chipGroup("spend", SPEND, S.pd.spend, "What you usually spend on a night out", true) +
      '<label class="check sec"><input type="checkbox" id="pdStep" data-change="pdStep"' + (S.pd.stepFree ? " checked" : "") + "> I need step-free access</label>";
  }

  // First open: four short steps, then home.
  function viewWelcome() {
    var step = S.ob, h = '<div class="flow">';
    h += '<p class="kicker">Step ' + step + " of " + OB_STEPS.length + " · " + OB_STEPS[step - 1] + '</p><div class="ob-bar" aria-hidden="true"><span style="width:' + (step / OB_STEPS.length * 100) + '%"></span></div>';
    if (step === 1) h += '<h1 id="obHead" tabindex="-1">Welcome to <span class="hl">Lineup</span></h1><p class="muted step-help">Set up your profile so Lineup can find things you’ll like, and friends can find you.</p>' + pdAbout();
    if (step === 2) h += '<h1 id="obHead" tabindex="-1">What are you <span class="hl">like?</span></h1><p class="muted step-help">This helps Lineup pick the right kind of night for you.</p>' + pdVibe();
    if (step === 3) h += '<h1 id="obHead" tabindex="-1">What do you <span class="hl">enjoy?</span></h1><p class="muted step-help">Events you pick here move up in Discover.</p>' + pdLikes();
    if (step === 4) h += '<h1 id="obHead" tabindex="-1">Find your <span class="hl">friends</span></h1><p class="muted step-help">Add people to plan nights out with. These are sample people for the demo.</p>' +
      peopleList(suggestedPeople(S.pd.likes).slice(0, 5), S.pd.likes) + shareBox();
    h += '<div class="flow-nav">' + (step > 1 ? '<button class="btn" data-act="obStep" data-id="' + (step - 1) + '">Back</button>' : '<button class="linkish" data-act="obSkip">Skip for now</button>') +
      (step < OB_STEPS.length ? '<button class="btn btn-primary" data-act="obStep" data-id="' + (step + 1) + '">Next</button>' : '<button class="btn btn-primary" data-act="obFinish">Start exploring</button>') + "</div></div>";
    return h;
  }

  function viewProfile() {
    return '<div class="flow"><p class="kicker">Your profile</p><h1 id="pageHead" tabindex="-1">About <span class="hl">you</span></h1><p class="muted step-help">Saved on this device only.</p>' +
      pdAbout() + pdVibe() + pdLikes() +
      '<div class="flow-nav"><button class="btn" data-act="cancelProfile">Cancel</button><button class="btn btn-primary" data-act="saveProfile">Save profile</button></div></div>';
  }

  // Sample people who aren't friends yet, most shared interests first.
  function suggestedPeople(likes) {
    function shared(p) { return p.likes.filter(function (c) { return likes.indexOf(c) !== -1; }).length; }
    return Social.people().filter(function (p) { return p.status !== "friend"; }).sort(function (a, b) { return shared(b) - shared(a); });
  }
  function personRow(p, likes) {
    var common = p.likes.filter(function (c) { return likes.indexOf(c) !== -1; });
    var action = p.status === "pending" ? '<span class="small muted" id="add-' + p.id + '" tabindex="-1">Request sent</span>'
      : p.status === "friend" ? '<span class="small" id="add-' + p.id + '" tabindex="-1">Friends ✓</span>'
      : '<button class="btn btn-sm" id="add-' + p.id + '" data-act="addFriend" data-id="' + p.id + '" aria-label="Add ' + esc(p.name) + ' as a friend">Add friend</button>';
    return '<li><span class="avatar" aria-hidden="true">' + initial(p.name) + '</span><div class="grow"><strong>' + esc(p.name) + '</strong><div class="small muted">' + esc(p.vibe) + " · " +
      (common.length ? "Also likes " + likeText(common) : "Likes " + likeText(p.likes)) + "</div></div>" + action + "</li>";
  }
  function peopleList(list, likes) {
    return list.length ? '<ul class="people-list">' + list.map(function (p) { return personRow(p, likes); }).join("") + "</ul>" : '<p class="muted">You’ve added everyone.</p>';
  }
  // Invite people to Lineup itself. Opens a panel with ways to send the link,
  // since a website can't send texts or emails on its own.
  var JOIN_PITCH = "Join me on Lineup to find things to do around Charleston and plan nights out:";
  function joinText() { return JOIN_PITCH + " " + Social.inviteLink(); }
  function smsBodyHref(body) { return U.smsHref([], body, navigator.userAgent); }
  function shareBox() {
    var h = '<div class="note sec" id="shareBox"><strong>Invite people to Lineup.</strong> Send a link so friends who aren’t on Lineup yet can join.';
    if (!S.shareOpen) return h + '<div style="margin-top:10px"><button class="btn btn-sm" id="shareBtn" data-act="shareLink" aria-expanded="false">Share invite link</button></div></div>';
    var full = joinText();
    h += '<p class="small" style="margin:12px 0 6px;color:var(--ink)">Your invite:</p><div class="text-preview" style="margin:0 0 12px">' + esc(full) + "</div>";
    h += '<div class="row"><a class="btn btn-sm btn-primary" id="shareText" data-sms href="' + esc(smsBodyHref(full)) + '">Text it</a>' +
      '<a class="btn btn-sm" href="mailto:?subject=' + encodeURIComponent("Join me on Lineup") + "&body=" + encodeURIComponent(full) + '">Email it</a>' +
      '<button class="btn btn-sm" data-act="copyInvite">Copy link</button>' +
      (navigator.share ? '<button class="btn btn-sm" data-act="nativeShare">More ways to share</button>' : "") + "</div>";
    h += '<label class="sr-only" for="inviteLinkField">Invite link</label><input class="sr-only" id="inviteLinkField" readonly value="' + esc(Social.inviteLink()) + '">';
    h += '<p class="small muted" style="margin:10px 0 0">Text it opens Messages with this filled in; pick who gets it there. The link works for friends once Lineup is online.</p>';
    return h + '<button class="linkish" style="padding-left:0;margin-top:4px" data-act="shareClose">Close</button></div>';
  }
  function replyBadge(r) { return '<span class="reply reply-' + r + '">' + REPLY[r] + "</span>"; }

  function viewFriends() {
    var p = Social.profile() || blankProfile(), likes = p.likes || [], friends = Social.friends();
    var h = '<div class="flow"><p class="kicker">You and your friends</p><h1 id="pageHead" tabindex="-1">Your <span class="hl">people</span></h1>';
    h += '<section class="card sec" aria-label="Your profile"><div class="card-body"><div class="person" style="border:0;padding:0"><span class="avatar big-av" aria-hidden="true">' + initial(p.name || "You") + '</span><div class="grow"><h2 style="font-size:24px">' + esc(p.name || "Your profile") + '</h2><div class="small muted">' +
      (p.name ? esc(D.area(p.area).name) + (p.vibes.length ? " · " + esc(p.vibes.join(", ")) : "") : "Add your name and interests so friends can find you.") + "</div></div></div>" +
      (likes.length ? '<p class="small" style="margin:10px 0 0">Likes ' + esc(likeText(likes)) + "</p>" : "") +
      '<button class="btn btn-sm" style="margin-top:12px" data-act="editProfile">' + (p.name ? "Edit profile" : "Set up your profile") + "</button></div></section>";
    h += '<section class="sec" aria-labelledby="frHead"><h2 id="frHead">Your friends (' + friends.length + ")</h2>" +
      (friends.length ? '<ul class="people-list">' + friends.map(friendRow).join("") + "</ul>" : '<p class="muted">No friends yet. Add people below, or share your invite link.</p>') + "</section>";
    h += sentInvites();
    h += '<section class="sec" aria-labelledby="pmHead"><h2 id="pmHead">People you may know</h2><p class="small muted" style="margin:0">Sample people for this demo. They accept friend requests and answer invites on their own.</p>' + peopleList(suggestedPeople(likes), likes) + "</section>";
    h += shareBox() + dataSection();
    return h + "</div>";
  }
  /* ---------- Your data (stands in for "delete account": Lineup has no accounts) ---------- */
  function dataSection() {
    var h = '<section class="sec data-sec" aria-labelledby="dataHead"><h2 id="dataHead">Your data</h2>' +
      '<p class="small muted" style="margin:6px 0 0">Lineup has no accounts. Your profile, plans, friends, and settings are saved only in this browser. <a href="privacy.html">Privacy</a> · <a href="terms.html">Terms</a></p>';
    if (!S.delOpen) return h + '<button class="btn btn-sm" style="margin-top:12px" id="delBtn" data-act="delOpen">Delete my data</button></section>';
    var ok = S.delText.trim().toUpperCase() === "DELETE";
    h += '<div class="card del-box" style="margin-top:12px"><div class="card-body"><h3 style="margin:0 0 6px">Delete everything Lineup saved?</h3>' +
      '<p class="small" style="margin:0 0 12px">This erases your profile, saved plans, friends, invites, notifications, location, and settings from this browser. It can’t be undone, and there’s no backup.</p>' +
      '<div class="field"><label for="delText">Type DELETE to confirm</label><input type="text" id="delText" data-input="delText" autocomplete="off" autocapitalize="characters" spellcheck="false" value="' + esc(S.delText) + '"' + (S.errors.del ? ' aria-invalid="true" aria-describedby="delErr"' : "") + "></div>" +
      (S.errors.del ? '<p class="err" id="delErr" role="alert">' + esc(S.errors.del) + "</p>" : "") +
      '<div class="row" style="margin-top:14px;gap:10px;flex-wrap:wrap"><button class="btn" data-act="delCancel">Cancel</button><button class="btn btn-danger" id="delGo" data-act="delConfirm" aria-disabled="' + !ok + '">Delete my data</button></div></div></div>';
    return h + "</section>";
  }
  function deleteAllData() {
    try {
      var keys = [];
      for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf("scene.") === 0) keys.push(k); }
      keys.forEach(function (k) { localStorage.removeItem(k); });
    } catch (e) { /* storage blocked: nothing was saved */ }
    try { sessionStorage.setItem("lineup.deleted", "1"); } catch (e) { /* no message then */ }
    skipUnload = true;
    location.replace(location.pathname + location.search); // a fresh start, dropping any #share link
  }
  function friendRow(p) {
    return '<li><span class="avatar" aria-hidden="true">' + initial(p.name) + '</span><div class="grow"><strong>' + esc(p.name) + '</strong><div class="small muted">Likes ' + likeText(p.likes) + '</div></div><div class="row">' +
      '<button class="linkish" data-act="removeFriend" data-id="' + p.id + '" aria-label="Remove ' + esc(p.name) + ' from friends">Remove</button></div></li>';
  }
  function sentInvites() {
    var invs = Social.invites();
    if (!invs.length) return "";
    return '<section class="sec" aria-labelledby="siHead"><h2 id="siHead">Invites you’ve sent</h2><ul class="list" style="margin-top:12px">' + invs.map(function (inv) {
      var e = evById[inv.eventId];
      return '<li class="card"><div class="card-body"><strong>' + esc(inv.title) + "</strong>" + (e ? '<div class="small muted">' + dayLabel(e.dayOffset) + " " + fmtTime(toMin(e.start)) + " · " + esc(e.venueInfo.name) + "</div>" : "") +
        '<ul class="reply-list">' + Object.keys(inv.replies).map(function (pid) { return "<li><span>" + esc(Social.person(pid).name) + "</span>" + replyBadge(inv.replies[pid]) + "</li>"; }).join("") + "</ul></div></li>";
    }).join("") + "</ul></section>";
  }

  function viewInvite() {
    var e = evById[S.inviteEvent], friends = Social.friends(), replies = Social.repliesFor(e.id), err = S.errors.invite || "", cat = CATS[e.category].toLowerCase();
    var h = '<div class="flow"><p class="kicker">Invite friends</p><h1 id="pageHead" tabindex="-1">' + esc(e.title) + '</h1><p class="muted step-help">' + dayLabel(e.dayOffset) + " " + fmtTime(toMin(e.start)) + " · " + esc(e.venueInfo.name) + "</p>";
    h += '<div class="seg invite-mode" role="group" aria-label="How to invite">' +
      '<button data-act="inviteMode" data-id="scene" aria-pressed="' + (S.inviteMode !== "text") + '">Friends on Lineup</button>' +
      '<button data-act="inviteMode" data-id="text" aria-pressed="' + (S.inviteMode === "text") + '">Text someone</button></div>';
    if (S.inviteMode === "text") return h + contactsBody(e) + "</div>";
    if (!friends.length) {
      h += '<div class="state"><h3>No friends on Lineup yet</h3><p class="muted">Add friends first, or tap Text someone above to invite anyone from your contacts.</p><button class="btn btn-primary" data-act="tab" data-tab="friends">Find friends</button></div>';
    } else {
      h += '<fieldset><legend>Who should come?</legend><ul class="people-list">' + friends.map(function (p) {
        var r = replies[p.id], likes = p.likes.indexOf(e.category) !== -1;
        return '<li><label class="check grow"><input type="checkbox" data-change="inviteSel" data-id="' + p.id + '"' + (S.inviteSel.indexOf(p.id) !== -1 ? " checked" : "") + (r ? " disabled" : "") + "> <span><strong>" + esc(p.name) + '</strong><span class="small muted" style="display:block">' +
          (likes ? "Likes " + cat : "Not usually into " + cat) + "</span></span></label>" + (r ? replyBadge(r) : "") + "</li>";
      }).join("") + "</ul></fieldset>";
      h += '<div class="field sec"><label for="invNote">Add a note (optional)</label><input type="text" id="invNote" data-input="invNote" placeholder="Want to come with me?" value="' + esc(S.inviteNote) + '"></div>';
      if (err) h += '<p class="err" role="alert">' + esc(err) + "</p>";
      h += '<p class="small muted" style="margin-top:12px">Sample friends answer on their own in this demo. You’ll get a notification when they reply.</p>';
    }
    h += '<div class="flow-nav"><button class="btn" data-act="inviteCancel">Cancel</button>' + (friends.length ? '<button class="btn btn-primary" data-act="sendInvites">Send invites</button>' : "<span></span>") + "</div></div>";
    return h;
  }

  /* ---------- Invite from contacts (people not on Lineup get a text) ---------- */
  var CONTACTS = D.listContacts();
  var canPickPhone = "contacts" in navigator && "ContactsManager" in window;
  var digits = U.digits, fmtTel = U.fmtTel;
  function contactById(id) { return S.ct.phone.concat(CONTACTS).filter(function (c) { return c.id === id; })[0]; }
  function textPlan() { return plan && plan.eventId === S.inviteEvent ? plan : planFor(S.inviteEvent); }
  function textedTels() { var tp = textPlan(); return tp ? tp.members.filter(function (m) { return m.tel; }).map(function (m) { return digits(m.tel); }) : []; }
  function defaultInviteMsg(e) {
    return "Want to come to " + e.title + " with me? " + dayLabel(e.dayOffset) + " at " + fmtTime(toMin(e.start)) + ", " + e.venueInfo.name + " (" + D.area(e.venueInfo.area).name + ").";
  }
  function sendLabel() { var n = S.ct.sel.length; return n ? "Text " + n + (n === 1 ? " person" : " people") : "Send text"; }

  function contactRow(c, done) {
    var on = S.ct.sel.indexOf(c.id) !== -1, sent = done.indexOf(digits(c.tel)) !== -1;
    return '<li><label class="check grow"><input type="checkbox" data-change="ctSel" data-id="' + c.id + '"' + (on ? " checked" : "") + (sent ? " disabled" : "") + '> <span class="avatar sm" aria-hidden="true">' + initial(c.name) + "</span><span><strong>" + esc(c.name) + '</strong><span class="small muted" style="display:block">' + fmtTel(c.tel) + "</span></span></label>" + (sent ? '<span class="reply">Texted</span>' : "") + "</li>";
  }
  function contactList() {
    var done = textedTels();
    function match(c) { return U.matchContact(c, S.ct.q); }
    var mine = S.ct.phone.filter(match), sample = CONTACTS.filter(match).sort(function (a, b) { return a.name.localeCompare(b.name); });
    if (!mine.length && !sample.length) return '<p class="muted small" style="padding:16px;margin:0">No contacts match “' + esc(S.ct.q.trim()) + '”.</p>';
    var h = "";
    if (mine.length) h += '<p class="ct-letter">From your phone</p><ul class="people-list">' + mine.map(function (c) { return contactRow(c, done); }).join("") + "</ul>";
    var letter = "";
    sample.forEach(function (c) {
      var l = c.name.charAt(0).toUpperCase();
      if (l !== letter) { h += (letter ? "</ul>" : "") + '<p class="ct-letter">' + l + '</p><ul class="people-list">'; letter = l; }
      h += contactRow(c, done);
    });
    return h + (letter ? "</ul>" : "");
  }

  function contactsBody(e) {
    var ct = S.ct, err = S.errors.ct || "";
    if (ct.out) return textReady();
    var h = '<p class="small muted" style="margin-top:14px">For people who aren’t on Lineup. They get a text from you with a link to see the plan.</p>';
    if (canPickPhone) h += '<button class="btn" style="margin-top:6px" data-act="phoneContacts">Choose from my phone</button>';
    h += '<div class="field" style="margin-top:14px"><label for="ctQ">Search contacts</label><input type="search" id="ctQ" data-input="ctQ" placeholder="Name or number" autocomplete="off" value="' + esc(ct.q) + '"></div>';
    h += '<div id="ctList" class="contact-scroll" data-keep-scroll role="group" aria-label="Contacts">' + contactList() + "</div>";
    h += '<p class="small muted" style="margin-top:6px">These are sample contacts.' + (canPickPhone ? " Choose from my phone adds real ones; Lineup only keeps them while this page is open." : " This browser doesn’t let websites read your phone’s contacts.") + "</p>";
    h += '<div class="field sec"><label for="ctMsg">Your message</label><textarea id="ctMsg" data-input="ctMsg" rows="3">' + esc(ct.msg) + '</textarea><p class="small muted" style="margin:6px 0 0">A link to see the plan is added at the end.</p></div>';
    if (err) h += '<p class="err" role="alert">' + esc(err) + "</p>";
    return h + '<div class="flow-nav"><button class="btn" data-act="inviteCancel">Cancel</button><button class="btn btn-primary" id="sendTextsBtn" data-act="sendTexts">' + sendLabel() + "</button></div>";
  }

  function textReady() {
    var o = S.ct.out;
    return '<section class="sec text-ready" aria-labelledby="readyHead"><h2 id="readyHead" tabindex="-1">Your text is ready</h2>' +
      '<p class="muted">To ' + esc(o.names.join(", ")) + ". Open Messages, check the text, and tap Send. " + (o.newPlan ? "They’re added to a new plan for this event; save it on the next screen." : "They’re added to Who’s coming.") + "</p>" +
      '<div class="text-preview">' + esc(o.body) + "</div>" +
      '<div class="row"><a class="btn btn-primary" href="' + esc(o.href) + '" data-sms>Open Messages</a><button class="btn" data-act="copyText">Copy text</button></div>' +
      '<p class="small muted" style="margin-top:10px">Lineup can’t send texts by itself. On a computer without Messages, copy the text and send it from your phone.</p>' +
      '<div class="flow-nav"><span></span><button class="btn" data-act="contactsDone">See your plan</button></div></section>';
  }

  // The plan travels inside the link, so whoever opens it sees the same plan.
  function shareLink(p) {
    var me = Social.profile();
    return location.origin + location.pathname + "#share=" + U.encodeShare(U.sharePlanData(p, me && me.name ? firstName(me.name) : "", titleOf));
  }
  function readShare() { return U.decodeShare(location.hash); }
  function smsHref(tels, body) { return U.smsHref(tels, body, navigator.userAgent); }

  function viewShared() {
    var d = S.shared || {}, e = !d.broken && evById[d.e];
    if (!e) return '<div class="flow"><div class="state"><h3>This plan link doesn’t work</h3><p class="muted">It may have been cut off when it was copied. Ask the person who sent it for a new one.</p><button class="btn btn-primary" data-act="sharedDone">Explore Lineup</button></div></div>';
    var who = d.f || "A friend", names = [d.f || "Your friend"].concat(d.n || []);
    var h = '<div class="flow"><p class="kicker">' + esc(who) + " invited you</p><h1 id=\"pageHead\" tabindex=\"-1\">" + esc(e.title) + "</h1>";
    h += '<section class="card sec" aria-label="The event">' + imageSlot(e.id, "c-" + e.category + " r-16x9", e.title) + '<div class="card-body">' +
      '<p class="card-meta"><span>' + dayLabel(e.dayOffset) + " · " + fmtTime(toMin(e.start)) + " to " + fmtTime(toMin(e.start) + e.durationMin) + '</span><span class="price">' + (adultPrice(e) === 0 ? "Free" : money(adultPrice(e))) + "</span></p>" +
      '<p class="where">' + esc(e.venueInfo.name) + " · " + esc(D.area(e.venueInfo.area).name) + ", " + esc(D.city) + "</p><p>" + esc(e.blurb) + "</p></div></section>";
    if ((d.i || []).length > 1) {
      h += '<section class="sec" aria-labelledby="shDay"><h2 id="shDay" style="margin-bottom:12px">The day</h2><ol class="stops">' + d.i.map(function (it) {
        var ev = it[0] === "e" && evById[it[1]], meal = it[0] === "m" && mealById[it[1]];
        var title = ev ? ev.title : meal ? meal.name : it[1];
        return '<li class="stop"><div class="time">' + (ev ? fmtTime(toMin(ev.start)) : meal ? "Eat" : "Stop") + "</div><div><strong>" + esc(title) + "</strong>" + (ev && ev.id === e.id ? ' <span class="top-pick">Main event</span>' : "") + "</div></li>";
      }).join("") + "</ol></section>";
    }
    h += '<section class="sec" aria-labelledby="shWho"><h2 id="shWho">Who’s invited</h2><p>' + esc(names.join(", ")) + "</p></section>";
    h += '<p class="note sec">Reply to ' + esc(who) + "’s text to say if you can make it. Events and prices on Lineup are sample data.</p>";
    return h + '<div class="row sec"><button class="btn btn-primary" data-act="sharedDone">Explore Lineup</button></div></div>';
  }

  function timeAgo(t) {
    var m = Math.round((Date.now() - t) / 60000);
    if (m < 1) return "Just now";
    if (m < 60) return m + " min ago";
    if (m < 60 * 24) return Math.round(m / 60) + " hr ago";
    return Math.round(m / 1440) + (Math.round(m / 1440) === 1 ? " day ago" : " days ago");
  }
  function viewInbox() {
    var notes = Social.notifications();
    var h = '<div class="flow"><p class="kicker">Notifications</p><h1 id="pageHead" tabindex="-1">What’s <span class="hl">new</span></h1>';
    if (!notes.length) return h + '<div class="state"><h3>Nothing yet</h3><p class="muted">When friends accept a request or answer an invite, it shows up here.</p><button class="btn btn-primary" data-act="tab" data-tab="friends">Find friends</button></div></div>';
    return h + '<ul class="inbox">' + notes.map(function (n) {
      var who = n.person ? Social.person(n.person) : null;
      return '<li class="note-item' + (n.read ? "" : " unread") + '"><span class="avatar" aria-hidden="true">' + initial(who ? who.name : "S") + '</span><div class="grow"><p>' + (n.read ? "" : '<span class="new-tag">New</span> ') + esc(n.text) + "</p>" +
        '<div class="small muted">' + timeAgo(n.at) + " " + statusBadge("sample") + "</div>" +
        (n.event && evById[n.event] ? '<button class="linkish" data-act="openEvent" data-id="' + n.event + '">See the event</button>' : "") + "</div></li>";
    }).join("") + "</ul></div>";
  }

  /* ---------- Actions ---------- */
  function toast(msg) {
    var t = document.getElementById("toast");
    t.textContent = msg;
    clearTimeout(toast.t);
    toast.t = setTimeout(function () { t.textContent = ""; }, 2600);
  }
  // After "Delete my data", say so once on the fresh page.
  try { if (sessionStorage.getItem("lineup.deleted")) { sessionStorage.removeItem("lineup.deleted"); setTimeout(function () { toast("Your Lineup data was deleted from this browser."); }, 300); } } catch (e) { /* ignore */ }

  function override(itin, lineId) {
    itin.overrides = itin.overrides || {};
    return itin.overrides[lineId] || (itin.overrides[lineId] = {});
  }
  function currentBudgetItin() { return itinById(S.itin); }
  function lineIn(itin, id) { return buildLines(itin).filter(function (l) { return l.id === id; })[0]; }

  // Leaving a plan nobody saved asks first: save it, don't save, or stay.
  var LEAVES = { tab: 1, home: 1, openPlan: 1, openEvent: 1, homeCat: 1, homeSeeAll: 1 };
  var leaveDlg = document.getElementById("leaveDlg"), pendingLeave = null, skipUnload = false;
  function draftHere() { return S.tab === "planView" && isDraft(plan) ? plan : S.tab === "invite" && isDraft(textPlan()) ? textPlan() : null; }
  function onDraftScreen() { return !!draftHere(); }
  document.addEventListener("click", function (ev) {
    if (ev.target.closest("a[data-sms]")) { skipUnload = true; setTimeout(function () { skipUnload = false; }, 1500); return; }
    var el = ev.target.closest("[data-act]");
    if (!el || !LEAVES[el.dataset.act] || !onDraftScreen() || el.dataset.allowLeave) return;
    ev.preventDefault(); ev.stopImmediatePropagation();
    pendingLeave = el; plan = draftHere();
    document.getElementById("leaveTitle").textContent = "Save your plan for " + evById[plan.eventId].title + "?";
    leaveDlg.showModal();
  }, true);
  leaveDlg.addEventListener("click", function (ev) {
    var b = ev.target.closest("[data-leave]");
    if (!b) return;
    var choice = b.dataset.leave, go = pendingLeave;
    leaveDlg.close(); pendingLeave = null;
    if (choice === "stay") return;
    if (choice === "save") { plan.saved = true; save(); toast("Plan saved to My plans"); }
    else { plans = plans.filter(function (x) { return x !== plan; }); plan = null; save(); toast("Draft not saved"); }
    if (go) { go.dataset.allowLeave = "1"; go.click(); delete go.dataset.allowLeave; }
  });
  window.addEventListener("beforeunload", function (ev) {
    if (onDraftScreen() && !skipUnload) { ev.preventDefault(); ev.returnValue = ""; }
  });

  document.addEventListener("click", function (ev) {
    var el = ev.target.closest("[data-act]");
    if (!el || el.getAttribute("aria-disabled") === "true") return;
    var act = el.dataset.act, id = el.dataset.id, F = S.F, itin = itinById(S.itin);
    switch (act) {
      case "tab": S.tab = el.dataset.tab; render(); window.scrollTo(0, 0); main.focus({ preventScroll: true }); return;
      case "pdPick":
        var field = el.dataset.field, val = el.dataset.id;
        if (el.dataset.single) S.pd[field] = val;
        else { var at = S.pd[field].indexOf(val); if (at === -1) S.pd[field].push(val); else S.pd[field].splice(at, 1); }
        break;
      case "obStep":
        if (S.ob === 1 && +id > 1 && !S.pd.name.trim()) {
          S.errors.pd = "Add your name so friends can find you.";
          render(); document.getElementById("pdName").focus(); return;
        }
        S.errors.pd = ""; S.ob = +id; render(); window.scrollTo(0, 0);
        document.getElementById("obHead").focus({ preventScroll: true });
        return;
      case "obSkip":
        Social.saveProfile(Object.assign(blankProfile(), { skipped: true }));
        S.tab = "home"; render(); window.scrollTo(0, 0); main.focus({ preventScroll: true });
        return;
      case "obFinish":
        Social.saveProfile(Object.assign({}, S.pd, { name: S.pd.name.trim() }));
        applyProfile(); S.tab = "home"; render(); window.scrollTo(0, 0); main.focus({ preventScroll: true });
        toast("Welcome to Lineup, " + firstName(S.pd.name));
        return;
      case "editProfile":
        S.pd = JSON.parse(JSON.stringify(Social.profile() || blankProfile()));
        S.errors.pd = ""; S.tab = "profile"; render(); window.scrollTo(0, 0);
        document.getElementById("pageHead").focus({ preventScroll: true });
        return;
      case "saveProfile":
        if (!S.pd.name.trim()) { S.errors.pd = "Add your name so friends can find you."; render(); document.getElementById("pdName").focus(); return; }
        Social.saveProfile(Object.assign({}, S.pd, { name: S.pd.name.trim(), skipped: false }));
        applyProfile(); S.errors.pd = ""; S.tab = "friends"; render(); window.scrollTo(0, 0); toast("Profile saved");
        return;
      case "cancelProfile": S.tab = "friends"; break;
      case "addFriend":
        Social.addFriend(id); toast("Friend request sent to " + Social.person(id).name); break;
      case "removeFriend":
        var exFriend = Social.person(id);
        Social.removeFriend(id); toast(exFriend.name + " removed from friends"); break;
      case "view": S.view = id === "map" ? "map" : "list"; break;
      case "selectPlans":
        S.planSel = []; render();
        var firstBox = document.querySelector(".pick-box");
        if (firstBox) firstBox.focus({ preventScroll: true });
        return;
      case "selectDone":
        S.planSel = null; render();
        document.getElementById("selectPlans").focus({ preventScroll: true });
        return;
      case "selectAllPlans":
        var allIds = savedPlans().map(function (x) { return x.id; });
        S.planSel = S.planSel.length === allIds.length ? [] : allIds; break;
      case "deleteSelected":
        var n = S.planSel.length;
        if (!window.confirm("Delete " + n + (n === 1 ? " plan" : " plans") + "? This can’t be undone.")) return;
        var gone = S.planSel;
        plans = plans.filter(function (x) { return gone.indexOf(x.id) === -1; });
        if (plan && gone.indexOf(plan.id) !== -1) plan = null;
        save(); S.planSel = null; render(); window.scrollTo(0, 0);
        document.getElementById("pageHead").focus({ preventScroll: true });
        toast(n + (n === 1 ? " plan" : " plans") + " deleted");
        return;
      case "shareLink":
        S.shareOpen = true; render();
        document.getElementById("shareText").focus({ preventScroll: true });
        return;
      case "delOpen":
        S.delOpen = true; S.delText = ""; S.errors.del = ""; render();
        document.getElementById("delText").focus();
        return;
      case "delCancel":
        S.delOpen = false; S.errors.del = ""; render();
        document.getElementById("delBtn").focus({ preventScroll: true });
        return;
      case "delConfirm":
        if (S.delText.trim().toUpperCase() !== "DELETE") { S.errors.del = "Type DELETE to confirm, or tap Cancel to keep your data."; render(); document.getElementById("delText").focus(); return; }
        deleteAllData();
        return;
      case "shareClose":
        S.shareOpen = false; render();
        document.getElementById("shareBtn").focus({ preventScroll: true });
        return;
      case "nativeShare":
        navigator.share({ title: "Lineup", text: JOIN_PITCH, url: Social.inviteLink() }).catch(function (err) {
          if (err && err.name !== "AbortError") toast("Sharing isn\u2019t available here. Use Text it, Email it, or Copy link.");
        });
        return;
      case "copyInvite":
        var full = joinText();
        var copied = function () { toast("Invite link copied"); };
        // If the clipboard API is blocked, fall back to selecting and copying the hidden field.
        var fallback = function () {
          var f = document.getElementById("inviteLinkField");
          f.value = full; f.classList.remove("sr-only"); f.select();
          var ok = false; try { ok = document.execCommand("copy"); } catch (e2) { ok = false; }
          f.classList.add("sr-only");
          if (ok) copied(); else toast("Couldn\u2019t copy automatically. Select the invite above and copy it.");
        };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(full).then(copied, fallback);
        else fallback();
        return;
      case "inviteTo":
        S.prevTab = S.tab === "invite" ? S.prevTab : S.tab; S.inviteEvent = id; S.inviteSel = []; S.inviteNote = ""; S.errors.invite = "";
        S.inviteMode = el.dataset.mode === "text" ? "text" : "scene";
        S.ct = { q: "", sel: [], phone: S.ct.phone, msg: defaultInviteMsg(evById[id]), out: null }; S.errors.ct = "";
        S.tab = "invite"; render(); window.scrollTo(0, 0);
        document.getElementById("pageHead").focus({ preventScroll: true });
        return;
      case "inviteCancel": S.ct.out = null; S.tab = S.prevTab; render(); return;
      case "inviteMode": S.inviteMode = id; S.errors.invite = S.errors.ct = ""; render(); return;
      case "sendInvites":
        if (!S.inviteSel.length) { S.errors.invite = "Pick at least one friend to invite."; break; }
        var ev = evById[S.inviteEvent], names = S.inviteSel.map(function (pid) { return firstName(Social.person(pid).name); });
        Social.invite(ev, S.inviteSel, S.inviteNote.trim());
        S.tab = S.prevTab; render();
        var back = document.getElementById("inv-" + ev.id);
        if (back) { back.scrollIntoView({ block: "center" }); back.focus({ preventScroll: true }); }
        toast("Invite sent to " + names.join(", "));
        return;
      case "openEvent":
        S.F = { mood: null, when: "any", from: "", to: "", cats: [], maxMi: null, maxPrice: null, age: null, q: evById[id].title };
        S.tab = "discover"; render(); window.scrollTo(0, 0); main.focus({ preventScroll: true });
        return;
      case "home": S.tab = "home"; render(); window.scrollTo(0, 0); main.focus({ preventScroll: true }); return;
      case "toTry": ev.preventDefault(); document.getElementById("tryHead").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); document.getElementById("tryHead").focus({ preventScroll: true }); return;
      case "homeMood": S.home.mood = id; break;
      case "homeSeeAll":
      case "homeCat":
        S.F = { mood: act === "homeSeeAll" ? S.home.mood : null, when: "any", from: "", to: "", cats: act === "homeCat" ? [id] : [], maxPrice: act === "homeSeeAll" ? S.home.max : null, maxMi: null, age: null, q: "" };
        S.tab = "discover"; render(); window.scrollTo(0, 0); main.focus({ preventScroll: true }); return;
      case "mood":
        if (id === "all") {
          // Clears every filter, then brings the full list into view on phones.
          S.F = { mood: null, when: "any", from: "", to: "", cats: [], maxMi: null, maxPrice: null, age: null, q: "" };
          render();
          if (!window.matchMedia("(min-width: 900px)").matches) document.getElementById("resultsHead").scrollIntoView();
          return;
        }
        F.mood = F.mood === id ? null : id; break;
      case "when": F.when = id; if (id !== "custom") F.from = F.to = ""; break;
      case "cat": F.cats = F.cats.indexOf(id) === -1 ? F.cats.concat(id) : F.cats.filter(function (c) { return c !== id; }); break;
      case "clear": clearFilter(id); break;
      case "reset": S.F = { mood: null, when: "any", from: "", to: "", cats: [], maxMi: null, maxPrice: null, age: null, q: "" }; toast("Filters reset"); break;
      case "retry": loadEvents(); return;
      case "planThis":
        var chosen = evById[id], made = planFor(id) || makePlan(chosen);
        if (plans.indexOf(made) === -1) { plans.push(made); save(); toast("Plan started. Tap Save plan at the bottom to keep it."); }
        plan = made; S.itin = "A"; S.errors = {}; S.draft = null; S.tab = "planView"; render(); window.scrollTo(0, 0);
        document.getElementById("pageHead").focus({ preventScroll: true });
        return;
      case "openPlan":
        plan = planById(id); S.itin = "A"; S.errors = {}; S.draft = null; S.tab = "planView"; render(); window.scrollTo(0, 0);
        document.getElementById("pageHead").focus({ preventScroll: true });
        return;
      case "savePlan":
        plan.saved = true; save(); render();
        document.getElementById("saveHead").focus({ preventScroll: true });
        toast("Plan saved to My plans");
        return;
      case "contactsDone":
        plan = textPlan(); S.ct.out = null; S.tab = "planView"; render();
        var cb = document.getElementById("contactsBtn");
        if (cb) { cb.scrollIntoView({ block: "center" }); cb.focus({ preventScroll: true }); }
        return;
      case "phoneContacts":
        navigator.contacts.select(["name", "tel"], { multiple: true }).then(function (list) {
          list.forEach(function (c) {
            var tel = (c.tel || [])[0];
            if (!tel) return;
            var cid = "ph" + digits(tel);
            if (!S.ct.phone.some(function (x) { return x.id === cid; })) S.ct.phone.push({ id: cid, name: (c.name || [])[0] || fmtTel(tel), tel: tel });
            if (S.ct.sel.indexOf(cid) === -1) S.ct.sel.push(cid);
          });
          S.errors.ct = ""; render();
        }, function () { /* picker closed */ });
        return;
      case "sendTexts":
        var picked = S.ct.sel.map(contactById).filter(Boolean);
        if (!picked.length) { S.errors.ct = "Pick at least one contact to text."; render(); return; }
        var had = textedTels(), tp = textPlan(), madeNew = !tp;
        // Texted people join the plan for this event; start one if there isn't one yet.
        if (madeNew) { tp = makePlan(evById[S.inviteEvent]); plans.push(tp); }
        picked.forEach(function (c) {
          if (had.indexOf(digits(c.tel)) === -1) tp.members.push({ id: "m" + uid(), name: c.name, kind: "adult", household: "h" + uid(), tel: c.tel, texted: true });
        });
        save();
        var smsBody = (S.ct.msg.trim() || defaultInviteMsg(evById[tp.eventId])) + "\n\nSee the plan: " + shareLink(tp);
        var tels = picked.map(function (c) { return c.tel; });
        S.ct.out = { names: picked.map(function (c) { return firstName(c.name); }), body: smsBody, href: smsHref(tels, smsBody), newPlan: madeNew };
        S.ct.sel = []; S.errors.ct = "";
        render(); window.scrollTo(0, 0);
        document.getElementById("readyHead").focus({ preventScroll: true });
        // On a phone, go straight to Messages with the text filled in.
        if (window.matchMedia("(pointer: coarse)").matches) { skipUnload = true; setTimeout(function () { skipUnload = false; }, 1500); location.href = S.ct.out.href; }
        return;
      case "copyText":
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(S.ct.out.body).then(function () { toast("Text copied"); }, function () { toast("Couldn’t copy. Your browser blocked it."); });
        else toast("Couldn’t copy. Your browser blocked it.");
        return;
      case "sharedDone":
        history.replaceState(null, "", location.pathname + location.search);
        S.shared = null;
        if (Social.profile()) S.tab = "home"; else { S.tab = "welcome"; S.pd = blankProfile(); }
        render(); window.scrollTo(0, 0); main.focus({ preventScroll: true });
        return;
      case "deletePlan":
        if (isDraft(plan)) {
          if (!window.confirm("Throw away this draft? It hasn’t been saved.")) return;
          plans = plans.filter(function (x) { return x !== plan; }); plan = null; save();
          S.tab = "discover"; render(); window.scrollTo(0, 0); main.focus({ preventScroll: true }); toast("Draft thrown away");
          return;
        }
        var doomed = evById[plan.eventId].title;
        if (!window.confirm("Delete your plan for " + doomed + "? This can\u2019t be undone.")) return;
        plans = plans.filter(function (x) { return x !== plan; }); plan = null; save();
        S.tab = "plans"; render(); window.scrollTo(0, 0); main.focus({ preventScroll: true }); toast("Plan for " + doomed + " deleted");
        return;
      case "addNearby":
        var extra = evById[id], mainEv = evById[itin.main], afterMain = toMin(extra.start) > toMin(mainEv.start);
        var mainAt = itin.items.findIndex(function (i) { return i.kind === "event" && i.ref === mainEv.id; });
        itin.items.splice(afterMain ? mainAt + 1 : mainAt, 0, { id: uid(), kind: "event", ref: id });
        if (!afterMain && mainAt === 0) itin.start = toHHMM(Math.floor(Math.max(6 * 60, toMin(extra.start) - 45) / 15) * 15);
        save(); toast(extra.title + " added to your day"); break;
      case "removeMember":
        var gone = member(id);
        plan.members = plan.members.filter(function (m) { return m.id !== id; });
        save(); toast(gone.name + " removed"); break;
      case "copySummary": copySummary(); return;
      case "addMeal":
        var mainEv = evById[itin.main], place = mealById[id];
        var at = itin.items.findIndex(function (i) { return i.kind === "event" && i.ref === mainEv.id; });
        var meal = { id: uid(), kind: "meal", ref: id }, before = el.dataset.when === "before";
        if (before) {
          itin.items.splice(at, 0, meal);
          // Leave time to get there and eat before the event starts.
          if (at === 0) {
            var lead = 75 + travelMin(D.area(plan.area), place.venueInfo).min + travelMin(place.venueInfo, mainEv.venueInfo).min + 10;
            itin.start = toHHMM(Math.max(6 * 60, Math.floor((toMin(mainEv.start) - lead) / 15) * 15));
          }
        } else itin.items.splice(at + 1, 0, meal);
        save(); toast(place.name + " added " + (before ? "before " : "after ") + mainEv.title); break;
      case "moveStop":
        var i = itin.items.findIndex(function (x) { return x.id === id; }), j = i + (+el.dataset.dir);
        if (j < 0 || j >= itin.items.length) return;
        var tmp = itin.items[i]; itin.items[i] = itin.items[j]; itin.items[j] = tmp;
        save(); render();
        var again = document.querySelector('[data-act="moveStop"][data-id="' + id + '"][data-dir="' + el.dataset.dir + '"]');
        if (again) again.focus();
        return;
      case "removeStop": itin.items = itin.items.filter(function (x) { return x.id !== id; }); save(); toast("Stop removed"); break;
      case "removeCost":
        var bi = currentBudgetItin();
        bi.manualLines = bi.manualLines.filter(function (l) { return l.id !== id; }); save(); toast("Cost removed"); break;
      case "removeExtra":
        var bx = currentBudgetItin();
        bx.extraActuals = bx.extraActuals.filter(function (x) { return x.id !== id; }); save(); break;
      default: return;
    }
    render();
  });

  // Remember whether the filter panel is open, so re-renders keep it that way.
  document.addEventListener("toggle", function (ev) {
    if (ev.target.id === "moreFilters") S.filtersOpen = ev.target.open;
  }, true);

  // Sliders update live while dragging, without rebuilding the slider itself.
  document.addEventListener("input", function (ev) {
    var el = ev.target;
    if (el.id === "fPrice") { var c = sliderCents(el); setSliderText(el, c); dimByPrice(c); }
    else if (el.id === "hPrice") { S.home.max = sliderCents(el); setSliderText(el, S.home.max); document.getElementById("homePicks").innerHTML = homePicks(); }
    else if (el.id === "bPerRange") liveBudget(el);
  });
  document.addEventListener("change", function (ev) {
    var el = ev.target;
    if (el.id === "npKind") document.getElementById("npKid").hidden = el.value !== "child";
    else if (el.id === "fPrice") { S.F.maxPrice = sliderCents(el); render(); }
    else if (el.id === "bPerRange") { liveBudget(el); render(); }
  });

  // Text fields that update state while typing, without re-rendering.
  document.addEventListener("input", function (ev) {
    var k = ev.target.dataset.input;
    if (k === "pdName") S.pd.name = ev.target.value;
    else if (k === "invNote") S.inviteNote = ev.target.value;
    else if (k === "delText") { S.delText = ev.target.value; var go = document.getElementById("delGo"); if (go) go.setAttribute("aria-disabled", String(S.delText.trim().toUpperCase() !== "DELETE")); }
    else if (k === "ctMsg") S.ct.msg = ev.target.value;
    else if (k === "ctQ") { S.ct.q = ev.target.value; document.getElementById("ctList").innerHTML = contactList(); document.getElementById("ctList").scrollTop = 0; }
  });

  var qTimer;
  document.addEventListener("input", function (ev) {
    if (ev.target.dataset.change !== "q") return;
    clearTimeout(qTimer);
    qTimer = setTimeout(function () { S.F.q = ev.target.value.trim(); render(); }, 200);
  });

  document.addEventListener("change", function (ev) {
    var el = ev.target, k = el.dataset.change;
    if (!k || k === "q") return;
    var F = S.F, itin = itinById(S.itin), bi = currentBudgetItin(), v = el.value;
    switch (k) {
      case "from": F.from = v; if (F.to && F.to < v) F.to = v; break;
      case "to": F.to = v; break;
      case "maxMi": F.maxMi = v === "" ? null : +v; break;
      case "age": F.age = v || null; break;
      case "pdArea": S.pd.area = v; return;
      case "pdStep": S.pd.stepFree = el.checked; return;
      case "planPick":
        var pp = el.dataset.id;
        S.planSel = el.checked ? S.planSel.concat(pp) : S.planSel.filter(function (x) { return x !== pp; });
        render();
        return;
      case "taxPct":
        var tp = U.cleanTaxPct(v);
        if (tp == null) { S.errors.tax = "Enter a rate from 0 to 20."; break; }
        S.errors.tax = ""; plan.taxPct = tp; save(); break;
      case "ctSel":
        var cpick = el.dataset.id;
        S.ct.sel = el.checked ? S.ct.sel.concat(cpick) : S.ct.sel.filter(function (x) { return x !== cpick; });
        S.errors.ct = "";
        document.getElementById("sendTextsBtn").textContent = sendLabel();
        return;
      case "inviteSel":
        var pick = el.dataset.id;
        S.inviteSel = el.checked ? S.inviteSel.concat(pick) : S.inviteSel.filter(function (x) { return x !== pick; });
        S.errors.invite = "";
        return;
      case "itinStart": if (v) { itin.start = v; save(); } break;
      case "transport": plan.transport = v; save(); break;
      case "swap":
        var it = itin.items.filter(function (x) { return x.id === el.dataset.id; })[0];
        if (it && v) { it.ref = v; save(); toast("Swapped in " + titleOf(it)); }
        break;
      case "budgetTotal":
        var c = B.parseMoneyInput(v);
        S.errors.budget = S.errors.budget || {};
        if (Number.isNaN(c)) { S.errors.budget.total = "Enter an amount like 40 or 40.50."; break; }
        S.errors.budget.total = "";
        plan.budget.totalCents = c;
        save(); break;
      case "include":
        var o = override(bi, el.dataset.line), line = lineIn(bi, el.dataset.line);
        var inc = (o.includes || line.includes).slice();
        if (el.checked) { if (inc.indexOf(el.dataset.member) === -1) inc.push(el.dataset.member); }
        else inc = inc.filter(function (x) { return x !== el.dataset.member; });
        o.includes = plan.members.map(function (m) { return m.id; }).filter(function (id) { return inc.indexOf(id) !== -1; });
        save(); break;
      case "splitMode":
        var om = override(bi, el.dataset.line);
        om.split = { mode: v, values: {} };
        var ln = lineIn(bi, el.dataset.line);
        if (v === "amount" && ln.amountCents != null) {
          var parts = B.allocate(ln.amountCents, ln.includes.map(function () { return 1; }));
          ln.includes.forEach(function (id, i) { om.split.values[id] = parts[i]; });
        } else if (v === "percent") {
          var pc = B.allocate(10000, ln.includes.map(function () { return 1; }));
          ln.includes.forEach(function (id, i) { om.split.values[id] = pc[i] / 100; });
        }
        save(); break;
      case "splitValue":
        var os = override(bi, el.dataset.line);
        os.split = os.split || { mode: "even", values: {} };
        os.split.values = os.split.values || {};
        if (os.split.mode === "amount") {
          var cents = B.parseMoneyInput(v);
          os.split.values[el.dataset.member] = Number.isNaN(cents) || cents == null ? 0 : cents;
        } else os.split.values[el.dataset.member] = v === "" ? (os.split.mode === "shares" ? 1 : 0) : parseFloat(v) || 0;
        save(); break;
      case "manualAmount":
        var ml = bi.manualLines.filter(function (l) { return l.id === el.dataset.line; })[0];
        var mc = B.parseMoneyInput(v);
        if (ml && !Number.isNaN(mc)) { ml.amountCents = mc; save(); }
        break;
      case "actual":
        var ac = B.parseMoneyInput(v);
        if (Number.isNaN(ac)) { S.errors.actual = "Enter an amount like 42 or 42.50."; break; }
        S.errors.actual = "";
        if (ac == null) delete bi.actuals[el.dataset.line]; else bi.actuals[el.dataset.line] = ac;
        save(); break;
      default: return;
    }
    render();
  });

  document.addEventListener("submit", function (ev) {
    var f = ev.target, kind = f.dataset.form;
    if (!kind) return;
    ev.preventDefault();
    var d = new FormData(f), bi = currentBudgetItin(), itin = itinById(S.itin);
    if (kind === "person") {
      var name = String(d.get("name") || "").trim(), isKid = d.get("kind") === "child", age = parseInt(d.get("age"), 10);
      var bud = B.parseMoneyInput(d.get("budget"));
      S.draft = { name: name, kind: d.get("kind"), age: d.get("age"), with: d.get("with") };
      if (!name) S.errors.person = "Enter a name.";
      else if (isKid && !(age >= 0 && age < 18)) S.errors.person = "Enter the child’s age (0 to 17).";
      else if (isKid && !d.get("with")) S.errors.person = "Pick who this child comes with, so their costs go to the right adults.";
      else if (Number.isNaN(bud)) S.errors.person = "Enter a budget like 40 or 40.50, or leave it blank.";
      else {
        S.errors.person = "";
        S.draft = null;
        var m = { id: "m" + uid(), name: name, kind: isKid ? "child" : "adult", household: (isKid ? d.get("with") : d.get("same")) || "h" + uid() };
        if (isKid) m.age = age;
        if (bud != null && !isKid) m.budgetCents = bud;
        if (d.get("stepfree")) m.needs = ["step-free"];
        if (d.get("until")) m.availUntil = d.get("until");
        plan.members.push(m);
        save(); toast(name + " added");
      }
    } else if (kind === "stop") {
      var what = String(d.get("what")), dur = d.get("dur") ? parseInt(d.get("dur"), 10) : null;
      if (dur != null && !(dur > 0 && dur <= 600)) S.errors.stop = "Enter minutes between 1 and 600.";
      else if (what === "custom" && !String(d.get("title") || "").trim()) S.errors.stop = "Give this stop a name.";
      else {
        S.errors.stop = "";
        var p = what.split(":"), item = { id: uid() };
        if (p[0] === "event" || p[0] === "meal") { item.kind = p[0]; item.ref = p[1]; if (dur && p[0] === "meal") item.durationMin = dur; }
        else { item.kind = p[0]; item.title = String(d.get("title") || "").trim() || "Break"; item.durationMin = dur || 30; }
        itin.items.push(item);
        save(); toast("Stop added");
      }
    } else if (kind === "cost") {
      var label = String(d.get("label") || "").trim(), amt = B.parseMoneyInput(d.get("amount"));
      if (!label) S.errors.cost = "Say what this cost is for.";
      else if (Number.isNaN(amt)) S.errors.cost = "Enter an amount like 25 or 25.50, or leave it blank.";
      else {
        S.errors.cost = "";
        bi.manualLines.push({ id: "c" + uid(), label: label, category: d.get("category"), amountCents: amt });
        save(); toast("Cost added");
      }
    } else if (kind === "extra") {
      var xl = String(d.get("label") || "").trim(), xa = B.parseMoneyInput(d.get("amount"));
      if (!xl) S.errors.extra = "Say what it was.";
      else if (xa == null || Number.isNaN(xa)) S.errors.extra = "Enter an amount like 12 or 12.50.";
      else {
        S.errors.extra = "";
        bi.extraActuals.push({ id: "x" + uid(), label: xl, category: d.get("category"), cents: xa });
        save(); toast("Added");
      }
    }
    render();
    var firstErr = main.querySelector(".err[role=alert]");
    if (firstErr) { var dd = firstErr.closest("details"); if (dd) dd.open = true; }
  });

  function copySummary() {
    var e = evById[plan.eventId], itin = plan.itineraries[0];
    var lines = ["Plan: " + e.title, dayLabel(e.dayOffset) + ", " + fmtTime(toMin(e.start)) + " at " + e.venueInfo.name + ", " + D.area(e.venueInfo.area).name + ", " + D.city,
      "Who\u2019s going: " + plan.members.map(function (m) { return m.name; }).join(", ")];
    if (itin.items.length > 1) {
      lines.push("The day:");
      schedule(itin).stops.forEach(function (st) { lines.push("- " + fmtTime(st.start) + " " + titleOf(st.it)); });
    }
    lines.push("Estimated total: " + money(budgetFor(itin).sum.totalCents, true) + " (sample prices, includes ~" + taxPct() + "% estimated tax)");
    lines.push("Made with Lineup. Events and prices are sample data.");
    var text = lines.join("\n");
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { toast("Plan summary copied"); }, function () { toast("Couldn’t copy. Your browser blocked it."); });
    } else toast("Couldn’t copy. Your browser blocked it.");
  }

  /* ---------- Location ---------- */
  var locBtn = document.getElementById("locBtn"), locPanel = document.getElementById("locPanel");
  function renderLoc() {
    locPanel.innerHTML = '<div class="field"><label for="areaPick">Find things near</label><select id="areaPick">' + (S.here ? opt("", "My location", true) : "") + D.areas.map(function (a) { return opt(a.id, a.name + ", " + D.city, !S.here && S.area === a.id); }).join("") + "</select></div>" +
      '<button class="btn" id="useLoc" style="margin-top:8px">Use my location</button>' + (S.locNote ? '<p class="small" role="status" style="margin-top:8px">' + esc(S.locNote) + "</p>" : "");
  }
  locBtn.addEventListener("click", function () {
    var open = locPanel.hidden;
    locPanel.hidden = !open;
    locBtn.setAttribute("aria-expanded", String(open));
    if (open) { renderLoc(); document.getElementById("areaPick").focus(); }
  });
  locPanel.addEventListener("change", function (ev) {
    if (ev.target.id !== "areaPick" || !ev.target.value) return;
    S.area = ev.target.value; store.set(LOC_KEY, S.area); S.here = null; store.set(HERE_KEY, null); S.locNote = ""; renderLoc(); render();
  });
  locPanel.addEventListener("click", function (ev) {
    if (ev.target.id !== "useLoc") return;
    if (!navigator.geolocation) { S.locNote = "This browser can’t share location. Pick an area instead."; renderLoc(); return; }
    S.locNote = "Asking for your location…"; renderLoc();
    navigator.geolocation.getCurrentPosition(function (pos) {
      var g = U.latLonToGrid(pos.coords.latitude, pos.coords.longitude), near = U.nearestArea(g, D.areas);
      if (near.miles > 25) {
        // Too far from Charleston for distances from you to help.
        S.here = null; store.set(HERE_KEY, null);
        S.locNote = "You\u2019re about " + Math.round(near.miles) + " miles from " + D.city + ", so distances are measured from " + D.area(S.area).name + ". Pick an area to change it.";
      } else {
        S.here = { x: Math.round(g.x * 10) / 10, y: Math.round(g.y * 10) / 10 };
        S.area = near.area.id; store.set(LOC_KEY, S.area); store.set(HERE_KEY, S.here);
        S.locNote = "Distances are now measured from where you are, near " + near.area.name + ". Your location stays on this device.";
      }
      renderLoc(); render();
    }, function () {
      S.locNote = "Location is off or unavailable. Pick an area instead.";
      renderLoc();
    }, { timeout: 8000 });
  });

  /* ---------- Light and dark mode ---------- */
  // Follows the device until someone picks a mode with the sun/moon button.
  var THEME_KEY = "scene.theme";
  var darkQuery = window.matchMedia("(prefers-color-scheme: dark)");
  var SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  var MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
  function isDark() {
    var t = document.documentElement.dataset.theme;
    return t ? t === "dark" : darkQuery.matches;
  }
  function paintThemeButton() {
    var btn = document.getElementById("themeBtn"), dark = isDark();
    btn.innerHTML = dark ? SUN : MOON;
    btn.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
  }
  document.getElementById("themeBtn").addEventListener("click", function () {
    var next = isDark() ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem(THEME_KEY, next); } catch (e) { /* storage blocked: still switches for this visit */ }
    paintThemeButton();
    toast(next === "dark" ? "Dark mode on" : "Light mode on");
  });
  darkQuery.addEventListener("change", paintThemeButton);
  paintThemeButton();

  /* ---------- Load ---------- */
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";

  function loadEvents() {
    S.events = { status: "loading", items: [], error: "" };
    render();
    D.listEvents().then(function (list) {
      list.forEach(function (e) { evById[e.id] = e; });
      S.events = { status: "ready", items: list, error: "" };
      normalizePlans();
      render();
    }, function (err) {
      S.events = { status: "error", items: [], error: err.message || "Something went wrong." };
      render();
    });
  }
  // Replies from sample friends arrive as notifications.
  Social.onNotify(function (note) {
    toast(note.text);
    if (["inbox", "friends", "invite", "plans", "planView"].indexOf(S.tab) !== -1) render(); else updateBell();
  });

  // First open goes through profile setup; after that, home.
  S.shared = readShare();
  if (Social.profile()) applyProfile();
  if (S.shared) S.tab = "shared";
  else if (!Social.profile()) { S.tab = "welcome"; S.pd = blankProfile(); }
  loadEvents();
})();
