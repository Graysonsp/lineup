/* Lineup helpers: small pure functions the screens use, kept here so they
   can be tested with node (run: node --test scene/lineup-utils.test.js).
   Nothing in this file touches the page, storage, or the network. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.LineupUtils = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* ---------- Map positions ----------
     Places sit on a mile grid: x miles east and y miles north of King and
     Calhoun Streets in downtown Charleston. These turn grid miles into real
     latitude and longitude and back, so the map, distances, and "Use my
     location" all agree. Good to a few hundred feet across the Charleston
     area, which is plenty for planning. */
  var ORIGIN = { lat: 32.7845, lon: -79.9372 };
  var MI_PER_DEG_LAT = 69.05;
  var MI_PER_DEG_LON = 69.17 * Math.cos(ORIGIN.lat * Math.PI / 180);

  function gridToLatLon(p) {
    return { lat: ORIGIN.lat + p.y / MI_PER_DEG_LAT, lon: ORIGIN.lon + p.x / MI_PER_DEG_LON };
  }
  function latLonToGrid(lat, lon) {
    return { x: (lon - ORIGIN.lon) * MI_PER_DEG_LON, y: (lat - ORIGIN.lat) * MI_PER_DEG_LAT };
  }
  // Straight-line miles times 1.3 for real streets, to one decimal.
  function distanceMi(a, b) {
    var dx = a.x - b.x, dy = a.y - b.y;
    return Math.round(Math.sqrt(dx * dx + dy * dy) * 1.3 * 10) / 10;
  }
  // The closest area to a point, and how far it is in straight-line miles.
  function nearestArea(p, areas) {
    var best = null, bestD = Infinity;
    areas.forEach(function (a) {
      var dx = a.x - p.x, dy = a.y - p.y, d = Math.sqrt(dx * dx + dy * dy);
      if (d < bestD) { bestD = d; best = a; }
    });
    return { area: best, miles: Math.round(bestD * 10) / 10 };
  }

  /* ---------- Taxes ----------
     Estimated tax for each person: their own share of the taxable lines,
     times the rate, rounded to the cent. splitLine comes from budget.js. */
  var DEFAULT_TAX_PCT = 9;
  var TAXED = { tickets: true, food: true };
  function taxShares(lines, members, pct, splitLine) {
    var base = {}, values = {}, total = 0, baseTotal = 0;
    lines.forEach(function (l) {
      if (!TAXED[l.category]) return;
      var res = splitLine(l, members);
      if (!res.ok || res.missing) return;
      Object.keys(res.shares).forEach(function (id) { base[id] = (base[id] || 0) + res.shares[id].cents; });
    });
    Object.keys(base).forEach(function (id) {
      var t = Math.round(base[id] * pct / 100);
      if (t > 0) { values[id] = t; total += t; }
      baseTotal += base[id];
    });
    return { baseCents: baseTotal, totalCents: total, values: values };
  }
  function cleanTaxPct(v) {
    var n = Number(String(v).replace(/%/g, "").trim());
    if (String(v).trim() === "" || !isFinite(n) || n < 0 || n > 20) return null;
    return Math.round(n * 100) / 100;
  }

  /* ---------- Phone numbers and texts ---------- */
  function digits(t) {
    var d = String(t || "").replace(/\D/g, "");
    return d.length === 11 && d.charAt(0) === "1" ? d.slice(1) : d;
  }
  function fmtTel(t) {
    var d = digits(t);
    return d.length === 10 ? "(" + d.slice(0, 3) + ") " + d.slice(3, 6) + "-" + d.slice(6) : String(t);
  }
  function isApple(ua) { return /iPhone|iPad|iPod|Macintosh/.test(ua || ""); }
  // A link that opens Messages with the numbers and text filled in.
  // Apple and Android read these links a little differently.
  function smsHref(tels, body, ua) {
    var nums = tels.map(function (t) { var d = digits(t); return d.length === 10 ? "+1" + d : d; });
    var b = encodeURIComponent(body);
    if (isApple(ua)) return nums.length > 1 ? "sms://open?addresses=" + nums.join(",") + "&body=" + b : "sms:" + (nums[0] || "") + "&body=" + b;
    return "sms:" + nums.join(",") + "?body=" + b;
  }
  // Contact search: name anywhere, or 3+ digits of the number.
  function matchContact(c, q) {
    q = String(q || "").trim().toLowerCase();
    if (!q) return true;
    var qd = q.replace(/\D/g, "");
    return c.name.toLowerCase().indexOf(q) !== -1 || (qd.length > 2 && digits(c.tel).indexOf(qd) !== -1);
  }

  /* ---------- Share links ----------
     The plan travels inside the link (after #share=), so whoever opens it
     sees the same plan without an account or server. */
  function b64encode(s) {
    if (typeof btoa === "function") return btoa(unescape(encodeURIComponent(s)));
    return Buffer.from(s, "utf8").toString("base64");
  }
  function b64decode(s) {
    if (typeof atob === "function") return decodeURIComponent(escape(atob(s)));
    return Buffer.from(s, "base64").toString("utf8");
  }
  function encodeShare(data) {
    return b64encode(JSON.stringify(data)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function decodeShare(hash) {
    var m = /^#?share=([\w-]+)/.exec(hash || "");
    if (!m) return null;
    try { return JSON.parse(b64decode(m[1].replace(/-/g, "+").replace(/_/g, "/"))); } catch (e) { return { broken: true }; }
  }
  function sharePlanData(plan, fromName, titleOf) {
    var itin = plan.itineraries[0];
    return {
      e: plan.eventId, f: fromName || "",
      n: plan.members.filter(function (m) { return m.id !== "m1"; }).map(function (m) { return m.name; }),
      i: itin.items.map(function (it) { return it.kind === "event" || it.kind === "meal" ? [it.kind.charAt(0), it.ref] : ["s", titleOf(it)]; })
    };
  }

  /* ---------- Saved plans ----------
     A plan is a draft until someone taps Save plan. */
  function isDraft(p) { return !!p && p.saved === false; }
  function savedPlans(list) { return list.filter(function (p) { return !isDraft(p); }); }
  // Drafts aren't kept between visits.
  function plansOnLoad(list) { return (list || []).filter(function (p) { return p.saved !== false; }); }

  return {
    ORIGIN: ORIGIN, gridToLatLon: gridToLatLon, latLonToGrid: latLonToGrid, distanceMi: distanceMi, nearestArea: nearestArea,
    DEFAULT_TAX_PCT: DEFAULT_TAX_PCT, taxShares: taxShares, cleanTaxPct: cleanTaxPct,
    digits: digits, fmtTel: fmtTel, smsHref: smsHref, matchContact: matchContact,
    encodeShare: encodeShare, decodeShare: decodeShare, sharePlanData: sharePlanData,
    isDraft: isDraft, savedPlans: savedPlans, plansOnLoad: plansOnLoad
  };
});
