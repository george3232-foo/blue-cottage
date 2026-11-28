import * as T from 'three';
import type { ContactMaterial } from './vehicle-physics';

type Particle = { life: number; age: number; x: number; y: number; z: number; dx: number; dy: number; dz: number; size: number; kind: Kind };
type Kind = ContactMaterial | 'smoke';
const colors: Record<Kind, number> = {
  stone: 0xb09b84, wood: 0x9b7048, metal: 0xffab44, glass: 0x92d0d8, water: 0xa2d4dc,
  rubber: 0xa5a29a, person: 0xb6ae9c, smoke: 0x676b64,
};

export function createImpactEffects(mobile: boolean) {
  const count = mobile ? 66 : 120;
  const particles: Particle[] = Array.from({ length: count }, () => ({
    life: 0, age: 0, x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, size: 0, kind: 'stone',
  }));
  const mesh = new T.InstancedMesh(new T.OctahedronGeometry(1), new T.MeshBasicMaterial({ toneMapped: false }), count);
  mesh.name = 'Collision dust, sparks and fragments';
  mesh.count = 0;
  mesh.frustumCulled = false;
  const matrix = new T.Object3D();
  const tint = new T.Color();
  let cursor = 0;
  let pending = false;

  function emit(kind: Kind, x: number, y: number, z: number, intensity: number, nx = 0, nz = 0) {
    if (kind === 'person') return;
    const smoke = kind === 'smoke' || kind === 'rubber';
    const sparks = kind === 'metal';
    const amount = kind === 'smoke' ? 1 : Math.ceil(3 + intensity * (mobile ? 7 : 12));
    for (let i = 0; i < amount; i++) {
      const angle = Math.random() * 2 * Math.PI, speed = (.6 + Math.random() * 2.8) * (.7 + intensity);
      const particle = particles[cursor];
      particle.x = x;
      particle.y = y;
      particle.z = z;
      particle.kind = kind;
      particle.age = 0;
      particle.life = smoke ? .78 + Math.random() : .22 + Math.random() * (sparks ? .35 : .68);
      particle.dx = Math.cos(angle) * speed * .6 + nx * speed * .5;
      particle.dz = Math.sin(angle) * speed * .6 + nz * speed * .5;
      particle.dy = .40 + Math.random() * (smoke ? .65 : 2.2);
      particle.size = (smoke ? .06 : sparks ? .015 : .031) * (.55 + Math.random() * intensity * 2);
      cursor = (cursor + 1) % count;
    }
    pending = true;
  }

  function update(dt: number, origin: T.Vector3) {
    if (!pending && !mesh.count) return false;
    pending = false;
    let visible = 0;
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      if (p.age >= p.life) continue;
      p.age += dt;
      if (p.age >= p.life) continue;
      const smoke = p.kind === 'smoke' || p.kind === 'rubber', dust = smoke || p.kind === 'stone';
      p.x += p.dx * dt;
      p.z += p.dz * dt;
      p.y += p.dy * dt;
      p.dy -= (smoke ? .2 : dust ? 2.9 : 8.2) * dt;
      if (p.y < -.12 && p.dy < 0) { p.y = -.12; p.dy *= -.19; p.dx *= .62; p.dz *= .62; }
      const age = p.age / p.life;
      const size = p.size * (dust ? 1 + age * 2 : 1.05 - age * .64);
      matrix.position.set(p.x - origin.x, p.y, p.z - origin.z);
      matrix.rotation.set(i + p.age * 5, p.age * 4, i + p.age * 7);
      matrix.scale.set(size, size * (p.kind === 'metal' ? 2.9 : .83), size);
      matrix.updateMatrix();
      mesh.setMatrixAt(visible, matrix.matrix);
      mesh.setColorAt(visible++, tint.setHex(colors[p.kind]).multiplyScalar(1 - age * .49));
    }
    mesh.count = visible;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    return true;
  }

  return { mesh, emit, update };
}
