/* Lineup sample data: the one place demo data lives.
   The neighborhoods are real parts of Charleston, SC, placed roughly where
   they sit. Every venue, event, price, parking rate, and person below is
   invented for the demo and tagged source: "sample". No real venue or
   business is named, so nothing can be mistaken for a real listing.
   Nothing here is a live listing or a confirmed price.
   To use real data, replace the functions in data-source.js; the screens
   only talk to SceneData, never to this file directly. */
window.SCENE_SAMPLE = {
  source: "sample",
  city: "Charleston",
  currency: "USD",

  /* Photos. Every image slot shows a solid color block until its file is
     listed here. To add one: drop the file in scene/images/ and add a line,
     for example  e17: "images/e17.jpg",  (keys are event ids, "hero-1" to
     "hero-3" for the home collage, and "cat-music" style keys for the
     category tiles). Photos are yours, not sample data. */
  images: {
    "hero-1": "images/hero-1.jpg",
    "hero-2": "images/hero-2.jpg",
    "hero-3": "images/hero-3.jpg",
    "cat-music": "images/cat-music.jpg",
    "cat-sports": "images/cat-sports.jpg",
    "cat-shows": "images/cat-shows.jpg",
    "cat-arts": "images/cat-arts.jpg",
    "cat-food": "images/cat-food.jpg",
    "cat-outdoors": "images/cat-outdoors.jpg",
    "cat-family": "images/cat-family.jpg?v=2",
    // Event photos e1 to e24: free stock photos from Pexels (see images/CREDITS.txt).
    e1: "images/e1.jpg",
    e2: "images/e2.jpg",
    e3: "images/e3.jpg",
    e4: "images/e4.jpg",
    e5: "images/e5.jpg",
    e6: "images/e6.jpg",
    e7: "images/e7.jpg?v=2",
    e8: "images/e8.jpg",
    e9: "images/e9.jpg",
    e10: "images/e10.jpg",
    e11: "images/e11.jpg",
    e12: "images/e12.jpg",
    e13: "images/e13.jpg",
    e14: "images/e14.jpg",
    e15: "images/e15.jpg",
    e16: "images/e16.jpg",
    e17: "images/e17.jpg",
    e18: "images/e18.jpg",
    e19: "images/e19.jpg",
    e20: "images/e20.jpg",
    e21: "images/e21.jpg",
    e22: "images/e22.jpg",
    e23: "images/e23.jpg",
    e24: "images/e24.jpg",
  },

  // Real Charleston neighborhoods, placed at their real centers on a mile grid
  // from King and Calhoun Streets (x east, y north). lineup-utils.js turns these
  // into latitude and longitude for the map. Distances are approximate.
  areas: [
    { id: "downtown", name: "Downtown", x: 0, y: 0 },
    { id: "frenchquarter", name: "French Quarter", x: 0.48, y: -0.38 },
    { id: "mtpleasant", name: "Mount Pleasant", x: 3.68, y: 0.62 },
    { id: "jamesisland", name: "James Island", x: -1.01, y: -3.65 },
    { id: "folly", name: "Folly Beach", x: -0.18, y: -8.93 },
    { id: "parkcircle", name: "Park Circle", x: -2.43, y: 6.59 }
  ],

  // Made-up venues placed in real neighborhoods. access: "step-free",
  // "accessible-seating". parkingCents is a per-car lot rate (sample); 0 means free or street parking.
  venues: [
    { id: "lantern", name: "The Lantern Room", area: "downtown", x: 0.2, y: 0.3, access: ["step-free"], parkingCents: 1200 },
    { id: "northgate-arena", name: "Harborline Arena", area: "parkcircle", x: -2.73, y: 6.19, access: ["step-free", "accessible-seating"], parkingCents: 1500 },
    { id: "cedar-hall", name: "Cedar Street Hall", area: "downtown", x: -0.3, y: 0.4, access: [], parkingCents: 0 },
    { id: "market-square", name: "Tidewater Square", area: "frenchquarter", x: 0.38, y: -0.18, access: ["step-free"], parkingCents: 1000 },
    { id: "pine-hollow", name: "Live Oak Trailhead", area: "jamesisland", x: -1.61, y: -4.05, access: [], parkingCents: 0 },
    { id: "glasshouse", name: "Glasshouse Gallery", area: "frenchquarter", x: 0.58, y: -0.48, access: ["step-free"], parkingCents: 0 },
    { id: "riverside-commons", name: "Creekside Commons", area: "mtpleasant", x: 3.48, y: 0.72, access: ["step-free"], parkingCents: 0 },
    { id: "old-mill-ballroom", name: "The Rail Yard Ballroom", area: "parkcircle", x: -2.23, y: 6.79, access: ["accessible-seating"], parkingCents: 800 },
    { id: "old-mill-theater", name: "Harbor Lights Theater", area: "frenchquarter", x: 0.28, y: -0.08, access: ["step-free", "accessible-seating"], parkingCents: 1200 },
    { id: "hatch-ember", name: "Hatch & Ember", area: "downtown", x: 0.3, y: 0.5, access: ["step-free"], parkingCents: 1200 },
    { id: "kiln", name: "Kiln & Co.", area: "parkcircle", x: -2.63, y: 6.49, access: ["step-free"], parkingCents: 0 },
    { id: "rolling-die", name: "The Rolling Die Cafe", area: "downtown", x: -0.2, y: -0.2, access: ["step-free"], parkingCents: 0 },
    { id: "brass-owl", name: "The Brass Owl", area: "parkcircle", x: -2.33, y: 6.39, access: [], parkingCents: 0 },
    { id: "lakeview-dock", name: "Sandbar Paddle Dock", area: "folly", x: -0.48, y: -8.53, access: [], parkingCents: 1000 },
    { id: "bandshell", name: "Waterfront Bandshell", area: "mtpleasant", x: 3.91, y: 0.14, access: ["step-free"], parkingCents: 0 },
    { id: "skate-barn", name: "The Skate Barn", area: "jamesisland", x: -1.21, y: -3.25, access: ["step-free", "accessible-seating"], parkingCents: 500 },
    { id: "thimble", name: "Thimble Puppet House", area: "downtown", x: -0.5, y: 0.6, access: ["step-free"], parkingCents: 0 },
    { id: "fieldhouse", name: "Lowcountry State Fieldhouse", area: "downtown", x: -0.4, y: 0.9, access: ["step-free", "accessible-seating"], parkingCents: 1000 },
    { id: "noodle-lantern", name: "Noodle Lantern", area: "frenchquarter", x: 0.18, y: -0.28, access: ["step-free"], parkingCents: 0 },
    { id: "riverside-taco", name: "Creekside Taco Co.", area: "mtpleasant", x: 3.58, y: 0.62, access: ["step-free"], parkingCents: 0 },
    { id: "northgate-pizza", name: "Circle Slice Pizza", area: "parkcircle", x: -2.43, y: 6.69, access: ["step-free"], parkingCents: 0 }
  ],

  /* dayOffset is days from today, so the demo always has something tonight.
     prices are ticket prices in cents by type (sample). feeCents is a
     per-ticket fee when the sample listing shows one; feeUnknown means the
     event has fees but the amount isn't known. minAge 0 means all ages.
     local marks smaller, lesser-known events. */
  events: [
    { id: "e1", title: "Porch Light Sessions", category: "music", tags: ["acoustic", "local band"], venue: "lantern", dayOffset: 0, start: "20:00", durationMin: 120, prices: { adult: 1800 }, feeCents: 250, minAge: 21, local: true,
      blurb: "A three-piece acoustic set from a Charleston band, in a small room with string lights." },
    { id: "e2", title: "Marsh Hawks vs. Harbor Gulls", category: "sports", tags: ["hockey"], venue: "northgate-arena", dayOffset: 1, start: "19:00", durationMin: 150, prices: { adult: 2200, child: 1200, senior: 1600 }, feeUnknown: true, minAge: 0, local: false,
      blurb: "Minor league hockey. Loud, fast, and good for a mixed group." },
    { id: "e3", title: "Open Mic Comedy Night", category: "shows", tags: ["comedy"], venue: "cedar-hall", dayOffset: 0, start: "21:00", durationMin: 90, prices: { adult: 1000 }, minAge: 18, local: true,
      blurb: "Local comics try out new material. Some sets land, some don't, which is the fun." },
    { id: "e4", title: "Night Market at Tidewater Square", category: "food", tags: ["street food", "free entry"], venue: "market-square", dayOffset: 2, start: "17:00", durationMin: 240, prices: { adult: 0 }, minAge: 0, local: true,
      blurb: "Food stalls, a few makers, and a DJ. Entry is free; food is pay as you go." },
    { id: "e5", title: "Live Oak Lantern Walk", category: "outdoors", tags: ["hike", "guided"], venue: "pine-hollow", dayOffset: 2, start: "18:30", durationMin: 90, prices: { adult: 800, child: 400 }, minAge: 6, local: true,
      blurb: "A guided two-mile evening walk under the live oaks, with lanterns provided. Uneven trail." },
    { id: "e6", title: "Glasshouse Gallery First Look", category: "arts", tags: ["gallery", "free entry"], venue: "glasshouse", dayOffset: 1, start: "18:00", durationMin: 120, prices: { adult: 0 }, minAge: 0, local: true,
      blurb: "Opening night for a show of prints by regional artists." },
    { id: "e7", title: "Family Gingerbread House Workshop", category: "family", tags: ["hands-on", "seasonal"], venue: "riverside-commons", dayOffset: 2, start: "10:00", durationMin: 120, prices: { adult: 1200, child: 1200 }, minAge: 0, local: true,
      blurb: "Every decorator gets a gingerbread house, icing, and candy. Grown-ups who only watch get in free.", priceNote: "Price is per decorator" },
    { id: "e8", title: "The Velvet Static", category: "music", tags: ["indie rock"], venue: "old-mill-ballroom", dayOffset: 2, start: "21:00", durationMin: 180, prices: { adult: 2500 }, feeUnknown: true, minAge: 18, local: false,
      blurb: "A touring indie rock band with a local opener." },
    { id: "e9", title: "A Midsummer Night's Dream", category: "shows", tags: ["theater", "Shakespeare"], venue: "old-mill-theater", dayOffset: 3, start: "14:00", durationMin: 150, prices: { adult: 3200, student: 1600, senior: 2600, child: 1600 }, feeCents: 300, minAge: 0, local: false,
      blurb: "The Harbor Lights company's fall production. Matinee with a short intermission." },
    { id: "e10", title: "Creekside Costume Fun Run", category: "sports", tags: ["5K", "costumes"], venue: "riverside-commons", dayOffset: 2, start: "08:00", durationMin: 60, prices: { adult: 3000, child: 1500 }, feeCents: 200, minAge: 0, local: true,
      blurb: "A relaxed 5K along the creek. Costumes encouraged, walking welcome." },
    { id: "e11", title: "Sunday Jazz Brunch", category: "food", tags: ["jazz", "brunch"], venue: "hatch-ember", dayOffset: 3, start: "11:00", durationMin: 120, prices: { adult: 2800, child: 1400 }, minAge: 0, local: true,
      blurb: "A jazz duo plays while brunch is served. Price covers the set menu.", priceNote: "Price includes the set menu" },
    { id: "e12", title: "Pottery Wheel Drop-in", category: "arts", tags: ["hands-on", "class"], venue: "kiln", dayOffset: 4, start: "18:00", durationMin: 120, prices: { adult: 3500 }, minAge: 16, local: true,
      blurb: "A beginner session on the wheel. Pieces are fired and ready a week later." },
    { id: "e13", title: "Board Game Tournament", category: "family", tags: ["games"], venue: "rolling-die", dayOffset: 0, start: "18:30", durationMin: 150, prices: { adult: 500 }, minAge: 0, local: true,
      blurb: "Casual brackets for a few easy-to-learn games. Teams of two." },
    { id: "e14", title: "Trivia at the Brass Owl", category: "food", tags: ["trivia", "free entry"], venue: "brass-owl", dayOffset: 1, start: "19:30", durationMin: 120, prices: { adult: 0 }, minAge: 21, local: true,
      blurb: "Six rounds, teams up to six. Free to play." },
    { id: "e15", title: "Folly Sunset Paddle", category: "outdoors", tags: ["kayak", "guided"], venue: "lakeview-dock", dayOffset: 3, start: "16:30", durationMin: 90, prices: { adult: 4000 }, feeCents: 300, minAge: 12, local: true,
      blurb: "A guided kayak loop through the marsh. Boats and vests included." },
    { id: "e16", title: "Youth Orchestra Fall Concert", category: "music", tags: ["classical", "family"], venue: "old-mill-theater", dayOffset: 3, start: "15:00", durationMin: 90, prices: { adult: 500, child: 0 }, minAge: 0, local: true,
      blurb: "A local youth orchestra plays film scores and a little Dvorak." },
    { id: "e17", title: "Tidal Furies Roller Derby", category: "sports", tags: ["roller derby"], venue: "skate-barn", dayOffset: 2, start: "18:00", durationMin: 120, prices: { adult: 1500, child: 500 }, minAge: 0, local: true,
      blurb: "The home team's last bout of the season. Bring a cushion for the bleachers." },
    { id: "e18", title: "The Fox and the Moon", category: "family", tags: ["puppets", "kids"], venue: "thimble", dayOffset: 3, start: "10:30", durationMin: 50, prices: { adult: 800, child: 800 }, minAge: 0, local: true,
      blurb: "A short puppet show for ages 3 and up." },
    { id: "e19", title: "Street Mural Walking Tour", category: "arts", tags: ["walking tour", "free entry"], venue: "market-square", dayOffset: 2, start: "13:00", durationMin: 90, prices: { adult: 0 }, minAge: 0, local: true,
      blurb: "A volunteer guide walks through twelve murals near the waterfront. Flat, paved route." },
    { id: "e20", title: "Late-Night Karaoke", category: "music", tags: ["karaoke", "free entry"], venue: "lantern", dayOffset: 1, start: "22:00", durationMin: 180, prices: { adult: 0 }, minAge: 21, local: true,
      blurb: "Sign up at the bar. The host has a very long song list." },
    { id: "e21", title: "Farmers Market and Cider Tasting", category: "food", tags: ["market", "free entry"], venue: "market-square", dayOffset: 2, start: "09:00", durationMin: 240, prices: { adult: 0 }, minAge: 0, local: true,
      blurb: "Regional growers and a cider stand. Tasting is free for ages 21 and up." },
    { id: "e22", title: "Improv Jam", category: "shows", tags: ["comedy", "improv"], venue: "cedar-hall", dayOffset: 5, start: "20:00", durationMin: 90, prices: { adult: 1200 }, minAge: 13, local: true,
      blurb: "Short-form improv with audience suggestions." },
    { id: "e23", title: "Bluegrass on the Green", category: "music", tags: ["bluegrass", "free entry"], venue: "bandshell", dayOffset: 6, start: "17:00", durationMin: 120, prices: { adult: 0 }, minAge: 0, local: true,
      blurb: "Bring a blanket. Two bands, one food truck." },
    { id: "e24", title: "Lowcountry State vs. Ridge U Volleyball", category: "sports", tags: ["college", "volleyball"], venue: "fieldhouse", dayOffset: 7, start: "19:00", durationMin: 120, prices: { adult: 800, child: 400 }, minAge: 0, local: false,
      blurb: "Conference play at the Fieldhouse." }
  ],

  /* Sample people on Lineup for the friends demo. None of them are real.
     likes are event categories; a sample person says yes to an invite
     when the event's category is one they like. */
  people: [
    { id: "p1", name: "Jordan Lee", area: "downtown", vibe: "Night owl", likes: ["music", "shows", "food"] },
    { id: "p2", name: "Priya Shah", area: "frenchquarter", vibe: "Low-key", likes: ["arts", "food", "outdoors"] },
    { id: "p3", name: "Alex Rivera", area: "parkcircle", vibe: "Social butterfly", likes: ["sports", "family", "food"] },
    { id: "p4", name: "Maya Chen", area: "mtpleasant", vibe: "Outdoorsy", likes: ["outdoors", "sports", "music"] },
    { id: "p5", name: "Sam Okafor", area: "downtown", vibe: "Always up for something new", likes: ["shows", "arts", "music", "food"] },
    { id: "p6", name: "Dana Brooks", area: "folly", vibe: "Early bird", likes: ["outdoors", "family"] },
    { id: "p7", name: "Chris Patel", area: "parkcircle", vibe: "Foodie", likes: ["food", "music"] },
    { id: "p8", name: "Riley Moore", area: "jamesisland", vibe: "Night owl", likes: ["music", "shows"] }
  ],

  /* Sample phone contacts for the "Invite from contacts" demo. All made up.
     Numbers use 555-01xx, which is reserved for fiction and never rings anyone. */
  contacts: [
    { id: "c1", name: "Avery Collins", tel: "+18435550100" },
    { id: "c2", name: "Ben Hartley", tel: "+18435550101" },
    { id: "c3", name: "Camila Torres", tel: "+18435550102" },
    { id: "c4", name: "Danielle Wright", tel: "+18435550103" },
    { id: "c5", name: "Eli Navarro", tel: "+18435550104" },
    { id: "c6", name: "Fiona Grant", tel: "+18435550105" },
    { id: "c7", name: "Gabe Wilson", tel: "+18435550106" },
    { id: "c8", name: "Hannah Kim", tel: "+18435550107" },
    { id: "c9", name: "Isaac Bell", tel: "+18435550108" },
    { id: "c10", name: "Jasmine Ford", tel: "+18435550109" },
    { id: "c11", name: "Kevin Diaz", tel: "+18435550110" },
    { id: "c12", name: "Lauren Price", tel: "+18435550111" },
    { id: "c13", name: "Marcus Hill", tel: "+18435550112" },
    { id: "c14", name: "Nina Alvarez", tel: "+18435550113" },
    { id: "c15", name: "Owen Fischer", tel: "+18435550114" },
    { id: "c16", name: "Paige Turner", tel: "+18435550115" },
    { id: "c17", name: "Quinn Hayes", tel: "+18435550116" },
    { id: "c18", name: "Rachel Stone", tel: "+18435550117" },
    { id: "c19", name: "Tyler Brooks", tel: "+18435550118" },
    { id: "c20", name: "Zoe Mitchell", tel: "+18435550119" }
  ],

  // Places to eat between stops. Per-person amounts are rough estimates before tip.
  meals: [
    { id: "r1", name: "Hatch & Ember", venue: "hatch-ember", style: "Southern plates", adultCents: 2200, childCents: 1100 },
    { id: "r2", name: "Noodle Lantern", venue: "noodle-lantern", style: "Noodles and dumplings", adultCents: 1500, childCents: 800 },
    { id: "r3", name: "Creekside Taco Co.", venue: "riverside-taco", style: "Tacos", adultCents: 1200, childCents: 700 },
    { id: "r4", name: "The Brass Owl", venue: "brass-owl", style: "Pub food", adultCents: 1800, childCents: 900 },
    { id: "r5", name: "Circle Slice Pizza", venue: "northgate-pizza", style: "Pizza by the slice", adultCents: 1400, childCents: 800 }
  ]
};
