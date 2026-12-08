// Dusk Strikers — every tuning number and colour in one place.
//
// The playfield is a fixed 1280x640 logical area (2:1, the exact aspect of
// the painted pitch). The renderer draws one of four painted state
// variants of the same night match edge to edge — kickoff, attack, shot,
// goal — so the physics pitch below is calibrated to the artwork's own
// markings, measured from the painted base: touchlines, goal mouths,
// centre.
//
// Artwork measurements (fractions of the 2240x1120 image):
//   touchlines  left 0.0875  right 0.9116  top 0.0679  bottom 0.9411
//   goal mouths y 0.436..0.571 (both ends), centre line x 0.4996
// All four variants are painted from that same base by
// tools/paint-states.py, so the markings sit in the same place in every
// one of them.

export const TITLE = 'DUSK STRIKERS'; // the 5v5 / stamina / 90:00 facts live in the title screen's own lines below, so the heading fits its panel

export const FIELD = { width: 1280, height: 640 };

/** The pitch rectangle, in logical pixels — the photos' touchlines. */
export const PITCH = { left: 112, right: 1167, top: 43, bottom: 602 };
export const PITCH_WIDTH = PITCH.right - PITCH.left; // 1055 px
export const PITCH_HEIGHT = PITCH.bottom - PITCH.top; // 559 px
export const PITCH_CENTRE = { x: (PITCH.left + PITCH.right) / 2, y: (PITCH.top + PITCH.bottom) / 2 };

/** Goal mouths, in logical pixels — the photos' goal frames. */
export const GOAL = { top: 279, bottom: 366, centreY: 322, halfHeight: 43 };
/** A real pitch is 105 m long; the photos' pitch is 1055 px, so ~10 px is 1 m. */
export const PX_PER_METRE = PITCH_WIDTH / 105;

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A full match: 150 real seconds play as 90 match minutes. */
export const MATCH_SECONDS = 150;
export const MATCH_MINUTES = 90;

/** The four painted states, in the order the game can show them. */
export const VARIANTS = ['kickoff', 'attack', 'shot', 'goal'];
export const VARIANT_FILES = {
  kickoff: './assets/state-kickoff.jpg',
  attack: './assets/state-attack.jpg',
  shot: './assets/state-shot.jpg',
  goal: './assets/state-goal.jpg',
};

export const PLAYER = {
  radius: 15,
  speed: 235,
  sprintSpeed: 320,
  dribbleFactor: 0.92,
  accel: 2600,
  staminaMax: 100,
  staminaDrain: 30, // per second of sprinting
  staminaRegen: 14, // per second while not sprinting
  tackleSeconds: 0.6, // a defender this close this long steals the ball
  tackleRadius: 21,
  controlRadius: 27, // how close a player must be to take a loose ball
};

export const BALL = {
  radius: 8,
  friction: 0.55, // exponential damping per second while loose
  maxSpeed: 900,
  shootPower: 760,
  shootPowerMin: 520,
  passPower: 430,
  gkDistributePower: 380,
};

export const TEAM = {
  home: { name: 'DUSK', short: 'DUSK', colour: '#ff9a1f', dark: '#b25e00', text: '#1c1000' },
  away: { name: 'BLUE', short: 'BLUE', colour: '#2f7fe0', dark: '#174a94', text: '#ffffff' },
};

/** Shirt numbers and roles: 1 goalkeeper, 2 defenders, 1 midfielder, 1 forward. */
export const FORMATION = [
  { number: 1, role: 'GK', x: 0.03, y: 0.5 },
  { number: 4, role: 'DF', x: 0.25, y: 0.24 },
  { number: 3, role: 'DF', x: 0.25, y: 0.76 },
  { number: 8, role: 'MF', x: 0.5, y: 0.42 },
  { number: 10, role: 'FW', x: 0.68, y: 0.5 },
];

export const PALETTE = {
  backdrop: '#060a13',
  panel: 'rgba(8, 12, 24, 0.88)',
  panelEdge: '#ffb347',
  text: '#f4f1e8',
  muted: '#b9c0cc',
  home: '#ff9a1f',
  away: '#2f7fe0',
  ball: '#ffffff',
  danger: '#ff4d4d',
  good: '#43d17c',
  scrim: 'rgba(4, 6, 12, 0.55)',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best result is kept between visits (this browser only). */
export const BEST_KEY = 'dusk-strikers.best';

/**
 * The chance a shot from (x, y) becomes a goal, from the distance to the
 * goal DUSK attacks and the angle the two posts make from the ball. A
 * close, central shot is worth about a third of a goal; a long, narrow one
 * about a twentieth. The world adds it to the ledger on every shot, and the
 * renderer shows it on the dilemma banner: shoot now, or cut back to a
 * mate and let him shoot from where he stands.
 */
export function expectedGoals(x, y) {
  const dx = (PITCH.right - x) / PX_PER_METRE;
  const dy = (GOAL.centreY - y) / PX_PER_METRE;
  const dist = Math.hypot(dx, dy);
  const a1 = Math.atan2(GOAL.top - y, PITCH.right - x);
  const a2 = Math.atan2(GOAL.bottom - y, PITCH.right - x);
  const angle = Math.abs(a2 - a1);
  const value = 0.62 * Math.exp(-dist / 26) * Math.min(1, angle / 0.55);
  return Math.max(0.01, Math.min(0.95, value));
}
