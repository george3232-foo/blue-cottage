import * as T from 'three';

export const skyHorizon = new T.Color(0xa9c4d0);

export function bakeProceduralSky(renderer: T.WebGLRenderer, sunDirection: T.Vector3, mobile: boolean) {
  // The daylight is fixed. Bake the expensive cloud layers once; Walk then samples a cubemap.
  const target = new T.WebGLCubeRenderTarget(mobile ? 256 : 512, {
    type: renderer.extensions.has('EXT_color_buffer_float') ? T.HalfFloatType : T.UnsignedByteType,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
  });
  const geometry = new T.BoxGeometry(2, 2, 2);
  const material = new T.ShaderMaterial({
    side: T.BackSide,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      sunDirection: { value: sunDirection },
      horizon: { value: skyHorizon },
      zenith: { value: new T.Color(0x255ca8) },
    },
    vertexShader: `
      varying vec3 skyRay;
      void main() {
        skyRay = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 sunDirection, horizon, zenith;
      varying vec3 skyRay;

      float hash(vec2 p) {
        vec3 q = fract(vec3(p.xyx) * 0.1031);
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }

      float noise(vec2 p) {
        vec2 cell = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(cell), hash(cell + vec2(1.0, 0.0)), f.x),
                   mix(hash(cell + vec2(0.0, 1.0)), hash(cell + 1.0), f.x), f.y);
      }

      float cloudNoise(vec2 p) {
        mat2 octave = mat2(1.60, 1.21, -1.21, 1.60);
        float sum = 0.53 * noise(p);
        p = octave * p;
        sum += 0.25 * noise(p);
        p = octave * p;
        sum += 0.12 * noise(p);
        p = octave * p;
        sum += 0.065 * noise(p);
        return sum + 0.035 * noise(octave * p);
      }

      void main() {
        vec3 ray = normalize(skyRay);
        float elevation = max(ray.y, 0.0);
        float sunFacing = max(dot(sunDirection, ray), 0.0);
        float haze = 1.0 - exp(-4.1 * elevation);
        vec3 color = mix(horizon, zenith, haze);
        vec3 sunlight = vec3(1.0, 0.84, 0.64);
        // Broad forward scattering and a tighter halo around the solar disc.
        color += sunlight * (0.11 * pow(sunFacing, 9.0) + 0.23 * pow(sunFacing, 96.0))
          * smoothstep(0.0, 0.16, elevation);
        color += sunlight * 5.0 * smoothstep(0.999976, 0.999991, sunFacing);

        if (elevation > 0.025) {
          // Thin, streaked high clouds and a lower layer with rounded, self-shaded masses.
          vec2 cirrus = ray.xz / (elevation + 0.25) * vec2(0.94, 3.7) + vec2(16.8, 8.2);
          float veil = smoothstep(0.48, 0.77, cloudNoise(cirrus)) * 0.33;
          color = mix(color, vec3(0.73, 0.78, 0.83), veil * smoothstep(0.07, 0.47, elevation));

          vec2 cloud = ray.xz / (elevation + 0.18) * 1.36 + vec2(7.9, 15.3);
          float density = cloudNoise(cloud);
          float coverage = smoothstep(0.49, 0.56, density);
          float thickness = smoothstep(0.49, 0.74, density);
          float towardSun = cloudNoise(cloud + sunDirection.xz * 0.23);
          float rim = clamp((density - towardSun) * 4.8, 0.0, 1.0);
          float light = clamp(0.59 - thickness * 0.62 + rim * 0.62, 0.0, 1.0);
          vec3 cloudColor = mix(vec3(0.33, 0.42, 0.54), vec3(1.02, 1.00, 0.94), light);
          cloudColor += sunlight * rim * pow(sunFacing, 12.0) * 0.35;
          color = mix(color, cloudColor, coverage * smoothstep(0.025, 0.28, elevation));
        }

        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
  const capture = new T.Scene();
  capture.add(new T.Mesh(geometry, material));
  new T.CubeCamera(.1, 4, target).update(renderer, capture);
  geometry.dispose();
  material.dispose();
  return target;
}
