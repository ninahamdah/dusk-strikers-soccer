// Dusk Strikers — the game's rules and state, with no drawing and no browser
// in it: two teams of five, the ball, shooting and passing, tackling, goal
// kicks, corners and throw-ins, the match clock and the ledger of stats.
// step() advances one fixed step and returns what happened as bit flags, so
// the caller can react (sounds, banners) without the world knowing about them.
//
// Every shot is priced: expectedGoals() from config.js scores the chance
// from the shooter's spot, the world adds it to the ledger, and the last
// shot's decision — shoot now, or cut back to the best-placed mate — is kept
// on the state for the renderer to show while the ball is in flight.

import {
  BALL, FIELD, FORMATION, GOAL, MATCH_SECONDS, PITCH, PITCH_CENTRE,
  PLAYER, STEP, TEAM, expectedGoals,
} from './config.js';

export const EVENT_GOAL = 1;
export const EVENT_SAVE = 2;
export const EVENT_OVER = 4;
export const EVENT_SHOT = 8;
export const EVENT_RESTART = 16;

const PAUSE_GOAL = 2.4;
const PAUSE_RESTART = 1.1;
const PAUSE_KICKOFF = 0.9;

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function dist(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** Match minutes shown on the clock: 150 real seconds play as 90 minutes. */
export function matchClock(elapsed) {
  const minutes = (elapsed / MATCH_SECONDS) * 90;
  const whole = Math.floor(minutes);
  const seconds = Math.floor((minutes - whole) * 60);
  return `${String(whole).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function createWorld(random) {
  const ball = { x: PITCH_CENTRE.x, y: PITCH_CENTRE.y, vx: 0, vy: 0, owner: null, lastTouch: null };
  const home = [];
  const away = [];
  for (const slot of FORMATION) {
    home.push(makePlayer('home', slot));
    away.push(makePlayer('away', slot));
  }

  const state = {
    home, away, ball,
    scoreHome: 0, scoreAway: 0,
    elapsed: 0,
    phase: 'play', // play | pause | over
    pauseKind: 'kickoff', // kickoff | goal | restart
    pauseTimer: PAUSE_KICKOFF,
    banner: 'Kick-off — DUSK',
    lastGoal: null, // 'home' | 'away'
    controlled: home[4],
    switchTimer: 0,
    lastShot: null, // {team, x, y, xg, cutX, cutY, cutXg} of the latest shot
    stats: {
      shotsHome: 0, shotsAway: 0,
      onTargetHome: 0, onTargetAway: 0,
      savesHome: 0, savesAway: 0,
      possHome: 0, possAway: 0,
      xgHome: 0, xgAway: 0,
    },
  };

  function makePlayer(team, slot) {
    const attackRight = team === 'home';
    const fx = attackRight ? slot.x : 1 - slot.x;
    return {
      team, number: slot.number, role: slot.role,
      x: PITCH.left + fx * (PITCH.right - PITCH.left),
      y: PITCH.top + slot.y * (PITCH.bottom - PITCH.top),
      vx: 0, vy: 0,
      faceX: attackRight ? 1 : -1, faceY: 0,
      stamina: PLAYER.staminaMax,
      tackleTime: 0,
      anchorX: PITCH.left + fx * (PITCH.right - PITCH.left),
      anchorY: PITCH.top + slot.y * (PITCH.bottom - PITCH.top),
    };
  }

  function opponentsOf(player) {
    return player.team === 'home' ? away : home;
  }

  function teamMatesOf(player) {
    return player.team === 'home' ? home : away;
  }

  function goalXFor(team) {
    return team === 'home' ? PITCH.right : PITCH.left;
  }

  function resetPositions(kickoffTeam) {
    for (const player of [...home, ...away]) {
      player.x = player.anchorX;
      player.y = player.anchorY;
      player.vx = 0; player.vy = 0;
      player.stamina = PLAYER.staminaMax;
      player.tackleTime = 0;
      player.faceX = player.team === 'home' ? 1 : -1;
      player.faceY = 0;
    }
    ball.x = PITCH_CENTRE.x;
    ball.y = PITCH_CENTRE.y;
    ball.vx = 0; ball.vy = 0;
    ball.lastTouch = null;
    const taker = kickoffTeam === 'home' ? home[4] : away[4];
    ball.owner = taker;
    ball.x = taker.x; ball.y = taker.y;
    state.controlled = home[4];
  }

  function reset() {
    state.scoreHome = 0;
    state.scoreAway = 0;
    state.elapsed = 0;
    state.lastGoal = null;
    state.lastShot = null;
    state.stats.shotsHome = 0; state.stats.shotsAway = 0;
    state.stats.onTargetHome = 0; state.stats.onTargetAway = 0;
    state.stats.savesHome = 0; state.stats.savesAway = 0;
    state.stats.possHome = 0; state.stats.possAway = 0;
    state.stats.xgHome = 0; state.stats.xgAway = 0;
    resetPositions('home');
    state.phase = 'pause';
    state.pauseKind = 'kickoff';
    state.pauseTimer = PAUSE_KICKOFF;
    state.banner = 'Kick-off — DUSK';
  }

  /** Steer a player toward a point, up to a top speed, with acceleration. */
  function seek(player, tx, ty, speed, dt) {
    const dx = tx - player.x;
    const dy = ty - player.y;
    const d = Math.hypot(dx, dy);
    const wantX = d > 4 ? (dx / d) * speed : 0;
    const wantY = d > 4 ? (dy / d) * speed : 0;
    player.vx += clamp(wantX - player.vx, -PLAYER.accel * dt, PLAYER.accel * dt);
    player.vy += clamp(wantY - player.vy, -PLAYER.accel * dt, PLAYER.accel * dt);
    if (d > 4) { player.faceX = dx / d; player.faceY = dy / d; }
  }

  function movePlayer(player, dt) {
    player.x += player.vx * dt;
    player.y += player.vy * dt;
    player.x = clamp(player.x, PITCH.left - 26, PITCH.right + 26);
    player.y = clamp(player.y, PITCH.top, PITCH.bottom);
  }

  /** The goal the player attacks, and the corner a shot should pick. */
  function shootAt(player, tx, ty, power) {
    const dx = tx - ball.x;
    const dy = ty - ball.y;
    const d = Math.hypot(dx, dy) || 1;
    ball.vx = (dx / d) * power;
    ball.vy = (dy / d) * power;
    ball.owner = null;
    ball.lastTouch = player;
    const xg = expectedGoals(player.x, player.y);
    const mate = bestPassTarget(player).mate;
    const cutXg = mate ? expectedGoals(mate.x, mate.y) : 0;
    state.lastShot = {
      team: player.team,
      x: player.x, y: player.y, xg,
      cutX: mate ? mate.x : null, cutY: mate ? mate.y : null, cutXg,
    };
    if (player.team === 'home') {
      state.stats.shotsHome += 1;
      state.stats.xgHome += xg;
    } else {
      state.stats.shotsAway += 1;
      state.stats.xgAway += xg;
    }
    return EVENT_SHOT;
  }

  function bestPassTarget(player) {
    const mates = teamMatesOf(player).filter((m) => m !== player);
    const goalX = goalXFor(player.team);
    let best = null;
    let bestScore = -Infinity;
    for (const mate of mates) {
      const forward = player.team === 'home' ? mate.x - player.x : player.x - mate.x;
      let nearestOpp = Infinity;
      for (const opp of opponentsOf(player)) nearestOpp = Math.min(nearestOpp, dist(mate.x, mate.y, opp.x, opp.y));
      const score = forward * 1.4 + Math.min(nearestOpp, 260) - Math.abs(mate.y - PITCH_CENTRE.y) * 0.2;
      if (score > bestScore) { bestScore = score; best = mate; }
    }
    return { mate: best, goalX };
  }

  function passBall(player) {
    const { mate } = bestPassTarget(player);
    if (!mate) return 0;
    const leadX = mate.x + mate.vx * 0.25;
    const leadY = mate.y + mate.vy * 0.25;
    const dx = leadX - ball.x;
    const dy = leadY - ball.y;
    const d = Math.hypot(dx, dy) || 1;
    ball.vx = (dx / d) * BALL.passPower;
    ball.vy = (dy / d) * BALL.passPower;
    ball.owner = null;
    ball.lastTouch = player;
    return 0;
  }

  function nearestTo(team, x, y) {
    const list = team === 'home' ? home : away;
    let best = list[0];
    let bestD = Infinity;
    for (const p of list) {
      const d = dist(p.x, p.y, x, y);
      if (d < bestD) { bestD = d; best = p; }
    }
    return { player: best, dist: bestD };
  }

  /** The away team's brain, and the home team's off-ball support. Returns event flags. */
  function runAi(dt) {
    let events = 0;
    for (const player of away) {
      const isOwner = ball.owner === player;
      const ballLoose = ball.owner === null;
      if (player.role === 'GK') {
        if (ballLoose && dist(player.x, player.y, ball.x, ball.y) < 150 && Math.hypot(ball.vx, ball.vy) < 280) {
          seek(player, ball.x, ball.y, PLAYER.speed * 1.1, dt);
        } else {
          // Away defends the right goal: hold its line, rush only a fast
          // ball already close to it.
          const gx = PITCH.right - 26;
          const gy = clamp(ball.y, GOAL.top - 34, GOAL.bottom + 34);
          const rush = ball.x > PITCH.right - 220 && Math.hypot(ball.vx, ball.vy) > 300 ? 46 : 0;
          seek(player, gx - rush, gy, PLAYER.speed * 1.15, dt);
        }
        continue;
      }
      if (isOwner) {
        // Away attacks left: dribble and shoot at the left goal.
        const goalX = PITCH.left;
        const dGoal = dist(player.x, player.y, goalX, GOAL.centreY);
        const pressured = nearestTo('home', player.x, player.y).dist < 34;
        if (dGoal < 330 && random() < 0.01) {
          const cornerY = random() < 0.5 ? GOAL.top + 12 : GOAL.bottom - 12;
          events |= shootAt(player, goalX - 8, cornerY, BALL.shootPower);
        } else if (pressured && random() < 0.05) {
          passBall(player);
        } else {
          seek(player, goalX + 40, GOAL.centreY + (player.y - GOAL.centreY) * 0.4, PLAYER.speed * 0.94, dt);
        }
        continue;
      }
      if (ball.owner && ball.owner.team === 'away') {
        // Support the attack: push up, spread wide.
        seek(player, player.anchorX + (ball.x - player.anchorX) * 0.35, player.anchorY, PLAYER.speed * 0.85, dt);
        continue;
      }
      if (ballLoose || (ball.owner && ball.owner.team === 'home')) {
        const near = nearestTo('away', ball.x, ball.y);
        if (near.player === player) {
          seek(player, ball.x, ball.y, PLAYER.speed * 1.02, dt);
        } else if (near.dist < 200 && player.role !== 'DF') {
          // Second man cuts the lane to our goal (the right one).
          seek(player, (ball.x + PITCH.right) / 2, (ball.y + GOAL.centreY) / 2, PLAYER.speed * 0.9, dt);
        } else {
          seek(player, player.anchorX + (ball.x - player.anchorX) * 0.22, player.anchorY, PLAYER.speed * 0.85, dt);
        }
        continue;
      }
      seek(player, player.anchorX, player.anchorY, PLAYER.speed * 0.85, dt);
    }

    // Home support: everyone but the controlled player holds shape.
    for (const player of home) {
      if (player === state.controlled) continue;
      if (player.role === 'GK') {
        // Home defends the left goal.
        const gx = PITCH.left + 26;
        const gy = clamp(ball.y, GOAL.top - 34, GOAL.bottom + 34);
        seek(player, gx, gy, PLAYER.speed * 1.1, dt);
        continue;
      }
      if (ball.owner === player) {
        seek(player, PITCH.right - 40, GOAL.centreY, PLAYER.speed * 0.9, dt);
        continue;
      }
      const shift = (ball.x - player.anchorX) * 0.22;
      seek(player, player.anchorX + shift, player.anchorY, PLAYER.speed * 0.85, dt);
    }
    return events;
  }

  function collectBall(player) {
    const speed = Math.hypot(ball.vx, ball.vy);
    ball.owner = player;
    ball.vx = 0; ball.vy = 0;
    ball.lastTouch = player;
    return speed;
  }

  /** A goalkeeper gathering a fast ball inside his box is a save. */
  function maybeSave(player, speed) {
    if (player.role !== 'GK' || speed < 300) return 0;
    if (player.team === 'home') state.stats.savesHome += 1;
    else state.stats.savesAway += 1;
    if (player.team === 'home') state.stats.onTargetAway += 1;
    else state.stats.onTargetHome += 1;
    return EVENT_SAVE;
  }

  function restart(kind, text, ballX, ballY, team, takerRole) {
    const taker = (team === 'home' ? home : away).find((p) => p.role === takerRole)
      || nearestTo(team, ballX, ballY).player;
    taker.x = clamp(ballX + (team === 'home' ? -24 : 24), PITCH.left, PITCH.right);
    taker.y = clamp(ballY, PITCH.top + 10, PITCH.bottom - 10);
    taker.vx = 0; taker.vy = 0;
    ball.x = clamp(ballX, PITCH.left, PITCH.right);
    ball.y = clamp(ballY, PITCH.top + 6, PITCH.bottom - 6);
    ball.vx = 0; ball.vy = 0;
    ball.owner = taker;
    ball.lastTouch = taker;
    state.phase = 'pause';
    state.pauseKind = 'restart';
    state.pauseTimer = PAUSE_RESTART;
    state.banner = text;
    if (team === 'home') state.controlled = taker.team === 'home' ? taker : state.controlled;
    return EVENT_RESTART;
  }

  function goalScored(team) {
    if (team === 'home') state.scoreHome += 1;
    else state.scoreAway += 1;
    state.lastGoal = team;
    if (team === 'home') state.stats.onTargetHome += 1;
    else state.stats.onTargetAway += 1;
    state.phase = 'pause';
    state.pauseKind = 'goal';
    state.pauseTimer = PAUSE_GOAL;
    state.banner = `GOAL! ${TEAM[team].name} — ${state.scoreHome} : ${state.scoreAway}`;
    return EVENT_GOAL;
  }

  /** One fixed step. `input` steers the controlled home player; null means nobody. */
  function step(dt, input) {
    let events = 0;
    if (state.phase === 'over') return events;

    if (state.phase === 'pause') {
      state.pauseTimer -= dt;
      if (state.pauseTimer <= 0) {
        if (state.pauseKind === 'goal' || state.pauseKind === 'kickoff') {
          resetPositions(state.lastGoal === 'home' ? 'away' : 'home');
          state.phase = 'play';
          state.banner = '';
        } else {
          state.phase = 'play';
          state.banner = '';
        }
      }
      return events;
    }

    state.elapsed += dt;
    if (state.elapsed >= MATCH_SECONDS) {
      state.elapsed = MATCH_SECONDS;
      state.phase = 'over';
      state.banner = '';
      return EVENT_OVER;
    }

    // Possession ledger.
    if (ball.owner) {
      if (ball.owner.team === 'home') state.stats.possHome += dt;
      else state.stats.possAway += dt;
    }

    // --- the controlled home player ---
    const controlled = state.controlled;
    if (input) {
      const sprinting = input.sprint && controlled.stamina > 1 && (input.mx !== 0 || input.my !== 0);
      if (sprinting) controlled.stamina = Math.max(0, controlled.stamina - PLAYER.staminaDrain * dt);
      else controlled.stamina = Math.min(PLAYER.staminaMax, controlled.stamina + PLAYER.staminaRegen * dt);
      const top = (sprinting ? PLAYER.sprintSpeed : PLAYER.speed) * (ball.owner === controlled ? PLAYER.dribbleFactor : 1);
      const mag = Math.hypot(input.mx, input.my) || 1;
      const wantX = (input.mx / mag) * top;
      const wantY = (input.my / mag) * top;
      controlled.vx += clamp(wantX - controlled.vx, -PLAYER.accel * dt, PLAYER.accel * dt);
      controlled.vy += clamp(wantY - controlled.vy, -PLAYER.accel * dt, PLAYER.accel * dt);
      if (input.mx !== 0 || input.my !== 0) {
        controlled.faceX = input.mx / mag;
        controlled.faceY = input.my / mag;
      }
      if (ball.owner === controlled) {
        if (input.shoot) {
          const tx = input.shootX ?? PITCH.right + 8;
          const ty = input.shootY ?? (random() < 0.5 ? GOAL.top + 12 : GOAL.bottom - 12);
          const power = input.shootPower ?? BALL.shootPower;
          events |= shootAt(controlled, tx, ty, power);
        } else if (input.pass) {
          passBall(controlled);
        }
      }
    }

    events |= runAi(dt);

    for (const player of [...home, ...away]) movePlayer(player, dt);

    // --- the ball ---
    if (ball.owner) {
      const o = ball.owner;
      ball.x = o.x + o.faceX * (PLAYER.radius + 9);
      ball.y = o.y + o.faceY * (PLAYER.radius + 9);
      ball.x = clamp(ball.x, PITCH.left - 20, PITCH.right + 20);
      ball.y = clamp(ball.y, PITCH.top, PITCH.bottom);
      // Tackling: a defender glued to the carrier steals it.
      for (const opp of opponentsOf(o)) {
        if (dist(opp.x, opp.y, o.x, o.y) < PLAYER.tackleRadius) {
          opp.tackleTime += dt;
          if (opp.tackleTime >= PLAYER.tackleSeconds) {
            opp.tackleTime = 0;
            ball.owner = null;
            const angle = random() * Math.PI * 2;
            ball.vx = Math.cos(angle) * 190;
            ball.vy = Math.sin(angle) * 190;
            ball.lastTouch = opp;
            break;
          }
        } else {
          opp.tackleTime = Math.max(0, opp.tackleTime - dt * 2);
        }
      }
    } else {
      const damp = Math.exp(-BALL.friction * dt);
      ball.vx *= damp;
      ball.vy *= damp;
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      const speed = Math.hypot(ball.vx, ball.vy);
      if (speed < 8) { ball.vx = 0; ball.vy = 0; }
      // A player trapping a loose ball takes it.
      for (const player of [...home, ...away]) {
        if (dist(player.x, player.y, ball.x, ball.y) < PLAYER.controlRadius) {
          const taken = collectBall(player);
          events |= maybeSave(player, taken);
          break;
        }
      }
      if (ball.owner === null) {
        // A fast ball bouncing off a player deflects instead of being trapped.
        for (const player of [...home, ...away]) {
          const d = dist(player.x, player.y, ball.x, ball.y);
          if (d < PLAYER.radius + BALL.radius + 2 && speed >= 300) {
            const nx = (ball.x - player.x) / (d || 1);
            const ny = (ball.y - player.y) / (d || 1);
            const dot = ball.vx * nx + ball.vy * ny;
            if (dot < 0) {
              ball.vx = (ball.vx - 2 * dot * nx) * 0.55;
              ball.vy = (ball.vy - 2 * dot * ny) * 0.55;
              events |= maybeSave(player, speed);
              ball.x = player.x + nx * (PLAYER.radius + BALL.radius + 3);
              ball.y = player.y + ny * (PLAYER.radius + BALL.radius + 3);
            }
            break;
          }
        }
      }
    }

    // --- out of play ---
    if (ball.owner === null || ball.owner) {
      if (ball.y <= PITCH.top || ball.y >= PITCH.bottom) {
        const lastTeam = ball.lastTouch ? ball.lastTouch.team : 'home';
        const team = lastTeam === 'home' ? 'away' : 'home';
        const side = ball.y <= PITCH.top ? 'top' : 'bottom';
        return restart('throw', `Throw-in (${side}) — ${TEAM[team].name}`, ball.x, ball.y <= PITCH.top ? PITCH.top + 12 : PITCH.bottom - 12, team, 'MF') | events;
      }
      if (ball.x <= PITCH.left || ball.x >= PITCH.right) {
        const attackingRight = ball.x >= PITCH.right;
        const inMouth = ball.y > GOAL.top && ball.y < GOAL.bottom;
        if (inMouth) {
          return goalScored(attackingRight ? 'home' : 'away') | events;
        }
        const lastTeam = ball.lastTouch ? ball.lastTouch.team : 'home';
        const attackingTeam = attackingRight ? 'home' : 'away';
        if (lastTeam === attackingTeam) {
          // Attacker touched it last: goal kick for the defenders.
          const team = attackingTeam === 'home' ? 'away' : 'home';
          const gx = attackingRight ? PITCH.right - 60 : PITCH.left + 60;
          return restart('goalkick', `Goal kick — ${TEAM[team].name}`, gx, GOAL.centreY, team, 'GK') | events;
        }
        // Defender touched it last: corner for the attackers.
        const team = attackingTeam;
        const cx = attackingRight ? PITCH.right - 10 : PITCH.left + 10;
        const cy = ball.y < GOAL.centreY ? PITCH.top + 10 : PITCH.bottom - 10;
        return restart('corner', `Corner — ${TEAM[team].name}`, cx, cy, team, 'FW') | events;
      }
    }

    // --- auto-switch: control the home player nearest the ball ---
    state.switchTimer -= dt;
    if (state.switchTimer <= 0) {
      const near = nearestTo('home', ball.x, ball.y);
      if (near.player !== state.controlled && near.dist < dist(state.controlled.x, state.controlled.y, ball.x, ball.y) - 40) {
        state.controlled = near.player;
        state.switchTimer = 0.4;
      }
    }

    return events;
  }

  reset();
  return { state, reset, resetPositions, step };
}
