import type { FixedStepLoop } from '../core/loop';
import type { Settings } from '../core/settings';
import type { instruments } from '../features/hud/instruments';
import type { Player } from '../features/player/player';
import type { AudioService } from './audio';
import { menuMotion } from './menu-motion';

export const byId = (id: string) => document.getElementById(id) as HTMLElement;
export function controls(
  loop: FixedStepLoop,
  p: Player,
  audio: AudioService,
  settings: Settings,
  hud: ReturnType<typeof instruments>,
  changed: (key: keyof Settings) => void,
  backend: string,
  flight: {
    launch(action: 'accelerate' | 'interact' | 'tour'): void;
    reset(home: boolean): void;
    hold(action: 'accelerate' | 'slow' | 'boost', down: boolean): void;
    tap(action: 'repair' | 'interact' | 'camera'): void;
  },
) {
  menuMotion(settings);
  let hide = new URLSearchParams(location.search).has('clean'),
    photo = false,
    drag: number | null = null;
  // Keep clean captures free of overlays. Photo exports already use only the 3D canvas.
  byId('creator').hidden = hide;
  let startX = 0,
    startY = 0;
  const pause = byId('pause'),
    cover = byId('loading'),
    loss = byId('loss');
  const game = byId('game'),
    instruments = byId('hud');
  const touch = document.body.classList.contains('touch');
  const deck = byId('touch-flight'),
    stick = byId('stick'),
    auto = byId('touch-auto'),
    photoTools = byId('touch-photo');
  let title = true,
    loaded = false,
    menu = false,
    lost = false;
  const reveal = (el: HTMLElement, show: boolean) => {
    if (show) el.hidden = false;
    el.inert = !show;
  };
  for (const screen of [cover, loss, pause]) {
    screen.ontransitionend = (event) => {
      if (event.target === screen && screen.inert) screen.hidden = true;
    };
  }
  function notice(message: string) {
    const el = byId('notice');
    el.textContent = message;
    for (const animation of el.getAnimations()) animation.cancel();
    el.animate(
      [{ opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 1, offset: 0.78 }, { opacity: 0 }],
      1600,
    );
  }
  const speaker = byId('sound');
  let remembered = settings.masterVolume || 0.72;
  let audible = false;
  function soundIcon() {
    const mute = !audible || !settings.masterVolume;
    speaker.classList.toggle('muted', mute);
    speaker.title = mute ? '소리 켜기' : '음소거';
    speaker.setAttribute('aria-label', speaker.title);
  }
  function unlock(volumeChanged = false) {
    audio.unlock();
    if (audible && !volumeChanged) return;
    audible = true;
    soundIcon();
  }
  speaker.onclick = () => {
    const mute = audible && settings.masterVolume > 0;
    if (mute) remembered = settings.masterVolume;
    settings.masterVolume = mute ? 0 : remembered;
    unlock(true);
    const volume = byId('volume').querySelector('input');
    if (volume) {
      volume.value = String(settings.masterVolume);
      volume.style.setProperty('--level', `${settings.masterVolume * 100}%`);
    }
    changed('masterVolume');
    if (!mute) audio.chime();
  };
  function fullscreen() {
    if (!document.fullscreenEnabled) return notice('전체 화면을 사용할 수 없습니다');
    if (document.fullscreenElement) void document.exitFullscreen();
    else
      void document.documentElement
        .requestFullscreen()
        .catch(() => notice('전체 화면을 사용할 수 없습니다'));
  }
  byId('full').hidden = !document.fullscreenEnabled;
  byId('full').onclick = () => {
    unlock();
    audio.chime();
    fullscreen();
  };
  function launch(action: 'accelerate' | 'tour' | 'interact') {
    if (!loaded || !title || menu) return;
    unlock();
    title = loop.paused = false;
    reveal(cover, false);
    hud.enter();
    flight.launch(action);
    audio.chime('launch');
    game.focus();
  }
  byId('start').onclick = () => launch('accelerate');
  byId('scenic').onclick = () => launch('tour');
  function reset(home: boolean) {
    lost = menu = photo = false;
    releaseControls();
    byId('menu').inert = byId('tools').inert = false;
    cover.style.pointerEvents = '';
    reveal(pause, false);
    reveal(loss, false);
    title = loop.paused = home;
    flight.reset(home);
    reveal(cover, home);
    byId(home ? 'start' : 'game').focus();
    audio.chime(home ? 'select' : 'restart');
  }
  byId('home').onclick = byId('restart').onclick = () => reset(true);
  byId('retry').onclick = () => reset(false);
  const panel = (show: boolean) => {
    menu = show;
    if (show && !title) hud.press(3);
    releaseControls();
    byId('paused').textContent = title ? '설정' : '비행 일시 정지';
    byId('resume').textContent = title ? '돌아가기' : '계속 비행';
    byId('restart').hidden = byId('photo').hidden = title;
    byId('loading').style.pointerEvents = show ? 'none' : '';
    byId('menu').inert = byId('tools').inert = show;
    reveal(pause, show);
    loop.paused = title || show;
    audio.chime(show ? 'pause' : 'resume');
    if (show) {
      byId('resume').focus({ preventScroll: true });
      pause.querySelector('article')?.scrollTo(0, 0);
    } else byId(title ? 'settings' : 'game').focus();
  };
  byId('settings').onclick = () => {
    unlock();
    panel(true);
  };
  for (const button of document.querySelectorAll('button')) {
    button.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse') audio.chime('hover');
    });
  }
  pause.addEventListener('change', () => audio.chime());
  pause.querySelector('summary')?.addEventListener('click', () => audio.chime());
  function togglePhoto() {
    if (photo) {
      photo = false;
      hud.enter();
      loop.paused = false;
      audio.chime('resume');
      return;
    }
    if (menu) panel(false);
    releaseControls();
    audio.chime('camera');
    if (!touch) notice('Enter 저장  ·  P 돌아가기');
    photo = true;
    loop.paused = true;
  }
  function snap() {
    const canvas = document.querySelector<HTMLCanvasElement>('#game');
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = 'somewhere-in-the-clouds.png';
    link.href = canvas.toDataURL('image/png');
    link.click();
    audio.chime('photo');
    notice('사진을 저장했습니다');
  }
  let requested = false;
  function key(e: KeyboardEvent) {
    if (e.target instanceof HTMLAnchorElement && e.code === 'Enter') {
      e.stopImmediatePropagation();
      return;
    }
    if (title || menu || p.dead || photo || !loaded) e.stopImmediatePropagation();
    if (!loaded) return;
    if (e.repeat) return;
    if (e.target !== speaker) unlock();
    if (p.dead) return;
    if (menu) {
      if (e.code === 'Escape') panel(false);
      return;
    }
    if (title) {
      if (e.code === 'KeyW') launch('accelerate');
      if (e.code === 'KeyT' && p.canTour) launch('tour');
      if (e.code === 'KeyE') launch('interact');
      if (e.code === 'KeyF') fullscreen();
      if (e.code === 'Escape') panel(true);
      if (e.code === 'ArrowDown' || e.code === 'ArrowUp') {
        e.preventDefault();
        const choices = [...cover.querySelectorAll<HTMLButtonElement>('nav button:not([hidden])')];
        const i =
          document.activeElement instanceof HTMLButtonElement
            ? choices.indexOf(document.activeElement)
            : -1;
        choices[
          (i + (e.code === 'ArrowDown' ? 1 : i < 0 ? 0 : -1) + choices.length) % choices.length
        ]?.focus();
        audio.chime('hover');
      }
      if ((e.code === 'Enter' || e.code === 'Space') && !(e.target instanceof HTMLButtonElement))
        launch('accelerate');
      return;
    }
    if (photo) {
      if (e.code === 'KeyP' || e.code === 'Escape') togglePhoto();
      if (e.code === 'Enter') requested = true;
      return;
    }
    if (e.code === 'Escape') {
      panel(true);
      return;
    }
    if (loop.paused) return;
    if (e.code === 'KeyP') togglePhoto();
    if (e.code === 'KeyH') {
      hide = !hide;
      if (!hide) hud.enter();
      audio.chime();
    }
    if (e.code === 'KeyF') fullscreen();
  }
  window.addEventListener('keydown', key, true);
  function centerStick() {
    drag = null;
    p.steerX = p.steerY = 0;
    if (touch) stick.style.transform = '';
  }
  const releases: (() => void)[] = [];
  function releaseControls() {
    centerStick();
    for (const release of releases) release();
  }
  function steer(e: PointerEvent) {
    if (title || menu || p.dead || drag !== null) return;
    audio.unlock();
    if (photo) {
      requested = true;
      return;
    }
    const idx = hide || touch ? -1 : hud.action(e.clientX, e.clientY);
    if (idx !== -1) {
      if (idx === 3) panel(true);
      else {
        const code = `Digit${idx + 1}`;
        window.dispatchEvent(new KeyboardEvent('keydown', { code }));
        window.dispatchEvent(new KeyboardEvent('keyup', { code }));
      }
      return;
    }
    startX = e.clientX;
    startY = e.clientY;
    game.setPointerCapture(e.pointerId);
    drag = e.pointerId;
  }
  game.addEventListener('pointerdown', steer);
  game.addEventListener('pointermove', (e) => {
    if (touch) {
      if (e.pointerId !== drag) return;
      // Start at the thumb's actual landing point. A small dead zone keeps
      // a resting thumb from taking the aircraft out of assisted flight.
      const x = e.clientX - startX;
      const y = startY - e.clientY;
      const d = Math.hypot(x, y);
      const strength = Math.min(1, Math.max(0, (d - 4) / 42)) / Math.max(1, d);
      p.steerX = x * strength;
      p.steerY = y * strength;
      stick.style.transform = `translate(${p.steerX * 78}%, ${-p.steerY * 78}%)`;
      return;
    }
    const idx = hide || photo || drag !== null ? -1 : hud.action(e.clientX, e.clientY);
    if (hud.hover(idx) && idx >= 0) audio.chime('hover');
    game.style.cursor = idx >= 0 ? 'pointer' : drag !== null ? 'grabbing' : '';
    if (e.pointerId !== drag) return;
    p.steerX = (e.clientX - startX) / 120;
    p.steerY = (startY - e.clientY) / 100;
  });
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    game.addEventListener(event, (e) => {
      if (drag === e.pointerId) centerStick();
    });
  }
  if (touch) {
    game.setAttribute('aria-label', '구름 어딘가. 드래그하여 선회하거나 고도를 조절하세요.');
    byId('steer').onpointerdown = steer;
    byId('touch-pause').onclick = () => panel(true);
    byId('touch-repair').onclick = () => flight.tap('repair');
    byId('touch-camera').onclick = () => flight.tap('camera');
    auto.onclick = () => flight.tap('interact');
    byId('exit-photo').onclick = togglePhoto;
    byId('save-photo').onclick = () => {
      requested = true;
    };
    // Each button owns a separate pointer, so lifting the throttle thumb
    // never interrupts a bank held with the other hand.
    for (const action of ['accelerate', 'slow', 'boost'] as const) {
      const button = byId(action);
      let owner: number | null = null;
      button.onpointerdown = (e) => {
        if (owner !== null || loop.paused || p.dead) return;
        button.setPointerCapture(e.pointerId);
        owner = e.pointerId;
        button.classList.add('held');
        flight.hold(action, true);
      };
      const release = () => {
        if (owner === null) return;
        owner = null;
        button.classList.remove('held');
        flight.hold(action, false);
      };
      releases.push(release);
      button.onpointerup =
        button.onpointercancel =
        button.onlostpointercapture =
          (e) => {
            if (owner === e.pointerId) release();
          };
    }
    window.addEventListener('resize', releaseControls);
    window.addEventListener('blur', releaseControls);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) releaseControls();
    if (document.hidden && !loop.paused && p.active) panel(true);
  });
  byId('resume').onclick = () => panel(false);
  byId('photo').onclick = togglePhoto;
  function slider(
    section: string,
    name: Exclude<keyof Settings, 'reduced'>,
    title: string,
    lo = 0,
    hi = 1,
    step = 0.01,
  ) {
    const label = document.createElement('label');
    label.textContent = title;
    const input = document.createElement('input');
    Object.assign(input, {
      type: 'range',
      min: String(lo),
      max: String(hi),
      step: String(step),
      value: String(settings[name]),
    });
    function tick() {
      const percent = ((input.valueAsNumber - lo) / (hi - lo)) * 100;
      input.style.setProperty('--level', `${percent}%`);
      input.title = hi === 1 ? `${Math.round(percent)}%` : input.value;
    }
    tick();
    input.oninput = () => {
      tick();
      settings[name] = input.valueAsNumber;
      if (name === 'masterVolume') {
        remembered = settings.masterVolume || remembered;
        soundIcon();
      }
      changed(name);
    };
    label.append(input);
    byId(section).append(label);
  }
  slider('tuning', 'fov', '시야각', 40, 78, 1);
  slider('tuning', 'sensitivity', '조종 감도', 0.45, 1.5);
  slider('tuning', 'hudScale', '계기판 크기', 0.75, 1.3);
  slider('volume', 'masterVolume', '전체 음량');
  slider('volume', 'engines', '엔진음');
  slider('volume', 'effects', '효과음');
  slider('volume', 'ambience', '환경음');
  slider('volume', 'music', '배경 음악');
  const reduced = byId('reduced') as HTMLInputElement;
  reduced.checked = settings.reduced;
  reduced.onchange = () => {
    settings.reduced = reduced.checked;
    document.body.classList.toggle('reduced', settings.reduced);
    changed('reduced');
  };
  const quality = byId('quality') as HTMLSelectElement;
  quality.value = String(settings.quality);
  quality.onchange = () => {
    settings.quality = Number(quality.value);
    changed('quality');
  };
  byId('fallback').hidden = backend === 'webgpu';
  byId('credits').textContent = `구름 어딘가 · 원작 절차적 모델 및 사운드 · Three.js · ${backend}`;
  void fetch(`${import.meta.env.BASE_URL}credits.json`)
    .then((r) => r.json())
    .then((data) => {
      for (const item of data.required ?? [])
        byId('credits').append(document.createElement('br'), item.credit);
    });
  let lastConfirm = false,
    dim = false;
  function overlay(camera: import('three/webgpu').PerspectiveCamera) {
    if (!loaded) return;
    const pad = navigator.getGamepads?.()[0];
    const confirm = Boolean(pad?.buttons[0]?.pressed);
    if (confirm && !lastConfirm) {
      if (lost) reset(false);
      else if (title && !menu) launch('accelerate');
    }
    lastConfirm = confirm;
    if (touch) {
      const off = title || menu || photo || p.dead || hide;
      if (deck.hidden !== off) {
        deck.hidden = off;
        if (off) releaseControls();
      }
      if (photoTools.hidden === photo) photoTools.hidden = !photo;
      if (auto.ariaPressed !== String(p.assist)) auto.ariaPressed = String(p.assist);
    }
    if (title) return;
    if (p.deathTime >= 1.15 && !lost) {
      lost = loop.paused = true;
      byId('cause').textContent =
        p.contactKind === 'aircraft'
          ? '공중 충돌'
          : p.contactKind === 'ground'
            ? '충격 착륙'
            : '기체 파손';
      reveal(loss, true);
      byId('retry').focus();
    }
    if (requested) {
      snap();
      requested = false;
    }
    const faded = hide || photo || p.deathTime > 0.55;
    if (dim !== faded) {
      dim = faded;
      instruments.classList.toggle('dim', faded);
    }
    // The pause sheet retains the last painted instruments. Photo mode and
    // the loss screen still need their visibility transition while paused.
    if (!faded && !loop.paused) hud.draw(camera);
  }
  return {
    get title() {
      return title;
    },
    get photoRequested() {
      // Draw a fresh frame immediately before reading the GPU canvas in snap().
      return requested;
    },
    prepare() {
      // Rasterize the controls under the opaque loading artwork. The overlay
      // is inert and never receives focus during the renderer warm-up.
      pause.inert = true;
      pause.classList.add('preparing');
      pause.hidden = false;
    },
    prepareInstruments(camera: import('three/webgpu').PerspectiveCamera) {
      // A clean capture can be taken before a CSS fade has finished.
      if (!hide) hud.draw(camera);
    },
    overlay,
    ready(skip: boolean, camera: import('three/webgpu').PerspectiveCamera) {
      pause.hidden = true;
      pause.classList.remove('preparing');
      loaded = true;
      title = loop.paused = !skip;
      byId('progress').classList.add('done');
      byId('progress').inert = true;
      byId('menu').hidden = byId('tools').hidden = false;
      byId('scenic').hidden = !p.canTour;
      soundIcon();
      if (skip) {
        cover.hidden = true;
        game.focus();
        overlay(camera);
      }
    },
  };
}
