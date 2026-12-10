Lineup photos go in this folder.

Every image spot in the app shows a colored block with a file name on it,
like "images/e17.jpg". Save a photo here with that exact name, then turn it
on in scene/sample-data.js (see "Turning a photo on" below).

Photos are cropped to fill their spot, so keep the subject near the center.
Use .jpg (or .webp), and keep each file under about 500 KB.
Full-size originals can go in images/originals/ (kept out of git).


HOME PAGE

  hero-1.jpg   Big photo, top right of the hero. Nearly square, 1200 x 1094.
  hero-2.jpg   Tall photo, bottom left of the hero. Portrait, 800 x 1000.
  hero-3.jpg   Small photo, bottom right of the hero. Square, 700 x 700.

  Category tiles ("What's on"). Square, about 800 x 800:
  cat-music.jpg      Live music
  cat-sports.jpg     Sports
  cat-shows.jpg      Theater and comedy
  cat-arts.jpg       Arts
  cat-food.jpg       Food and drink
  cat-outdoors.jpg   Outdoors
  cat-family.jpg     Family


EVENTS

  One photo per event, 1200 x 900 (4:3). It is shown as a 16:9 crop on
  phones and on the plan page, and 4:3 in the desktop grid. These are free
  Pexels stock photos for now (sources in CREDITS.txt); replace any of
  them with your own photo of the same name.

  e1.jpg    Porch Light Sessions
  e2.jpg    Marsh Hawks vs. Harbor Gulls
  e3.jpg    Open Mic Comedy Night
  e4.jpg    Night Market at Tidewater Square
  e5.jpg    Live Oak Lantern Walk
  e6.jpg    Glasshouse Gallery First Look
  e7.jpg    Family Gingerbread House Workshop
  e8.jpg    The Velvet Static
  e9.jpg    A Midsummer Night's Dream
  e10.jpg   Creekside Costume Fun Run
  e11.jpg   Sunday Jazz Brunch
  e12.jpg   Pottery Wheel Drop-in
  e13.jpg   Board Game Tournament
  e14.jpg   Trivia at the Brass Owl
  e15.jpg   Folly Sunset Paddle
  e16.jpg   Youth Orchestra Fall Concert
  e17.jpg   Tidal Furies Roller Derby
  e18.jpg   The Fox and the Moon
  e19.jpg   Street Mural Walking Tour
  e20.jpg   Late-Night Karaoke
  e21.jpg   Farmers Market and Cider Tasting
  e22.jpg   Improv Jam
  e23.jpg   Bluegrass on the Green
  e24.jpg   Lowcountry State vs. Ridge U Volleyball


TURNING A PHOTO ON

Open scene/sample-data.js and find the "images" list near the top. Add one
line per photo, using the name without ".jpg" on the left:

  images: {
    "hero-1": "images/hero-1.jpg",
    e17: "images/e17.jpg",
    "cat-music": "images/cat-music.jpg",
  },

Names with a dash (hero-1, cat-music) need quotes. Reload the page and the
colored block becomes your photo.

Only use photos you took or have permission to use.
