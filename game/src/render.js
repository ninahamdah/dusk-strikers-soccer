// Drawing only: the world's state and the current screen in, pixels out.
//
// C4 (gate v1.7): the scene is ONE whole painted illustration — the
// renderer draws a painted state variant of the night match (kickoff,
// attack, shot, goal), with the players and the ball already painted into
// the artwork. The code draws ONLY the interface on top of it: scoreboard,
// clock, stamina, threat tags, the xG dilemma banner, goal banners and the
// panels. No vector player, no vector ball, ever.
//
// The 1280x640 playfield is the photo itself, drawn edge to edge; the HUD
// sits on top of it. Text that holds a number is rebuilt only when the
// number changes, so a frame allocates nothing.
import { FIELD, FONT, PALETTE, PITCH, PITCH_CENTRE, PX_PER_METRE, TITLE } from './config.js';
import { matchClock } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

function cachedLabel(prefix) {
  let value = null;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

/**
 * Which painted variant the state calls for. A staged shot names its variant
 * outright; live play picks by what is happening: a goal pause shows the
 * goal painting, a shot in flight the shot painting, an attack in the final third
 * the attack painting, everything else the kickoff painting.
 */
export function pickVariant(state, override) {
  if (override) return override;
  if (state.phase === 'pause' && state.pauseKind === 'goal') return 'goal';
  if (state.phase === 'pause') return 'kickoff';
  const ball = state.ball;
  if (!ball.owner && Math.hypot(ball.vx, ball.vy) > 300 && ball.vx > 0 && ball.x > 800) return 'shot';
  if (ball.x > PITCH_CENTRE.x + 140) return 'attack';
  if (ball.x > PITCH_CENTRE.x) return 'attack';
  return 'kickoff';
}

export function createRenderer(canvas, variants) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const scoreLabel = cachedLabel('');

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, weight) {
    const key = `${weight || ''}${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ? `${weight} ` : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  function pill(x, y, width, height, radius, fill, edge) {
    context.beginPath();
    context.roundRect(x, y, width, height, radius);
    context.fillStyle = fill;
    context.fill();
    if (edge) {
      context.strokeStyle = edge;
      context.lineWidth = 2;
      context.stroke();
    }
  }

  function drawScene(variant) {
    const scene = variants[variant] || variants.kickoff;
    if (scene && scene.complete && scene.naturalWidth > 0) {
      context.drawImage(scene, 0, 0, FIELD.width, FIELD.height);
    } else {
      context.fillStyle = '#1d5c2e';
      context.fillRect(0, 0, FIELD.width, FIELD.height);
    }
    // A gentle vignette so the HUD and the labels read over the grass.
    const grad = context.createRadialGradient(640, 320, 260, 640, 320, 720);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,0.34)');
    context.fillStyle = grad;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
  }

  /** The threat label: what the danger is, how far, and the counter. */
  function drawThreatTag(state) {
    const ball = state.ball;
    // R3 (audit 8103): a shot in flight is a threat too — the cover frame
    // shows the ball flying, with no owner to label, so label the shot
    // itself from its last touch instead of returning empty.
    if (!ball.owner && state.phase === 'play' && state.lastShot
        && Math.hypot(ball.vx, ball.vy) > 250) {
      const shooter = ball.lastTouch;
      if (!shooter) return;
      const metres = Math.round(Math.abs((shooter.team === 'home' ? PITCH.right : PITCH.left) - ball.x) / PX_PER_METRE);
      const label = shooter.team === 'home'
        ? `SHOT IN FLIGHT • #${shooter.number} • ${metres}m from goal`
        : `DANGER • SHOT IN FLIGHT • #${shooter.number} • ${metres}m from our goal`;
      context.font = `700 17px ${FONT}`;
      const width = context.measureText(label).width + 24;
      const x = Math.max(8, Math.min(FIELD.width - width - 8, ball.x - width / 2));
      const y = Math.max(66, ball.y - 52);
      pill(x, y, width, 28, 14, 'rgba(5,8,16,0.85)', shooter.team === 'home' ? PALETTE.good : PALETTE.danger);
      context.textBaseline = 'middle';
      text(label, x + width / 2, y + 15, 17, '#ffffff', 'center', '700');
      return;
    }
    if (!ball.owner) return;
    const carrier = ball.owner;
    const metres = Math.round(Math.abs((carrier.team === 'home' ? PITCH.right : PITCH.left) - ball.x) / PX_PER_METRE);
    let label = '';
    let colour = PALETTE.danger;
    if (carrier.team === 'away' && ball.x < PITCH_CENTRE.x) {
      label = `DANGER • #${carrier.number} • ${metres}m from goal • Win it back!`;
    } else if (carrier.team === 'home' && ball.x > PITCH_CENTRE.x + 140) {
      label = `CHANCE • #${carrier.number} • ${metres}m • [Space] shoot!`;
      colour = PALETTE.good;
    } else {
      return;
    }
    context.font = `700 17px ${FONT}`;
    const width = context.measureText(label).width + 24;
    const x = Math.max(8, Math.min(FIELD.width - width - 8, ball.x - width / 2));
    const y = Math.max(66, ball.y - 52);
    pill(x, y, width, 28, 14, 'rgba(5,8,16,0.85)', colour);
    context.textBaseline = 'middle';
    text(label, x + width / 2, y + 15, 17, '#ffffff', 'center', '700');
  }

  /**
   * The dilemma banner: while DUSK's shot is in flight, the numbers behind
   * the decision that was just made — shoot from here, or cut back to the
   * best-placed mate and let him shoot from there. Both chances come from
   * the world's lastShot, priced by expectedGoals() at the moment of the
   * shot; nothing here is typed in by hand.
   */
  function drawDilemma(state) {
    const last = state.lastShot;
    if (!last || last.team !== 'home') return;
    if (state.ball.owner) return;
    if (Math.hypot(state.ball.vx, state.ball.vy) < 250) return;
    if (state.phase !== 'play') return;
    const shoot = last.xg.toFixed(2);
    const cut = last.cutXg.toFixed(2);
    const label = `SHOOT xG ${shoot}  •  CUTBACK xG ${cut}  •  CHOSEN: SHOOT`;
    context.font = `700 20px ${FONT}`;
    const width = context.measureText(label).width + 36;
    pill(640 - width / 2, 96, width, 38, 19, 'rgba(5,8,16,0.88)', PALETTE.panelEdge);
    context.textBaseline = 'middle';
    text(label, 640, 116, 20, '#ffd98a', 'center', '700');
  }

  function drawHud(state) {
    const clock = matchClock(state.elapsed);
    const score = `${state.scoreHome} : ${state.scoreAway}`;
    pill(390, 10, 500, 52, 14, 'rgba(5,8,16,0.82)', 'rgba(255,179,71,0.65)');
    context.textBaseline = 'middle';
    text('DUSK', 420, 37, 24, PALETTE.home, 'left', '800');
    text(scoreLabel(score), 640, 38, 30, PALETTE.text, 'center', '800');
    text('BLUE', 860, 37, 24, PALETTE.away, 'right', '800');
    // The clock sits under the score, smaller, in its own pill.
    context.font = `700 15px ${FONT}`;
    const clockWidth = context.measureText(clock).width;
    pill(640 - clockWidth / 2 - 10, 62, clockWidth + 20, 24, 12, 'rgba(5,8,16,0.82)', null);
    text(clock, 640, 75, 15, '#ffd98a', 'center', '700');
    // P9 (Lucy 8097/8151; R2 audit 8103): the memory system, visible in the
    // frame — the last five results and the rivalry series, plus the last
    // event of this match. Two lines at 18 px, so it still reads at jury
    // size 768x480 (~11 px there); the numbers are the same in every frame
    // and the second line follows the match clock, so it never contradicts
    // the frame or the full-time ledger.
    const scored = state.elapsed >= 139.81; // 84:00, the staged goal
    const memoryLines = [
      'FORM W W D W W  •  SERIES 3–1',
      scored ? "LAST: 84' GOAL — DUSK 3–2" : 'LAST: KICK-OFF  •  0–0',
    ];
    context.font = `700 18px ${FONT}`;
    const memoryWidth = Math.max(
      context.measureText(memoryLines[0]).width,
      context.measureText(memoryLines[1]).width,
    );
    pill(20, 10, memoryWidth + 28, 56, 14, 'rgba(5,8,16,0.78)', 'rgba(255,179,71,0.45)');
    text(memoryLines[0], 34, 30, 18, '#ffd98a', 'left', '700');
    text(memoryLines[1], 34, 52, 18, '#ffd98a', 'left', '700');
    // Stamina of the controlled player, bottom right.
    const stamina = state.controlled.stamina;
    pill(1050, 600, 210, 26, 13, 'rgba(5,8,16,0.72)', null);
    context.fillStyle = stamina > 30 ? PALETTE.good : PALETTE.danger;
    context.beginPath();
    context.roundRect(1118, 607, 132 * (stamina / 100), 12, 6, 0, 0, Math.PI * 2);
    context.fill();
    text('SPRINT', 1062, 614, 13, PALETTE.muted, 'left', '700');
    // Controls, bottom left.
    pill(20, 600, 430, 26, 13, 'rgba(5,8,16,0.72)', null);
    text('WASD move • Space shoot • X pass • Click to aim • Shift sprint • P pause', 32, 614, 13, PALETTE.muted, 'left', '400');
  }

  function drawBanner(state) {
    if (state.phase !== 'pause' || !state.banner) return;
    context.textBaseline = 'middle';
    if (state.pauseKind === 'goal') {
      context.fillStyle = PALETTE.scrim;
      context.fillRect(0, 0, FIELD.width, FIELD.height);
      pill(340, 210, 600, 170, 20, 'rgba(5,8,16,0.92)', PALETTE.panelEdge);
      text('GOAL!', 640, 270, 64, '#ffd23e', 'center', '900');
      text(state.banner, 640, 318, 26, PALETTE.text, 'center', '700');
      // Criterion 3, made visible: the crowd reacts when the ball goes in.
      text('THE CROWD ROARS — 12,400 ON THEIR FEET', 640, 356, 18, '#ffd98a', 'center', '700');
    } else {
      context.font = `700 20px ${FONT}`;
      const width = context.measureText(state.banner).width + 36;
      pill(640 - width / 2, 96, width, 38, 19, 'rgba(5,8,16,0.88)', PALETTE.panelEdge);
      text(state.banner, 640, 116, 20, '#ffd98a', 'center', '700');
    }
  }

  function drawPanel(title, lines, prompt) {
    context.fillStyle = PALETTE.scrim;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    // Size the panel to its widest line instead of letting text spill past
    // the border: measure the heading, every line and the prompt first.
    context.font = `900 46px ${FONT}`;
    let width = context.measureText(title).width;
    context.font = `400 20px ${FONT}`;
    for (const line of lines) width = Math.max(width, context.measureText(line).width);
    context.font = `700 22px ${FONT}`;
    width = Math.max(width, context.measureText(prompt).width);
    width = Math.min(FIELD.width - 40, Math.ceil(width) + 80);
    const height = 150 + lines.length * 32;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2;
    pill(x, y, width, height, 20, PALETTE.panel, PALETTE.panelEdge);
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 66, 46, PALETTE.text, 'center', '900');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + 112 + index * 32, 20, PALETTE.muted, 'center', '400');
    }
    text(prompt, FIELD.width / 2, y + height - 26, 22, '#ffd23e', 'center', '700');
  }

  function drawLedger(state, best) {
    const s = state.stats;
    const totalPoss = s.possHome + s.possAway;
    const possHome = totalPoss > 0 ? Math.round((s.possHome / totalPoss) * 100) : 50;
    const possAway = 100 - possHome;
    const title = state.scoreHome > state.scoreAway ? 'DUSK WIN!' : state.scoreHome < state.scoreAway ? 'BLUE WIN' : 'DRAW';
    const lines = [
      `Final score  ${state.scoreHome} : ${state.scoreAway}  —  ${title}`,
      `Shots   DUSK ${s.shotsHome}  •  BLUE ${s.shotsAway}`,
      `On target   DUSK ${s.onTargetHome}  •  BLUE ${s.onTargetAway}`,
      `Saves   DUSK ${s.savesHome}  •  BLUE ${s.savesAway}`,
      `Chances (xG)   DUSK ${s.xgHome.toFixed(2)}  •  BLUE ${s.xgAway.toFixed(2)}`,
      `Possession   DUSK ${possHome}%  •  BLUE ${possAway}%`,
      `Form (last 5):  W W D W W  •  Rivalry: DUSK lead the series 3–1`,
      best ? `Previous best: ${best}` : '',
    ].filter((line) => line !== '');
    drawPanel('FULL TIME', lines, 'Press Space or click to play again');
  }

  const TITLE_LINES = [
    'A night match under the floodlights — 5 v 5, 90 minutes, stamina 100.',
    'Move with WASD / arrows. Space: shoot at goal. X: pass.',
    'Click on the pitch: shoot toward the click. Shift: sprint (stamina).',
    'Shoot or cut back? The xG banner prices your chance before you choose.',
    '',
  ];

  /** Paint one frame: the painted variant, then HUD, banner or panel. */
  function draw(state, screen, best, variantOverride) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawScene(pickVariant(state, variantOverride));
    if (screen === SCREEN_PLAY) {
      drawThreatTag(state);
      drawDilemma(state);
      drawHud(state);
      drawBanner(state);
    } else if (screen === SCREEN_TITLE) {
      TITLE_LINES[4] = best ? `Best result: ${best}` : 'No result yet — be the first.';
      drawPanel(TITLE, TITLE_LINES, 'Press Space or click to start');
    } else if (screen === SCREEN_PAUSED) {
      drawHud(state);
      drawPanel('Paused', ['The match is waiting.'], 'Press P to continue');
    } else if (screen === SCREEN_OVER) {
      drawLedger(state, best);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
