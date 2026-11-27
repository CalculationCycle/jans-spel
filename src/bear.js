import * as THREE from 'three';

const sphere = new THREE.SphereGeometry(1, 24, 18);
const dark = new THREE.MeshStandardMaterial({ color: 0x3a2a22, roughness: 0.6 });

function ball(mat, r, x, y, z, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Mesh(sphere, mat);
  m.scale.set(r * sx, r * sy, r * sz);
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

/** En plyschnalle byggd av klot. Tittar längs +z. */
export class Bear {
  constructor(color, size = 1) {
    const base = new THREE.Color(color);
    const fur = new THREE.MeshStandardMaterial({ color: base, roughness: 1 });
    const light = new THREE.MeshStandardMaterial({
      color: base.clone().lerp(new THREE.Color(0xfff4e0), 0.65),
      roughness: 1,
    });

    this.group = new THREE.Group();
    this.body = new THREE.Group(); // allt som gungar när nallen går
    this.group.add(this.body);
    this.group.scale.setScalar(size);

    this.body.add(
      ball(fur, 0.45, 0, 0.62, 0, 1, 1.1, 0.95), // kropp
      ball(light, 0.3, 0, 0.6, 0.22, 1, 1.1, 0.7), // mage
      ball(fur, 0.37, 0, 1.28, 0), // huvud
      ball(fur, 0.14, -0.27, 1.58, 0), // öron
      ball(fur, 0.14, 0.27, 1.58, 0),
      ball(light, 0.08, -0.27, 1.58, 0.07),
      ball(light, 0.08, 0.27, 1.58, 0.07),
      ball(light, 0.16, 0, 1.2, 0.29, 1, 0.8, 0.8), // nos
      ball(dark, 0.055, 0, 1.25, 0.42), // nostipp
      ball(dark, 0.045, -0.14, 1.36, 0.31), // ögon
      ball(dark, 0.045, 0.14, 1.36, 0.31),
    );

    // Armar och ben hänger i en led så att de kan svänga.
    const limb = (x, y, r, len) => {
      const pivot = new THREE.Group();
      pivot.position.set(x, y, 0);
      pivot.add(ball(fur, r, 0, -len, 0, 1, 1.5, 1));
      this.body.add(pivot);
      return pivot;
    };
    this.armL = limb(-0.46, 0.92, 0.13, 0.17);
    this.armR = limb(0.46, 0.92, 0.13, 0.17);
    this.legL = limb(-0.2, 0.34, 0.16, 0.14);
    this.legR = limb(0.2, 0.34, 0.16, 0.14);
    this.armL.rotation.z = -0.35;
    this.armR.rotation.z = 0.35;

    this.radius = 0.5 * size;
    this.vel = new THREE.Vector2(); // x, z
    this.height = 0;
    this.vy = 0;
    this.phase = Math.random() * 10;
    this.wave = 0; // 0..1, hur mycket nallen vinkar
    this.pop = 1; // 0..1, inhopp-animation
    this.size = size;
  }

  get pos() { return this.group.position; }

  jump() {
    if (this.height === 0) this.vy = 6.5;
  }

  /** Flytta och animera. vel sätts av den som styr nallen. */
  update(dt, time) {
    const speed = this.vel.length();
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.y * dt;

    if (speed > 0.05) {
      const target = Math.atan2(this.vel.x, this.vel.y);
      let d = target - this.group.rotation.y;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.group.rotation.y += d * Math.min(1, dt * 12);
    }

    // Hopp
    this.vy -= 18 * dt;
    this.height = Math.max(0, this.height + this.vy * dt);
    if (this.height === 0) this.vy = 0;

    // Gång: ben och armar svänger, kroppen vaggar.
    this.phase += speed * dt * 4.5;
    const walk = Math.min(1, speed / 1.5);
    const swing = Math.sin(this.phase) * 0.8 * walk;
    this.legL.rotation.x = swing;
    this.legR.rotation.x = -swing;
    this.armL.rotation.x = -swing * 0.8;
    this.armR.rotation.x = swing * 0.8;
    this.armR.rotation.z = 0.35 + this.wave * (2.2 + Math.sin(time * 12) * 0.35);
    this.body.rotation.z = Math.sin(this.phase) * 0.1 * walk;
    const breathe = Math.sin(time * 2 + this.phase) * 0.01;
    this.body.position.y = Math.abs(Math.sin(this.phase)) * 0.07 * walk + breathe;
    this.pos.y = this.height;

    // Studsa in när nallen dyker upp.
    if (this.pop < 1) {
      this.pop = Math.min(1, this.pop + dt * 2.5);
      const t = this.pop;
      const s = 1 + Math.sin(t * Math.PI) * 0.35 * (1 - t) * 2;
      this.group.scale.setScalar(this.size * t * s);
    }
  }
}
