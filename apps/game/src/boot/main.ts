import { EventBus } from '../core/events';
import type { GameEvents } from '../core/game-events';
import { boundKeys, DEFAULT_BINDINGS, Input } from '../core/input';
import { parseLaunch } from '../core/launch';
import { FixedStepLoop } from '../core/loop';
import { RouteLog } from '../core/route';
import { type SectionData, SectionRegistry } from '../core/sections';
import { DEFAULT_SETTINGS, EMPTY_SAVE } from '../core/settings';
import { JsonSlot } from '../core/storage';
import { loadIronwork } from '../features/city/ironwork';
import { instruments } from '../features/hud/instruments';
import { Director } from '../features/sections/director';
import { buildScene } from '../features/sections/scenes';
import sectionData from '../features/sections/sections.json';
import { AudioService } from '../platform/audio';
import { BrowserDevices } from '../platform/browser-devices';
import { browserStore } from '../platform/browser-store';
import { byId, controls } from '../platform/controls';
import { displayProfile, fallbackUrl } from '../platform/display-profile';
import { runRealtime } from '../platform/frame-driver';
import { loading, prepareTextures } from '../platform/loading';
import { cloudCover } from '../render/atmosphere';
import { createGfx, initRenderer } from '../render/renderer';
import type { GameHook } from './game-hook';

let retryGraphics = false;
function retryWebGL() {
  if (!retryGraphics) return false;
  retryGraphics = false;
  const url = fallbackUrl(location.href);
  if (!url) return false;
  location.replace(url);
  return true;
}

async function boot() {
  const launch = parseLaunch(location.search);
  const profile = displayProfile(
    navigator.userAgent,
    navigator.platform,
    navigator.maxTouchPoints,
    matchMedia('(pointer: coarse)').matches,
  );
  const { touch } = profile;
  document.body.classList.toggle('touch', touch);
  const webgl = launch.webgl || profile.preferWebGL;
  if (!import.meta.env.DEV) {
    launch.capture = false;
    launch.warp = null;
    launch.quitAfter = null;
    launch.fixedFps = null;
  }
  const registry = new SectionRegistry(sectionData as SectionData);
  const section = launch.warp ? registry.require(launch.warp) : registry.first();
  const store = browserStore('somewhere-in-the-clouds:');
  const preferences = new JsonSlot(store, 'settings', DEFAULT_SETTINGS);
  const settings = launch.capture ? { ...DEFAULT_SETTINGS } : preferences.load();
  if (!launch.capture && matchMedia('(prefers-reduced-motion: reduce)').matches)
    settings.reduced = true;
  const save = new JsonSlot(store, 'save', EMPTY_SAVE);
  const events = new EventBus<GameEvents>();
  const route = new RouteLog(launch.route);
  const canvas = document.querySelector<HTMLCanvasElement>('#game');
  if (!canvas) throw new Error('Missing canvas');
  const portrait = new Image();
  portrait.src = 'instruments/aviator.png';
  const flinch = new Image();
  flinch.src = 'assets/dispatch/hurt.webp';
  document.body.classList.toggle('reduced', settings.reduced);
  const stage = loading();
  const textures = prepareTextures();
  // Keep the hidden illustration off the entry module's download path.
  // Start it now so even an immediate crash has fully decoded artwork.
  const lossArt = document.querySelector<HTMLImageElement>('#loss img');
  if (lossArt) lossArt.loading = 'eager';
  // Paint complete title art before the long synchronous city build. The HUD
  // and loss artwork can finish decoding while the models are assembled.
  const basin = async () => {
    const [castings] = await Promise.all([
      loadIronwork(),
      stage(6, '비행 장비를 준비하는 중…'),
      ...Array.from(document.querySelectorAll<HTMLImageElement>('#loading img'), (img) =>
        img.decode(),
      ),
      document.fonts.load('650 20px Fraunces'),
      document.fonts.load('680 22px Clouds Korean', '구름 어딘가').catch(() => []),
    ]);
    await stage(32, '브래스윅을 만드는 중…');
    return buildScene(
      settings,
      castings,
      textures.then((pixels) => pixels.linen),
      touch,
    );
  };
  const [device, world, pixels] = await Promise.all([
    initRenderer(canvas, webgl, touch).catch((err: unknown) => {
      retryGraphics = !webgl;
      throw err;
    }),
    basin(),
    textures,
    lossArt?.decode(),
    portrait.decode(),
    flinch.decode(),
  ]);
  const { scene, camera, player, traffic } = world;
  await stage(56, '항구에 불을 켜는 중…');
  retryGraphics = device.backend === 'webgpu';
  const gfx = createGfx(
    device,
    pixels.clouds,
    launch.capture,
    settings,
    scene,
    camera,
    world.particles,
    world.plume.material,
    world.waterfall.drift.material,
    world.burst.haze.material,
  );
  retryGraphics = false;
  const audio = new AudioService();
  audio.liner = traffic.liner.position;
  audio.traffic = traffic.root.children;
  const hud = instruments(
    byId('hud') as HTMLCanvasElement,
    player,
    settings,
    portrait,
    flinch,
    traffic.root.children,
    touch,
  );
  window.addEventListener('resize', hud.resize);
  const director = new Director(section, player, route, events);
  const devices = new BrowserDevices(window, boundKeys(DEFAULT_BINDINGS));
  const input = new Input(devices);
  const game: GameHook = {
    ready: false,
    done: false,
    section: section.id,
    beat: '',
    time: 0,
    x: 0,
    backend: gfx.backend,
    route: route.lines,
  };
  window.__game = game;
  const stepHooks: ((t: number) => void)[] = [];
  let stop = () => {};
  let flightClock = 0;
  const quit = () => {
    stop();
    game.done = true;
  };
  let inspect: Parameters<typeof world.frame>[2];
  const loop = new FixedStepLoop(
    (dt, t) => {
      for (const h of stepHooks) h(t);
      input.update();
      if (!player.dead && input.justPressed('camera')) {
        hud.press(2);
        audio.chime('camera');
        hud.notify(world.cycle());
      }
      if (!player.dead && input.justPressed('repair')) hud.press(0);
      if (!player.dead && input.justPressed('interact')) hud.press(1);
      if (!player.dead && input.justPressed('repair') && (player.repair || player.health === 1)) {
        audio.chime('denied');
        hud.notify(player.repair ? '수리 도구 재사용 대기 중' : '기체에 이상이 없습니다');
      }
      if (!player.dead && input.justPressed('interact') && player.cleared) {
        audio.chime('denied');
        hud.notify('자유 비행 중에는 자동 조종을 사용할 수 없습니다');
      }
      if (player.active || player.elapsed > 0) flightClock += dt;
      traffic.update(flightClock, t);
      player.cloud = cloudCover(player.pos);
      player.step(dt, input, flightClock, settings.sensitivity);
      world.step(dt);
      hud.step(dt);
      if (!player.dead) director.step(t);
      game.time = t;
      game.x = player.x;
      game.beat = player.dead ? 'CRASHED' : director.beat;
      if (launch.quitAfter !== null && t >= launch.quitAfter) quit();
    },
    (alpha) => {
      const render = !game.ready || !loop.paused || (!ui.title && (gfx.dirty || ui.photoRequested));
      if (render) {
        const viewTime = world.frame(game.time, alpha, inspect);
        gfx.render(viewTime);
      }
      audio.update(player, game.time, loop.paused, settings, ui.title);
      ui.overlay(camera);
      game.z = player.pos.z;
      game.y = player.pos.y;
      game.speed = player.speed;
      game.heading = player.heading;
      game.health = player.health;
      game.cloud = player.cloud;
      game.draws = render ? gfx.renderer.info.render.drawCalls : 0;
      game.triangles = render ? gfx.renderer.info.render.triangles : 0;
    },
  );
  events.on('section.beat', ({ id, beat }) => {
    if (beat === 'DOCKED' && !launch.capture) save.save({ completed: [id], section: id });
  });
  director.start(registry.startRequest(section.id));
  world.reset();
  game.beat = director.beat;
  game.x = player.x;
  if (import.meta.env.DEV) {
    const { installDev } = await import('../dev/index');
    inspect = (await import('../dev/views')).inspector();
    installDev({
      launch,
      registry,
      section,
      loop,
      input,
      route,
      game,
      onStep: (h) => stepHooks.push(h),
      quit,
    });
  }
  const ui = controls(
    loop,
    player,
    audio,
    settings,
    hud,
    (key) => {
      preferences.save(settings);
      if (key === 'quality') gfx.qualityChanged();
      if (key === 'hudScale') hud.resize();
    },
    gfx.backend,
    {
      launch(action) {
        input.tap(action);
      },
      tap(action) {
        input.tap(action);
      },
      hold(action, down) {
        if (down) input.tap(action);
        input.hold(action, down);
      },
      reset(home) {
        input.clearVirtual();
        if (home) {
          flightClock = 0;
          traffic.update(0);
          director.start(registry.startRequest(section.id));
        } else player.retry();
        world.reset();
        hud.reset();
      },
    },
  );
  gfx.renderer.onDeviceLost = () => {
    loop.paused = true;
    if (!game.ready && retryWebGL()) return;
    byId('fatal').textContent = '그래픽 장치 연결이 끊겼습니다. 새로고침하여 다시 시작하세요.';
  };
  window.addEventListener('pagehide', (event) => {
    if (event.persisted) return;
    stop();
    devices.dispose();
    audio.dispose();
    world.disposeCity();
    world.burst.dispose();
    world.plume.atlas.dispose();
    world.waterfall.dispose();
    gfx.dispose();
  });
  const skip =
    import.meta.env.DEV &&
    (launch.capture || launch.warp || launch.autopilot || launch.fixedFps || launch.quitAfter);
  if (!skip) {
    ui.prepare();
    audio.prepare();
  }
  // Warm the close LOD and shadow pipelines on desktop. Touch devices
  // defer that geometry until arrival to lower peak startup memory.
  retryGraphics = gfx.backend === 'webgpu';
  if (!touch) {
    await stage(70, '보일러를 데우는 중…');
    world.frame(0, 1, inspect);
    world.renderArrival(() => gfx.render(0));
    await gfx.presentLoadingFrame();
  }
  await stage(91, '이륙로를 정리하는 중…');
  loop.advanceTo(0);
  // Populate the instrument caches while the title still covers the scene,
  // including when a development flight skips the menu.
  ui.prepareInstruments(camera);
  await gfx.presentLoadingFrame();
  retryGraphics = false;
  await stage(100, '이륙 준비 완료');
  ui.ready(!!skip, camera);
  if (!launch.capture) stop = runRealtime(loop, launch.fixedFps, gfx.sample);
  game.ready = true;
}

boot().catch((err: unknown) => {
  console.error(err);
  if (retryWebGL()) return;
  const el = document.querySelector('#fatal');
  if (!el) return;
  const reason = err instanceof Error ? err.message : String(err);
  el.textContent = document.body.classList.contains('touch')
    ? `비행을 시작할 수 없습니다. Safari나 Chrome에서 링크를 직접 열어 보세요. ${reason}`
    : `게임을 시작할 수 없습니다. 브라우저의 하드웨어 가속을 확인한 뒤 새로고침하세요. ${reason}`;
});
