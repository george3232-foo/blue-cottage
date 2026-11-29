import * as T from 'three';
import { skyLatitude, type EnvironmentState } from './environment-state';

export function createDynamicSky(mobile: boolean) {
  const uniforms = {
    sun: { value: new T.Vector3() }, moon: { value: new T.Vector3() },
    horizon: { value: new T.Color() }, zenith: { value: new T.Color() },
    clouds: { value: new T.Color() }, warm: { value: new T.Color() },
    drift: { value: new T.Vector2() }, params: { value: new T.Vector4() },
    starSpace: { value: new T.Matrix3() },
    phase: { value: 0 }, flash: { value: 0 }, bolt: { value: 0 },
  };
  const material = new T.ShaderMaterial({
    side: T.BackSide, depthTest: true, depthWrite: false, fog: false, toneMapped: false, uniforms,
    defines: mobile ? { MOBILE: 1 } : {},
    vertexShader: `
      varying vec3 skyRay;
      void main() {
        skyRay = position;
        // Ignore camera translation (including floating-origin shifts).
        vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = clip.xyww;
      }
    `,
    fragmentShader: `
      uniform vec3 sun, moon, horizon, zenith, clouds, warm;
      uniform vec2 drift;
      uniform vec4 params; // cloud coverage, darkness, twilight, haze
      uniform mat3 starSpace;
      uniform float phase, flash, bolt;
      varying vec3 skyRay;

      float hash(vec2 p) {
        vec3 q = fract(vec3(p.xyx) * 0.1031);
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }
      float noise(vec2 p) {
        vec2 cell = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(cell), hash(cell + vec2(1.,0.)), f.x),
                   mix(hash(cell + vec2(0.,1.)), hash(cell + 1.), f.x), f.y);
      }
      float cloudNoise(vec2 p) {
        mat2 octave = mat2(1.61, 1.17, -1.17, 1.61);
        float sum = .55 * noise(p);
        p = octave * p;
        sum += .27 * noise(p);
        p = octave * p;
        sum += .12 * noise(p);
        #ifndef MOBILE
          sum += .06 * noise(octave * p);
        #endif
        return sum;
      }
      void main() {
        vec3 ray = normalize(skyRay);
        float height = max(ray.y, 0.);
        float sunlight = max(dot(sun, ray), 0.);
        vec3 color = mix(horizon, zenith, (1. - exp(-3.4 * height)) * (1. - params.w * .64));
        color += warm * (params.z * (pow(sunlight, 2.4) * .45 + .055) *
          exp(-3.1 * height) + pow(sunlight, 26.) * .13) * smoothstep(-.055, .08, ray.y);
        color += vec3(2.6, 2.1, 1.54) * smoothstep(.99978, .99993, sunlight) * smoothstep(-.08, .02, sun.y);

        if (ray.y > .004) {
          if (params.y > .025) {
            // Rotate the stellar field with the clock independently of the camera and streamed chunks.
            vec3 stars = starSpace * ray;
            vec2 dome = vec2(atan(stars.z,stars.x) * 77., stars.y * 144.);
            vec2 cell = floor(dome);
            float seed = hash(cell);
            vec2 offset = vec2(hash(cell + 45.), hash(cell + 76.)) * .66 + .17;
            float star = 1. - smoothstep(.035, .145, length(fract(dome) - offset));
            float nightAir = params.y * (1.-params.w*.9) * (1.-params.x*.82);
            color += vec3(.77, .86, 1.) * star * step(.975, seed) * nightAir * smoothstep(.025, .23, height);
            vec3 side = normalize(cross(vec3(0.,1.,0.), moon));
            vec3 up = cross(moon, side);
            vec2 p = vec2(dot(ray,side), dot(ray,up)) / .021;
            float disc = length(p), facing = dot(ray, moon);
            if (facing > .998) {
              float terminator = p.x * sin(phase) + sqrt(max(0., 1.-dot(p,p))) * cos(phase);
              color += vec3(.77, .86, 1.) * nightAir * ((1.-smoothstep(.90,1.,disc)) *
                (.025 + .96 * smoothstep(-.045,.045,terminator)) + .060 * exp(-disc * 1.8));
            }
          }
          vec2 p = ray.xz / (height + .21) * 1.72 + vec2(9.5,14.3) + drift;
          float density = cloudNoise(p);
          float edge = mix(.67, .23, params.x);
          float cover = smoothstep(edge, edge + .15, density) * smoothstep(.008,.26,height);
          float bulk = smoothstep(edge, .78, density);
          float rim = clamp((density - noise(p - sun.xz * .19)) * 1.1, 0., .4);
          vec3 vapor = clouds * (1.07 - bulk * .54) + warm * (rim * .18 + sunlight * params.z * .31);
          color = mix(color, vapor, cover);
          #ifndef MOBILE
            float high = smoothstep(.54,.78,noise(ray.xz / (height+.30) * vec2(2.,12.) + drift*.45));
            color = mix(color, clouds * 1.06, high * (1.-cover) * (1.-params.x) * .26 * height);
          #endif
        }
        if (flash > .06 && ray.y > .025 && ray.y < .54) {
          float angle = atan(ray.z, ray.x);
          float relative = atan(sin(angle - bolt), cos(angle - bolt));
          float fork = (noise(vec2(floor(ray.y * 39.) * .43, bolt)) - .5) * .061 + ray.y * .15;
          color += vec3(.68,.77,1.) * flash * (exp(-abs(relative) * 9.) * .42 +
            (1.-smoothstep(.001,.009,abs(relative-fork))) * (1.-smoothstep(.33,.54,height)) * 2.);
        }
        gl_FragColor = vec4(color + flash * vec3(.09,.13,.21), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new T.Mesh(new T.SphereGeometry(1, 24, 16), material);
  mesh.name = 'Dynamic sky';
  mesh.frustumCulled = false;
  // At maximum depth the sky can use the opaque scene's depth buffer to skip covered pixels.
  mesh.renderOrder = 1000;
  mesh.visible = false;
  const drift = new T.Vector2();
  let lastTravel = 0;
  const pole = new T.Vector3(0, -Math.sin(skyLatitude), Math.cos(skyLatitude));
  const rotation = new T.Matrix4();

  function update(state: EnvironmentState, horizon: T.Color, zenith: T.Color, cloud: T.Color, warm: T.Color,
    twilight: number, flash: number, motion: boolean) {
    const { sun, moon, params } = uniforms;
    sun.value.set(state.sunX, state.sunY, state.sunZ);
    const phase = state.moonPhase * Math.PI * 2;
    moon.value.copy(sun.value).negate().applyAxisAngle(pole, phase);
    uniforms.phase.value = phase;
    uniforms.starSpace.value.setFromMatrix4(rotation.makeRotationAxis(pole, -state.hour / 24 * Math.PI * 2));
    uniforms.horizon.value.copy(horizon);
    uniforms.zenith.value.copy(zenith);
    uniforms.clouds.value.copy(cloud);
    uniforms.warm.value.copy(warm);
    params.value.set(state.climate.cloud, state.darkness, twilight, state.climate.fog);
    const travel = state.windTravel - lastTravel;
    if (motion) drift.addScaledVector({ x: state.windX, y: state.windZ }, travel * .08);
    uniforms.drift.value.copy(drift);
    lastTravel = state.windTravel;
    uniforms.flash.value = flash;
    uniforms.bolt.value = state.strikeAngle;
  }

  return { mesh, update };
}
