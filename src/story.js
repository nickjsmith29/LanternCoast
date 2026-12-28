/* Lantern Coast - the lost fleet: every story line in one place (text only, no logic beyond the boat count).
   28 boats, one per night. Winning a night for the first time brings its boat home, so the count comes from the save's won nights. */
(function (root) {
  'use strict';
  // [before the night, after the first win]
  var LINES = [null,
    ['The fleet is lost in the fog. Keep the light on.', 'The Second Helping is home! Marnie Tuck lost the fish but kept her nets.'],
    ['One boat is home. Now the fog is sending something fluffier.', 'Bram Stone rows in on the Stubborn Goat with a quarry mortar. Nobody asks.'],
    ['The fog has found some armor.', 'The mail boat Late Again is home with the village savings and an old sea chart. Its edges are still blank.'],
    ['The water is coming up high tonight. Watch your boots.', 'Brother Tam brings the chapel bell home, and news: he saw Nan\'s lamp, far out, still lit.'],
    ['It has the boats\' lamps already. Now something sneaky is coming for yours.', 'Cobb came home in the dark, steering by the sound of a buoy. Pip pretends not to cry.'],
    ['Pop one and you get two. Pip calls that cheating.', 'Odette Keel is back on the Loose Plank. She turned its funnel into a foghorn.'],
    ['The fog has told its friends about us.', 'The miller\'s boat, Daily Bread, is home. The Tide Mill turns again.'],
    ['Something huge is coming, with a boat on its back.', 'The whale let go of the Salad Days. Its crew lived on kelp for a week and brought you some.'],
    ['The fog is wearing shells. The crabbers will be furious.', 'The crab boat Pinch is home. The crabs are on our side now. Mostly.'],
    ['The tide can\'t make up its mind tonight.', 'Nan found the Moonbeam first. She sent it home with her spare lamp and a note: "Don\'t wait up."'],
    ['Every kind of fog is coming at once. Pip hid the biscuits.', 'The bell-founder\'s twins are home on the Ding Dong. They fixed your bell without being asked.'],
    ['The Old Fog is coming to see the light for itself.', 'The Old Fog slipped off down the coast, and the Long Story slipped home.'],
    ['This is a new coast with an old lighthouse. Mind the spiders.', 'The Soggy Biscuit saw a light in the cove for the first time in years.'],
    ['The fog has found a second way to the village.', 'The Both Ways came in backwards. Her captain says that was the plan.'],
    ['The tide is staying in late tonight. Use it.', 'The oyster boat Deep End is home. That\'s where the pearls come from.'],
    ['Snuffers are about tonight. Where do they take all those lamps?', 'The Hush crept home without a lamp. She saw hundreds of them, glowing inside the fog.'],
    ['There are Shellbacks in the kelp. Don\'t step on the salad.', 'The Hard Bargain is home, and would like a receipt.'],
    ['Drifters again. Pop one and you get two.', 'The Twice Shy followed Nan\'s lamp halfway home, and yours the rest of the way.'],
    ['Five kinds of fog tonight, and a lot of each.', 'The Full House is home: nine crew, one goat, no explanation.'],
    ['The giant has a boat, and it won\'t share.', 'The whale gave up the Big Regret. Nan\'s boat went north, to the ice.'],
    ['You can build on the ice. Until you can\'t.', 'The Cold Feet is home. All ten toes accounted for.'],
    ['High tide melts the pier. Plan for wet boots.', 'The Thin Excuse floated free when the ice went.'],
    ['Those are heavy shells for such thin ice.', 'The Crackerjack is home. Bram has opinions about the pier.'],
    ['Snuffers are out in the snow. Keep something lit.', 'The Blank Page found us by your light alone.'],
    ['The fog is sliding in by the bunch.', 'The Loose Change is home. That\'s 25, and Pip is out of chalk.'],
    ['The water is quiet now, but not for long.', 'The Hot Soup is home. She left Nan a pot. Nan is close.'],
    ['The fog has come out in force, with one lamp behind it.', 'The Nearly There is home. One boat left.'],
    ['The last giant has the last boat. Bring Nan home.', 'Nan\'s boat, the Patience, is home. "You kept it lit," she says. "Budge over."']
  ];
  // villagers who speak on the unlock card of the night they come home; building = the Village building they belong to
  var VILLAGERS = {
    1: { name: 'Marnie Tuck', building: 'netloft', art: 'who-marnie', quote: 'Lost the fish, kept the nets. Priorities.' },
    2: { name: 'Bram Stone', building: 'seawall', art: 'who-bram', quote: 'I brought the loud thing.' },
    4: { name: 'Brother Tam', building: 'chapel', art: 'who-tam', quote: 'I rang all night. Did nobody hear? Well. Now you will.' },
    5: { name: 'Cobb', building: 'lamp', art: 'who-cobb', quote: 'Something blew out my lamp. Rude.' },
    6: { name: 'Odette Keel', building: 'shipwright', art: 'who-odette', quote: 'It only leaks when it\'s in the water.' }
  };
  // Nan Wick's notes on the fog, for the Keeper's Log
  var NOTES = {
    wisp: 'Harmless alone. Never alone.',
    puff: 'Looks like a pillow. Is not a pillow.',
    crawler: 'All that armor, and still scared of a net.',
    snuffer: 'It doesn\'t eat the lamps. It carries them off. Why?',
    drifter: 'Pop one and you have two new problems.',
    shellback: 'Stubborn. Reminds me of Bram.',
    fogwhale: 'Not hunting. Fetching.',
    oldfog: 'It stopped by my lamp a whole hour once. Just looking.'
  };
  var ENDING = 'Nan hung a lamp at the end of the pier for the Old Fog. It was only ever afraid of the dark. It still visits.';
  var ALL_HOME = 'Nan is home and every boat is in. Play any night again whenever you like.';
  var LOSS = 'The boat is still out there, and your light is still on. Try again.';
  var MODES = {
    storm: 'Cobb tells the story of that night. It gets worse every time he tells it.',
    endless: 'Out past the charts, the fog never runs out. Keep the light on.'
  };
  // the teaser on a first win: what night n brings, said the night before
  var NEXT = [null, null,
    'Tomorrow night you\'ll meet the Puff. It\'s slow and tough, and it costs 2 lives if it gets through.',
    'Tomorrow night you\'ll meet the Crawler. It wears armor, so small hits barely scratch it.',
    'Tomorrow night the water comes up high, and you can move a tower out of its way.',
    'Tomorrow night you\'ll meet the Snuffer. It hides in the dark and puts out your towers\' lamps.',
    'Tomorrow night you\'ll meet the Drifter. Pop one, and two Wisps come out.',
    'Tomorrow night brings a bit of everything.',
    'Tomorrow night you\'ll meet the Fog Whale. It\'s a giant, and it costs 10 lives if it reaches the village.',
    'Tomorrow night you\'ll meet the Shellback. You can\'t slow it until its shell breaks.',
    'Tomorrow night the tide turns every two waves.',
    'Tomorrow night every kind of fog comes at once.',
    'Tomorrow night is the Long Night: fifteen waves, so bring your best six towers.',
    'Tomorrow night you move on to Kelp Cove, with a new lighthouse to guard.',
    'Tomorrow night the fog keeps switching between two paths.',
    'Tomorrow night the tide stays in late, so make good use of the water.',
    'Tomorrow night Snuffers slip into half of the waves.',
    'Tomorrow night the Shellbacks come crawling through the kelp.',
    'Tomorrow night the Drifters come back in numbers.',
    'Tomorrow night five kinds of fog come, and plenty of each.',
    'Tomorrow night a giant comes up the cove.',
    'Tomorrow night you move on to Ice Pier, where you can build on the ice until it thaws.',
    'Tomorrow night the high tide melts the pier.',
    'Tomorrow night the Shellbacks cross some very thin ice.',
    'Tomorrow night some Snuffers ride in on a blizzard.',
    'Tomorrow night the fog slides in by the bunch.',
    'Tomorrow night the tide stays out for a long while, then floods all at once.',
    'Tomorrow night five kinds of fog are out on the ice.',
    'Tomorrow night you face the last giant of the coast.'];
  var FLEET = LINES.length - 1;
  function home(won) { var k = 0; for (var n = 1; n <= FLEET; n++) if (won && won[n]) k++; return k; }
  var S = {
    FLEET: FLEET, VILLAGERS: VILLAGERS, NOTES: NOTES, ENDING: ENDING, ALL_HOME: ALL_HOME, LOSS: LOSS, MODES: MODES,
    tomorrow: function (n) { return NEXT[n] || ''; },
    before: function (n) { return LINES[n] ? LINES[n][0] : ''; },
    after: function (n) { return LINES[n] ? LINES[n][1] : ''; },
    home: home,
    tally: function (won) { return home(won) + ' of ' + FLEET + ' boats home'; }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = S;
  else root.LCStory = S;
})(typeof window !== 'undefined' ? window : globalThis);
