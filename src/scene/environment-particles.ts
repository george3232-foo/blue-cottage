import * as T from 'three';
import { random } from './geometry';
import type { EnvironmentState } from './environment-state';
import type { GroundSample } from './vehicle-physics';

export function createEnvironmentParticles(mobile: boolean, ground: (x: number, z: number) => GroundSample) {
  const rng = random(9413);
  const group = new T.Group();
  group.name = 'Local weather effects';
  group.visible = false;
  const area = 22;
  const uniforms = {
    center: { value: new T.Vector3() }, origin: { value: new T.Vector2() },
    wind: { value: new T.Vector2() }, travel: { value: new T.Vector2() }, levels: { value: new T.Vector4() },
    time: { value: 0 }, pixelScale: { value: 1 }, dim: { value: 1 },
  };
  const capacity = mobile ? 1420 : 2950;
  const data = new Float32Array(capacity * 3);
  for (let i = 0; i < data.length; i++) data[i] = rng();
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(data, 3));
  const air = new T.Points(geometry, new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: `
      uniform vec3 center;
      uniform vec2 origin, wind, travel;
      uniform vec4 levels;
      uniform float time, pixelScale;
      varying float opacity, kind, seed, angle;
      void main() {
        seed = position.y;
        kind = mod(float(gl_VertexID), 8.);
        float rain = step(kind, 4.5);
        float snow = (1.-rain)*step(kind,6.5);
        float petals = 1.-rain-snow;
        float rate = rain * levels.x + snow * levels.y + petals * levels.z;
        opacity = smoothstep(position.z*.90,position.z*.90+.10,rate);
        float speed = rain * 12. + snow * 1.27 + petals * .92;
        vec3 p = position * vec3(44.,12.,44.);
        p.xz += travel * (1. + petals * 2.);
        p.xz += (1.-rain)*vec2(sin(time*1.2+seed*84.),cos(time*.9+seed*38.))*.61;
        p.xz = mod(p.xz - center.xz - origin + 22.,44.) - 22. + center.xz;
        p.y = mod(p.y - time*speed*(.72+seed*.57),12.) + center.y - .08;
        vec4 view = modelViewMatrix * vec4(p,1.);
        vec3 velocity = mat3(viewMatrix) * vec3(wind.x*.43,-speed,wind.y*.43);
        angle = rain * atan(velocity.x,-velocity.y) + (1.-rain) * (time*(.8+seed)+seed*12.);
        opacity *= smoothstep(.45,2.5,-view.z) * (1.-smoothstep(14.,22.,length(p.xz-center.xz))) *
          smoothstep(0.,.22,p.y-center.y+.12);
        gl_Position = projectionMatrix * view;
        gl_PointSize = clamp((rain*55. + snow*15. + petals*18.) * pixelScale / max(1.,-view.z),1.,38.);
      }
    `,
    fragmentShader: `
      uniform vec4 levels;
      uniform float dim;
      varying float opacity, kind, seed, angle;
      void main() {
        if (opacity < .003) discard;
        vec2 p = gl_PointCoord - .5;
        p = mat2(cos(angle),sin(angle),-sin(angle),cos(angle)) * p;
        float rain = step(kind,4.5), snow = (1.-rain)*step(kind,6.5);
        float shape = rain * (1.-smoothstep(.034,.105,abs(p.x)))*(1.-smoothstep(.11,.49,abs(p.y))) +
          snow*(1.-smoothstep(.12,.46,length(p))) + (1.-rain-snow)*(1.-smoothstep(.25,.50,length(p*vec2(1.55,.87))));
        vec3 leaf = mix(vec3(.84,.38,.51),vec3(.62,.23,.045),levels.w);
        vec3 color = mix(leaf, mix(vec3(.56,.69,.82),vec3(.92,.97,1.),snow),rain+snow);
        gl_FragColor = vec4(color * dim, shape * opacity * mix(.82,.57,rain));
        #include <colorspace_fragment>
      }
    `,
  }));
  air.frustumCulled = false;
  group.add(air);

  type Particle = { x: number; y: number; z: number; vx: number; vz: number; life: number; span: number; yaw: number; track: boolean };
  const pool: Particle[] = Array.from({ length: mobile ? 74 : 155 }, () =>
    ({ x: 0, y: 0, z: 0, vx: 0, vz: 0, life: 0, span: 1, yaw: 0, track: false }));
  const splashes = new T.InstancedMesh(new T.CircleGeometry(1, 8), new T.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: .52, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2,
  }), pool.length);
  splashes.frustumCulled = false;
  splashes.count = 0;
  splashes.instanceMatrix.setUsage(T.DynamicDrawUsage);
  group.add(splashes);
  const stamp = new T.Object3D();
  const water = new T.Color(0xacc9d8), tread = new T.Color(0x747983);
  let cursor = 0;
  let nextRipple = 0;
  let enabled = false;

  function emit(x: number, y: number, z: number, vx: number, vz: number, life: number, yaw: number, track = false) {
    const p = pool[cursor];
    cursor = (cursor + 1) % pool.length;
    p.x = x; p.y = y; p.z = z; p.vx = vx; p.vz = vz;
    p.life = p.span = life; p.yaw = yaw; p.track = track;
  }

  return {
    group,
    tire(x: number, y: number, z: number, yaw: number, speed: number, state: EnvironmentState) {
      if (!enabled || Math.abs(speed) < 1.6) return;
      if (state.snowpack > .31) emit(x, y + .018, z, 0, 0, 13, yaw, true);
      const puddle = .5 + .5 * Math.sin(x * 1.76 + Math.sin(z * 2.31)) * Math.cos(z * 2.88 + x * .57);
      if (state.wet < .29 || (state.climate.rain < .52 && puddle < .60)) return;
      for (let i = 0; i < 2; i++) {
        const a = yaw + (rng() - .5) * 2.1;
        const velocity = Math.min(4, Math.abs(speed) * .27);
        emit(x, y + .03, z, -Math.sin(a) * velocity, -Math.cos(a) * velocity, .27 + rng() * .22, a);
      }
    },
    update(state: EnvironmentState, dt: number, x: number, z: number, origin: T.Vector3, motion: boolean, pixelRatio: number, quality: number) {
      enabled = motion;
      group.visible = motion;
      const precipitation = state.climate.rain + state.climate.snow;
      uniforms.levels.value.set(state.climate.rain, state.climate.snow * 1.2,
        Math.max(state.spring * .26, state.autumn * .58, state.climate.wind * .29) * (1 - precipitation * .49), state.autumn);
      const radius = area - 4;
      const floor = ground(x, z).height;
      uniforms.center.value.set(x - origin.x, Math.max(-.18, floor), z - origin.z);
      uniforms.origin.value.set(origin.x, origin.z);
      uniforms.wind.value.set(state.windX, state.windZ).multiplyScalar(state.climate.wind * 3.4);
      const travel = uniforms.travel.value.addScaledVector(uniforms.wind.value, dt * .43);
      travel.set(travel.x % (area * 2), travel.y % (area * 2));
      uniforms.time.value = state.age;
      uniforms.pixelScale.value = pixelRatio;
      uniforms.dim.value = .44 + state.daylight * .62 + state.flash * .2;
      air.visible = precipitation > .02 || state.autumn + state.spring + state.climate.wind > .36;
      geometry.setDrawRange(0, Math.round(capacity * quality));
      if ((nextRipple -= dt) <= 0 && motion && state.climate.rain > .09) {
        nextRipple = .032;
        for (let i = 0; i < (mobile ? 2 : 4); i++) {
          const px = x + (rng() - .5) * radius, pz = z + (rng() - .5) * radius;
          const sample = ground(px, pz);
          if (sample.surface === 'asphalt' || sample.surface === 'stone') emit(px, sample.height + .015, pz, 0, 0, .24, 0);
        }
      }
      let count = 0;
      for (const p of pool) {
        if (p.life <= 0) continue;
        p.life -= dt;
        if (!motion || Math.abs(p.x - x) > 25 || Math.abs(p.z - z) > 25 || p.life <= 0) continue;
        const t = 1 - p.life / p.span;
        const spray = p.vx !== 0 || p.vz !== 0;
        stamp.position.set(p.x - origin.x + p.vx * t * .4, p.y + (spray ? Math.sin(t * Math.PI) * .23 : 0), p.z - origin.z + p.vz * t * .4);
        stamp.rotation.set(-Math.PI / 2, 0, p.yaw, 'YXZ');
        const size = p.track ? .10 * Math.min(1, p.life * .6) : (.032 + t * .085) * (1 - t * .68);
        stamp.scale.set(size, size * (p.track ? 2 : spray ? 1.45 : 1), 1);
        stamp.updateMatrix();
        splashes.setMatrixAt(count, stamp.matrix);
        splashes.setColorAt(count++, p.track ? tread : water);
      }
      splashes.count = count;
      if (count) {
        splashes.instanceMatrix.needsUpdate = true;
        splashes.instanceColor!.needsUpdate = true;
      }
    },
  };
}
