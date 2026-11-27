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

const INSET = 7; // körfälten börjar och slutar där korsningen tar vid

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
      const start = [Math.floor(rnd() * (roads.cols + 1)), Math.floor(rnd() * (roads.rows + 1))];
      const car = { kind, mesh, bus, len, route: [start], piece: null, s: 0, speed: 0, top: (kind === 'car' ? 9 : 7) + rnd() * 3, wait: 0, honk: 0 };
      this.extend(car);
      car.piece = this.lane(car.route[0], car.route[1]);
      car.s = rnd() * car.piece.len * 0.8;
      this.place(car, true);
      this.cars.push(car);
    }
  }

  pos([j, i]) { return [this.roads.nodeX(j), this.roads.nodeZ(i)]; }

  neighbours([j, i]) {
    const { cols, rows, vertical } = this.roads, out = [];
    if (j > 0) out.push([j - 1, i]);
    if (j < cols) out.push([j + 1, i]);
    if (i > 0 && vertical(j, i - 1)) out.push([j, i - 1]);
    if (i < rows && vertical(j, i)) out.push([j, i + 1]);
    return out;
  }

  /** Ge bilen ett nytt mål någonstans i staden och lägg kortaste vägen dit sist i rutten. */
  extend(car) {
    const { cols, rows } = this.roads, key = (n) => n[0] * 100 + n[1];
    const from = car.route.at(-1), prev = car.route.at(-2);
    let goal;
    do { goal = [Math.floor(this.rnd() * (cols + 1)), Math.floor(this.rnd() * (rows + 1))]; }
    while (Math.abs(goal[0] - from[0]) + Math.abs(goal[1] - from[1]) < 2);
    // Bredden-först från där rutten slutar. Vänd inte tvärt om det går att undvika.
    const cameFrom = new Map([[key(from), null]]);
    const queue = [from];
    while (queue.length) {
      const n = queue.shift();
      if (key(n) === key(goal)) break;
      let next = this.neighbours(n);
      if (n === from && prev && next.length > 1) next = next.filter((m) => key(m) !== key(prev));
      for (const m of next.sort(() => this.rnd() - 0.5)) if (!cameFrom.has(key(m))) { cameFrom.set(key(m), n); queue.push(m); }
    }
    const path = [];
    for (let n = goal; n && key(n) !== key(from); n = cameFrom.get(key(n))) path.unshift(n);
    car.route.push(...(path.length ? path : [this.neighbours(from)[0]]));
  }

  /** Höger körfält mellan två korsningar. */
  lane(a, b) {
    const [ax, az] = this.pos(a), [bx, bz] = this.pos(b);
    const d = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / d, uz = (bz - az) / d;
    const ox = -uz * LANE, oz = ux * LANE; // höger om färdriktningen
    return {
      turn: false, len: d - INSET * 2, ux, uz,
      x0: ax + ux * INSET + ox, z0: az + uz * INSET + oz,
      x1: bx - ux * INSET + ox, z1: bz - uz * INSET + oz,
    };
  }

  /** Båge genom korsningen, från ett körfält till nästa. */
  turn(from, to) {
    const cross = from.ux * to.uz - from.uz * to.ux;
    let cx, cz;
    if (Math.abs(cross) > 0.01) { // sväng: styrpunkten är där körfältens linjer möts
      const t = ((to.x0 - from.x1) * to.uz - (to.z0 - from.z1) * to.ux) / cross;
      cx = from.x1 + from.ux * t; cz = from.z1 + from.uz * t;
    } else if (from.ux * to.ux + from.uz * to.uz > 0) { // rakt fram
      cx = (from.x1 + to.x0) / 2; cz = (from.z1 + to.z0) / 2;
    } else { // återvändsgränd: vänd runt
      cx = (from.x1 + to.x0) / 2 + from.ux * 9; cz = (from.z1 + to.z0) / 2 + from.uz * 9;
    }
    const len = Math.hypot(cx - from.x1, cz - from.z1) + Math.hypot(to.x0 - cx, to.z0 - cz);
    return { turn: true, len: Math.max(1, len), x0: from.x1, z0: from.z1, cx, cz, x1: to.x0, z1: to.z0, next: to };
  }

  /** Sätt bilen på sin plats längs banan. */
  place(car, snap = false) {
    const p = car.piece, t = Math.min(1, car.s / p.len);
    let x, z, dx, dz;
    if (p.turn) {
      const u = 1 - t;
      x = u * u * p.x0 + 2 * u * t * p.cx + t * t * p.x1;
      z = u * u * p.z0 + 2 * u * t * p.cz + t * t * p.z1;
      dx = u * (p.cx - p.x0) + t * (p.x1 - p.cx);
      dz = u * (p.cz - p.z0) + t * (p.z1 - p.cz);
    } else {
      x = p.x0 + (p.x1 - p.x0) * t; z = p.z0 + (p.z1 - p.z0) * t;
      dx = p.ux; dz = p.uz;
    }
    car.x = x; car.z = z;
    const want = Math.atan2(dx, dz);
    car.heading = snap ? want : want; // riktningen följer banan exakt
  }

  /** obstacles: cirklar { x, z, r } för spelarens buss. Returnerar bilar som tutar. */
  update(dt, obstacles) {
    const honks = [];
    for (const car of this.cars) {
      // Stanna för det som är i vägen: spelarens buss och annan trafik.
      const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
      let blocked = false, byPlayer = false;
      const check = (ox, oz, r, player) => {
        const dx = ox - car.x, dz = oz - car.z;
        const fwd = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
        if (fwd > 0 && fwd < car.len / 2 + 6 + r && side < 1.4 + r) { blocked = true; byPlayer ||= player; }
      };
      car.yield = Math.max(0, (car.yield ?? 0) - dt); // släpper fram spelarens buss en stund
      if (!car.yield) for (const o of obstacles) check(o.x, o.z, o.r, true);
      if (car.wait < 6) for (const other of this.cars) if (other !== car) check(other.x, other.z, other.len / 2.5, false);
      car.wait = blocked && car.speed < 0.5 ? car.wait + dt : car.wait >= 6 ? car.wait + dt : 0;
      if (car.wait > 8) car.wait = 0; // kröp förbi en låsning, börja om
      car.honk -= dt;
      if (blocked && byPlayer && car.speed < 0.5 && car.honk <= 0) { car.honk = 2.5 + this.rnd() * 2; honks.push(car); }

      // Sakta in i svängar och strax före korsningar.
      const nearEnd = !car.piece.turn && car.piece.len - car.s < 9;
      car.hurry = Math.max(0, (car.hurry ?? 0) - dt); // skyndar på efter en tuta
      const target = blocked ? 0 : (car.piece.turn ? 4.5 : nearEnd ? 6 : car.top) * (car.hurry ? 1.6 : 1);
      car.speed += Math.max(-14 * dt, Math.min(3.5 * dt, target - car.speed));
      // Den som just börjat ge plats backar först en bit längs sin egen väg.
      if (car.yield > 2.8) { car.speed = 0; car.s = Math.max(0, car.s - 4 * dt); }
      car.s += car.speed * dt;
      while (car.s >= car.piece.len) {
        car.s -= car.piece.len;
        if (car.piece.turn) {
          car.piece = car.piece.next;
        } else {
          car.route.shift(); // framme vid nästa korsning
          if (car.route.length < 3) this.extend(car);
          car.piece = this.turn(car.piece, this.lane(car.route[0], car.route[1]));
        }
      }
      this.place(car);
      if (car.bus) {
        const back = (car.bus.type.frontEnd - car.bus.type.rear) / 2; // bussens origo är bakaxeln
        car.bus.place(car.x - Math.sin(car.heading) * back, car.z - Math.cos(car.heading) * back, car.heading);
      } else {
        car.mesh.position.set(car.x, 0, car.z);
        car.mesh.rotation.y = car.heading;
      }
    }
    return honks;
  }

  /** Bussen tutar: fordon framför den, inom 40 meter, skyndar på en stund. */
  honkedAt(x, z, heading) {
    const fx = Math.sin(heading), fz = Math.cos(heading);
    for (const car of this.cars) {
      const dx = car.x - x, dz = car.z - z, fwd = dx * fx + dz * fz;
      if (fwd > 0 && fwd < 40 && Math.abs(dx * fz - dz * fx) < 6) car.hurry = 4;
    }
  }

  /** Bussen sitter fast: fordon inom räckhåll backar undan och går sedan att köra förbi en stund. */
  makeWay(x, z, reach = 16) {
    for (const car of this.cars) if (Math.hypot(car.x - x, car.z - z) < reach + car.len / 2) car.yield = 4;
  }

  /** Cirklar för krockar med spelarens buss. Fordon som ger plats räknas inte. */
  circles() {
    const out = [];
    for (const car of this.cars) {
      if (car.yield) continue;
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
