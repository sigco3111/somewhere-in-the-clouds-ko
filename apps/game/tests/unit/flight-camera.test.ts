import { MathUtils, PerspectiveCamera, Vector3 } from 'three/webgpu';
import { expect, it } from 'vitest';
import { Input } from '../../src/core/input';
import { SIM_DT, SIM_HZ } from '../../src/core/loop';
import { DEFAULT_SETTINGS } from '../../src/core/settings';
import { Player, TUNING, wrap } from '../../src/features/player/player';
import { FlightCamera } from '../../src/features/sections/flight-camera';
import data from '../../src/features/sections/sections.json';

function cruise(heading = 0) {
  const player = new Player();
  player.placeAt({ x: -220, y: 170, z: -310, heading, completed: ['act1.departure'] });
  player.active = true;
  player.throttle = 1;
  player.speed = TUNING.cruise;
  player.velocity.copy(player.forward).multiplyScalar(player.speed);
  const settings = { ...DEFAULT_SETTINGS };
  const camera = new PerspectiveCamera();
  const rig = new FlightCamera([], [], settings);
  rig.reset(player);
  const input = new Input({ read: () => ({ keys: new Set<string>(), pads: [] }) });
  let tick = 0;
  function step() {
    input.update();
    player.step(SIM_DT, input, ++tick * SIM_DT);
    rig.step(player, SIM_DT, Number(player.boosting));
  }
  function render(alpha = 1) {
    rig.render(camera, new Vector3().lerpVectors(player.previous, player.pos, alpha), alpha);
    return camera;
  }
  return { player, settings, rig, input, step, render };
}

for (const [action, direction, heading] of [
  ['move_right', 1, 0],
  ['move_left', -1, -Math.PI + 0.02], // Cross the heading wrap during the tap.
] as const) {
  it(`follows a 50 ms ${action} tap without kicking backwards or snapping on release`, () => {
    const { input, player, step, render } = cruise(heading);
    const initial = render().rotation.y;
    let last = initial;
    let peak = 0;
    for (let tick = 0; tick < SIM_HZ * 2; tick++) {
      input.hold(action, tick < 3);
      step();
      for (const alpha of [0.5, 1]) {
        const yaw = render(alpha).rotation.y;
        const rate = direction * MathUtils.radToDeg(wrap(last - yaw)) * SIM_HZ * 2;
        expect(rate).toBeGreaterThanOrEqual(-1e-6);
        peak = Math.max(peak, rate);
        last = yaw;
      }
    }
    expect(peak).toBeLessThan(12);
    expect(direction * MathUtils.radToDeg(wrap(initial - last))).toBeCloseTo(2.98, 2);
    expect(wrap(initial - last)).toBeCloseTo(wrap(player.heading - heading), 5);
  });
}

it('preserves the same poses across display rates, reversals and paused redraws', () => {
  function replay(hz: number) {
    const { step, input, render } = cruise();
    const poses = [];
    for (let tick = 0; tick < SIM_HZ; tick++) {
      input.hold('move_right', tick < 6);
      input.hold('move_left', tick >= 6 && tick < 12);
      step();
      const start = (tick * hz) / SIM_HZ;
      const end = ((tick + 1) * hz) / SIM_HZ;
      for (let frame = Math.floor(start) + 1; frame <= end; frame++) {
        const alpha = (frame * SIM_HZ - tick * hz) / hz;
        const camera = render(alpha);
        // All displays present the same point in simulation time every 1/6 s.
        if (frame % (hz / 6) === 0) {
          const pose = () => [...camera.position, ...camera.quaternion, camera.fov];
          poses.push(pose());
          render(alpha);
          expect(pose()).toEqual(poses.at(-1));
        }
      }
    }
    return poses;
  }
  const reference = replay(60);
  for (const hz of [30, 120, 144]) expect(replay(hz)).toEqual(reference);
});

it('blends each camera switch and resets directly behind a new flight heading', () => {
  const { player, rig, render, step } = cruise();
  for (const mode of ['회전 시점', '근접 추적 시점', '추적 시점', '회전 시점']) {
    const previous = render().clone();
    expect(rig.cycle()).toBe(mode);
    step();
    const first = render();
    expect(first.position.distanceTo(previous.position)).toBeLessThan(1);
    expect(first.quaternion.angleTo(previous.quaternion)).toBeLessThan(0.05);
    for (let tick = 0; tick < SIM_HZ; tick++) step();
  }
  player.placeAt({ x: 0, y: 0, z: 0, heading: Math.PI, completed: ['act1.departure'] });
  rig.reset(player);
  for (const alpha of [0, 0.5, 1]) {
    const camera = render(alpha);
    expect(camera.position.z).toBeLessThan(-15);
    expect(camera.position.x).toBeLessThan(0);
    expect(camera.fov).toBe(DEFAULT_SETTINGS.fov);
  }
});

it('holds the opening until an idle pilot requests orbit, then blends out without thrust', () => {
  const { player, rig, render, step } = cruise();
  player.placeAt({ ...data.sections[0]?.start, completed: [] });
  rig.reset(player);
  for (let tick = 0; tick < SIM_HZ; tick++) step();
  const opening = render().clone();
  expect(opening.position.length()).toBeLessThan(1e-8);
  expect(opening.rotation.x).toBeCloseTo(-0.07);
  expect(opening.rotation.y).toBeCloseTo(0);
  expect(rig.cycle()).toBe('회전 시점');
  for (let tick = 0; tick < 2 * SIM_HZ; tick++) {
    step();
    const camera = render();
    expect(camera.position.distanceTo(opening.position)).toBeLessThan(0.6);
    expect(camera.quaternion.angleTo(opening.quaternion)).toBeLessThan(0.05);
    opening.copy(camera);
  }
  const orbit = render();
  expect(player.active).toBe(false);
  expect(orbit.position.length()).toBeGreaterThan(5);
  const toPilot = player.pos.clone().sub(orbit.position);
  expect(orbit.getWorldDirection(new Vector3()).angleTo(toPilot)).toBeLessThan(0.2);
});

it('holds the horizon and chosen field of view during a reduced motion boost turn', () => {
  const { settings, input, render, step } = cruise();
  input.hold('move_left', true);
  input.hold('boost', true);
  for (let tick = 0; tick < 30; tick++) step();
  expect(render().fov).toBeGreaterThan(settings.fov);
  expect(render().rotation.z).toBeGreaterThan(0);
  settings.reduced = true;
  expect(render().fov).toBe(settings.fov);
  expect(render().rotation.z).toBe(0);
});

it('keeps orbit continuous when a roof and wall force it to change shoulders', () => {
  const player = new Player();
  player.placeAt({ x: 0, y: 0, z: 0, heading: 0, completed: ['act1.departure'] });
  const rig = new FlightCamera(
    [
      { x: 0, y: 0, z: 6, w: 150, h: 32, d: 2 },
      { x: 0, y: 5, z: 0, w: 150, h: 2, d: 150 },
    ],
    [],
    DEFAULT_SETTINGS,
  );
  const camera = new PerspectiveCamera();
  rig.reset(player);
  rig.render(camera, player.pos, 1);
  const prior = camera.quaternion.clone();
  rig.cycle();
  for (let tick = 0; tick < SIM_HZ * 4; tick++) {
    rig.step(player, SIM_DT, 0);
    for (const alpha of [0.5, 1]) {
      rig.render(camera, player.pos, alpha);
      expect(camera.position.z).toBeLessThan(4.36);
      expect(camera.position.y).toBeLessThan(3.36);
      expect(camera.position.length()).toBeGreaterThan(4);
      expect(prior.angleTo(camera.quaternion)).toBeLessThan(0.06);
      prior.copy(camera.quaternion);
    }
  }
});
