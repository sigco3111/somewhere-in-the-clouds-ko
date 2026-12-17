import { Box3, Euler, MathUtils, Quaternion, Vector3 } from 'three/webgpu';
import type { Input } from '../../core/input';
import type { StartRequest } from '../../core/sections';
import { TOUR } from './tour';

export const DOCK = new Vector3(165, -130, -909);
export const TUNING = { cruise: 33, boost: 28, turn: 1.04, pitch: 0.68, thrust: 1.4, radius: 2.4 };
export interface Obstacle {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
}
export interface Body {
  center: Vector3;
  radius: number;
}
export const bearing = (dx: number, dz: number) => Math.atan2(dx, -dz);
export const wrap = (v: number) => Math.atan2(Math.sin(v), Math.cos(v));
const { damp, clamp } = MathUtils;
const tmp = new Vector3();

// Nose, tail and swept wing panels. Rotate these with the airframe so that
// banking over a roof can catch a wing even when the boiler clears it.
const HULL = [
  [0, 0, 0, 1.56],
  [0, 0, -2.37, 1.18],
  [0, 0, 2.42, 1.21],
  [-2.7, 0, -1.22, 1.04],
  [2.7, 0, -1.22, 1.04],
  [-3.88, 0, -0.91, 0.94],
  [3.88, 0, -0.91, 0.94],
  [-4.86, -0.1, -0.54, 0.9],
  [4.86, -0.1, -0.54, 0.9],
] as const;
const CLEARANCE = 6;
type Contact = 'aircraft' | 'structure' | 'ground';

/** East, up, south. Positive bearing turns clockwise from north. */
export class Player {
  readonly pos = new Vector3();
  readonly previous = new Vector3();
  readonly velocity = new Vector3();
  readonly boxes: Box3[];
  readonly forward = new Vector3();
  heading = 0;
  pitch = 0;
  bank = 0;
  speed = 0;
  throttle = 0;
  health = 1;
  steam = 1;
  boosting = false;
  active = false;
  assist = false;
  docked = false;
  cleared = false;
  impact = 0;
  misfire = 0;
  leakSide = 1;
  private leakAge = 0;
  hitId = 0;
  contactKind: Contact = 'structure';
  readonly contactPoint = new Vector3();
  readonly contactNormal = new Vector3();
  contactSpeed = 0;
  contactHeading = 0;
  deathTime = 0;
  cloud = 0;
  repair = 0;
  elapsed = 0;
  steerX = 0;
  steerY = 0;
  turnRate = 0;
  outside = false;
  cooling = false;
  launching = false;
  private waypoint = -1;
  private firstSection = false;
  private readonly launch = new Vector3();
  private launchHeading = 0;
  private readonly respawn = new Vector3();
  private safeHeading = 0;
  private safeTime = 0;
  private escapeHeading = 0;
  private escapeTime = 0;
  private readonly surfaces: Box3[];
  private readonly traffic;
  private readonly angles = new Euler(0, 0, 0, 'YXZ');
  private readonly orientation = new Quaternion();
  private readonly sample = new Vector3();
  private readonly nearest = new Vector3();
  private readonly normal = new Vector3();
  private depth = 0;
  private surfaceSpeed = 0;
  constructor(
    boxes: Obstacle[] = [],
    bodies: Body[] = [],
    private tuning = TUNING,
  ) {
    this.surfaces = boxes.map((b) =>
      new Box3().setFromCenterAndSize(new Vector3(b.x, b.y, b.z), new Vector3(b.w, b.h, b.d)),
    );
    this.boxes = this.surfaces.map((b) => b.clone().expandByScalar(tuning.radius));
    this.traffic = bodies.map((body) => ({
      body,
      last: body.center.clone(),
      velocity: new Vector3(),
    }));
  }
  get dead() {
    return this.health <= 0;
  }
  get x() {
    return this.pos.x;
  }
  get distance() {
    return this.pos.distanceTo(DOCK);
  }
  get canTour() {
    return this.firstSection && this.elapsed === 0;
  }
  get touring() {
    return this.waypoint >= 0;
  }
  get destination() {
    return TOUR[this.waypoint]?.position ?? DOCK;
  }
  get leg() {
    return TOUR[this.waypoint]?.label ?? '브래스윅 부두에 착륙';
  }
  private cancelAssist() {
    this.assist = false;
    this.waypoint = -1;
  }
  placeAt(s: StartRequest) {
    this.firstSection = s.completed.length === 0;
    this.launch.set(Number(s.x), Number(s.y), Number(s.z));
    this.launchHeading = Number(s.heading);
    this.cleared = false;
    this.reset(this.launch, this.launchHeading);
    this.elapsed = 0;
  }
  retry() {
    // Shipping lanes keep moving during the wreck sequence. A once-clear
    // checkpoint may now be inside the liner.
    if (this.clear(this.respawn, CLEARANCE + 4)) this.reset(this.respawn, this.safeHeading);
    else if (this.cleared) this.reset(DOCK, Math.PI);
    else this.reset(this.launch, this.launchHeading);
  }
  private reset(point: Vector3, heading: number) {
    this.pos.copy(point);
    this.previous.copy(this.pos);
    this.respawn.copy(this.pos);
    this.safeHeading = this.heading = heading;
    this.velocity.setScalar(0);
    this.forward.set(Math.sin(heading), 0, -Math.cos(heading));
    this.speed = this.bank = this.pitch = this.turnRate = this.throttle = 0;
    this.steerX = this.steerY = this.cloud = this.safeTime = 0;
    this.health = this.steam = 1;
    this.active = this.boosting = this.cooling = this.outside = false;
    this.docked = this.launching = false;
    this.deathTime = this.repair = this.impact = this.escapeTime = 0;
    this.misfire = this.leakAge = 0;
    this.leakSide = 1;
    this.contactNormal.setScalar(0);
    this.contactPoint.setScalar(0);
    this.contactSpeed = this.contactHeading = this.escapeHeading = 0;
    this.elapsed = 1.65;
    for (const { body, last } of this.traffic) last.copy(body.center);
    this.cancelAssist();
  }
  step(dt: number, input: Input, t: number, sensitivity = 1) {
    this.previous.copy(this.pos);
    this.impact = Math.max(0, this.impact - dt * 1.6);
    this.repair = Math.max(0, this.repair - dt);
    if (this.dead) {
      this.deathTime += dt;
      this.pos.addScaledVector(this.velocity, dt);
      this.velocity.multiplyScalar(Math.exp(-4.2 * dt));
      this.speed = this.velocity.length();
      this.pitch = damp(this.pitch, -0.23, 3.2, dt);
      this.bank = damp(this.bank, this.bank < 0 ? -0.43 : 0.43, 2.4, dt);
      return;
    }
    for (const { body, last, velocity } of this.traffic) {
      velocity
        .subVectors(body.center, last)
        .multiplyScalar(1 / dt)
        .clampLength(0, 55);
      last.copy(body.center);
    }
    // The wrench also works with the motor idling on the mooring.
    if (input.justPressed('repair') && this.repair === 0 && this.health < 1) {
      this.health = Math.min(1, this.health + 0.45);
      this.repair = 12;
    }
    const steer = clamp(input.axis('move_left', 'move_right') + this.steerX, -1, 1);
    const climb = clamp(input.axis('move_down', 'move_up') + this.steerY, -1, 1);
    const thrust = input.axis('slow', 'accelerate');
    const guide = input.justPressed('interact');
    if (input.justPressed('tour') && this.canTour) {
      this.waypoint = 0;
      this.assist = true;
    }
    if (guide && !this.cleared) {
      if (this.assist) this.cancelAssist();
      else if (!this.docked) this.assist = true;
    }
    if (steer || climb || thrust || input.isDown('boost')) this.cancelAssist();
    if (!this.active) {
      const requested = this.assist || thrust > 0 || steer || climb || input.isDown('boost');
      if (this.docked) {
        // Turn on the mooring before releasing, even for an immediate tap on launch.
        if (requested) this.launching = true;
        if (!this.launching) {
          this.pos.lerp(DOCK, 1 - Math.exp(-dt * 1.1));
          this.bank = damp(this.bank, 0, 3.5, dt);
          this.pitch = damp(this.pitch, 0, 2.6, dt);
          this.steam = Math.min(1, this.steam + dt * 0.25);
          return;
        }
        const angle = wrap(Math.PI - this.heading);
        this.heading = wrap(this.heading + clamp(angle, -1.9 * dt, 1.9 * dt));
        this.pitch = damp(this.pitch, 0.08, 4, dt);
        this.bank = this.turnRate = 0;
        if (Math.abs(angle) > 0.04) return;
        this.launching = false;
      } else if (!requested) return;
      this.active = true;
      this.docked = false;
      this.throttle = 0.68;
    }
    this.elapsed += dt;
    const { pos, tuning } = this;
    const next = TOUR[this.waypoint];
    if (next && pos.distanceToSquared(next.position) < next.radius ** 2) this.waypoint++;
    const destination = this.destination;
    const dist = pos.distanceTo(destination);
    const dx = destination.x - pos.x,
      dz = destination.z - pos.z;
    const away = Math.hypot(pos.x, pos.z + 600);
    this.outside = away > 2500 || pos.y > 540 || pos.y < -540;
    const back = away > 2700;
    const course = back ? bearing(-pos.x, -600 - pos.z) : bearing(dx, dz);
    const delta = wrap(course - this.heading);
    const auto = back || this.assist;
    const turn = auto ? clamp(delta * 2.7, -1, 1) : steer * sensitivity;
    this.escapeTime = Math.max(0, this.escapeTime - dt);
    const recoil = MathUtils.smoothstep(this.escapeTime, 0, 0.47);
    this.turnRate = damp(this.turnRate, turn * tuning.turn, 6.8, dt);
    const yaw = clamp(wrap(this.escapeHeading - this.heading) * 4, -2.8, 2.8) * recoil;
    this.heading = wrap(this.heading + dt * (this.turnRate + yaw));
    this.bank = damp(this.bank, clamp(-this.turnRate * 0.8 - yaw * 0.17, -1.1, 1.1), 4.7, dt);
    let target = climb * sensitivity * tuning.pitch;
    if (this.assist)
      target = clamp(Math.atan2(destination.y - pos.y, Math.hypot(dx, dz)), -0.75, 0.75);
    // Let the outer wind build as the courier enters the lower cloud deck.
    const wind = MathUtils.smoothstep(Math.abs(pos.y), 540, 585);
    target = MathUtils.lerp(target, -Math.sign(pos.y) * 0.6, wind);
    if (Math.abs(this.contactNormal.y) > 0.4)
      target = MathUtils.lerp(target, this.contactNormal.y * 0.58, recoil);
    this.pitch = damp(this.pitch, target, 3.8, dt);
    // Both the piston sound and the side vent follow the same uneven double beat.
    // A pressure loss is cosmetic here. Thrust already falls with hull integrity.
    if (this.health < 0.7 && this.repair < 11.6) {
      this.leakAge = (this.leakAge + dt) % 1.37;
      const kick = (this.leakAge - 0.43) / 0.128;
      const stutter = (this.leakAge - 0.89) / 0.078;
      this.misfire =
        (1 - MathUtils.smoothstep(this.health, 0.44, 0.7)) *
        (Math.exp(-kick * kick) + 0.78 * Math.exp(-stutter * stutter));
    } else {
      this.misfire = this.leakAge = 0;
    }
    if (this.assist)
      this.throttle =
        (destination === DOCK ? Math.min(0.91, Math.max(0.18, dist / 160)) : 0.91) *
        (Math.abs(delta) > 0.88 ? 0.27 : 1);
    else this.throttle = clamp(this.throttle + thrust * dt * 0.61, 0.07, 1);
    this.boosting = !this.impact && !this.cooling && input.isDown('boost') && this.steam > 0;
    this.steam = clamp(this.steam + dt * (this.boosting ? -0.19 : 0.079), 0, 1);
    if (this.steam <= 0) this.cooling = true;
    if (this.steam > 0.25) this.cooling = false;
    const desired =
      (tuning.cruise * this.throttle + (this.boosting ? tuning.boost : 0)) *
      (0.67 + 0.33 * this.health);
    this.speed = damp(this.speed, desired, tuning.thrust, dt);
    this.forward.set(
      Math.sin(this.heading) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      -Math.cos(this.heading) * Math.cos(this.pitch),
    );
    const grip = MathUtils.lerp(5.7, 1.5, recoil);
    this.velocity.lerp(tmp.copy(this.forward).multiplyScalar(this.speed), 1 - Math.exp(-dt * grip));
    this.velocity.x += Math.sin(t * 0.73) * dt * 1.8;
    this.velocity.y += Math.sin(t * 7.7) * dt * this.cloud * 8;
    // Travel less than one wingtip radius per substep, even under boost.
    const n = Math.max(1, Math.ceil((this.velocity.length() * dt) / 0.85));
    for (let i = 0; i < n; i++) {
      pos.addScaledVector(this.velocity, dt / n);
      const contact = this.findContact(pos);
      if (contact) {
        this.deflect(contact);
        return;
      }
    }
    if (
      !this.escapeTime &&
      t - this.safeTime > 3 &&
      this.speed > 8 &&
      !this.outside &&
      this.clear(pos, 14) &&
      this.clear(tmp.copy(pos).addScaledVector(this.forward, 24), 17)
    ) {
      this.safeTime = t;
      this.respawn.copy(this.previous);
      this.safeHeading = this.heading;
    }
    if (
      destination === DOCK &&
      this.distance < 8 &&
      this.speed < 15 &&
      !this.cleared &&
      !this.impact
    ) {
      this.cancelAssist();
      this.docked = true;
      this.cleared = true;
      this.active = this.boosting = false;
      this.misfire = 0;
      this.velocity.setScalar(0);
      this.speed = this.throttle = 0;
      this.respawn.copy(DOCK);
      this.safeHeading = Math.PI;
    }
  }
  private clear(v: Vector3, radius: number) {
    for (const box of this.surfaces) if (box.distanceToPoint(v) < radius) return false;
    for (const { body } of this.traffic)
      if (body.center.distanceToSquared(v) < (body.radius + radius) ** 2) return false;
    return true;
  }

  collides(v: Vector3) {
    return this.findContact(v) !== null;
  }

  private findContact(pos: Vector3): Contact | null {
    const { sample, nearest, normal } = this;
    this.orientation.setFromEuler(this.angles.set(this.pitch, -this.heading, this.bank));
    for (const box of this.surfaces) {
      if (box.distanceToPoint(pos) > CLEARANCE) continue;
      for (const [x, y, z, r] of HULL) {
        sample.set(x, y, z).applyQuaternion(this.orientation).add(pos);
        box.clampPoint(sample, nearest);
        const distance = normal.subVectors(sample, nearest).length();
        if (distance >= r) continue;
        if (distance > 0) normal.divideScalar(distance);
        else normal.copy(this.forward).negate();
        this.depth = r - distance;
        this.surfaceSpeed = 0;
        return normal.y > 0.68 ? 'ground' : 'structure';
      }
    }
    for (const { body, velocity } of this.traffic) {
      if (body.center.distanceToSquared(pos) > (body.radius + CLEARANCE) ** 2) continue;
      for (const [x, y, z, r] of HULL) {
        sample.set(x, y, z).applyQuaternion(this.orientation).add(pos);
        const distance = normal.subVectors(sample, body.center).length();
        if (distance >= body.radius + r) continue;
        if (distance > 0) normal.divideScalar(distance);
        else normal.copy(this.forward).negate();
        nearest.copy(body.center).addScaledVector(normal, body.radius);
        this.depth = body.radius + r - distance;
        this.surfaceSpeed = velocity.dot(normal);
        return 'aircraft';
      }
    }
    return null;
  }

  private deflect(kind: Contact) {
    const { velocity, normal, surfaceSpeed, depth } = this;
    const closing = Math.max(0, surfaceSpeed - velocity.dot(normal));
    this.pos.addScaledVector(normal, depth + 0.08);
    // Keep tangential momentum on grazes and push with moving obstacles.
    velocity.addScaledVector(normal, closing);
    if (this.impact) return;
    this.contactNormal.copy(normal);
    this.contactPoint.copy(this.nearest);
    this.contactSpeed = this.speed;
    this.contactKind = kind;
    this.contactHeading = this.heading;
    const gap = tmp.subVectors(this.contactPoint, this.pos);
    this.leakSide = gap.x * Math.cos(this.heading) + gap.z * Math.sin(this.heading) < 0 ? -1 : 1;
    this.misfire = this.leakAge = 0;
    this.hitId++;
    this.impact = 1;
    this.cancelAssist();
    this.boosting = false;

    const severity = clamp(closing / 50, 0, 1);
    this.health = Math.max(0, this.health - (0.06 + severity * (0.27 + 0.7 * severity)));
    velocity.multiplyScalar(0.84).addScaledVector(normal, 4 + closing * 0.54);
    this.throttle = this.dead ? 0 : 0.16;
    if (this.dead) {
      this.active = false;
      this.velocity.clampLength(0, 13);
    }
    this.speed = velocity.length();
    // Slew away from a wall over a second. A deck strike pitches up
    // instead, leaving the pilot on course.
    const delta = wrap(bearing(normal.x, normal.z) - this.heading);
    const correction = Math.sign(delta) * Math.max(0, Math.abs(delta) - 1.11);
    this.escapeHeading = this.heading + (Math.abs(normal.y) > 0.68 ? 0 : correction);
    this.escapeTime = 1.16;
  }
}
