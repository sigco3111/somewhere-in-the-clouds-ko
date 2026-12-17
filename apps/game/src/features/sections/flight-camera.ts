import { MathUtils, type PerspectiveCamera, Vector3 } from 'three/webgpu';
import type { Settings } from '../../core/settings';
import { type Body, DOCK, type Obstacle, type Player, wrap } from '../player/player';
import { CameraClearance } from './camera-clearance';

const { clamp, lerp, smoothstep } = MathUtils;
const OPEN_DURATION = 1.65;
const OPENING = new Vector3(2.9, 2.37, 10.3);
const OPEN_YAW = -Math.atan2(OPENING.x, OPENING.z);
const OPEN_PITCH = Math.atan2(OPENING.y, Math.hypot(OPENING.x, OPENING.z)) - 0.07;

/** Analytic critical damping. The velocity survives a change of target or view. */
class Spring {
  value = 0;
  private velocity = 0;

  follow(goal: number, frequency: number, dt: number) {
    if (!dt) {
      this.velocity = 0;
      this.value = goal;
    } else {
      const error = this.value - goal;
      const rate = this.velocity + frequency * error;
      const decay = Math.exp(-frequency * dt);
      this.value = goal + (error + rate * dt) * decay;
      this.velocity = (this.velocity - frequency * rate * dt) * decay;
    }
    return this.value;
  }
}

class View {
  readonly offset = new Vector3();
  yawTrim = 0;
  pitchTrim = 0;
  roll = 0;
  zoom = 0;
}

/** Track the courier without lagging its translation. All history is advanced
 * by the flight clock, including obstacle recovery and camera switches. */
export class FlightCamera {
  private readonly clearance: CameraClearance;
  private readonly yaw = new Spring();
  private readonly pitch = new Spring();
  private readonly bank = new Spring();
  private readonly shoulder = new Spring();
  private readonly radius = new Spring();
  private readonly lift = new Spring();
  private readonly speed = new Spring();
  private readonly approach = new Spring();
  private previous = new View();
  private current = new View();
  private mode = 0;
  private target = 0;
  private heading = 0;
  private openingTime = 0;
  overhead = 0;

  constructor(
    boxes: Obstacle[],
    private readonly traffic: Body[],
    private readonly settings: Settings,
    private readonly touch = false,
  ) {
    this.clearance = new CameraClearance(boxes, traffic);
  }

  reset(p: Player) {
    this.clearance.reset();
    this.mode = 0;
    this.heading = this.target = p.heading;
    this.openingTime = p.canTour ? 0 : OPEN_DURATION;
    this.overhead = 0;
    this.step(p, 0, 0);
    this.previous.offset.copy(this.current.offset);
    this.previous.yawTrim = this.current.yawTrim;
    this.previous.pitchTrim = this.current.pitchTrim;
    this.previous.roll = this.current.roll;
    this.previous.zoom = this.current.zoom;
  }

  cycle() {
    this.mode = (this.mode + 1) % 3;
    // Choose the arc just once. Recomputing it near a half-turn can send
    // the camera back around the other side of a moving aircraft.
    this.target = this.yaw.value;
    if (this.mode !== 1) this.target += wrap(this.heading - this.target);
    return this.mode === 1 ? '회전 시점' : this.mode === 2 ? '근접 추적 시점' : '추적 시점';
  }

  step(p: Player, dt: number, boost: number) {
    const view = this.previous;
    this.previous = this.current;
    this.current = view;
    const orbit = this.mode === 1;
    const chase = this.mode === 0;
    const reduced = this.settings.reduced;
    this.target += orbit ? dt * 0.32 : wrap(p.heading - this.heading);
    this.heading = p.heading;
    // The aircraft already has a turn response. Feeding its instantaneous
    // turn rate into yaw would pull the view backwards on a short tap.
    const error = clamp(this.target - this.yaw.value, -0.36, 0.36);
    const theta = this.yaw.follow(dt ? this.yaw.value + error : this.target, 17, dt);
    const sin = Math.sin(theta);
    const cos = Math.cos(theta);
    const speed = this.speed.follow(p.speed, 11, dt);
    const spent = smoothstep(p.deathTime, 0, 0.95);
    const recoil = Math.sin((1 - p.impact) * 11) * p.impact ** 2;
    const side = this.shoulder.follow(chase ? 1 : 0, 9, dt);
    const range = this.radius.follow(
      chase ? 15.9 + speed * 0.065 + spent * 5 : orbit ? 13.5 : 10.7,
      9,
      dt,
    );

    // Descend under a crossing keel before its outriggers reach the lens.
    let keel = 0;
    for (const body of this.traffic) {
      if (body.radius < 4) continue;
      const gap = body.center.y - p.pos.y;
      if (gap < 0 || gap > body.radius + 21) continue;
      const distance = Math.hypot(body.center.x - p.pos.x, body.center.z - p.pos.z);
      keel = Math.max(
        keel,
        smoothstep(gap, 0, 6) *
          (1 - smoothstep(gap - body.radius, 4, 12)) *
          (1 - smoothstep(distance - body.radius, 8, 39)),
      );
    }
    this.overhead = this.lift.follow(keel, keel > this.overhead ? 16 : 9, dt);
    // At low approach speed, lift the lens to keep the ring in view.
    const ahead = (DOCK.x - p.pos.x) * sin - (DOCK.z - p.pos.z) * cos;
    const landing =
      p.cleared || p.touring || orbit
        ? 0
        : smoothstep(ahead, 0, 10) *
          (1 - smoothstep(p.distance, 42, 84)) *
          smoothstep(p.pos.y - DOCK.y, 9, 31) *
          (1 - smoothstep(speed, 2, 27)) *
          (1 - this.overhead) *
          (1 - spent);
    const approach = this.approach.follow(landing, 14, dt);
    const tilt = this.pitch.follow(
      orbit ? 0.08 : lerp(p.pitch * 0.79, -0.78, approach),
      orbit || p.impact ? 8 : 15,
      dt,
    );
    const back = range * Math.cos(tilt);
    const right = side * 6.6;
    const eye = view.offset.set(
      -sin * back + cos * right,
      lerp(4.4 + 2.1 * side - Math.sin(tilt) * range, -8.1, this.overhead),
      cos * back + sin * right,
    );
    // A view change also releases the opening shot, even before takeoff.
    if (this.openingTime > 0 || p.active || !chase)
      this.openingTime = Math.min(OPEN_DURATION, this.openingTime + dt);
    const blend = smoothstep(this.openingTime, 0, OPEN_DURATION);
    if (blend < 1) eye.lerp(OPENING, 1 - blend);
    const length = eye.length();
    eye.add(p.pos);
    this.clearance.solve(p.pos, eye, dt);
    eye.sub(p.pos);
    // Keep a deliberate off-centre composition in open air. Recenter
    // when the eye is forced close to a wall or swings around a corner.
    const framing = smoothstep(eye.length() / length, 0.42, 0.95);
    const bump =
      !reduced && p.contactKind === 'ground'
        ? 0.06 * Math.sin(Math.PI * smoothstep(p.impact, 0, 1))
        : 0;
    view.yawTrim = lerp(OPEN_YAW, side * 0.144 - Math.atan2(right, back), blend) * framing;
    view.pitchTrim =
      lerp(OPEN_PITCH, 0.124 + side * (0.035 - 0.16 * approach) - bump, blend) * framing;
    view.roll = this.bank.follow(p.bank * 0.067, 11, dt) + recoil * 0.031;
    view.zoom = speed * 0.055 + boost * 4.3 - recoil * 2.1;
  }

  render(camera: PerspectiveCamera, focus: Vector3, alpha: number) {
    const a = this.previous;
    const b = this.current;
    const eye = camera.position.lerpVectors(a.offset, b.offset, alpha).add(focus);
    this.clearance.clip(focus, eye, alpha);
    const dx = eye.x - focus.x;
    const dz = eye.z - focus.z;
    // On a narrow viewport preserve the wingspan and bring the fuselage
    // back towards the centre. Leave the collision-tested eye untouched.
    const aspect = this.touch ? camera.aspect : 16 / 9;
    const wide = smoothstep(aspect, 0.68, 1.56);
    camera.rotation.set(
      Math.atan2(focus.y - eye.y, Math.hypot(dx, dz)) + lerp(a.pitchTrim, b.pitchTrim, alpha),
      Math.atan2(dx, dz) + lerp(a.yawTrim, b.yawTrim, alpha) * wide,
      this.settings.reduced ? 0 : lerp(a.roll, b.roll, alpha),
      'YXZ',
    );
    const fov = this.settings.fov + (this.settings.reduced ? 0 : lerp(a.zoom, b.zoom, alpha));
    camera.fov = fov;
    if (aspect < 1.5) {
      const span = Math.tan(MathUtils.degToRad(fov / 2)) * (1.5 / aspect);
      camera.fov = Math.min(115, MathUtils.radToDeg(2 * Math.atan(span)));
    }
  }
}
