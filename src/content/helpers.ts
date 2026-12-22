export interface HelperDef { id: string; name: string; plural: string; blurb: string; cost: number; rate: number }
/** Cost of the next one = cost * GROWTH^owned. */
export const GROWTH = 1.15;
/** Owning this many doubles that helper's output, each time. */
export const MILESTONES = [10, 25, 50, 100, 150, 200, 250, 300, 400, 500, 600, 700, 800, 900, 1000];

export const HELPERS: HelperDef[] = [
  { id: 'kid', name: 'Kid Next Door', plural: 'Kids Next Door', blurb: 'Has a slingshot and nowhere to be.', cost: 15, rate: 0.3 },
  { id: 'gnome', name: 'Garden Gnome', plural: 'Garden Gnomes', blurb: 'Stood there for years. Turns out he was aiming.', cost: 160, rate: 1.8 },
  { id: 'sprinkler', name: 'Sprinkler', plural: 'Sprinklers', blurb: 'Full coverage. Zero discipline.', cost: 2_200, rate: 12 },
  { id: 'tennis', name: 'Tennis Ball Machine', plural: 'Tennis Ball Machines', blurb: 'Stuck on maximum since 1994.', cost: 34_000, rate: 85 },
  { id: 'scarecrow', name: 'Scarecrow', plural: 'Scarecrows', blurb: 'Outstanding in his field.', cost: 550_000, rate: 600 },
  { id: 'grandma', name: 'Grandma', plural: 'Grandmas', blurb: 'Hip fire only.', cost: 9e6, rate: 4_500 },
  { id: 'crow', name: 'Trained Crow', plural: 'Trained Crows', blurb: 'Drops pebbles. Holds grudges.', cost: 1.6e8, rate: 36_000 },
  { id: 'vane', name: 'Railgun Weathervane', plural: 'Railgun Weathervanes', blurb: 'Points to where the wind is about to be.', cost: 3.2e9, rate: 300_000 },
  { id: 'tractor', name: 'Tractor Battery', plural: 'Tractor Batteries', blurb: 'Sixteen barrels. Still pulls a plough.', cost: 7e10, rate: 2.7e6 },
  { id: 'satellite', name: 'Backyard Satellite', plural: 'Backyard Satellites', blurb: 'The neighbours have stopped asking.', cost: 1.8e12, rate: 2.6e7 },
];
export const HELPER = Object.fromEntries(HELPERS.map((h) => [h.id, h])) as Record<string, HelperDef>;
