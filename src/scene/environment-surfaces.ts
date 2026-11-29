import * as T from 'three';
import type { Materials } from './materials';
import type { EnvironmentState } from './environment-state';

export function createEnvironmentSurfaces(m: Materials) {
  const uniforms = {
    envOrigin: { value: new T.Vector2() },
    envSurface: { value: new T.Vector4() }, // active, wetness, snow depth, rainfall
    envSeason: { value: new T.Vector4() }, // spring, autumn, bare branches, winter
    envWind: { value: new T.Vector4() }, // direction XZ, strength, time
    envLight: { value: new T.Vector4() }, // outdoor lights, hour, daylight, cloud contrast
    envSkyColor: { value: new T.Color() },
    envHeat: { value: 0 },
  };
  const installed = new WeakSet<T.Material>();
  type Kind = 'ground' | 'roof' | 'road' | 'leaves' | 'flowers' | 'home' | 'shop0' | 'shop1' | 'shop2' | 'lamp' | 'paint' | 'pane' | 'festive';

  function apply(material: T.MeshStandardMaterial, kind: Kind) {
    if (installed.has(material)) return;
    installed.add(material);
    material.customProgramCacheKey = () => `blue-cottage:environment:${kind}`;
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, uniforms);
      const isShop = kind.startsWith('shop');
      const foliage = kind === 'leaves';
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `
        #include <common>
        uniform vec2 envOrigin;
        uniform vec4 envSurface, envSeason, envWind;
        varying vec3 envWorld;
        ${kind === 'pane' ? 'varying vec2 envPaneUV;' : ''}
      `).replace('#include <project_vertex>', `
        vec4 envModel = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          envModel = instanceMatrix * envModel;
        #endif
        envWorld = (modelMatrix * envModel).xyz;
        envWorld.xz += envOrigin;
        ${kind === 'pane' ? 'envPaneUV = uv;' : ''}
        ${foliage ? `
          float crown = smoothstep(.30, 2.15, envWorld.y);
          float sway = sin(dot(envWorld.xz,vec2(.27,.44)) + envWind.w*2.5);
          vec2 bend = envWind.xy * (sway * .10 + .08) * envWind.z * crown * envSurface.x;
          envModel.xyz += transpose(mat3(modelMatrix)) * vec3(bend.x,0.,bend.y);
        ` : ''}
        vec4 mvPosition = modelViewMatrix * envModel;
        gl_Position = projectionMatrix * mvPosition;
      `);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `
        #include <common>
        uniform vec4 envSurface, envSeason, envWind, envLight;
        uniform vec3 envSkyColor;
        varying vec3 envWorld;
        uniform float envHeat;
        ${kind === 'pane' ? 'varying vec2 envPaneUV;' : ''}
        float envHash(vec2 p) {
          vec3 q = fract(vec3(p.xyx) * .1031);
          q += dot(q, q.yzx + 33.33);
          return fract((q.x + q.y) * q.z);
        }
      `).replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        if (envSurface.x > .5) {
          ${kind === 'lamp' ? `
            totalEmissiveRadiance += vec3(1.,.56,.22) * 1.8 * envLight.x;
          ` : kind === 'festive' ? `
            float glow = smoothstep(.28,.75,envSeason.w);
            if (glow < .01) discard;
            totalEmissiveRadiance += diffuseColor.rgb * envLight.x * glow * 2.;
          ` : isShop ? `
            float open = smoothstep(${kind === 'shop0' ? '5.5,6.3' : kind === 'shop1' ? '8.,9.' : '11.,12.'}, envLight.y) *
              (1.-smoothstep(${kind === 'shop0' ? '16.,17.' : kind === 'shop1' ? '20.,21.' : '23.,23.9'}, envLight.y));
            totalEmissiveRadiance += vec3(1.,.51,.19) * open * (.19 + .91 * envLight.x);
          ` : kind === 'home' ? `
            float shade = envHash(floor(envWorld.xz*.54 + .27) + floor(envWorld.y*.45)*.43);
            float awake = smoothstep(4.7,7.6,envLight.y) * (1.-smoothstep(22.8+shade,24.,envLight.y));
            totalEmissiveRadiance += mix(vec3(1.,.45,.16),vec3(.78,.65,.42),shade) *
              smoothstep(.31,.66,shade) * envLight.x * (.31 + awake);
          ` : kind === 'flowers' ? `
            float flower = envHash(floor(envWorld.xz*12.));
            if (flower < envSeason.z * .82) discard;
            diffuseColor.rgb *= .78 + envSeason.x * .32;
          ` : `
            float up = max(0., inverseTransformDirection(nonPerturbedNormal, viewMatrix).y);
            vec2 p = envWorld.xz;
            float pattern = .5 + .5*sin(p.x*1.76+sin(p.y*2.31))*cos(p.y*2.88+p.x*.57);
            float grain = envHash(floor(p*13.));
            ${foliage ? `
              float variation = .5 + .5*sin(p.x*.24 + sin(p.y*.29)*2.);
              float crown = smoothstep(.55,2.2,envWorld.y);
              vec3 autumn = mix(vec3(.43,.087,.030),vec3(.74,.38,.072),variation);
              diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.20,.43,.091),vec3(.57,.33,.40), smoothstep(.67,.94,variation)*crown),
                envSeason.x * (.24 + crown*.29));
              diffuseColor.rgb = mix(diffuseColor.rgb, autumn * (.54 + .46*up), envSeason.y * (.38 + crown*.54));
              diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.32,.27,.16) * (.66+.34*up),envSeason.w*.61);
              float bare = envSeason.z * crown * (.82 + variation * .18);
              if (bare > .02 && envHash(floor(envWorld.xz*6.) + floor(envWorld.y*7.)) < bare * .92) discard;
            ` : ''}
            ${kind === 'road' ? `
              float puddle = smoothstep(.44,.81,pattern) * smoothstep(.35,.84,envSurface.y);
              float sheen = envSurface.y * .30 + puddle * .64;
              diffuseColor.rgb *= 1. - sheen *.43;
              roughnessFactor = mix(roughnessFactor,.105,sheen);
              float angle = pow(1.-abs(dot(normal,normalize(vViewPosition))), 3.);
              float ripple = sin(length(fract(p*2.5)-.5)*29.-envWind.w*9.+grain) * envSurface.w;
              totalEmissiveRadiance += (envSkyColor * .37 + vec3(.04,.032,.027)*envLight.x) *
                up * (angle+.25) * sheen * (.9 + ripple*.10);
              float shimmer = sin(p.x*2.8 + p.y*9.3 + sin(p.y*.86+envWind.w*3.1))*sin(p.y*2.8-envWind.w*1.8);
              totalEmissiveRadiance += envSkyColor * envHeat * up * angle * (.65 + shimmer*.35) * smoothstep(8.,31.,length(vViewPosition)) * .13;
              float litter = smoothstep(.84,.99,grain) * envSeason.y * smoothstep(.53,.75,pattern);
              diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.46,.17,.035),litter*.57*up);
            ` : `
              float wet = envSurface.y * ${kind === 'pane' || kind === 'paint' ? '.74' : '.48'};
              diffuseColor.rgb *= 1. - wet * .32;
              roughnessFactor = mix(roughnessFactor,.17,wet);
              ${kind === 'pane' || kind === 'paint' ? `
                float rim = pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
                totalEmissiveRadiance += envSkyColor * (.06 + rim*.36) * wet;
              ` : ''}
              ${kind === 'pane' ? `
                vec2 drop = envPaneUV * vec2(41., 19.) + vec2(0.,envWind.w*.56);
                float dotMask = 1.-smoothstep(.07,.20,length((fract(drop)-.5)*vec2(1.8,.8)));
                totalEmissiveRadiance += vec3(.11,.17,.19) * dotMask * envHash(floor(drop)) * envSurface.w;
              ` : kind === 'ground' ? `
                float runoff = smoothstep(.88,.99,envHash(vec2(floor((p.x+p.y)*6.),7.2))) *
                  (.55 + .45*sin(envWorld.y*7. + envWind.w*8.));
                totalEmissiveRadiance += envSkyColor * runoff * (1.-up) * envSurface.w * .055;
              ` : ''}
            `}
            ${kind !== 'pane' ? `
              float snow = envSurface.z * smoothstep(.34,.78,up) * ${kind === 'road' ? '.74' : '1.'};
              snow *= smoothstep(.13,.43, snow + pattern*.49 + grain*.09);
              diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.76,.85,.91),snow);
              roughnessFactor = mix(roughnessFactor,.88,snow);
            ` : ''}
            float shadow = sin(dot(p,vec2(.085,.053)) + sin(p.y*.041) + envWind.w*.45);
            diffuseColor.rgb *= 1.- smoothstep(.05,.74,shadow)*envLight.w;
          `}
        }
      `);
      if (kind === 'paint' || kind === 'pane') {
        shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', `
          #include <lights_fragment_end>
          if (envSurface.x > .5) {
            reflectedLight.indirectSpecular *= (envSkyColor * .55 + .49) * (.23 + .77 * envLight.z);
          }
        `);
      }
    };
    material.needsUpdate = true;
  }
  apply(m.stone, 'ground');
  apply(m.wood, 'ground');
  apply(m.tile, 'roof');
  apply(m.road, 'road');
  apply(m.leaves, 'leaves');
  apply(m.blossom, 'flowers');
  apply(m.lantern, 'lamp');
  apply(m.festive, 'festive');
  apply(m.dwelling, 'home');
  apply(m.shopGlass[0], 'shop0');
  apply(m.shopGlass[1], 'shop1');
  apply(m.shopGlass[2], 'shop2');

  return {
    apply,
    update(state: EnvironmentState, enabled: boolean, motion: boolean, origin: T.Vector3, lamps: number, horizon: T.Color) {
      uniforms.envSurface.value.set(Number(enabled), state.wet, state.snowpack, state.climate.rain);
      uniforms.envSeason.value.set(state.spring, state.autumn, state.bare, state.winter);
      uniforms.envOrigin.value.set(origin.x, origin.z);
      const wind = uniforms.envWind.value;
      wind.set(state.windX, state.windZ, motion ? state.climate.wind : 0, motion ? state.age : wind.w);
      const clouds = Math.max(0, 1 - Math.abs(state.climate.cloud - .48) * 2.8);
      uniforms.envLight.value.set(lamps, state.hour, state.daylight, clouds * state.daylight * .15);
      uniforms.envSkyColor.value.copy(horizon);
      uniforms.envHeat.value = motion ? state.summer * state.daylight * (1 - state.climate.cloud) *
        T.MathUtils.smoothstep(state.temperature, 23, 29) * (1 - state.wet) : 0;
    },
  };
}
