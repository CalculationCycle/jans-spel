// Trafiken: bilar, limousiner och bussar som kör runt på stadens gator.
// De håller till höger, svänger slumpvis i korsningarna och stannar för hinder.
import * as THREE from 'three';
import { toon, lacquer, glass, ink, box } from './style.js';
import { Bus, BUS_TYPES } from './buses.js';

const LANE = 3.3; // avstånd från gatans mitt till körfältets mitt
const CAR_COLORS = [0xd8362a, 0x2f7fd1, 0xf2c230, 0x3fae5a, 0xf4f0e8, 0x8e4fd0, 0xff8a3c, 0x2b2733, 0x16a892];

function wheels(g, len, width, r) {
  for (const sx of [1, -1]) for (const sz of [1, -1]) {
    const w = ink(new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.26, 12), toon(0x1d1a24)), 0.03);
    w.rotation.z = Math.PI / 2;
    w.position.set(sx * (width / 2 - 0.05), r, sz * len * 0.32);
    g.add(w);
  }
}

function makeCar(color, len = 4.4, limo = false) {
  const g = new THREE.Group(), W = 1.85;
  const paint = lacquer(color);
  const body = ink(box(W, 0.62, len, paint, 0, 0.62, 0), 0.05);
  body.castShadow = true;
  g.add(body);
  const cabinLen = limo ? len * 0.72 : len * 0.5, cz = limo ? -0.1 : -0.25;
  g.add(box(W - 0.14, 0.5, cabinLen, glass, 0, 1.15, cz)); // rutorna
  g.add(ink(box(W - 0.2, 0.09, cabinLen - 0.25, paint, 0, 1.44, cz), 0.03)); // taket
  const pillars = limo ? 6 : 2;
  for (let k = 0; k <= pillars; k++) {
    g.add(box(W - 0.1, 0.5, 0.1, paint, 0, 1.15, cz - cabinLen / 2 + 0.3 + (k * (cabinLen - 0.6)) / pillars));
  }
  for (const sx of [1, -1]) {
    g.add(box(0.4, 0.16, 0.08, new THREE.MeshStandardMaterial({ color: 0xfff2a8, emissive: 0xfff2a8, emissiveIntensity: 0.7 }), sx * 0.6, 0.7, len / 2 + 0.01));
    g.add(box(0.4, 0.16, 0.08, toon(0xe0322b), sx * 0.6, 0.72, -len / 2 - 0.01));
  }
  if (limo) g.add(box(0.06, 0.5, 0.06, toon(0xc9c6d2), 0.5, 1.75, len * 0.3)); // antenn
  wheels(g, len, W, 0.33);
  return g;
}

export class Traffic {
  /** roads: { cols, rows, nodeX(j), nodeZ(i), vertical(j, i) } */
  constructor(group, roads, count, rnd) {
    this.roads = roads;
    this.rnd = rnd;
    this.cars = [];
    for (let k = 0; k < count; k++) {
      const kind = k % 7 === 1 ? 'limo' : k % 7 === 4 ? 'bus' : 'car';
      let mesh, len, bus = null;
      if (kind === 'bus') {
        bus = new Bus(BUS_TYPES[k % 2 ? 0 : 2]); // minibuss eller stadsbuss
        bus.addTo(group);
        len = bus.type.frontEnd + bus.type.rear;
      } else {
        len = kind === 'limo' ? 9.5 : 4.2 + rnd() * 0.6;
        mesh = makeCar(kind === 'limo' ? [0x16111f, 0xf4f0e8, 0xff7ab8][k % 3] : CAR_COLORS[Math.floor(rnd() * CAR_COLORS.length)], len, kind === 'limo');
        group.add(mesh);
      }
      const a = [Math.floor(rnd() * (roads.cols + 1)), Math.floor(rnd() * (roads.rows + 1))];
      const b = this.next(null, a);
      const car = { kind, mesh, bus, len, a, b, c: null, speed: 0, top: (kind === 'car' ? 9 : 7) + rnd() * 3, wait: 0, honk: 0 };
      car.c = this.next(a, b);
      // Börja en bit in på gatan, i rätt körfält.
      const [ax, az] = this.pos(a), [bx, bz] = this.pos(b);
      const d = Math.hypot(bx - ax, bz - az), t = 14 + rnd() * (d - 28);
      car.heading = Math.atan2(bx - ax, bz - az);
      car.x = ax + ((bx - ax) / d) * t - Math.cos(car.heading) * LANE;
      car.z = az + ((bz - az) / d) * t + Math.sin(car.heading) * LANE;
      this.cars.push(car);
    }
  }

  pos([j, i]) { return [this.roads.nodeX(j), this.roads.nodeZ(i)]; }

  /** Välj nästa korsning från `to`, helst inte tillbaka samma väg. */
  next(from, to) {
    const { cols, rows, vertical } = this.roads, [j, i] = to;
    const options = [];
    if (j > 0) options.push([j - 1, i]);
    if (j < cols) options.push([j + 1, i]);
    if (i > 0 && vertical(j, i - 1)) options.push([j, i - 1]);
    if (i < rows && vertical(j, i)) options.push([j, i + 1]);
    const onward = options.filter((o) => !from || o[0] !== from[0] || o[1] !== from[1]);
    const list = onward.length ? onward : options;
    return list[Math.floor(this.rnd() * list.length)];
  }

  /** Punkt i höger körfält, `t` meter från korsning a mot b. */
  lanePoint(a, b, t) {
    const [ax, az] = this.pos(a), [bx, bz] = this.pos(b);
    const d = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / d, uz = (bz - az) / d;
    return [ax + ux * t - uz * LANE, az + uz * t + ux * LANE, d]; // höger om färdriktningen
  }

  /** obstacles: cirklar { x, z, r } för spelarens buss. Returnerar bilar som tutar. */
  update(dt, obstacles) {
    const honks = [];
    for (const car of this.cars) {
      const [ax, az] = this.pos(car.a), [bx, bz] = this.pos(car.b);
      const d = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / d, uz = (bz - az) / d;
      let t = (car.x - ax) * ux + (car.z - az) * uz;
      if (t >= d - 1) { // förbi korsningen: nästa gata
        car.a = car.b; car.b = car.c; car.c = this.next(car.a, car.b);
        continue;
      }
      // Sikta på en punkt en bit fram i körfältet (runt hörnet om gatan tar slut).
      const ahead = t + 7;
      const [tx, tz] = ahead <= d - 7 ? this.lanePoint(car.a, car.b, ahead) : this.lanePoint(car.b, car.c, Math.max(7, ahead - d + 7));
      const want = Math.atan2(tx - car.x, tz - car.z);
      let err = Math.atan2(Math.sin(want - car.heading), Math.cos(want - car.heading));
      car.heading += Math.max(-1.6 * dt, Math.min(1.6 * dt, err)) * Math.min(1, car.speed / 2 + 0.2);

      // Stanna för det som är i vägen: spelarens buss och annan trafik.
      const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
      let blocked = false, byPlayer = false;
      const check = (ox, oz, r, player) => {
        const dx = ox - car.x, dz = oz - car.z;
        const fwd = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
        if (fwd > 0 && fwd < car.len / 2 + 7 + r && side < 1.5 + r) { blocked = true; byPlayer ||= player; }
      };
      for (const o of obstacles) check(o.x, o.z, o.r, true);
      if (car.wait < 7) for (const other of this.cars) if (other !== car) check(other.x, other.z, other.len / 2.5, false);
      car.wait = blocked && car.speed < 0.5 ? car.wait + dt : car.wait > 7 ? car.wait + dt : 0;
      if (car.wait > 9) car.wait = 0; // kröp förbi en låsning, börja om
      car.honk -= dt;
      if (blocked && byPlayer && car.speed < 0.5 && car.honk <= 0) { car.honk = 2.5 + this.rnd() * 2; honks.push(car); }

      const target = blocked ? 0 : Math.abs(err) > 0.35 ? 4 : car.top;
      car.speed += Math.max(-14 * dt, Math.min(4 * dt, target - car.speed));
      car.x += fx * car.speed * dt;
      car.z += fz * car.speed * dt;
      if (car.bus) {
        const back = (car.bus.type.frontEnd - car.bus.type.rear) / 2; // bussens origo är bakaxeln
        car.bus.place(car.x - fx * back, car.z - fz * back, car.heading);
      } else {
        car.mesh.position.set(car.x, 0, car.z);
        car.mesh.rotation.y = car.heading;
      }
    }
    return honks;
  }

  /** Cirklar för krockar med spelarens buss. */
  circles() {
    const out = [];
    for (const car of this.cars) {
      const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
      const n = Math.max(2, Math.round(car.len / 2.2));
      for (let k = 0; k < n; k++) {
        const o = -car.len / 2 + 1.1 + (k * (car.len - 2.2)) / (n - 1);
        out.push({ x: car.x + fx * o, z: car.z + fz * o, r: car.kind === 'bus' ? 1.3 : 1.05 });
      }
    }
    return out;
  }
}
