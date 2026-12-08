// Boot and the one loop: input is read every frame, the world advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between four screens: title,
// play, paused and full time.
//
// The scene is one of four painted illustrations (game/assets/state-*.jpg)
// of the same night match, chosen by the state; the code draws only the
// interface over them. ?seed=N fixes the random pattern. ?shot=start|action|goal|end (with
// &seed=N) stages that scene instead of running the loop, paints it twice and
// sets window.__shotReady for a screenshot.
import { BEST_KEY, STEP, TEAM, VARIANT_FILES, VARIANTS } from './config.js';
import { createRandom } from './random.js';
import { EVENT_GOAL, EVENT_OVER, EVENT_SAVE, EVENT_SHOT, createWorld } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PASS, ACTION_PAUSE, ACTION_SHOOT, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const variants = {};
for (const name of VARIANTS) {
  const image = new Image();
  image.src = VARIANT_FILES[name];
  variants[name] = image;
}
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas, variants);
const audio = createAudio();

function readBest() {
  try {
    return JSON.parse(window.localStorage.getItem(BEST_KEY) ?? 'null') || { score: '', margin: -99 };
  } catch {
    return { score: '', margin: -99 };
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, JSON.stringify(value));
  } catch {
    // Storage can be off (private windows): the best result then lasts this visit only.
  }
}

async function loadVariants() {
  await Promise.all(VARIANTS.map(async (name) => {
    try {
      await variants[name].decode();
    } catch {
      // The renderer paints a green fallback if a photo is missing.
    }
  }));
}

async function runShot(name) {
  await loadVariants();
  const scene = stageShot(name, world, createRandom(seed));
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, scene.variant);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let shootBuffer = 0; // seconds left on a buffered shot press

  // Screen readers (and anyone watching the page's text) hear the screen changes and each goal.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    audio.unlock();
    audio.click();
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Playing. DUSK attack to the right.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    audio.whistle(true);
    const margin = world.state.scoreHome - world.state.scoreAway;
    if (margin > best.margin) {
      best = { score: `DUSK ${world.state.scoreHome}–${world.state.scoreAway} ${TEAM.away.short}`, margin };
      saveBest(best);
    }
    announce(`Full time. Score ${world.state.scoreHome} against ${world.state.scoreAway}.`);
  }

  function handleActions(actions) {
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function step(actions) {
    const move = input.move();
    const aim = input.aim();
    if (actions & ACTION_SHOOT) shootBuffer = 0.25;
    shootBuffer = Math.max(0, shootBuffer - STEP);
    const gameInput = {
      mx: move.mx, my: move.my,
      sprint: input.sprint(),
      shoot: shootBuffer > 0,
      shootX: aim ? aim.x : undefined,
      shootY: aim ? aim.y : undefined,
      pass: Boolean(actions & ACTION_PASS),
    };
    const events = world.step(STEP, gameInput);
    if (events & EVENT_SHOT) {
      audio.kick();
      shootBuffer = 0;
      input.clearAim();
    }
    if (events & EVENT_SAVE) audio.click();
    if (events & EVENT_GOAL) {
      audio.goal();
      audio.whistle(false);
      announce(`${world.state.banner}`);
    }
    if (events & EVENT_OVER) endGame();
    if (screen === SCREEN_TITLE) return;
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    const actions = input.takeActions();
    handleActions(actions);
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        if (screen === SCREEN_TITLE) world.step(STEP, null);
        else step(actions);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best.score, null);
  }

  // Leaving the tab pauses a running game rather than letting play run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Dusk Strikers. Press Space or click to start.');
  loadVariants().then(() => requestAnimationFrame(frame));
}

if (shot) runShot(shot);
else runGame();
