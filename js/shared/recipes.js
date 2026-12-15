// ЗНАНИЕТО НА КЛАНА: процедури (огън, брадва, меч), видове предмети и съвети по роли.
// label = какво вижда Аргон на панела във VR (кратко)
// hint  = какво пише на екрана на координатора и какво му се праща (описание с други думи)

export const PROCEDURES = {
  fire: {
    role: 'woodcutter',
    title: 'Build the Fire',
    steps: [
      { label: 'Clear the ashes', hint: 'First sweep the old ash out of the stone ring.' },
      { label: 'Teepee', hint: 'Lean the five logs against each other so they form a cone.' },
      { label: 'Strike the flint', hint: 'Hit the flint hard against the ring stones to make sparks.' },
      { label: 'Blow gently', hint: 'When it smokes, blow softly at the base. Not too hard!' },
    ],
    decoys: ['Log cabin', 'Flat pile', 'Pour water', 'Blow hard', 'Throw flint in', 'Cover with snow'],
  },
  axe: {
    role: 'blacksmith',
    title: 'Wooden Axe',
    steps: [
      { label: 'Oak log', hint: 'Take the oak log. It is the hardest wood.' },
      { label: 'Handle: 1 arm long', hint: 'Carve a handle as long as your arm, elbow to fingertips.' },
      { label: 'Notch the top', hint: 'Cut a deep notch at the top of the handle.' },
      { label: 'Bind with leather', hint: 'Fit the wedge head in the notch and bind it tight with leather.' },
    ],
    decoys: ['Pine log', 'Birch log', 'Handle: 2 arms long', 'Glue with sap', 'Bind with grass', 'Burn the handle'],
  },
  sword: {
    role: 'blacksmith',
    title: 'Wooden Sword',
    steps: [
      { label: 'Ash log', hint: 'Ash bends but never breaks. Take the ash log.' },
      { label: 'Split along the grain', hint: 'Split the log lengthwise, following the grain.' },
      { label: 'Carve the blade', hint: 'Carve a long flat blade, thinner at the edges.' },
      { label: 'Harden in fire', hint: 'Pass the blade through the flames to harden it. The fire must burn!' },
    ],
    decoys: ['Oak log', 'Split across', 'Carve it round', 'Soak in the river', 'Sand with snow', 'Paint it red'],
  },
};

export const KINDS = {
  log_dry: { cat: 'wood', good: true, name: 'Dry log' },
  log_wet: { cat: 'wood', good: false, name: 'Wet log' },
  stone_flint: { cat: 'stone', good: true, name: 'Flint' },
  stone_chalk: { cat: 'stone', good: false, name: 'Chalk' },
  stone_granite: { cat: 'stone', good: false, name: 'Granite' },
  stone_basalt: { cat: 'stone', good: false, name: 'Basalt' },
  berry_blue: { cat: 'food', good: true, name: 'Bilberries' },
  berry_night: { cat: 'food', good: false, name: 'Nightberries' },
  deer: { cat: 'food', good: true, name: 'Deer meat' },
  deer_rotten: { cat: 'food', good: false, name: 'Rotten deer' },
  goat: { cat: 'food', good: true, name: 'Goat meat' },
  goat_rotten: { cat: 'food', good: false, name: 'Rotten goat' },
};

// Коя роля знае кое е добро
export const KNOWS = { wood: 'woodcutter', stone: 'stonemason', food: 'hunter' };

// Съвети, които координаторът може да прати (key → текст). {site} се попълва от играта.
export const TIPS = {
  woodcutter: [
    'Wet logs are darker and soaked through. Leave them!',
    'Dry logs lie in the Ruined Village, the Forest and on the River bank.',
    'The fire needs 5 dry logs and the flint. Go to the Camp.',
  ],
  stonemason: [
    'The flint is at the {site}.',
    'Flint hides inside chalk: a pale, crusty stone with a dark, glassy broken face.',
    'A very white, smooth stone is only chalk. Plain grey or black rocks are useless.',
  ],
  hunter: [
    'Light blue berries are safe. Dark purple ones are poison!',
    'Fresh meat is red-brown. Grey-green meat is rotten.',
    'Food: Forest, River, Mountain and the Mystic Ruins.',
  ],
  blacksmith: [
    'Craft at the workbench in the Camp.',
    'The sword must be hardened in fire. Light the fire first!',
  ],
};
