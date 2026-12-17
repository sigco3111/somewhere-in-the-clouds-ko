import type { Settings } from '../../core/settings';
import type { Player } from '../player/player';
import { bearing, wrap } from '../player/player';
import { compress, motion, settle } from './motion';

const gold = '#ecc37c',
  ivory = '#ffedc5',
  ink = '#211817',
  tau = Math.PI * 2;
const brass = ['#ffdf97', '#a06d38', '#573522', '#d29a55', '#6c4026', '#dfb373'];
const enamel = ['#392d29', '#181921', '#2d2726'];
const HUD_PIXELS = 2560 * 1440;
type Paint = string | CanvasGradient | CanvasPattern;

/** All measurements in design pixels. Preserve the edge anchors at wider aspect ratios. */
export function instruments(
  canvas: HTMLCanvasElement,
  p: Player,
  settings: Settings,
  portraitArt: HTMLImageElement,
  flinchArt: HTMLImageElement,
  traffic: readonly import('three/webgpu').Object3D[],
  touch = false,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No 2D context');
  let c: CanvasRenderingContext2D = ctx;
  // A single, tileable fleck and scratch glaze, reused on the painted metal.
  const tile = document.createElement('canvas');
  tile.width = tile.height = 192;
  const g = tile.getContext('2d');
  if (!g) throw new Error('No instrument texture context');
  let seed = 136;
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 11000; i++) {
    const x = rand() * 192,
      y = rand() * 192;
    g.fillStyle = rand() < 0.62 ? '#170f0e26' : '#fff4bf13';
    g.fillRect(x, y, 0.5 + rand() ** 5 * 2.35, 0.44 + rand() * 0.98);
    if (i % 30 === 0) g.fillRect(x, y + 0.98, 3 * rand(), 0.55);
  }
  const wear = c.createPattern(tile, 'repeat') ?? 'transparent';
  const face = '#dfb774';
  const movement = motion();
  let safeLeft = 0,
    safeRight = 0,
    safeTop = 0;

  let layout = 0,
    width = 0,
    height = 0,
    hintY = 0,
    density = 0,
    scale = 1;
  function resize() {
    // Keep fine text independent of 3D resolution, but bound the full-screen
    // transparent surface that must be cleared and composited on Retina displays.
    const budget = Math.sqrt(HUD_PIXELS / Math.max(1, innerWidth * innerHeight));
    const ratio = Math.min(2, devicePixelRatio, Math.max(1, budget));
    const w = Math.max(1, Math.floor(innerWidth * ratio));
    const h = Math.max(1, Math.floor(innerHeight * ratio));
    if (touch) {
      const style = getComputedStyle(document.body);
      const inset = (edge: string) =>
        Number.parseFloat(style.getPropertyValue(`--safe-${edge}`)) || 0;
      safeLeft = inset('left');
      safeRight = inset('right');
      safeTop = inset('top');
    }
    const available = innerWidth - safeLeft - safeRight;
    const next = touch
      ? ratio *
        Math.min(
          0.44 * settings.hudScale,
          Math.max(0.32, (available - (innerWidth > 355 ? 198 : 170)) / 376),
        )
      : Math.min(w / 1672, h / 941) * settings.hudScale;
    if (density === ratio && canvas.width === w && canvas.height === h && scale === next) return;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    density = ratio;
    scale = next;
    width = canvas.width / scale;
    height = canvas.height / scale;
    // Reserve room for the HTML footer even at the smallest instrument setting.
    hintY = height - Math.max(46, (42 * ratio) / scale);
    layout++;
  }
  resize();
  // Rasterize the engraved parts once per layout. Crop on whole device pixels so the
  // cached artwork and the live needles share the same subpixel alignment at any scale.
  function panel<T extends unknown[]>(
    left: number | 'right' | 'center',
    top: number | 'bottom' | 'hint',
    w: number,
    h: number,
    paint: (...args: T) => void,
    detail = 1,
  ) {
    const art = document.createElement('canvas');
    const layer = art.getContext('2d');
    if (!layer) throw new Error('No instrument panel context');
    let revision = -1,
      previous: T,
      x = 0,
      y = 0;
    return (...args: T) => {
      const pixels = scale * detail;
      if (revision !== layout || args.some((value, i) => value !== previous[i])) {
        if (revision !== layout) {
          const anchor = left === 'right' ? width - w : left === 'center' ? (width - w) / 2 : left;
          x = Math.floor(anchor * pixels);
          const row = top === 'bottom' ? height - h : top === 'hint' ? hintY - h / 2 : top;
          y = Math.floor(row * pixels);
          art.width = Math.ceil(w * pixels) + 1;
          art.height = Math.ceil(h * pixels) + 1;
        }
        const screen = c;
        c = layer;
        c.reset();
        c.setTransform(pixels, 0, 0, pixels, -x, -y);
        c.lineJoin = c.lineCap = 'round';
        paint(...args);
        c = screen;
        revision = layout;
        previous = args;
      }
      // Preserve the live pivot transform even for pre-rasterised brasswork.
      c.drawImage(art, x / pixels, y / pixels, art.width / pixels, art.height / pixels);
    };
  }
  function slide(
    x: number,
    y: number,
    dx: number,
    dy: number,
    delay: number,
    render: () => void,
    turn = 0,
    push = 0,
  ) {
    const t = settings.reduced ? 1 : movement.progress(delay);
    const leave = settings.reduced
      ? 0
      : Math.min(1, Math.max(0, (p.deathTime - 0.22 + delay * 0.38) / 0.38)) ** 2;
    if (t === 0 || leave === 1) return;
    if (t === 1 && !leave && !push) return render();
    const offset = 1 - settle(t) + leave;
    const size = 1 - 0.23 * offset + (settings.reduced ? 0 : push);
    c.save();
    c.translate(x + dx * offset, y + dy * offset);
    c.rotate(turn * offset);
    c.scale(size, size);
    c.translate(-x, -y);
    render();
    c.restore();
  }
  function grad(y: number, h: number, colors: string[] = brass) {
    const paint = c.createLinearGradient(0, y, 0, y + h);
    for (const [i, v] of colors.entries()) paint.addColorStop(i / (colors.length - 1), v);
    return paint;
  }
  function finish(fill: Paint, stroke: Paint = '', thick = 1) {
    c.fillStyle = fill;
    c.fill();
    if (stroke) {
      c.lineWidth = thick;
      c.strokeStyle = stroke;
      c.stroke();
    }
  }
  function box(
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    fill: Paint,
    stroke: Paint = '',
    thick = 1,
  ) {
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    finish(fill, stroke, thick);
  }
  function oval(
    x: number,
    y: number,
    w: number,
    h: number,
    fill: Paint,
    stroke: Paint = '',
    thick = 1,
  ) {
    c.beginPath();
    c.ellipse(x, y, w, h, 0, 0, tau);
    finish(fill, stroke, thick);
  }
  function path(d: string | Path2D, fill: Paint, stroke: Paint = '', thick = 1) {
    const shape = typeof d === 'string' ? new Path2D(d) : d;
    c.fillStyle = fill;
    c.fill(shape);
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = thick;
      c.stroke(shape);
    }
  }
  function line(x: number, y: number, u: number, v: number, tint: Paint, thick = 2) {
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(u, v);
    c.strokeStyle = tint;
    c.lineWidth = thick;
    c.stroke();
  }
  function local(x: number, y: number, rotation: number, fn: () => void) {
    c.save();
    c.translate(x, y);
    c.rotate(rotation);
    fn();
    c.restore();
  }
  function shadow(on = true) {
    c.shadowColor = on ? '#080402db' : 'transparent';
    c.shadowOffsetY = on ? 3 * scale : 0;
    c.shadowBlur = on ? 4.3 * scale : 0;
  }
  function label(
    text: string,
    x: number,
    y: number,
    size: number,
    align: CanvasTextAlign = 'center',
    color = ivory,
  ) {
    c.textAlign = align;
    c.textBaseline = 'middle';
    c.font = `680 ${size}px Fraunces, "Clouds Korean", Georgia, serif`;
    c.lineWidth = 2.85;
    c.strokeStyle = '#1f130eb0';
    c.strokeText(text, x, y);
    c.fillStyle = color;
    c.fillText(text, x, y);
  }
  function bolt(x: number, y: number, r = 3.1) {
    oval(x, y + 1, r + 0.6, r + 0.6, '#201711');
    oval(x, y, r, r, grad(y - r, 2 * r, ['#ffebc3', '#a07443', '#55311e']));
    line(x - r * 0.5, y + r * 0.5, x + r * 0.5, y - r * 0.5, '#4e3124', 1.25);
  }
  function plaque(x: number, y: number, w: number, h: number, r = 12) {
    shadow();
    box(x, y, w, h, r, grad(y, h), ink, 2.4);
    shadow(false);
    box(x + 3, y + 3, w - 6, h - 6, r - 2, '#674325', '#edc887', 1);
    box(x + 6, y + 6, w - 12, h - 12, r - 4, grad(y, h, enamel), '#281915', 2);
    box(x + 0.5, y + 0.5, w - 1, h - 1, r, wear);
    line(x + r, y + 1.5, x + w - r, y + 1.5, '#ffecb286', 1.25);
    if (h > 40) {
      for (const u of [x + 6, x + w - 6]) for (const v of [y + 6, y + h - 6]) bolt(u, v, 1.95);
    }
  }
  function rim(r: number) {
    shadow();
    oval(0, 0, r, r, grad(-r, 2 * r), ink, 3);
    shadow(false);
    oval(0, 0, r - 3, r - 3, '#57412d', '#f1c885', 1.6);
    oval(0, 0, r - 6, r - 6, grad(-r, 2 * r), ink, 2);
    oval(0, 0, r - 11, r - 11, grad(-r, 2 * r, enamel), '#130e0b', 2);
    oval(0, 0, r, r, wear);
    for (let i = 0; i < 8; i++) {
      c.beginPath();
      c.arc(0, 0, r - 6.25, ((i + 0.17) * tau) / 8, ((i + 0.74) * tau) / 8);
      c.strokeStyle = grad(-r, r * 2, ['#ffedbc', '#b17d49', '#432d20', '#cca068']);
      c.lineWidth = 2.7;
      c.stroke();
    }
    for (let i = 0; i < 8; i++)
      local(0, 0, (i * tau) / 8, () => {
        if (i % 2 === 0) box(-9, -r - 4, 18, 14, 2, grad(-r - 4, 18), ink, 1);
        bolt(0, -r + 4, 3.8);
      });
  }
  function cog(x: number, y: number, r: number) {
    local(x, y, 0, () => {
      for (let i = 0; i < 10; i++)
        local(0, 0, (i * tau) / 10, () =>
          box(-r * 0.145, -r, r * 0.29, r * 0.3, 1, grad(-r, r * 0.3), ink, 0.8),
        );
      oval(0, 0, 0.83 * r, 0.83 * r, grad(-r, 2 * r), ink);
      oval(0, 0, 0.57 * r, 0.57 * r, ink);
      oval(0, 0, 0.81 * r, 0.81 * r, wear);
      for (let j = 0; j < 5; j++) local(0, 0, (j * tau) / 5, () => bolt(0, 0.702 * r, 1.64));
    });
  }
  function diamond(x: number, y: number, s = 1) {
    local(x, y, Math.PI / 4, () => {
      c.scale(s, s);
      box(-10, -10, 20, 20, 1, '#ffb731', ink, 2);
      box(-6.5, -6.5, 13, 13, 1, ink);
      box(-3, -3, 6, 6, 0.5, '#ffe390');
    });
  }
  function portrait(flinch: number) {
    rim(65);
    c.save();
    c.beginPath();
    c.arc(0, 0, 54, 0, tau);
    c.clip();
    c.imageSmoothingQuality = 'high';
    c.drawImage(portraitArt, -64, -59, 128, 128);
    if (flinch > 0) {
      c.globalAlpha = flinch;
      c.drawImage(flinchArt, -64, -59, 128, 128);
      c.globalAlpha = 1;
    }
    const shade = c.createRadialGradient(3, 3, 36, 0, 0, 55);
    shade.addColorStop(0, '#2d120700');
    shade.addColorStop(0.82, '#160d0936');
    shade.addColorStop(1, '#0c0907d1');
    oval(0, 0, 55, 55, shade);
    c.restore();
  }
  const gaugeFace = panel(0, 'bottom', 355, 190, () => {
    local(100, height - 83, 0, () => {
      plaque(62, -15, 170, 59);
      label('↥', 105, 14, 30);
      rim(81);
      oval(0, 0, 67, 67, grad(-67, 135, ['#282225', '#171718', '#302921']), face, 1);
      oval(0, 0, 67, 67, wear);
      for (let i = 0; i < 12; i++) {
        const a = 0.81 * Math.PI + i * 0.115 * Math.PI;
        c.beginPath();
        c.arc(0, 0, 57, a, a + 0.34);
        c.strokeStyle = i < 3 ? '#33869a' : i < 5 ? '#91b88b' : i < 8 ? '#e1b152' : '#bd492b';
        c.lineWidth = 10;
        c.stroke();
        local(0, 0, a, () => {
          line(45, 0, 54, 0, gold);
          line(53, 7, 57, 7, '#221914cc', 1);
          line(51, 13, 55, 14, '#221914cc', 1);
          bolt(45, 0, 1.9);
        });
      }
    });
  });
  const gaugeTrim = panel(0, 'bottom', 160, 68, () => {
    local(100, height - 83, 0, () => {
      label('km/h', 0, 48, 17);
      cog(-64, 52, 29);
      bolt(-64, 52, 8);
    });
  });
  const needle = new Path2D('M -12 -4 L 53 0 L -12 4 Z');
  const metres = new Intl.NumberFormat('ko-KR');
  function gauges() {
    gaugeFace();
    local(100, height - 83, 0, () => {
      label(`${metres.format(Math.round(1542 + p.pos.y))} m`, 167, 16, 24);
      local(0, 0, 0.81 * Math.PI + Math.min(1, (p.speed * 3.6) / 225) * Math.PI * 1.38, () => {
        path(needle, grad(-4, 8, ['#ffe8ad', '#d09955', '#6c4026']), '#2d160f', 1.6);
      });
      bolt(0, 0, 9);
      label(String(Math.round(p.velocity.length() * 3.6)), 0, 25, 30);
    });
    gaugeTrim();
  }
  // Slide one engraved strip behind the lubber line. A full turn spans
  // 820 units plus another 228 at each end for the visible half-width.
  const compassStrip = panel('center', 0, 1320, 60, () => {
    const x = width / 2;
    const names = ['북', '동', '남', '서'];
    shadow();
    for (let i = -15; i <= 15; i++) {
      const offset = i * 41;
      if (i % 5 === 0) label(names[(i / 5 + 4) % 4] ?? '', x + offset, 18, 24);
      line(x + offset, 33, x + offset, 40, gold, i % 5 === 0 ? 3 : 1.75);
    }
  });
  const compassFace = panel('center', 0, 480, 60, () => {
    const x = width / 2;
    shadow();
    line(x - 228, 37, x + 228, 37, '#e7c791', 1.9);
    path(`M${x - 6} 29 l6 6 6 -6 Z`, gold);
  });
  function compass() {
    const x = width / 2;
    compassFace();
    // Clip halfway between ticks so the end of the strip never cuts a letter.
    const heading = (p.heading * 10) / Math.PI;
    const first = Math.ceil(heading - 220 / 41);
    const last = Math.floor(heading + 220 / 41);
    c.save();
    c.translate(-heading * 41, 0);
    c.beginPath();
    c.rect(x + (first - 0.5) * 41, 0, (last - first + 1) * 41, 60);
    c.clip();
    compassStrip();
    c.restore();
    if (!p.cleared) {
      const range = p.destination.distanceTo(p.pos);
      const delta = wrap(bearing(p.destination.x - p.pos.x, p.destination.z - p.pos.z) - p.heading);
      const mx = x + Math.max(-224, Math.min(224, (delta * 205) / (Math.PI / 2)));
      shadow();
      diamond(mx, 37, 0.9);
      label(range > 999 ? `${(range / 1000).toFixed(1)} km` : `${Math.round(range)} m`, mx, 63, 21);
      shadow(false);
    }
  }
  function clipMap() {
    c.beginPath();
    c.arc(0, 0, 82, 0, tau);
    c.clip();
  }
  const mapFace = panel('right', 0, 235, 230, () => {
    local(width - 115, 111, 0, () => {
      rim(94);
      clipMap();
      box(-83, -83, 166, 166, 0, grad(-83, 166, ['#1e2c32', '#34474a', '#293c41']));
      box(-83, -83, 166, 166, 0, wear);
      for (const r of [37, 64]) {
        c.setLineDash([1.5, 4]);
        oval(0, 0, r, r, 'transparent', '#d9be894d', 0.85);
        c.setLineDash([]);
      }
      for (let i = 0; i < 36; i++)
        local(0, 0, (tau * i) / 36, () =>
          line(0, -81, 0, i % 9 === 0 ? -74 : -78, i % 9 === 0 ? face : '#eac7916a', 1),
        );
      for (let i = 0; i < 8; i++)
        local(0, 0, (tau * i) / 8, () => {
          path('M-3 -3 L0 -32 L3 -3 Z', '#e0cb9233');
          path('M0 -3 V-32 L3 -3 Z', '#20141450');
        });
      for (let i = -3; i <= 3; i++) {
        line(-85, i * 26, 85, i * 26, '#d6b17c1c', 1);
        line(i * 26, -85, i * 26, 85, '#d6b17c1c', 1);
      }
    });
  });
  // Keep the chart north-up in a padded tile. The aircraft, traffic, course
  // and zoom all move continuously, but terrain only needs occasional repainting.
  const chartRadius = 112;
  const chart = panel(
    0,
    0,
    2 * chartRadius,
    2 * chartRadius,
    (east: number, south: number, unit: number) => {
      c.translate(chartRadius, chartRadius);
      for (const [x, z, r] of [
        [165, -1140, 172],
        [-123, -1020, 75],
        [165, -942, 67],
        [270, -920, 104],
        [-260, -650, 63],
        [-53, -687, 62],
        [73, -687, 41],
        [610, -1380, 127],
        [-1010, -1710, 129],
        [-900, 90, 153],
        [610, 570, 102],
        [1240, -380, 160],
      ] as const) {
        const size = Math.max(9, r * unit);
        const cx = (x - east) * unit,
          cy = (z - south) * unit;
        if (Math.abs(cx) > size * 1.2 + chartRadius || Math.abs(cy) > size * 1.2 + chartRadius)
          continue;
        c.beginPath();
        for (let i = 0; i < 33; i++) {
          const a = (i / 32) * tau,
            rad = size * (1 + 0.095 * Math.cos(a * 7 + x) + 0.085 * Math.sin(a * 4 + z));
          c.lineTo(cx + rad * Math.sin(a), cy + rad * 0.84 * Math.cos(a));
        }
        c.closePath();
        finish('#785034', '#d5a261', 1.2);
        oval(cx, cy, size * 0.76, size * 0.63, '#92643f', '#583824', 0.86);
        oval(cx, cy, size * 0.85, size * 0.74, wear);
      }
      for (const obstacle of p.boxes) {
        const { min, max } = obstacle;
        if (min.y < -300) continue;
        const x = (min.x - east) * unit,
          z = (min.z - south) * unit;
        if (x > chartRadius || z > chartRadius) continue;
        const w = Math.max(2, (max.x - min.x) * unit);
        const h = Math.max(2, (max.z - min.z) * unit);
        if (x + w < -chartRadius || z + h < -chartRadius) continue;
        box(x, z, w, h, 1, '#765136', '#c28952', 0.8);
      }
    },
    1.5,
  );
  const mapPointer = panel('right', 84, 142, 56, () => {
    c.translate(width - 115, 111);
    shadow();
    path('M0 -13 L11 12 L0 7 L-11 12 Z', ivory, ink, 2);
  });
  function map() {
    mapFace();
    local(width - 115, 111, 0, () => {
      c.save();
      clipMap();
      c.rotate(-p.heading);
      const unit = 80 / Math.max(310, p.destination.distanceTo(p.pos) * 1.25);
      // Derive the tile from the current pose, even for a seek. A 16-unit
      // margin plus 4% zoom leaves the 82-unit aperture inside the tile.
      const chartUnit = 1.08 ** Math.round(Math.log(unit) / Math.log(1.08));
      const cell = 32 / chartUnit;
      const chartX = Math.round(p.x / cell) * cell;
      const chartZ = Math.round(p.pos.z / cell) * cell;
      c.save();
      c.translate((chartX - p.x) * unit, (chartZ - p.pos.z) * unit);
      c.scale(unit / chartUnit, unit / chartUnit);
      c.translate(-chartRadius, -chartRadius);
      chart(chartX, chartZ, chartUnit);
      c.restore();
      const dx = (p.destination.x - p.x) * unit,
        dz = (p.destination.z - p.pos.z) * unit;
      c.setLineDash([2, 4]);
      line(0, 0, dx, dz, '#e8c884b0', 1.5);
      c.setLineDash([]);
      for (const craft of traffic) {
        const x = craft.position.x - p.pos.x,
          z = craft.position.z - p.pos.z;
        const proximity = Math.hypot(x, z);
        const vertical = Math.abs(craft.position.y - p.pos.y);
        const alpha = Math.min(1, (160 - proximity) / 42, (60 - vertical) / 21);
        if (alpha <= 0) continue;
        // Give nearby traffic enough separation from the centre arrow at
        // long range, even when the map has zoomed out to show the port.
        const scale = Math.max(unit, 15 / Math.max(1, proximity));
        c.globalAlpha = alpha;
        const close = proximity < 48 && vertical < 16;
        const r = close ? 4.5 + Math.sin(time * 8) * 0.9 : 3.3;
        oval(x * scale, z * scale, r, r, close ? '#ff8b55' : '#aadee0', ink, 1.35);
        c.globalAlpha = 1;
      }
      if (!p.cleared) diamond(dx, dz, 1);
      c.restore();
    });
    mapPointer();
  }
  const buttons = Array.from({ length: 4 }, (_, i) =>
    panel('right', 'bottom', 303 - i * 68, 115, (assist: boolean, repairing: boolean) => {
      const icons = [
        'M -17 13 L3 -7 A11 11 0 0 1 17 -18 L10 -10 L14 -6 L21 -12 A11 11 0 0 1 7 -2 L-12 18 Q-20 21 -17 13Z',
        'M-18 17 L-5 -6 L17 -18 L6 5 Z M-7 6 L3 1 L0 -2 Z',
        'M-20 -10 H-9 L-6 -15 H6 L10 -10 H20 V14 H-20 Z M-9 2 A9 9 0 1 0 9 2 A9 9 0 1 0 -9 2',
        '',
      ];
      local(width - 263 + i * 68, height - 75, 0, () => {
        plaque(-32, -32, 64, 64, 10);
        if (i === 3) cog(0, 0, 22);
        else
          path(
            icons[i] ?? '',
            i === 1 && assist
              ? '#ffb527'
              : i === 0 && repairing
                ? '#98ceb6'
                : grad(-20, 40, [ivory, '#bc9466']),
            ink,
            1.5,
          );
        box(-15, 31, 30, 22, 4, '#c7a677', ink, 2);
        c.fillStyle = ink;
        c.font = 'bold 17px Fraunces, "Clouds Korean", Georgia';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(['1', '2', '3', 'Esc'][i] ?? '', 0, 43);
      });
    }),
  );
  const barFrame = panel(105, 0, 290, 126, () => {
    cog(167, 82, 28);
    plaque(126, 26, 247, 30, 13);
    plaque(126, 55, 220, 30, 13);
  });
  const bars = panel(105, 0, 290, 126, (health: number, steam: number, trace: number) => {
    barFrame();
    for (const [y, w, value, palette] of [
      [26, 247, health, ['#ed8769', '#b3392c', '#6a201a']],
      [55, 220, steam, ['#75cce1', '#2487a8', '#164356']],
    ] as const) {
      if (y === 26 && trace > health) box(133, y + 7, (w - 14) * trace, 16, 7, '#ffb871');
      box(133, y + 7, Math.max(0, (w - 14) * value), 16, 7, grad(y + 7, 16, [...palette]));
      box(133, y + 7, w - 14, 16, 7, wear);
      line(138, y + 8.8, w + 112, y + 8.8, '#ffe99957', 1);
      bolt(121 + w, y + 15);
    }
  });
  const cameo = panel(0, 0, 152, 144, (flinch: number) => {
    local(82, 71, 0, () => portrait(flinch));
  });
  const mission = panel(0, 0, 450, 245, (title: string, instruction: string) => {
    shadow();
    cog(37, 182, 19);
    label('i', 37, 182, 20);
    label(title, 66, 184, 26, 'left');
    box(55, 207, 16, 16, 2, '#180f0ba0', ivory, 2);
    if (p.cleared) line(58, 214, 63, 220, gold, 3);
    if (p.cleared) line(63, 220, 76, 204, gold, 3);
    label(instruction, 84, 216, 20, 'left');
    shadow(false);
  });
  const prompt = panel('center', 'hint', 1000, 48, (text: string) => {
    shadow();
    label(text, width / 2, hintY, 18);
  });
  const tip = p.destination.clone();
  let time = 0,
    message = '',
    accent = gold,
    ttl = 0,
    duration = 0,
    hoverIndex = -1;
  let health = 1,
    trail = 1,
    boost = 0,
    dock = 0,
    mooringAge = 0,
    taskAge = 1,
    task = '',
    hit = 0,
    firstHit = 0,
    flinch = 0,
    cooldown = 0,
    assisted = false,
    cooling = false,
    moored = false;
  const highlight = [0, 0, 0, 0];
  const hoverNames = ['기체 수리', '자동 조종', '시점 전환', '일시 정지'];
  function notify(text: string, tint = gold, length = 1.65) {
    message = text;
    accent = tint;
    ttl = duration = length;
  }
  function reset() {
    health = trail = p.health;
    firstHit = hit = p.hitId;
    ttl = boost = dock = cooldown = flinch = 0;
    cooling = assisted = moored = false;
    hoverIndex = -1;
    mooringAge = taskAge = 0;
    movement.enter();
    highlight.fill(0);
  }
  function step(dt: number) {
    time += dt;
    movement.step(dt);
    const nextTask = instruction();
    taskAge = task && task !== nextTask ? 0 : Math.min(1, taskAge + dt);
    task = nextTask;
    if (p.docked && !moored) mooringAge = 0;
    if (p.docked) mooringAge += dt;
    ttl = Math.max(0, ttl - dt);
    const smooth = (x: number, target: number, speed: number) =>
      target + (x - target) * Math.exp(-speed * dt);
    health = smooth(health, p.health, p.health > health ? 5 : 21);
    trail = smooth(trail, p.health, p.impact > 0.5 ? 0 : 4);
    boost = smooth(boost, p.boosting ? 1 : 0, 7);
    dock = smooth(dock, p.docked && !p.launching ? 1 : 0, 8);
    for (let i = 0; i < 4; i++)
      highlight[i] = smooth(highlight[i] ?? 0, hoverIndex === i ? 1 : 0, 15);
    if (p.hitId !== hit) {
      flinch = 0.84;
      const cause =
        p.contactKind === 'aircraft'
          ? '공중 충돌'
          : p.contactKind === 'ground'
            ? '충격 착륙'
            : '충돌';
      if (p.dead) ttl = 0;
      else notify(`${cause}  ·  ${Math.round(p.health * 100)}% 기체`, '#ff9874', 2);
    } else if (p.repair > cooldown) notify('기체 수리 완료', '#9ff9d9');
    else if (!p.dead && !p.repair && cooldown > 0) notify('수리 도구 준비 완료', '#9ff9d9');
    else if (p.cooling !== cooling)
      notify(p.cooling ? '증기 충전 중' : '증기 충전 완료', '#9ce5ff');
    else if (!p.dead && !p.docked && p.assist !== assisted)
      notify(p.assist ? (p.touring ? '관광 비행' : '자동 조종 시작') : '수동 조종');
    if (p.docked && !moored) ttl = 0;
    if (!p.dead) flinch = Math.max(0, flinch - dt);
    hit = p.hitId;
    cooldown = p.repair;
    assisted = p.assist;
    cooling = p.cooling;
    moored = p.docked;
  }
  function readouts() {
    if (boost > 0.004 || p.cooling) {
      c.globalAlpha = p.cooling ? 0.88 : boost;
      shadow();
      label(p.cooling ? '충전 중' : '부스트', 192, 106, 19, 'left', '#adf0ff');
      shadow(false);
      c.globalAlpha = 1;
    }
    if (p.health < 0.999 && !p.dead) {
      shadow();
      label(
        `${Math.round(100 * p.health)}%`,
        392,
        42,
        19,
        'left',
        p.health < 0.35 ? '#ff9b7f' : ivory,
      );
      shadow(false);
    }
  }
  function actionStrip() {
    for (let i = 0; i < 4; i++) {
      const elapsed = movement.keyTime(i);
      const hover = highlight[i] ?? 0;
      const x = width - 263 + i * 68;
      const y = height - 75;
      const press = compress(elapsed);
      slide(
        x,
        y,
        0,
        124,
        0.17 + i * 0.045,
        () => {
          buttons[i]?.(i === 1 && p.assist, i === 0 && p.repair > 0);
          const pulse = Math.max(0, 1 - elapsed / 0.38);
          const tint = i === 0 && p.repair ? '#9ff9d9' : ivory;
          if (hover + pulse > 0.005) {
            c.globalAlpha = Math.min(1, hover + pulse * 2);
            box(x - 31, y - 31, 62, 62, 9, '#ffb74c33', tint, 2);
            if (pulse > 0 && !settings.reduced) {
              const r = 31 + 12 * (1 - pulse);
              c.globalAlpha = pulse ** 2;
              box(x - r, y - r, 2 * r, 2 * r, 11, 'transparent', tint, 3);
            }
            c.globalAlpha = 1;
          }
          if (i === 0) cooldownDial();
        },
        0.06,
        hover * 0.06 + press,
      );
    }
  }
  function cooldownDial() {
    if (p.repair > 0) {
      local(width - 263, height - 75, 0, () => {
        oval(0, 0, 23, 23, '#0c212385');
        c.beginPath();
        c.arc(0, 0, 23, -tau / 4, tau * (0.75 - p.repair / 12));
        c.strokeStyle = '#92f8db';
        c.lineWidth = 3.5;
        c.stroke();
        shadow();
        label(String(Math.ceil(p.repair)), 0, 1, 24);
        shadow(false);
      });
    }
  }
  function feedback() {
    actionStrip();
    const hint =
      hoverNames[hoverIndex] ?? (p.active && !p.repair && p.health < 0.8 ? '1  기체 수리' : '');
    if (hint) {
      shadow();
      label(hint, width - 160, height - 135, 21);
      shadow(false);
    }
    if (ttl > 0) {
      const elapsed = duration - ttl;
      const open = settings.reduced ? 1 : settle(elapsed / 0.29);
      const close = settings.reduced ? 0 : Math.max(0, 1 - ttl / 0.25) ** 2;
      c.globalAlpha = Math.min(1, elapsed * 14, ttl * 5);
      local(width / 2, hintY - 61 + 20 * (1 - open) + 18 * close, 0, () => {
        c.font = '680 22px Fraunces, "Clouds Korean", Georgia, serif';
        const w = Math.max(216, c.measureText(message).width + 82);
        c.scale(0.72 + 0.28 * open - 0.22 * close, 0.64 + 0.36 * open - 0.3 * close);
        box(-w / 2, -24, w, 48, 22, '#0c222eee', accent, 1.7);
        for (const side of [-1, 1]) {
          local(side * (w / 2 - 22), 0, tau * 0.125 + side * (1 - open) * 2, () =>
            box(-4, -4, 8, 8, 1, accent),
          );
        }
        label(message, 0, 0, 22, 'center', ivory);
      });
      c.globalAlpha = 1;
    }
    if (dock > 0.006) delivery();
  }

  // A postal badge locks on its pin, then opens the two sets of feathers.
  // Time the three beats to the latch, answer bell and final high note.
  function delivery() {
    const age = settings.reduced ? 2 : mooringAge;
    const pin = settle(age / 0.34);
    const open = settle((age - 0.13) / 0.42);
    const text = settle((age - 0.19) / 0.4);
    const retreat = settings.reduced || !p.launching ? 0 : 1 - dock;
    c.globalAlpha = dock;
    local(width / 2, 115 - 45 * retreat, 0, () => {
      shadow();
      local(0, 76 + 16 * (1 - text), 0, () => {
        c.scale(0.92 + 0.08 * text, 0.85 + 0.15 * text);
        c.globalAlpha *= Math.min(1, text);
        label('브래스윅 부두', 0, 0, 45);
        box(-158, 28, 316, 44, 21, '#102733ed', gold, 2);
        label('배달 완료', 0, 50, 24, 'center', '#ffe097');
        for (const side of [-1, 1]) {
          line(161 * side, 50, (161 + 54 * open) * side, 50, gold, 2);
          diamond((172 + 56 * open) * side, 50, 0.72);
        }
      });
      shadow(false);
      for (const side of [-1, 1]) {
        local(0, 0, (1 - open) * side * 0.55, () => {
          c.scale(side * (0.15 + 0.85 * open), 1);
          for (let j = 2; j >= 0; j--) {
            const y = j * 13 - 13;
            const x = 119 - j * 20;
            path(
              `M15 ${y} Q42 ${y - 15} ${x} ${y - 7} Q${x - 12} ${y + 9} ${x - 34} ${y + 8} L18 ${y + 13} Z`,
              grad(y - 12, 26),
              ink,
              2.4,
            );
            line(33, y - 1, x - 20, y - 5, '#fff6b8', 1.8);
          }
        });
      }
      local(0, 0, (1 - pin) * -0.5, () => {
        c.scale(pin, pin);
        cog(0, 0, 42);
        oval(0, 0, 28, 28, grad(-28, 56, ['#498488', '#133845', '#091b29']), gold, 2);
        path(
          'M-16 -2 L-10 -7 L-3 1 L13 -14 L18 -9 L-3 14 Z',
          grad(-13, 26, ['#fff3c7', '#ffc258']),
          ink,
          1.3,
        );
      });
      // One glint runs from the centre to each wingtip.
      for (let i = 0; i < 8; i++) {
        const u = (age - 0.33 - 0.074 * (i >> 1)) / 0.53;
        if (u <= 0 || u >= 1) continue;
        const size = Math.sin(Math.PI * u);
        local(
          (i % 2 ? 1 : -1) * (45 + 19 * (i >> 1) + u * 30),
          -8 - 27 * u + 11 * Math.cos(i * 17),
          0,
          () => {
            c.scale(size, size);
            path('M0 -14 L2 -2 L10 0 L2 2 L0 14 L-2 2 L-10 0 L-2 -2 Z', '#fff7ad');
          },
        );
      }
    });
    c.globalAlpha = 1;
  }
  function instruction() {
    return p.outside
      ? '강풍 주의 · 돌아가세요'
      : p.touring
        ? p.leg
        : p.health <= 0
          ? '기체 파손'
          : p.docked
            ? '브래스윅 부두 착륙 완료'
            : p.cleared
              ? '바깥쪽 섬 탐험'
              : p.distance < 150
                ? p.speed > 14
                  ? '착륙 링에서 50 km/h 미만으로 감속'
                  : '착륙 링에 기수 정렬'
                : '브래스윅 부두에 착륙';
  }
  // Keep the instrument artwork cached at its own scale, and paint the
  // readouts in CSS pixels. Thumb controls occupy the two lower corners.
  function drawTouch(camera: import('three/webgpu').PerspectiveCamera) {
    const available = innerWidth - safeLeft - safeRight;
    const center = safeLeft + available / 2;
    const spread = available >= 682;
    const y = safeTop + (spread ? 31 : Math.max(75, (145 * scale) / density + 13));
    c.save();
    c.translate((safeLeft * density) / scale, (safeTop * density) / scale);
    bars(Math.round(health * 240) / 240, p.steam, Math.round(trail * 240) / 240);
    cameo(Math.min(1, Math.round(flinch * 60) / 6));
    c.setTransform(density, 0, 0, density, 0, 0);
    const speed = Math.round(p.speed * 3.6);
    const altitude = Math.round(1542 + p.pos.y);
    const left = safeLeft + (145 * scale) / density;
    const baseline = safeTop + (85 * scale) / density + 8;
    shadow();
    label(`${speed} km/h`, left, baseline, 13, 'left');
    if (available >= 380) label(`${altitude} m`, left + 69, baseline, 12, 'left', gold);
    shadow(false);
    const destination = p.destination;
    const range = Math.round(destination.distanceTo(p.pos));
    const heading = wrap(bearing(destination.x - p.pos.x, destination.z - p.pos.z) - p.heading);
    const direction = Math.abs(heading) < 0.22 ? '' : heading < 0 ? '← ' : '→ ';
    const order = p.docked
      ? '배달 완료 · 가속 버튼으로 이륙'
      : p.cleared || p.outside
        ? instruction()
        : `${instruction()}  ·  ${direction}${range} m`;
    const text = ttl > 0 ? message : order;
    const limit = spread ? available - 400 : available - 18;
    c.font = '680 14px Fraunces, "Clouds Korean", Georgia, serif';
    const size = Math.min(14, (14 * (limit - 28)) / Math.max(1, c.measureText(text).width));
    c.font = `680 ${size}px Fraunces, "Clouds Korean", Georgia, serif`;
    const span = c.measureText(text).width + 26;
    box(center - span / 2, y - 14, span, 28, 14, '#0c222edb', ttl > 0 ? accent : '#efc281ad', 1);
    label(text, center, y, size);
    if (!p.dead && !p.cleared && !p.touring && p.distance > 8) {
      tip.copy(destination);
      tip.y -= 2.45;
      tip.project(camera);
      const v = ((1 - tip.y) * innerHeight) / 2;
      if (tip.z < 1 && tip.z > 0 && Math.abs(tip.x) < 0.9 && v > y + 26 && v < innerHeight - 55) {
        diamond(((1 + tip.x) * innerWidth) / 2, v, 0.62);
      }
    }
    c.restore();
  }
  function draw(camera: import('three/webgpu').PerspectiveCamera) {
    if (!canvas.width || !canvas.height) return;
    c.setTransform(scale, 0, 0, scale, 0, 0);
    c.clearRect(0, 0, width, height);
    c.lineJoin = 'round';
    c.lineCap = 'round';
    if (p.impact > 0 || p.repair > 10.85 || (p.health < 0.3 && !p.dead)) {
      const flash = c.createRadialGradient(
        width / 2,
        height / 2,
        80,
        width / 2,
        height / 2,
        width * 0.57,
      );
      flash.addColorStop(0, '#ca300000');
      const low = p.health < 0.3 && !p.dead ? 0.12 + 0.045 * Math.sin(time * 5) : 0;
      flash.addColorStop(
        1,
        p.repair > 10.85 && p.impact < 0.3
          ? `rgba(77,244,208,${0.42 * Math.sin((Math.PI * (12 - p.repair)) / 1.15)})`
          : `rgba(211,43,0,${p.impact * 0.63 + low})`,
      );
      c.fillStyle = flash;
      c.fillRect(0, 0, width, height);
    }
    if (touch) return drawTouch(camera);
    const kick = settings.reduced ? 0 : p.impact ** 2 * Math.sin((1 - p.impact) * 12);
    const mend = Math.max(0, p.repair - 11);
    slide(
      82,
      71,
      -385,
      0,
      0.065,
      () => {
        bars(Math.round(health * 240) / 240, p.steam, Math.round(trail * 240) / 240);
        readouts();
        if (mend > 0 && !settings.reduced) {
          const x = 135 + 230 * health;
          local(x, 41, 0, () => {
            c.globalAlpha = Math.sin(mend * Math.PI);
            path('M0 -16 L3 -3 L12 0 L3 3 L0 16 L-3 3 L-12 0 L-3 -3 Z', '#c7fff2');
          });
        }
      },
      0,
      -kick * 0.025,
    );
    slide(
      82,
      71,
      -142,
      -28,
      0,
      () => {
        cameo(Math.min(1, Math.round(flinch * 60) / 6));
      },
      -0.4,
      -kick * 0.09 + Math.sin(mend * Math.PI) * 0.035,
    );
    slide(
      37,
      194,
      -465,
      0,
      0.18,
      () => {
        mission(p.touring ? '관광 비행' : p.cleared ? '자유 비행' : '브래스윅 배달', instruction());
      },
      0,
      0.04 * Math.sin(Math.PI * Math.min(1, taskAge / 0.3)),
    );
    slide(width / 2, 37, 0, -94, 0.1, compass);
    slide(width - 115, 111, 200, -50, 0.115, map, 0.42);
    slide(100, height - 83, -52, 189, 0.045, gauges, -0.27);
    feedback();
    if (!p.dead && !p.cleared && !p.touring && (p.active || p.distance < 160)) {
      tip.copy(p.destination);
      tip.y -= 2.45;
      tip.project(camera);
      if (
        tip.z < 1 &&
        tip.z > 0 &&
        Math.abs(tip.x) < 0.94 &&
        Math.abs(tip.y) < 0.77 &&
        p.distance > 8
      )
        diamond(((tip.x + 1) * width) / 2, ((1 - tip.y) * height) / 2, 0.67);
      if (
        tip.z < 1 &&
        tip.z > 0 &&
        p.distance > 12 &&
        p.distance < 95 &&
        Math.abs(tip.x) < 1 &&
        ttl === 0 &&
        tip.y < -0.77 &&
        p.pos.y > p.destination.y + 7
      ) {
        const x = width / 2 + Math.min(width * 0.23, Math.max(-width * 0.23, (tip.x * width) / 2));
        local(x, height * 0.84, 0, () => {
          shadow();
          label('착륙 링으로 하강', 0, -32, 21);
          diamond(0, 0, 0.81);
          const a = settings.reduced ? 0 : 3 * Math.sin(time * 5);
          line(-9, 12 + a, 0, 20 + a, gold, 3);
          line(9, 12 + a, 0, 20 + a, gold, 3);
          shadow(false);
        });
      }
    }
    if (
      p.active &&
      !p.assist &&
      !p.cleared &&
      p.elapsed < 7 &&
      p.hitId === firstHit &&
      !p.boosting &&
      ttl === 0
    ) {
      c.globalAlpha = Math.min(1, p.elapsed * 2, 7 - p.elapsed);
      prompt(
        'A D   Turn     ·     ↑ ↓   Climb / dive     ·     Space   Boost     ·     E   Autopilot',
      );
      c.globalAlpha = 1;
    }
    if (!p.dead && (!p.active || p.assist)) {
      const hint = p.assist
        ? '조작하면 수동 전환  ·  E  자동 조종 해제'
        : p.launching
          ? '이륙 방향으로 선회 중…'
          : p.docked
            ? 'W  이륙  ·  Esc  조작법'
            : p.cleared
              ? 'W  비행  ·  Esc  조작법'
              : p.canTour
                ? 'W  비행  ·  E  자동 조종  ·  T  관광 비행  ·  Esc  조작법'
                : 'W  비행  ·  E  자동 조종  ·  Esc  조작법';
      prompt(hint);
    }
  }
  return {
    resize,
    enter: movement.enter,
    press: movement.press,
    draw,
    notify,
    step,
    reset,
    hover(index: number) {
      if (hoverIndex === index) return false;
      hoverIndex = index;
      return true;
    },
    action(x: number, y: number) {
      const u = (x * width) / innerWidth,
        v = (y * height) / innerHeight;
      if (v < height - 109 || v > height - 19) return -1;
      const index = Math.round((u - width + 263) / 68);
      return index >= 0 && index <= 3 ? index : -1;
    },
  };
}
