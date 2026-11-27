// Turen: bussens insida, passagerarna och hållplatslogiken.
// Insidan ligger långt bort i samma scen och visas i bussvärdens ruta.
// Koordinater inne i bussen: u längs bussen (0 = bak), v tvärs över (+ = dörrsidan).
import * as THREE from 'three';
import { toon, ink, box, canvasTexture } from './style.js';
import { Person, randomLook } from './people.js';

const ORIGIN_Z = 3000;
const AISLE = 0.36;
const WALK = 2.2;
const CONE_REACH = 1.9; // hur långt bussvärden når, i meter
const CONE_ANGLE = 0.55; // halva konens vinkel, i radianer

export class Ride {
  constructor(scene, world, originZ = ORIGIN_Z) {
    this.originZ = originZ; // var i scenen insidan ligger (varje buss har sin egen)
    this.scene = scene;
    this.world = world;
    this.camera = new THREE.PerspectiveCamera(26, 4, 0.5, 200);
    this.root = null;
    this.passengers = [];
    this.score = 0;
    this.happy = 0; // avstigna med nöjdhet 60 eller mer
    this.unhappy = 0;
    this.smooth = true; // ingen ryckig körning sedan förra hållplatsen
    this.doorsOpen = false;
    this.stop = null; // hållplatsen bussen står vid
    this.lastStop = null; // lämnad hållplats, öppnar inte igen förrän bussen kört iväg
    this.boardQueue = [];
    this.message = '';
    this.host = { u: 2, v: 0, slide: 0, facing: 0, person: null };
    this.events = []; // { type, text } som main visar
  }

  /** Ny bana: ny stad, nollställda räknare och väntande passagerare vid hållplatserna. */
  setWorld(world, fill = true) {
    this.world = world;
    this.happy = 0; this.unhappy = 0; this.smooth = true;
    this.doorsOpen = false; this.stop = null; this.lastStop = null; this.boardQueue = [];
    this.passengers = [];
    if (fill) for (const s of world.stops) this.fillStop(s, 2 + Math.floor(Math.random() * 2));
  }

  fillStop(stop, count) {
    const others = this.world.stops.filter((s) => s !== stop);
    for (let i = 0; i < count && stop.waiting.length < 4; i++) {
      this.world.addWaiting(stop, others[Math.floor(Math.random() * others.length)]);
    }
  }

  /** Bygg insidan för en busstyp. Ombordvarande försvinner. */
  setBus(type, driverColor, hostColor) {
    if (this.root) this.scene.remove(this.root);
    const { len, per, doors, joint } = type.interior;
    const W = type.width - 0.15;
    this.type = type; this.len = len; this.W = W; this.doors = doors;
    this.passengers = [];
    this.doorsOpen = false; this.stop = null; this.boardQueue = [];
    const root = (this.root = new THREE.Group());
    root.position.set(0, 0, this.originZ);
    this.scene.add(root);
    const body = toon(type.color);

    root.add(ink(box(len + 0.3, 0.2, W + 0.3, toon(0x4a4656), len / 2, -0.1, 0), 0.07));
    root.add(box(len, 0.02, AISLE * 2, toon(0x8a8599), len / 2, 0.01, 0)); // gången
    // Bortre väggen med fönster
    root.add(ink(box(len + 0.3, 1.0, 0.14, body, len / 2, 0.5, -W / 2 - 0.07), 0.06));
    root.add(box(len, 1.1, 0.06, new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.35 }), len / 2, 1.55, -W / 2 - 0.07));
    root.add(ink(box(len + 0.3, 0.14, 0.14, body, len / 2, 2.17, -W / 2 - 0.07), 0.05));
    for (let u = 0; u <= len + 0.01; u += len / Math.round(len / 1.9)) root.add(box(0.09, 1.1, 0.1, toon(0x2b2733), u, 1.55, -W / 2 - 0.07));
    // Gavlar
    root.add(ink(box(0.14, 2.2, W + 0.3, body, -0.07, 1.1, 0), 0.06));
    root.add(ink(box(0.14, 0.95, W + 0.3, body, len + 0.07, 0.47, 0), 0.06));
    // Tröskel på dörrsidan, med öppningar för dörrarna
    let from = 0;
    for (const d of [...doors].sort((a, b) => a - b).concat(len + 0.6)) {
      const to = d - 0.6;
      if (to > from) root.add(ink(box(to - from, 0.3, 0.12, body, (from + to) / 2, 0.15, W / 2 + 0.06), 0.05));
      from = d + 0.6;
    }
    this.doorMeshes = doors.map((d) => {
      root.add(box(1.2, 0.03, 0.5, toon(0xf5d90a), d, 0.02, W / 2 - 0.2)); // gul kant vid dörren
      for (const du of [-0.62, 0.62]) {
        const pole = ink(new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.1, 6), toon(0xf5d90a)), 0.02);
        pole.position.set(d + du, 1.05, W / 2 - 0.1);
        root.add(pole);
      }
      const leaf = box(1.2, 1.9, 0.07, new THREE.MeshBasicMaterial({ color: 0x1b2a44, transparent: true, opacity: 0.75 }), d, 0.97, W / 2 + 0.06);
      root.add(leaf);
      return leaf;
    });
    if (joint) {
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(W / 2, W / 2, 0.03, 24), toon(0x2b2733));
      disc.position.set(joint, 0.02, 0);
      root.add(disc);
    }

    // Säten
    this.seats = [];
    // Sätena hålls innanför väggarna och med luft emellan, så att inga ytor krockar.
    const offsets = per === 2 ? [0.54, 0.97] : [Math.min(0.72, W / 2 - 0.26)];
    const fabric = [toon(0x7a4bb5), toon(0x66409c)];
    const base = [toon(0x4d2f78), toon(0x432968)];
    for (let u = 0.6, row = 0; u < len - 2.0; u += 0.95, row++) {
      for (const sideSign of [-1, 1]) {
        if (sideSign > 0 && doors.some((d) => Math.abs(u - d) < 1.0)) continue;
        if (joint && Math.abs(u - joint) < 0.9) continue;
        for (const o of offsets) {
          const v = sideSign * o;
          const seat = box(0.44, 0.4, 0.36, base[row % 2], u, 0.2, v);
          seat.add(box(0.09, 0.58, 0.34, fabric[row % 2], -0.165, 0.5, 0)); // ryggstöd, en bit ovanför sitsen
          seat.add(box(0.11, 0.05, 0.36, toon(0x2b2733), -0.165, 0.815, 0)); // mörk kant upptill
          root.add(seat);
          this.seats.push({ u, v, taken: null });
        }
      }
    }

    // Förarplatsen
    this.driverU = len - 0.85;
    root.add(ink(box(0.5, 0.42, 0.5, toon(0x2b2733), this.driverU, 0.21, -W / 4), 0.03));
    this.wheel = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.045, 6, 16), toon(0x16111f));
    this.wheel.position.set(this.driverU + 0.5, 1.0, -W / 4);
    this.wheel.rotation.y = Math.PI / 2;
    root.add(this.wheel, ink(box(0.3, 0.9, 1.0, toon(0x2b2733), len - 0.2, 0.45, -W / 4), 0.04));
    this.driver = new Person(randomLook(), driverColor);
    this.driver.pose('sit');
    this.driver.group.position.set(this.driverU, 0, -W / 4);
    root.add(this.driver.group);

    // Bussvärden
    this.host.person = new Person(randomLook(), hostColor);
    this.host.u = len * 0.5; this.host.v = 0; this.host.slide = 0;
    root.add(this.host.person.group);

    // Utsikten som rullar förbi fönstren
    this.viewTex = canvasTexture(512, 128, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#f2c230');
      g.addColorStop(1, '#d9552b');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#3a2552';
      for (let x = 0; x < w; x += 32) { const bh = 30 + ((x * 37) % 60); c.fillRect(x, h - bh, 26, bh); }
      c.fillStyle = '#5d5873';
      c.fillRect(0, h - 14, w, 14);
    });
    this.viewTex.wrapS = THREE.RepeatWrapping;
    this.viewTex.repeat.x = (len + 16) / 24;
    // Finns en riktig utsikt (renderad från bussens sida) används den i stället för kulissen.
    const view = new THREE.Mesh(new THREE.PlaneGeometry(len + 16, (len + 16) / 4), new THREE.MeshBasicMaterial({ map: this.backdropTex ?? this.viewTex }));
    view.position.set(len / 2, 2.2, -W / 2 - 2.2);
    root.add(view);
    this.fitCamera();
  }

  setBackdrop(texture) { this.backdropTex = texture; }

  setColors(driverColor, hostColor) {
    this.driver?.setCap(driverColor);
    this.host.person?.setCap(hostColor);
  }

  fitCamera(aspect = this.camera.aspect) {
    if (!this.root) return;
    this.camera.aspect = aspect;
    const t = Math.tan(THREE.MathUtils.degToRad(13));
    const D = Math.max((this.len * 1.2) / 2 / (t * aspect), 4.4 / (2 * t));
    this.camera.position.set(this.len / 2, D * 0.74, this.originZ + D * 0.67);
    this.camera.lookAt(this.len / 2, 0.75, this.originZ);
    this.camera.updateProjectionMatrix();
  }

  get onboard() { return this.passengers.length; }

  /** Hur många ombord som ska av vid varje hållplats. */
  wantsOff() {
    const out = new Map();
    for (const p of this.passengers) out.set(p.dest.name, (out.get(p.dest.name) ?? 0) + 1);
    return out;
  }

  needsHelp() {
    return this.passengers.filter((p) => !p.ticket || p.want || p.state === 'standing' || p.state === 'fallen' || p.wake).length;
  }

  /** Närmaste dörr att gå av genom. Finns det bakre dörrar får man inte gå av fram. */
  exitDoor(u) {
    const exits = this.doors.length > 1 ? this.doors.slice(1) : this.doors;
    return exits.reduce((best, d) => (Math.abs(d - u) < Math.abs(best - u) ? d : best), exits[0]);
  }

  board(waiting) {
    const free = this.seats.filter((s) => !s.taken);
    if (!free.length) return false;
    const seat = free[Math.floor(Math.random() * free.length)];
    // Påstigning sker fram. Men en och annan försöker smita på bak utan biljett.
    const sneak = this.twoPlayers && this.world.params.sneaks && this.doors.length > 1 && Math.random() < 0.2;
    const door = sneak ? this.doors[1 + Math.floor(Math.random() * (this.doors.length - 1))] : this.doors[0];
    const person = new Person(waiting.person.look);
    person.tag(waiting.dest);
    this.root.add(person.group);
    const kind = person.look.kind;
    const p = {
      person, seat, kind, dest: waiting.dest, ticket: !this.twoPlayers || !!kind.vip, asleep: false, wake: false,
      mood: kind.start, waited: 0, want: false, wantTimer: 6 + Math.random() * 8, sneak,
      state: 'enter', u: door, v: this.W / 2 + 0.5, path: [[door, 0], [seat.u, 0], [seat.u, seat.v]],
    };
    seat.taken = p;
    person.say(p.ticket ? null : sneak ? 'HEHE' : '?');
    this.passengers.push(p);
    return true;
  }

  /** Bussen krockade: alla ombord tappar humöret lite (högst en gång var tredje sekund). */
  crash() {
    if ((this.joltCool ?? 0) > 0 || !this.passengers.length) return;
    this.joltCool = 3;
    this.smooth = false;
    for (const p of this.passengers) this.cheer(p, -4);
    this.events.push({ type: 'toast', text: 'Krock! Passagerarna blir sura.' });
  }

  /** Ändra en passagerares nöjdhet (0–100). */
  cheer(p, amount) {
    if (amount < 0 && p.kind.tough) amount *= p.kind.tough; // punkare tar det mesta med ro
    p.mood = Math.max(0, Math.min(100, p.mood + amount));
  }

  leave(p) {
    const door = this.exitDoor(p.u);
    p.state = 'leave';
    p.wake = false;
    p.want = false;
    p.person.pose('stand');
    p.person.say(null);
    p.path = [[p.u, 0], [door, 0], [door, this.W / 2 + 0.6]];
  }

  step(p, dt) {
    const [tu, tv] = p.path[0];
    const du = tu - p.u, dv = tv - p.v, d = Math.hypot(du, dv);
    if (d < WALK * dt) {
      p.u = tu; p.v = tv;
      p.path.shift();
    } else {
      p.u += (du / d) * WALK * dt;
      p.v += (dv / d) * WALK * dt;
      p.person.group.rotation.y = Math.atan2(-dv, du);
    }
    return p.path.length === 0;
  }

  /**
   * bus: Bus, hostInput: bussvärdens input eller null, time: sekunder.
   * hostPressed: { confirm, bell } som just trycktes.
   */
  update(dt, bus, hostInput, hostPressed, time) {
    const two = (this.twoPlayers = !!hostInput);
    const { world } = this;
    if (!world) return;
    const moving = Math.abs(bus.speed) > 1;
    const lat = bus.speed * bus.yawRate;
    // Ryckigt = tvärnit i fart, eller en sväng på gränsen till vad däcken klarar.
    const jolt = (bus.accel < -10 && Math.abs(bus.speed) > 8) || Math.abs(lat) > 8.6;

    // --- Hållplatser ---
    const mid = (bus.type.frontEnd - bus.type.rear) / 2;
    const cx = bus.x + Math.sin(bus.heading) * mid, cz = bus.z + Math.cos(bus.heading) * mid;
    const near = world.stops.find((s) => Math.hypot(s.x - cx, s.z - cz) < 7);
    if (this.lastStop && this.lastStop !== near) this.lastStop = null;
    if (!this.doorsOpen && near && near !== this.lastStop && Math.abs(bus.speed) < 0.25) {
      this.stillFor = (this.stillFor ?? 0) + dt;
      if (this.stillFor > 0.4) {
        this.doorsOpen = true;
        this.stop = near;
        this.clearFor = 0;
        this.boardQueue = near.waiting.splice(0);
        this.boardTimer = 0.8;
        this.events.push({ type: 'pow', text: 'PSSSCH!' });
        if (this.smooth && this.passengers.length) {
          for (const p of this.passengers) this.cheer(p, 5);
          this.events.push({ type: 'toast', text: 'Mjuk körning! Alla ombord blir lite gladare.' });
        }
        this.smooth = true;
      }
    } else if (!this.doorsOpen) this.stillFor = 0;

    if (this.doorsOpen) {
      // De som ska av här reser sig, även de som satte sig efter att dörrarna öppnats.
      for (const p of this.passengers) {
        if (p.dest !== this.stop || (p.state !== 'seated' && p.state !== 'standing')) continue;
        if (p.asleep) { if (!p.wake) { p.wake = true; p.person.say('VAKNA'); } }
        else this.leave(p);
      }
      this.boardTimer -= dt;
      const leaving = this.passengers.some((p) => p.state === 'leave');
      if (!leaving && this.boardQueue.length && this.boardTimer <= 0) {
        const w = this.boardQueue[0];
        if (this.board(w)) {
          this.boardQueue.shift();
          w.person.group.removeFromParent();
          this.boardTimer = 0.75;
        } else {
          // Fullt: resten får vänta kvar på hållplatsen.
          for (const rest of this.boardQueue) this.stop.waiting.push(rest);
          this.boardQueue = [];
        }
      }
      const doorway = this.passengers.some((p) => p.state === 'leave' || (p.state === 'enter' && (p.v > AISLE + 0.1 || p.dest === this.stop)));
      const clear = !doorway && !this.boardQueue.length;
      this.clearFor = clear ? this.clearFor + dt : 0;
      this.message = clear ? (two ? 'Bussvärden ger klartecken …' : '') : 'Passagerare kliver på och av';
      const ring = two ? hostPressed.bell : this.clearFor > 0.9;
      if (two && hostPressed.bell && !clear) this.events.push({ type: 'toast', text: 'Vänta, folk kliver fortfarande på och av!', to: 'host' });
      if (ring && clear) {
        this.doorsOpen = false;
        this.lastStop = this.stop;
        this.stop.refill = time + 6 + Math.random() * 6;
        for (const p of this.passengers) {
          if (p.dest === this.stop && p.state !== 'leave') {
            // Missade sin hållplats: får åka vidare till nästa.
            this.cheer(p, -25);
            p.wake = false; p.asleep = false;
            p.dest = world.stops[(world.stops.indexOf(this.stop) + 1) % world.stops.length];
            p.person.tag(p.dest);
            if (p.state === 'seated') p.person.say(null);
            this.events.push({ type: 'toast', text: 'Någon missade sin hållplats och blev sur!', to: 'host' });
          }
        }
        this.stop = null;
        this.message = '';
        this.events.push({ type: 'pow', text: 'PLING!' }, { type: 'depart' });
      }
    }
    bus.locked = this.doorsOpen;
    for (const m of this.doorMeshes) m.visible = !this.doorsOpen;

    // Nya väntande passagerare när bussen har åkt
    for (const s of world.stops) {
      if (!s.refill && s.waiting.length < 2) s.refill = time + 5 + Math.random() * 6;
      if (s.refill && time > s.refill && s !== this.stop) {
        s.refill = 0;
        this.fillStop(s, 1 + Math.floor(Math.random() * 3));
      }
    }

    // --- Passagerare ---
    // Ryckig körning: alla ombord tappar humöret lite.
    this.joltCool = Math.max(0, (this.joltCool ?? 0) - dt);
    if (jolt && this.joltCool === 0 && this.passengers.length) {
      this.joltCool = 3;
      this.smooth = false;
      for (const p of this.passengers) this.cheer(p, -3);
      this.events.push({ type: 'toast', text: 'Ryckigt! Passagerarna tappar humöret.' });
    }
    for (let i = this.passengers.length - 1; i >= 0; i--) {
      const p = this.passengers[i], k = p.kind;
      if (p.state === 'enter' || p.state === 'return') {
        if (this.step(p, dt)) {
          p.state = 'seated';
          p.person.pose('sit');
          p.person.group.rotation.y = 0;
        }
      } else if (p.state === 'leave') {
        if (this.step(p, dt)) {
          const escaped = p.sneak && !p.ticket;
          if (escaped) this.events.push({ type: 'toast', text: 'En fuskåkare kom undan!', to: 'host' });
          const happy = p.mood >= 60 && !escaped;
          if (happy) this.happy++; else this.unhappy++;
          this.events.push({ type: 'alight', stop: this.stop ?? this.lastStop, look: p.person.look, happy });
          p.seat.taken = null;
          this.root.remove(p.person.group);
          this.passengers.splice(i, 1);
          continue;
        }
      } else if (p.state === 'seated') {
        const calm = two && p.ticket && !p.asleep && !p.wake && !p.want;
        if (calm && moving && Math.random() < dt * k.restless) {
          p.state = 'standing';
          p.person.pose('stand');
          p.path = [[p.u, 0]];
          p.person.say('!');
        } else if (calm && moving && Math.random() < dt * k.sleepRate) {
          p.asleep = true;
          p.person.say('Zzz');
        } else if (calm && k.needy && (p.wantTimer -= dt) <= 0) {
          p.want = true; // vill ha bussvärdens uppmärksamhet
          p.person.say(k.call);
        }
      } else if (p.state === 'standing') {
        if (p.path.length) this.step(p, dt);
        else if (jolt && Math.random() < dt * 4 * k.wobble) {
          p.state = 'fallen';
          p.person.pose('fallen');
          p.person.say('AJ');
          this.cheer(p, -15);
          this.events.push({ type: 'toast', text: `${k.name} ramlade!` });
        }
      }
      // Den som väntar på hjälp blir surare ju längre det dröjer.
      if (p.state !== 'leave') {
        let drain = k.impatient ? 0.15 : 0;
        if (two && !p.ticket && !p.sneak) { p.waited += dt; if (p.waited > 10) drain += 0.8; }
        // Smitaren slutar flina efter en stund och försöker smälta in.
        if (p.sneak && !p.ticket && p.state === 'seated' && (p.waited += dt) > 5) p.person.say(null);
        if (p.want) drain += 1;
        if (p.wake) drain += 2;
        if (p.state === 'fallen') drain += 1.5;
        if (drain) this.cheer(p, -drain * dt);
      }
      const level = p.mood >= 60 ? 2 : p.mood >= 35 ? 1 : 0;
      if (level !== p.level) p.person.face((p.level = level));
      p.person.group.position.x = p.u;
      p.person.group.position.z = p.v;
    }

    // --- Bussvärden ---
    const h = this.host;
    if (hostInput) {
      h.slide += -bus.accel * 0.22 * dt;
      h.slide -= h.slide * Math.min(1, 5 * dt);
      const mu = hostInput.steer * 3 + h.slide, mv = hostInput.moveY * 3;
      h.u = Math.max(0.35, Math.min(this.len - 1.5, h.u + mu * dt));
      const atDoor = this.doors.some((d) => Math.abs(h.u - d) < 0.5);
      h.v = Math.max(-AISLE, Math.min(atDoor ? this.W / 2 - 0.3 : AISLE, h.v + mv * dt));
      if (Math.hypot(mu, mv) > 0.3) {
        h.facing = Math.atan2(-mv, mu);
        h.person.group.rotation.y = h.facing;
        h.person.group.position.y = Math.abs(Math.sin(time * 14)) * 0.05;
      }
      if (hostPressed.confirm) this.interact(h);
    }
    h.person.group.visible = two;
    h.person.group.position.x = h.u;
    h.person.group.position.z = h.v;

    // Känslan av fart: utsikten rullar, bussen kränger, ratten vrids
    this.viewTex.offset.x += (bus.speed * dt) / 24;
    this.root.rotation.x += (Math.max(-0.05, Math.min(0.05, -lat * 0.004)) - this.root.rotation.x) * 0.1;
    this.root.rotation.z += (Math.max(-0.03, Math.min(0.03, bus.accel * 0.003)) - this.root.rotation.z) * 0.1;
    this.wheel.rotation.x = bus.steer * 2.5;
  }

  /** Uppmärksamhetskonen: en kil framför bussvärden. Bara den som är i den får hjälp. */
  inCone(u, v) {
    const h = this.host, du = u - h.u, dv = v - h.v, d = Math.hypot(du, dv);
    if (d < 0.45) return true;
    if (d > CONE_REACH) return false;
    const off = Math.atan2(-dv, du) - h.facing;
    return Math.abs(Math.atan2(Math.sin(off), Math.cos(off))) < CONE_ANGLE;
  }

  /** Konens tre hörn i världen (spets, vänster, höger), i midjehöjd. */
  conePoints() {
    const h = this.host;
    const at = (angle, dist) => new THREE.Vector3(h.u + Math.cos(angle) * dist, 0.8, this.originZ + h.v - Math.sin(angle) * dist);
    const far = CONE_REACH / Math.cos(CONE_ANGLE);
    return [at(h.facing, -0.25), at(h.facing + CONE_ANGLE, far), at(h.facing - CONE_ANGLE, far)];
  }

  /** Bussvärden hjälper den närmaste som behöver något. */
  interact(h) {
    const rank = (p) => (p.state === 'leave' ? 9 : p.state === 'fallen' ? 0 : p.state === 'standing' ? 1 : p.wake ? 2 : !p.ticket ? 3 : p.want ? 4 : p.asleep ? 5 : 9);
    const reach = (p) => this.inCone(p.u, p.v);
    const p = this.passengers.filter((q) => rank(q) < 9 && reach(q)).sort((a, b) => rank(a) - rank(b))[0];
    if (!p) return;
    const back = () => { p.state = 'return'; p.person.pose('stand'); p.path = [[p.seat.u, 0], [p.seat.u, p.seat.v]]; p.person.say(null); };
    if (p.state === 'fallen') { back(); this.cheer(p, 10); }
    else if (p.state === 'standing') { back(); this.cheer(p, 3); }
    else if (p.wake) { p.asleep = false; this.cheer(p, 10); this.leave(p); }
    else if (!p.ticket && p.sneak) {
      // Skäll: påstigning sker fram! Hen får betala, och blir lite stött.
      p.ticket = true; p.person.say(null); this.cheer(p, -10);
      this.events.push({ type: 'toast', text: 'Påkommen! Påstigning sker fram.', to: 'host' });
    }
    else if (!p.ticket) { p.ticket = true; p.person.say(null); if (p.waited < 12) this.cheer(p, 10); }
    else if (p.want) { p.want = false; p.wantTimer = 14 + Math.random() * 10; p.person.say(null); this.cheer(p, p.kind.reward); }
    else if (p.asleep) { p.asleep = false; p.person.say(null); }
    this.events.push({ type: 'ok' });
  }
}
