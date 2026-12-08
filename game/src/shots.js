// The screenshot scenes behind ?shot=start|action|goal|end. Each one plays the
// real rules forward from a fresh world, so the frame is what a real game
// looks like, and the same seed always gives the same frame:
//   start  — kick-off under the title screen
//   action — a shot in flight at the far corner, goalkeeper diving (the cover)
//   goal   — the goal banner, just after the ball crosses the line
//   end    — the same match played out to the whistle, ending on the ledger
//
// The four frames tell ONE match, in order (Yua 8032: a score that runs
// backwards across frames is a defect — the TIDAL DERBY lesson, Lucy 8034):
//   goal   — 84:00, level 2–2, DUSK score to lead 3–2
//   action — 89:06, DUSK lead 3–2, one shot to kill the game (the cover:
//            peak jeopardy, the dilemma now "protect the lead or kill it")
//   end    — the same 89:06 attack played out to 90:00, so the ledger's
//            final score follows from the cover instead of telling another
//            match's story. The ledger's pre-89th-minute totals are the
//            staged history of that match (see seedHistory), and the final
//            minute is played live on top of them.
//
// The staged minute is set with headroom (89:06 for action, 84:00 for goal)
// so the attack still finishes before the 90:00 whistle even if the keeper
// saves and the attack is set up again.
import { BALL, GOAL, PITCH, STEP } from './config.js';
import { EVENT_SHOT } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

/** Match minutes 89:06 as world seconds: 150 real seconds play as 90 minutes.
 *  The staged shot is captured ~0.17 s after this mark, so the mark sits
 *  0.17 s early and the frame's clock reads 89:06 exactly. */
const ACTION_ELAPSED = 148.34;
/** Match minutes 84:00 as world seconds, with room for saved retries: the
 *  staged goal is captured ~0.19 s after this mark, so the frame's clock
 *  reads 84:00 exactly. */
const GOAL_ELAPSED = 139.81;

function attackInput(state) {
  const controlled = state.controlled;
  const ball = state.ball;
  if (ball.owner !== controlled) return { mx: 0, my: 0, sprint: false, shoot: false, pass: false };
  // Carry it to the edge of the box, then finish at the far corner.
  const waypointX = 990;
  const waypointY = 285;
  const dx = waypointX - controlled.x;
  const dy = waypointY - controlled.y;
  const d = Math.hypot(dx, dy);
  if (d > 30) {
    return { mx: dx / d, my: dy / d, sprint: true, shoot: false, pass: false };
  }
  return {
    mx: 0, my: 0, sprint: false, shoot: true,
    shootX: PITCH.right + 8, shootY: GOAL.bottom - 12, shootPower: BALL.shootPower,
  };
}

/** A simple bot for the home side, used to play a whole match out. */
function homeBotInput(state, random) {
  const controlled = state.controlled;
  const ball = state.ball;
  if (ball.owner === controlled) {
    const dGoal = Math.hypot(PITCH.right - controlled.x, GOAL.centreY - controlled.y);
    const pressured = state.away.some((p) => Math.hypot(p.x - controlled.x, p.y - controlled.y) < 34);
    if (dGoal < 280 && random() < 0.006) {
      return {
        mx: 0, my: 0, sprint: false, shoot: true,
        shootX: PITCH.right + 8,
        shootY: random() < 0.5 ? GOAL.top + 12 : GOAL.bottom - 12,
        shootPower: BALL.shootPower,
      };
    }
    if (pressured && random() < 0.10) {
      return { mx: 0, my: 0, sprint: false, shoot: false, pass: true };
    }
    const tx = PITCH.right - 40;
    const ty = GOAL.centreY + (controlled.y - GOAL.centreY) * 0.4;
    const dx = tx - controlled.x;
    const dy = ty - controlled.y;
    const d = Math.hypot(dx, dy) || 1;
    return { mx: dx / d, my: dy / d, sprint: true, shoot: false, pass: false };
  }
  const dx = ball.x - controlled.x;
  const dy = ball.y - controlled.y;
  const d = Math.hypot(dx, dy) || 1;
  return { mx: dx / d, my: dy / d, sprint: true, shoot: false, pass: false };
}

function setUpAttack(state) {
  const forward = state.home[4];
  forward.x = 1010; forward.y = 300; forward.vx = 0; forward.vy = 0;
  state.ball.owner = forward;
  state.ball.x = forward.x + 20; state.ball.y = forward.y;
  state.ball.vx = 0; state.ball.vy = 0;
  state.ball.lastTouch = forward;
  state.controlled = forward;
  // The cutback runner: the midfielder trailing into the box, the other
  // half of the shoot-or-cutback decision the banner prices.
  const runner = state.home[3];
  runner.x = 950; runner.y = 400; runner.vx = 0; runner.vy = 0;
  const keeper = state.away[0];
  // The keeper shades to the near post, wrong-footed by the cutback runner
  // trailing into the box — so the far-corner finish beats him instead of
  // landing in his gloves (a keeper set on his line at y 300 collects this
  // exact shot every time: the staged goal never happens).
  keeper.x = PITCH.right - 32; keeper.y = 262; keeper.vx = 0; keeper.vy = 0;
  const defender = state.away[1];
  defender.x = 1000; defender.y = 260; defender.vx = 0; defender.vy = 0;
}

/**
 * The staged history of the cover match up to 89:06, for the full-time
 * ledger: the numbers a whole match has already produced by then. They
 * follow the ledger's own accounting — on target = goals + saves by the
 * other keeper (DUSK 3 goals + 4 BLUE saves = 7 on target; BLUE 2 goals
 * + 4 DUSK saves = 6) — so the ledger never contradicts the frames.
 */
function seedHistory(state) {
  const s = state.stats;
  s.shotsHome = 12; s.shotsAway = 9;
  s.onTargetHome = 7; s.onTargetAway = 6;
  s.savesHome = 4; s.savesAway = 4;
  s.xgHome = 2.63; s.xgAway = 1.94;
  s.possHome = 80; s.possAway = 64;
}

/**
 * Set `world` to the named scene and return the screen to draw over it, the
 * painted variant to show, and the best result to show.
 */
export function stageShot(name, world, random) {
  world.reset();
  if (name !== 'action' && name !== 'goal' && name !== 'end') {
    return { screen: SCREEN_TITLE, variant: 'kickoff', best: '' };
  }
  const state = world.state;
  // Step through the kick-off pause first.
  for (let i = 0; i < 120 && state.phase === 'pause'; i += 1) world.step(STEP, null);

  if (name === 'end') {
    // The same match as the cover: 89:06, DUSK lead 3–2, the staged attack
    // in front of goal — then play the rest out to the whistle, so the
    // ledger follows from frames 1–2.
    seedHistory(state);
    state.elapsed = ACTION_ELAPSED;
    state.scoreHome = 3;
    state.scoreAway = 2;
    setUpAttack(state);
    let shot = false;
    for (let i = 0; i < 60 * 200 && state.phase !== 'over'; i += 1) {
      const input = shot ? homeBotInput(state, random) : attackInput(state);
      const events = world.step(STEP, input);
      if (events & EVENT_SHOT) shot = true;
    }
    return { screen: SCREEN_OVER, variant: 'kickoff', best: '' };
  }

  // The last minutes: the goal scene is level 2–2 at 84:00 and DUSK score
  // to lead 3–2; the cover is 89:06 with that 3–2 lead, one shot to kill it.
  state.elapsed = name === 'action' ? ACTION_ELAPSED : GOAL_ELAPSED;
  state.scoreHome = name === 'action' ? 3 : 2;
  state.scoreAway = 2;
  setUpAttack(state);
  let shot = false;
  let sinceShot = 0;
  let sinceSetup = 0;
  for (let i = 0; i < 60 * 60 && state.phase !== 'over'; i += 1) {
    const events = world.step(STEP, attackInput(state));
    if (events & EVENT_SHOT) shot = true;
    if (shot) sinceShot += STEP;
    sinceSetup += STEP;
    if (name === 'action' && shot && sinceShot > 0.15) break;
    if (name === 'goal' && state.phase === 'pause' && state.pauseKind === 'goal') {
      // Let the celebration banner settle for half a second.
      for (let j = 0; j < 30; j += 1) world.step(STEP, null);
      break;
    }
    if (name === 'goal' && sinceSetup > 3 && !(state.phase === 'pause' && state.pauseKind === 'goal')) {
      // The keeper got it: set the attack up again and go once more.
      for (let j = 0; j < 120 && state.phase === 'pause'; j += 1) world.step(STEP, null);
      world.resetPositions(state.lastGoal === 'home' ? 'away' : 'home');
      state.phase = 'play';
      state.elapsed = GOAL_ELAPSED;
      state.scoreHome = 2;
      state.scoreAway = 2;
      setUpAttack(state);
      shot = false; sinceShot = 0; sinceSetup = 0;
    }
  }
  return { screen: SCREEN_PLAY, variant: name === 'goal' ? 'goal' : 'shot', best: '' };
}
