// РОЛИТЕ НА КООРДИНАТОРИТЕ („духовете на клана“)
// Всеки координатор е ТОЧНО ЕДНА роля и никоя роля не може да се вземе два пъти.
// Всяка роля има СВОИ команди и праща Аргон само до своите места.
export const ROLES = {
  woodcutter: {
    id: 'woodcutter', name: 'Woodcutter', spirit: 'Torgrim', color: '#ffb84d', hex: 0xffb84d,
    desc: 'Knows which logs are dry and how to build a fire.',
    places: ['village', 'forest', 'river', 'camp'],
    commands: {
      take: 'This log is dry. Take it!',
      wet: "That log is wet. Leave it!",
      near: 'There is dry wood near you.',
      more: 'Not enough wood yet. Keep looking.',
      pit: 'Bring the logs to the fire pit!',
      stop: 'Stop! Listen to my steps.',
    },
  },
  stonemason: {
    id: 'stonemason', name: 'Stonemason', spirit: 'Halvard', color: '#b9d3ef', hex: 0xb9d3ef,
    desc: 'Knows where the flint hides and how to tell it from common stone.',
    places: ['mountain', 'ruins', 'camp'],
    commands: {
      flint: "That's the flint! Take it!",
      chalk: "That's only chalk. Leave it!",
      common: 'Common stone. Useless!',
      look: 'Look for a pale crust with a dark, glassy face.',
      notHere: 'The flint is not here.',
      bring: 'Bring the flint to the fire pit!',
    },
  },
  hunter: {
    id: 'hunter', name: 'Hunter', spirit: 'Eyvind', color: '#7ddc6a', hex: 0x7ddc6a,
    desc: 'Knows which berries and meat are safe to eat.',
    places: ['forest', 'river', 'mountain', 'ruins'],
    commands: {
      safe: 'Safe to eat. Take it!',
      poison: "Poison! Don't touch it!",
      rotten: 'That meat is rotten!',
      fresh: 'Fresh meat. Take it!',
      near: 'There is food near you.',
      enough: 'You have enough food.',
    },
  },
  blacksmith: {
    id: 'blacksmith', name: 'Blacksmith', spirit: 'Sigrun', color: '#ff7a5a', hex: 0xff7a5a,
    desc: 'Knows how to craft the wooden axe and the wooden sword.',
    places: ['camp'],
    commands: {
      bench: 'Go to the workbench!',
      axe: 'Craft the axe.',
      sword: 'Now craft the sword.',
      wrong: 'Wrong step! Listen to me.',
      fireFirst: 'The sword needs fire. Light it first!',
      good: 'Well done. That is fine work.',
    },
  },
};
