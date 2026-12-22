import type { CollectibleDef } from '../core/types';

// Owned by Side Quests. The core only reads ids, quest and rarity.
export const COLLECTIBLES: CollectibleDef[] = [
  // ---------- Fishing: the pond ----------
  { id: 'fish-minnow', quest: 'fishing', name: 'Committee Minnow', rarity: 'common', minLevel: 1, blurb: 'Will not be caught until the others have voted on it.' },
  { id: 'fish-roach', quest: 'fishing', name: 'Pond Roach', rarity: 'common', minLevel: 1, blurb: 'Not that kind. It is tired of explaining.' },
  { id: 'fish-perch', quest: 'fishing', name: 'Grumpy Perch', rarity: 'common', minLevel: 1, blurb: 'Caught mid-sulk. Carried on sulking.' },
  { id: 'fish-trout', quest: 'fishing', name: 'Damp Trout', rarity: 'common', minLevel: 1, blurb: 'Wetter than most trout, by its own account.' },
  { id: 'fish-bream', quest: 'fishing', name: 'Lesser Spotted Bream', rarity: 'uncommon', minLevel: 1, blurb: 'Spotted even less since it heard about the name.' },
  { id: 'fish-carp', quest: 'fishing', name: 'Sofa Carp', rarity: 'uncommon', minLevel: 2, blurb: 'Lives behind the sunken sofa. Has 40p and a remote.' },
  { id: 'fish-eel', quest: 'fishing', name: 'Extension Eel', rarity: 'uncommon', minLevel: 4, blurb: 'Three metres long and reaches most sockets.' },
  { id: 'fish-catfish', quest: 'fishing', name: 'Moustache Catfish', rarity: 'uncommon', minLevel: 6, blurb: 'Retired colonel. Will tell you about it.' },
  { id: 'fish-sardine', quest: 'fishing', name: 'Tinned Sardine', rarity: 'rare', minLevel: 3, blurb: 'Comes pre-packed. Saves everyone some time.' },
  { id: 'fish-pike', quest: 'fishing', name: 'Passive-Aggressive Pike', rarity: 'rare', minLevel: 8, blurb: 'No, no, reel it in. It is fine. Honestly.' },
  { id: 'fish-koi', quest: 'fishing', name: 'Moonlighting Koi', rarity: 'rare', minLevel: 11, blurb: 'Ornamental by day. The pond is a second job.' },
  { id: 'fish-kevin', quest: 'fishing', name: 'Old Kevin', rarity: 'legendary', minLevel: 14, blurb: 'Your grandfather nearly caught Kevin. Kevin tells it differently.' },

  // ---------- Leaf blowing: what the piles hide ----------
  { id: 'leaf-sock', quest: 'leaves', name: 'One Good Sock', rarity: 'common', minLevel: 1, blurb: 'The other one is also good, wherever it is.' },
  { id: 'leaf-ball', quest: 'leaves', name: "Next Door's Ball", rarity: 'common', minLevel: 1, blurb: 'You said you had not seen it. Now you have.' },
  { id: 'leaf-teaspoon', quest: 'leaves', name: 'Garden Teaspoon', rarity: 'common', minLevel: 1, blurb: 'Used once as a trowel. Never spoke of it indoors.' },
  { id: 'leaf-hedgehog', quest: 'leaves', name: 'Hedgehog-Shaped Brush', rarity: 'uncommon', minLevel: 2, blurb: 'Fed and housed for a week before anyone checked.' },
  { id: 'leaf-key', quest: 'leaves', name: 'Key to Something', rarity: 'uncommon', minLevel: 4, blurb: 'Fits nothing you own. Worth keeping, just in case.' },
  { id: 'leaf-dentures', quest: 'leaves', name: "Uncle Ron's Teeth", rarity: 'rare', minLevel: 7, blurb: 'Lost at the barbecue. He has been on soup since.' },
  { id: 'leaf-goldcan', quest: 'leaves', name: 'Vintage Bean Tin, 1961', rarity: 'rare', minLevel: 10, blurb: 'Mint condition. The beans are less so.' },
  { id: 'leaf-gnome', quest: 'leaves', name: 'The First Gnome', rarity: 'legendary', minLevel: 13, blurb: 'He was here before the garden. He would like it back.' },

  // ---------- Fireflies: the ones with names ----------
  { id: 'fly-nightshift', quest: 'fireflies', name: 'Night-Shift Firefly', rarity: 'common', minLevel: 1, blurb: 'Clocks on at ten. Union rules, eight blinks an hour.' },
  { id: 'fly-battery', quest: 'fireflies', name: 'Low-Battery Firefly', rarity: 'common', minLevel: 1, blurb: 'Has been at two percent since Tuesday.' },
  { id: 'fly-morse', quest: 'fireflies', name: 'Morse Firefly', rarity: 'uncommon', minLevel: 3, blurb: 'Decoded at last. It is mostly complaints.' },
  { id: 'fly-disco', quest: 'fireflies', name: 'Disco Firefly', rarity: 'uncommon', minLevel: 6, blurb: 'Peaked in 1978 and has not stopped since.' },
  { id: 'fly-lamp', quest: 'fireflies', name: 'Reading Lamp Firefly', rarity: 'rare', minLevel: 9, blurb: 'Lands on page one. Disapproves of folded corners.' },
  { id: 'fly-moon', quest: 'fireflies', name: 'Very Small Moon', rarity: 'legendary', minLevel: 13, blurb: 'Not a firefly. It asked you not to make a fuss.' },

  // ---------- Darts: the trophy shelf ----------
  { id: 'dart-beermat', quest: 'darts', name: 'Beer Mat of Merit', rarity: 'common', minLevel: 1, blurb: 'Awarded for turning up and facing the board.' },
  { id: 'dart-balloon', quest: 'darts', name: 'Balloon, Deceased', rarity: 'common', minLevel: 1, blurb: 'It was somebody’s birthday. It was very quick.' },
  { id: 'dart-queen', quest: 'darts', name: 'The Drafty Queen', rarity: 'uncommon', minLevel: 2, blurb: 'Queen of Hearts, one hole. The deck is now 51 and a half.' },
  { id: 'dart-tankard', quest: 'darts', name: 'Treble-Top Tankard', rarity: 'uncommon', minLevel: 5, blurb: 'Holds exactly three pints, for reasons of theme.' },
  { id: 'dart-ferret', quest: 'darts', name: 'The Silver Ferret', rarity: 'rare', minLevel: 9, blurb: 'Runner-up prize, 1974. First prize was the actual ferret.' },
  { id: 'dart-chalk', quest: 'darts', name: "The Landlord's Chalk", rarity: 'legendary', minLevel: 13, blurb: 'Has never once been wrong about the score, or the tab.' },
];
