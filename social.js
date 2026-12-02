/* Lineup social layer (demo): your profile, friends, event invites, and
   notifications. There's no server or sign-in, so everything is kept in
   this browser, and the sample people from sample-data.js reply on their
   own after a few seconds. Screens only call SceneSocial, so a real
   service (accounts, friend lists, push notifications) can replace these
   functions later without touching app.js. */
(function () {
  "use strict";
  var KEY = "scene.social.v1";
  var PEOPLE = window.SCENE_SAMPLE.people;
  var byId = {};
  PEOPLE.forEach(function (p) { byId[p.id] = p; });

  // Browser storage is a convenience only; the demo still works if it's blocked.
  function load() { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* ignore */ } }

  // friends: { personId: "pending" | "friend" }
  var st = load() || { profile: null, friends: {}, invites: [], notes: [] };
  var listeners = [];

  function uid() { return Math.random().toString(36).slice(2, 9); }
  function notify(text, extra) {
    var note = Object.assign({ id: uid(), text: text, at: Date.now(), read: false, source: "sample" }, extra || {});
    st.notes.unshift(note);
    save();
    listeners.forEach(function (fn) { fn(note); });
  }
  // Sample replies arrive 3 to 7 seconds later, like a friend checking their phone.
  function later(fn) { setTimeout(fn, 3000 + Math.random() * 4000); }

  function scheduleFriend(id) {
    later(function () {
      if (st.friends[id] !== "pending") return;
      st.friends[id] = "friend";
      save();
      notify(byId[id].name + " accepted your friend request.", { kind: "friend", person: id });
    });
  }

  // A sample person says yes when the event's category is one they like.
  function scheduleReply(inviteId, personId) {
    later(function () {
      var inv = st.invites.filter(function (i) { return i.id === inviteId; })[0];
      if (!inv || inv.replies[personId] !== "waiting") return;
      var p = byId[personId], yes = p.likes.indexOf(inv.category) !== -1;
      inv.replies[personId] = yes ? "going" : "declined";
      save();
      notify(yes ? p.name + " is going to " + inv.title + "." : p.name + " can’t make it to " + inv.title + ".",
        { kind: yes ? "accepted" : "declined", event: inv.eventId, person: personId });
    });
  }

  // Pick up anything still waiting from before a reload.
  Object.keys(st.friends).forEach(function (id) { if (st.friends[id] === "pending" && byId[id]) scheduleFriend(id); });
  st.invites.forEach(function (inv) {
    Object.keys(inv.replies).forEach(function (pid) { if (inv.replies[pid] === "waiting" && byId[pid]) scheduleReply(inv.id, pid); });
  });

  window.SceneSocial = {
    source: "sample",
    onNotify: function (fn) { listeners.push(fn); },

    profile: function () { return st.profile; },
    saveProfile: function (p) { st.profile = p; save(); },

    person: function (id) { return byId[id]; },
    people: function () {
      return PEOPLE.map(function (p) { return Object.assign({}, p, { status: st.friends[p.id] || "none" }); });
    },
    friends: function () { return PEOPLE.filter(function (p) { return st.friends[p.id] === "friend"; }); },
    addFriend: function (id) {
      if (st.friends[id] || !byId[id]) return;
      st.friends[id] = "pending";
      save();
      scheduleFriend(id);
    },
    removeFriend: function (id) { delete st.friends[id]; save(); },

    invite: function (event, personIds, message) {
      var inv = { id: uid(), eventId: event.id, title: event.title, category: event.category, message: message || "", at: Date.now(), replies: {} };
      personIds.forEach(function (pid) { inv.replies[pid] = "waiting"; });
      st.invites.unshift(inv);
      save();
      personIds.forEach(function (pid) { scheduleReply(inv.id, pid); });
      return inv;
    },
    invites: function () { return st.invites; },
    // Latest answer from each person invited to this event.
    repliesFor: function (eventId) {
      var out = {};
      st.invites.slice().reverse().forEach(function (inv) {
        if (inv.eventId !== eventId) return;
        Object.keys(inv.replies).forEach(function (pid) { out[pid] = inv.replies[pid]; });
      });
      return out;
    },

    notifications: function () { return st.notes; },
    unread: function () { return st.notes.filter(function (n) { return !n.read; }).length; },
    markAllRead: function () { st.notes.forEach(function (n) { n.read = true; }); save(); },

    inviteLink: function () { return location.origin + location.pathname; }
  };
})();
