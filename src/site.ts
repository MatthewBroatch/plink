/** Where the game lives. */
export const HOST = 'plink-game.pages.dev';
/** The real page, or the one it moved from: not a copy on somebody's own computer. */
export const atHome = (host: string): boolean => host === HOST || host.endsWith('.github.io');

/**
 * The game changed address, and a browser keeps saves by address. The old page sends the player on with their save in the
 * part of the address after #, which never goes to a server: `#move=PLINK1:...~rest`, `rest` being the link they had opened.
 */
export function movedIn(hash: string): { code: string; rest: string } | null {
  const m = /^#move=(PLINK1:[A-Za-z0-9+/=]*)(?:~(.*))?$/s.exec(hash);
  return m ? { code: m[1]!, rest: m[2] ? `#${m[2]}` : '' } : null;
}
/** Anyone can write such a link, so it only fills a game that has hardly begun. A longer one than the game here has to be asked about. */
export const mayMoveIn = (playedHere: number | null, playedThere: number): 'yes' | 'ask' | 'no' => playedHere === null || (playedHere < 300 && playedThere >= playedHere) ? 'yes' : playedThere > playedHere ? 'ask' : 'no';
