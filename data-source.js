/* Lineup data source. Screens call SceneData and never read sample data
   directly, so a live events or pricing API can replace these functions
   later without touching app.js. Right now every call returns sample data. */
(function () {
  "use strict";
  var S = window.SCENE_SAMPLE;

  // Short fake delay so loading states are visible. Add ?fail to the URL to see the error state.
  function later(value) {
    return new Promise(function (resolve, reject) {
      setTimeout(function () {
        if (/[?&]fail\b/.test(location.search)) reject(new Error("Sample data request failed on purpose (?fail)"));
        else resolve(value);
      }, 350);
    });
  }

  function byId(list) {
    var map = {};
    list.forEach(function (x) { map[x.id] = x; });
    return map;
  }

  var venues = byId(S.venues);
  var areas = byId(S.areas);

  function dayStart(offset) {
    var d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + offset);
    return d;
  }

  // Straight-line miles on the map grid, times 1.3 for real streets.
  var distanceMi = window.LineupUtils.distanceMi;

  window.SceneData = {
    source: S.source,
    city: S.city,
    currency: S.currency,
    areas: S.areas,
    area: function (id) { return areas[id] || areas.downtown; },
    venue: function (id) { return venues[id]; },
    distanceMi: distanceMi,
    dayStart: dayStart,

    listEvents: function () {
      return later(S.events.map(function (e) {
        var v = venues[e.venue];
        return Object.assign({}, e, {
          source: "sample",
          venueInfo: v,
          date: dayStart(e.dayOffset)
        });
      }));
    },

    listMeals: function () {
      return S.meals.map(function (m) {
        return Object.assign({}, m, { source: "sample", venueInfo: venues[m.venue] });
      });
    },

    // Contacts for inviting people who aren't on Lineup. Sample only; a phone's
    // own contact picker adds real ones where the browser allows it.
    listContacts: function () {
      return (S.contacts || []).map(function (c) { return Object.assign({}, c, { source: "sample" }); });
    },

    // Path of a photo for an image slot, or null if none has been added yet.
    image: function (key) { return (S.images || {})[key] || null; }
  };
})();
