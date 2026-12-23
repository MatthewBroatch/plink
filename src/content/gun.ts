/** It starts as a twig, swapped with the first level. After that each look stays for at least two levels, so there is time to enjoy it. */
export const GUN_LOOKS: { at: number; name: string }[] = [
  { at: 0, name: 'Twig' }, { at: 1, name: 'Popgun' }, { at: 4, name: 'Cork Shooter' }, { at: 6, name: 'Pump Popper' }, { at: 8, name: 'Balloon Animal' },
  { at: 10, name: 'Brass Trumpet' }, { at: 12, name: 'Pressure Cooker' }, { at: 14, name: 'Fairground Special' }, { at: 16, name: 'Tin Can Alley' }, { at: 19, name: 'Comet Launcher' },
];
export const gunLook = (level: number) => GUN_LOOKS.filter((l) => level >= l.at).length - 1;

/** Tin for each popgun level: few, big steps. */
export const GUN_COST = 8, GUN_GROWTH = 5.5;
/** Pay of a hit follows the tin spent on the gun, so the size of a level can change without changing the total. */
export function gunValue(level: number): number {
  const spent = GUN_COST * (GUN_GROWTH ** level - 1) / (GUN_GROWTH - 1), fine = Math.log(1 + spent / 48) / Math.log(1.25);
  return 0.5 * (1 + fine) * 2 ** (Math.max(0, fine - 5) / 10);
}
/** Old saves counted small levels (12 tin, then 1.25x). The same tin spent, in big ones. */
export const gunFromFine = (fine: number) => Math.floor(Math.log(1 + 48 * (1.25 ** fine - 1) * (GUN_GROWTH - 1) / GUN_COST) / Math.log(GUN_GROWTH) + 1e-9);
