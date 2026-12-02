/* Lineup budget math. A planning tool only: it estimates and splits costs,
   it never takes payments, checks transactions, or links to a bank.
   Money is always whole cents (integers) with one currency code per plan.
   Works in the browser (window.SceneBudget) and in Node (require) for tests. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.SceneBudget = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var STATUSES = {
    confirmed: "Confirmed",
    estimate: "Estimate",
    missing: "Missing",
    manual: "Manual",
    sample: "Sample"
  };

  var CATEGORIES = {
    tickets: "Tickets",
    fees: "Service fees",
    taxes: "Taxes",
    parking: "Parking",
    travel: "Getting there",
    food: "Food and drinks",
    lodging: "Lodging",
    other: "Other"
  };

  function isCents(n) { return Number.isInteger(n); }

  /* Splits totalCents into whole-cent parts in proportion to weights.
     Largest remainder method; ties go to the earlier person in the list,
     so the same inputs always give the same answer. Parts always add up
     exactly to totalCents. Weights may have up to 4 decimals. */
  function allocate(totalCents, weights) {
    if (!isCents(totalCents)) throw new TypeError("total must be whole cents");
    if (!weights.length) return [];
    var w = weights.map(function (x) {
      if (!(x >= 0)) throw new RangeError("weights can't be negative");
      return BigInt(Math.round(x * 10000));
    });
    var sum = w.reduce(function (a, b) { return a + b; }, 0n);
    if (sum === 0n) throw new RangeError("weights must add up to more than 0");
    var sign = totalCents < 0 ? -1 : 1;
    var T = BigInt(Math.abs(totalCents));
    var parts = w.map(function (wi) { return T * wi / sum; });
    var given = parts.reduce(function (a, b) { return a + b; }, 0n);
    var left = Number(T - given);
    var order = w.map(function (wi, i) { return { i: i, r: T * wi % sum }; });
    order.sort(function (a, b) {
      if (a.r === b.r) return a.i - b.i;
      return a.r > b.r ? -1 : 1;
    });
    for (var k = 0; k < left; k++) parts[order[k].i] += 1n;
    return parts.map(function (p) { return sign * Number(p); });
  }

  // Ticket-style lines: each included person costs their own type's price.
  function unitFor(line, member) {
    var u = line.unitCents || {};
    var type = member.kind === "child" ? "child" : (member.priceType || "adult");
    if (u[type] != null) return { cents: u[type], type: type };
    if (u.adult != null) return { cents: u.adult, type: "adult" };
    return { cents: null, type: type };
  }

  function included(line, members) {
    var ids = line.includes;
    return members.filter(function (m) { return !ids || ids.indexOf(m.id) !== -1; });
  }

  /* Total for one line, or null when the amount is unknown (Missing). */
  function lineTotal(line, members) {
    if (line.status === "missing") return null;
    if (line.kind === "perPerson") {
      var total = 0;
      var people = included(line, members);
      for (var i = 0; i < people.length; i++) {
        var u = unitFor(line, people[i]);
        if (u.cents == null) return null;
        total += u.cents;
      }
      return total;
    }
    return line.amountCents == null ? null : line.amountCents;
  }

  /* Who owes what on one line, before children's costs move to their household.
     Returns { ok, total, shares: { memberId: { cents, basis } }, error }.
     basis says how the share was worked out, for display. */
  function splitLine(line, members) {
    var people = included(line, members);
    var total = lineTotal(line, members);
    var shares = {};
    if (total == null) return { ok: true, total: null, shares: shares, missing: true };
    if (!people.length) {
      return total === 0 ? { ok: true, total: 0, shares: shares }
        : { ok: false, total: total, shares: shares, error: { code: "no-people" } };
    }

    if (line.kind === "perPerson") {
      people.forEach(function (m) {
        var u = unitFor(line, m);
        shares[m.id] = { cents: u.cents, basis: { mode: "unit", type: u.type } };
      });
      return { ok: true, total: total, shares: shares };
    }

    var split = line.split || { mode: "even" };
    var values = split.values || {};
    var parts;

    if (split.mode === "amount") {
      var sum = 0, bad = false;
      parts = people.map(function (m) {
        var v = values[m.id];
        if (v == null) v = 0;
        if (!isCents(v) || v < 0) bad = true;
        sum += v;
        return v;
      });
      if (bad) return { ok: false, total: total, shares: shares, error: { code: "bad-amount" } };
      if (sum !== total) return { ok: false, total: total, shares: shares, error: { code: "amount-mismatch", got: sum, want: total } };
      people.forEach(function (m, i) { shares[m.id] = { cents: parts[i], basis: { mode: "amount" } }; });
      return { ok: true, total: total, shares: shares };
    }

    if (split.mode === "percent") {
      var pcts = people.map(function (m) { return Number(values[m.id] || 0); });
      var pctSum = pcts.reduce(function (a, b) { return a + b; }, 0);
      if (pcts.some(function (p) { return !(p >= 0); })) return { ok: false, total: total, shares: shares, error: { code: "bad-percent" } };
      if (Math.abs(pctSum - 100) > 0.001) return { ok: false, total: total, shares: shares, error: { code: "percent-mismatch", got: Math.round(pctSum * 100) / 100 } };
      parts = allocate(total, pcts);
      people.forEach(function (m, i) { shares[m.id] = { cents: parts[i], basis: { mode: "percent", pct: pcts[i], of: total } }; });
      return { ok: true, total: total, shares: shares };
    }

    if (split.mode === "shares") {
      var w = people.map(function (m) { return values[m.id] == null ? 1 : Number(values[m.id]); });
      var wSum = w.reduce(function (a, b) { return a + b; }, 0);
      if (w.some(function (x) { return !(x >= 0); }) || wSum <= 0) return { ok: false, total: total, shares: shares, error: { code: "bad-shares" } };
      parts = allocate(total, w);
      people.forEach(function (m, i) { shares[m.id] = { cents: parts[i], basis: { mode: "shares", shares: w[i], totalShares: wSum, of: total } }; });
      return { ok: true, total: total, shares: shares };
    }

    // even
    parts = allocate(total, people.map(function () { return 1; }));
    people.forEach(function (m, i) { shares[m.id] = { cents: parts[i], basis: { mode: "even", n: people.length, of: total } }; });
    return { ok: true, total: total, shares: shares };
  }

  /* Adds up a whole plan option.
     Children's shares move to the adults in their household (split evenly
     among those adults, same cent rules). If a child has no adult in the
     household, the share stays with the child and is reported. */
  function summarize(lines, members) {
    var byId = {};
    members.forEach(function (m) { byId[m.id] = m; });
    var people = {};
    members.forEach(function (m) { people[m.id] = { cents: 0, items: [] }; });
    var byCategory = {};
    var totalCents = 0;
    var missing = [];
    var errors = [];
    var statuses = {};
    var orphanChildren = [];

    lines.forEach(function (line) {
      statuses[line.status] = true;
      var cat = byCategory[line.category] || (byCategory[line.category] = { cents: 0, incomplete: false });
      var res = splitLine(line, members);
      if (res.missing) {
        missing.push(line);
        cat.incomplete = true;
        return;
      }
      if (!res.ok) {
        errors.push({ line: line, error: res.error });
        cat.incomplete = true;
        return;
      }
      totalCents += res.total;
      cat.cents += res.total;

      Object.keys(res.shares).forEach(function (id) {
        var share = res.shares[id];
        var m = byId[id];
        if (m.kind === "child") {
          var guardians = members.filter(function (g) { return g.kind !== "child" && g.household === m.household; });
          if (!guardians.length) {
            if (orphanChildren.indexOf(id) === -1) orphanChildren.push(id);
            push(id, share.cents, share.basis);
            return;
          }
          var parts = allocate(share.cents, guardians.map(function () { return 1; }));
          guardians.forEach(function (g, i) {
            push(g.id, parts[i], share.basis, { forChild: id, guardians: guardians.length });
          });
          return;
        }
        push(id, share.cents, share.basis);
      });

      function push(id, cents, basis, extra) {
        people[id].cents += cents;
        people[id].items.push(Object.assign({ lineId: line.id, label: line.label, category: line.category, status: line.status, cents: cents, basis: basis }, extra || {}));
      }
    });

    var headcount = members.length;
    return {
      totalCents: totalCents,
      incomplete: missing.length > 0 || errors.length > 0,
      missing: missing,
      errors: errors,
      byCategory: byCategory,
      statuses: Object.keys(statuses),
      people: people,
      orphanChildren: orphanChildren,
      headcount: headcount,
      avgPerPersonCents: headcount ? Math.round(totalCents / headcount) : 0
    };
  }

  /* Budget flags. limits: { totalCents, perPersonCents }. A member's own
     budgetCents is used when it's lower than the plan's per-person budget.
     Children have no limit here because their costs sit with their household. */
  function checkLimits(summary, members, limits) {
    limits = limits || {};
    var out = { total: null, people: [] };
    if (limits.totalCents != null) {
      out.total = { limitCents: limits.totalCents, overCents: Math.max(0, summary.totalCents - limits.totalCents) };
    }
    members.forEach(function (m) {
      if (m.kind === "child") return;
      var caps = [limits.perPersonCents, m.budgetCents].filter(function (c) { return c != null; });
      if (!caps.length) return;
      var cap = Math.min.apply(null, caps);
      var share = summary.people[m.id] ? summary.people[m.id].cents : 0;
      out.people.push({ id: m.id, limitCents: cap, shareCents: share, overCents: Math.max(0, share - cap) });
    });
    return out;
  }

  /* Estimated vs actual. actuals: { lineId: cents } entered by people
     (always Manual). extras: [{ id, label, category, cents }] for costs
     that weren't in the plan. diff = actual - estimate (positive = more).
     The total diff only counts items that have both numbers, so costs
     nobody has entered yet don't read as savings. */
  function compareActuals(lines, members, actuals, extras) {
    actuals = actuals || {};
    var rows = lines.map(function (line) {
      var est = lineTotal(line, members);
      var act = actuals[line.id] == null ? null : actuals[line.id];
      return { id: line.id, label: line.label, category: line.category, estCents: est, actualCents: act,
        diffCents: est != null && act != null ? act - est : null };
    });
    (extras || []).forEach(function (x) {
      rows.push({ id: x.id, label: x.label, category: x.category, estCents: 0, actualCents: x.cents, diffCents: x.cents, extra: true });
    });
    var est = 0, act = 0, diff = 0, compared = 0, estIncomplete = false, actIncomplete = false;
    rows.forEach(function (r) {
      if (r.estCents == null) estIncomplete = true; else est += r.estCents;
      if (r.actualCents == null) actIncomplete = true; else act += r.actualCents;
      if (r.diffCents != null) { diff += r.diffCents; compared++; }
    });
    return { rows: rows, estCents: est, actualCents: act, diffCents: diff, comparedCount: compared, estIncomplete: estIncomplete, actualIncomplete: actIncomplete };
  }

  /* "12", "12.5", "$1,234.56" -> cents. Empty -> null. Anything else -> NaN.
     Parses the text directly so 0.1 + 0.2 style float errors never happen. */
  function parseMoneyInput(text) {
    var s = String(text == null ? "" : text).replace(/[$,\s]/g, "");
    if (s === "") return null;
    var m = /^(\d+)(?:\.(\d{0,2}))?$/.exec(s) || /^()\.(\d{1,2})$/.exec(s);
    if (!m) return NaN;
    var whole = m[1] ? parseInt(m[1], 10) : 0;
    var frac = (m[2] || "").padEnd(2, "0");
    return whole * 100 + parseInt(frac || "0", 10);
  }

  var formatters = {};
  /* One money format everywhere. Whole amounts drop the cents ("$42"),
     others show two places ("$42.50"). Estimates get a "~" in front. */
  function formatMoney(cents, currency, opts) {
    opts = opts || {};
    if (cents == null) return "Unknown";
    var whole = cents % 100 === 0;
    var key = (opts.locale || "") + currency + whole;
    var f = formatters[key] || (formatters[key] = new Intl.NumberFormat(opts.locale, {
      style: "currency", currency: currency,
      minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2
    }));
    var text = f.format(cents / 100);
    return opts.estimate ? "~" + text : text;
  }

  return {
    STATUSES: STATUSES,
    CATEGORIES: CATEGORIES,
    allocate: allocate,
    lineTotal: lineTotal,
    splitLine: splitLine,
    summarize: summarize,
    checkLimits: checkLimits,
    compareActuals: compareActuals,
    parseMoneyInput: parseMoneyInput,
    formatMoney: formatMoney
  };
});
