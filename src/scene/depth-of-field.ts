import * as T from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

export function createDepthOfField(renderer: T.WebGLRenderer, mobile: boolean) {
  if (!renderer.extensions.has('EXT_color_buffer_float')) return undefined;

  const target = new T.WebGLRenderTarget(1, 1, {
    type: T.HalfFloatType,
    depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
    samples: mobile ? 0 : Math.min(2, renderer.capabilities.maxSamples),
  });
  const size = new T.Vector2();
  const viewTarget = new T.Vector3();
  const uniforms = {
    colorBuffer: { value: target.texture },
    depthBuffer: { value: target.depthTexture },
    pixel: { value: new T.Vector2() },
    nearPlane: { value: 0 },
    farPlane: { value: 0 },
    focusDistance: { value: 0 },
    walking: { value: false },
    maxBlur: { value: 0 },
    focusRange: { value: 0 },
  };
  const quad = new FullScreenQuad(new T.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    blending: T.NoBlending,
    vertexShader: `
      varying vec2 screenUv;
      void main() {
        screenUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      #include <packing>
      varying vec2 screenUv;
      uniform sampler2D colorBuffer;
      uniform sampler2D depthBuffer;
      uniform vec2 pixel;
      uniform float nearPlane, farPlane, focusDistance, maxBlur, focusRange;
      uniform bool walking;

      float distanceAt(vec2 uv) {
        float depth = texture2D(depthBuffer, uv).r;
        return walking
          ? -perspectiveDepthToViewZ(depth, nearPlane, farPlane)
          : -orthographicDepthToViewZ(depth, nearPlane, farPlane);
      }

      void main() {
        float focus = focusDistance;
        if (walking) {
          // Ignore isolated depth spikes at the crosshair (e.g. a leaf or a railing).
          float center = distanceAt(vec2(0.5));
          float left = distanceAt(vec2(0.49, 0.5));
          float right = distanceAt(vec2(0.51, 0.5));
          focus = center + left + right - min(center, min(left, right)) - max(center, max(left, right));
          focus = clamp(focus, 0.65, 36.0);
        }
        float depth = distanceAt(screenUv);
        float range = walking ? max(1.0, focus * 0.9) : focusRange;
        float blur = smoothstep(range * 0.18, range, abs(depth - focus));
        vec4 color = texture2D(colorBuffer, screenUv);
        if (blur > 0.01 && color.a > 0.0) {
          vec4 sum = color;
          for (int i = 0; i < 12; i++) {
            float radius = sqrt((float(i) + 0.5) / 12.0);
            float angle = float(i) * 2.399963;
            vec2 uv = screenUv + vec2(cos(angle), sin(angle)) * radius * blur * maxBlur * pixel;
            vec4 sampleColor = texture2D(colorBuffer, uv);
            float sampleDepth = distanceAt(uv);
            float weight = sampleColor.a * (1.0 - smoothstep(0.0, range * 0.2, depth - sampleDepth));
            sum += sampleColor * weight;
          }
          color.rgb = sum.rgb / max(sum.a, 0.0001) * color.a;
        }
        gl_FragColor = vec4(color.rgb / max(color.a, 0.0001), color.a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <premultiplied_alpha_fragment>
      }
    `,
    premultipliedAlpha: renderer.getContextAttributes()?.premultipliedAlpha ?? true,
  }));

  return (scene: T.Scene, camera: T.OrthographicCamera | T.PerspectiveCamera, orbitTarget: T.Vector3) => {
    renderer.getDrawingBufferSize(size);
    if (!size.x || !size.y) return;
    target.setSize(size.x, size.y);
    camera.updateMatrixWorld();
    const walking = camera instanceof T.PerspectiveCamera;
    const span = walking ? 0 : (camera.top - camera.bottom) / camera.zoom;
    uniforms.pixel.value.set(1 / size.x, 1 / size.y);
    uniforms.nearPlane.value = camera.near;
    uniforms.farPlane.value = camera.far;
    uniforms.walking.value = walking;
    uniforms.focusDistance.value = -viewTarget.copy(orbitTarget).applyMatrix4(camera.matrixWorldInverse).z;
    uniforms.focusRange.value = Math.max(5, span * 0.55);
    uniforms.maxBlur.value = (walking ? 6 : 4) * renderer.getPixelRatio();

    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    quad.render(renderer);
  };
}
