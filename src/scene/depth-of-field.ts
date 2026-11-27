import * as T from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

export function createDepthOfField(renderer: T.WebGLRenderer, mobile: boolean) {
  // Three.js r183 requires WebGL 2, but the renderer types still include WebGL 1.
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const hdr = renderer.extensions.has('EXT_color_buffer_float');
  const colorFormat = hdr ? gl.RGBA16F : gl.RGBA8;
  const colorSamples: Int32Array = gl.getInternalformatParameter(gl.RENDERBUFFER, colorFormat, gl.SAMPLES);
  const depthSamples: Int32Array = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, gl.SAMPLES);
  const samples = mobile ? 0 : colorSamples.find(count => count <= 4 && depthSamples.includes(count)) ?? 0;

  const target = new T.WebGLRenderTarget(1, 1, {
    type: hdr ? T.HalfFloatType : T.UnsignedByteType,
    depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType),
    samples,
  });
  const size = new T.Vector2();
  const uniforms = {
    colorBuffer: { value: target.texture },
    depthBuffer: { value: target.depthTexture },
    pixel: { value: new T.Vector2() },
    focusUv: { value: new T.Vector2() },
    nearPlane: { value: 0 },
    farPlane: { value: 0 },
    walking: { value: false },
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
      uniform vec2 focusUv;
      uniform float nearPlane, farPlane, focusRange;
      uniform bool walking;

      float viewDistance(float depth) {
        return walking
          ? -perspectiveDepthToViewZ(depth, nearPlane, farPlane)
          : -orthographicDepthToViewZ(depth, nearPlane, farPlane);
      }

      void main() {
        vec4 color = texture2D(colorBuffer, screenUv);
        float focusDepth = texture2D(depthBuffer, focusUv).r;
        if (focusDepth < 1.0 && color.a > 0.0) {
          float focus = viewDistance(focusDepth);
          float depth = viewDistance(texture2D(depthBuffer, screenUv).r);
          float range = walking ? max(1.8, focus * 0.12) : focusRange;
          float depthBlur = smoothstep(range, range * 2.8, abs(depth - focus));
          // Keep the area around the ring sharp even where it crosses a depth edge.
          float areaBlur = smoothstep(32.0, 100.0, length((screenUv - focusUv) / pixel));
          float blur = depthBlur * areaBlur;
          if (blur > 0.02) {
            vec4 sum = color;
            for (int i = 0; i < 16; i++) {
              float radius = sqrt((float(i) + 0.5) / 16.0);
              float angle = float(i) * 2.399963;
              vec2 uv = screenUv + vec2(cos(angle), sin(angle)) * radius * blur * 6.0 * pixel;
              vec4 sampleColor = texture2D(colorBuffer, uv);
              float sampleDepth = viewDistance(texture2D(depthBuffer, uv).r);
              float weight = sampleColor.a * (1.0 - smoothstep(0.0, range * 0.2, depth - sampleDepth));
              sum += sampleColor * weight;
            }
            color.rgb = sum.rgb / max(sum.a, 0.0001) * color.a;
          }
        }
        gl_FragColor = vec4(color.rgb / max(color.a, 0.0001), color.a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <premultiplied_alpha_fragment>
      }
    `,
    premultipliedAlpha: renderer.getContextAttributes()?.premultipliedAlpha ?? true,
  }));

  return (scene: T.Scene, camera: T.OrthographicCamera | T.PerspectiveCamera, focusUv: T.Vector2) => {
    renderer.getDrawingBufferSize(size);
    if (!size.x || !size.y) return;
    target.setSize(size.x, size.y);
    const walking = camera instanceof T.PerspectiveCamera;
    const span = walking ? 0 : (camera.top - camera.bottom) / camera.zoom;
    uniforms.pixel.value.set(1 / size.x, 1 / size.y).multiplyScalar(renderer.getPixelRatio());
    uniforms.focusUv.value.copy(focusUv);
    uniforms.nearPlane.value = camera.near;
    uniforms.farPlane.value = camera.far;
    uniforms.walking.value = walking;
    uniforms.focusRange.value = T.MathUtils.clamp(span * .10, 1.6, 8);

    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    quad.render(renderer);
  };
}
