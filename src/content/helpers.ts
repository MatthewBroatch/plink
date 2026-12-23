export interface HelperDef { id: string; name: string; plural: string; blurb: string; cost: number; rate: number }
/** Cost of the next one = cost * GROWTH^owned. */
export const GROWTH = 1.15;
/** Owning this many doubles that helper's output, each time. */
export const MILESTONES = [10, 25, 50, 100, 150, 200, 250, 300, 400, 500, 600, 700, 800, 900, 1000];

export const HELPERS: HelperDef[] = [
  { id: 'kid', name: 'Kid Next Door', plural: 'Kids Next Door', blurb: 'Has a slingshot and nowhere to be.', cost: 15, rate: 0.15 },
  { id: 'gnome', name: 'Garden Gnome', plural: 'Garden Gnomes', blurb: 'Stood there for years. Turns out he was aiming.', cost: 180, rate: 0.9 },
  { id: 'sprinkler', name: 'Sprinkler', plural: 'Sprinklers', blurb: 'Full coverage. Zero discipline.', cost: 3_500, rate: 5.5 },
  { id: 'tennis', name: 'Tennis Ball Machine', plural: 'Tennis Ball Machines', blurb: 'Stuck on maximum since 1994.', cost: 80_000, rate: 35 },
  { id: 'scarecrow', name: 'Scarecrow', plural: 'Scarecrows', blurb: 'Outstanding in his field.', cost: 2e6, rate: 225 },
  { id: 'grandma', name: 'Grandma', plural: 'Grandmas', blurb: 'Hip fire only.', cost: 6e7, rate: 1_500 },
  { id: 'crow', name: 'Trained Crow', plural: 'Trained Crows', blurb: 'Drops pebbles. Holds grudges.', cost: 2e9, rate: 10_000 },
  { id: 'vane', name: 'Railgun Weathervane', plural: 'Railgun Weathervanes', blurb: 'Points to where the wind is about to be.', cost: 8e10, rate: 70_000 },
  { id: 'tractor', name: 'Tractor Battery', plural: 'Tractor Batteries', blurb: 'Sixteen barrels. Still pulls a plough.', cost: 4e12, rate: 500_000 },
  { id: 'satellite', name: 'Backyard Satellite', plural: 'Backyard Satellites', blurb: 'The neighbours have stopped asking.', cost: 2.5e14, rate: 4e6 },
];
export const HELPER = Object.fromEntries(HELPERS.map((h) => [h.id, h])) as Record<string, HelperDef>;
