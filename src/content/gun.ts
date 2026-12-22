/** It starts as a twig and grows up. The gaps widen: quick changes early, then something to work toward. */
export const GUN_LOOKS: { at: number; name: string }[] = [
  { at: 0, name: 'Twig' }, { at: 1, name: 'Popgun' }, { at: 2, name: 'Cork Shooter' }, { at: 4, name: 'Pump Popper' }, { at: 6, name: 'Balloon Animal' },
  { at: 8, name: 'Brass Trumpet' }, { at: 10, name: 'Pressure Cooker' }, { at: 12, name: 'Fairground Special' }, { at: 15, name: 'Tin Can Alley' }, { at: 19, name: 'Comet Launcher' },
];
export const gunLook = (level: number) => GUN_LOOKS.filter((l) => level >= l.at).length - 1;

/** Tin for each popgun level: few, big steps. */
export const GUN_COST = 8, GUN_GROWTH = 5.5;
/** Pay of a hit follows the tin spent on the gun, so the size of a level can change without changing the total. */
export function gunValue(level: number): number {
  const spent = GUN_COST * (GUN_GROWTH ** level - 1) / (GUN_GROWTH - 1), fine = Math.log(1 + spent / 48) / Math.log(1.25);
  return (1 + fine) * 2 ** (Math.max(0, fine - 5) / 10);
}
/** Old saves counted small levels (12 tin, then 1.25x). The same tin spent, in big ones. */
export const gunFromFine = (fine: number) => Math.floor(Math.log(1 + 48 * (1.25 ** fine - 1) * (GUN_GROWTH - 1) / GUN_COST) / Math.log(GUN_GROWTH) + 1e-9);
