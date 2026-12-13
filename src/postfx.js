import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

/**
 * Hardware-depth Cinema Bokeh DOF + subtle peripheral micro-chromatic dispersion + vignette + nocturnal anti-banding grain.
 * Reads directly from RenderPass's attached DepthTexture (zero extra scene or Water reflection passes).
 */
export class CinemaLensPass extends Pass {
  constructor(camera) {
    super();
    this.camera = camera;

    const shader = {
      uniforms: {
        tColor: { value: null },
        tDepth: { value: null },
        uResolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
        uNear: { value: camera.near },
        uFar: { value: camera.far },
        uFocus: { value: 24.0 },
        uAperture: { value: 0.008 },
        uMaxBlur: { value: 0.0042 },
        uDofEnabled: { value: 1.0 },
        uTime: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        #include <packing>

        uniform sampler2D tColor;
        uniform sampler2D tDepth;
        uniform vec2 uResolution;
        uniform float uNear;
        uniform float uFar;
        uniform float uFocus;
        uniform float uAperture;
        uniform float uMaxBlur;
        uniform float uDofEnabled;
        uniform float uTime;

        varying vec2 vUv;

        float getViewDist(vec2 uv) {
          float d = texture2D(tDepth, uv).x;
          if (d >= 0.9999) return 180.0;
          float vz = perspectiveDepthToViewZ(d, uNear, uFar);
          return clamp(-vz, uNear, uFar);
        }

        void main() {
          vec4 base = texture2D(tColor, vUv);
          float dist = getViewDist(vUv);

          // Attenuate CoC right near eye (< 1.4m) so first-person peripheral wingtips stay graceful
          float nearGuard = smoothstep(0.55, 1.45, dist);
          float rawCoc = abs(dist - uFocus) / max(6.0, dist * 1.15) * uAperture * nearGuard;
          float coc = uDofEnabled * clamp(rawCoc, 0.0, uMaxBlur);

          float aspect = uResolution.y / max(1.0, uResolution.x);
          vec2 scale = vec2(aspect, 1.0) * coc;

          vec3 col = base.rgb;
          if (coc > 0.00018) {
            vec3 acc = base.rgb;
            acc += texture2D(tColor, clamp(vUv + vec2(-0.326, -0.405) * scale, 0.001, 0.999)).rgb;
            acc += texture2D(tColor, clamp(vUv + vec2(-0.840, -0.073) * scale, 0.001, 0.999)).rgb;
            acc += texture2D(tColor, clamp(vUv + vec2(-0.495,  0.657) * scale, 0.001, 0.999)).rgb;
            acc += texture2D(tColor, clamp(vUv + vec2( 0.862, -0.244) * scale, 0.001, 0.999)).rgb;
            acc += texture2D(tColor, clamp(vUv + vec2( 0.419,  0.767) * scale, 0.001, 0.999)).rgb;
            acc += texture2D(tColor, clamp(vUv + vec2( 0.245, -0.893) * scale, 0.001, 0.999)).rgb;
            col = acc / 7.0;
          } else {
            // Subtle edge micro-chromatic lens dispersion near far corners
            vec2 off = (vUv - 0.5) * 0.00065;
            float r = texture2D(tColor, clamp(vUv + off, 0.001, 0.999)).r;
            float b = texture2D(tColor, clamp(vUv - off, 0.001, 0.999)).b;
            col.r = mix(col.r, r, 0.45);
            col.b = mix(col.b, b, 0.45);
          }

          // Soft optical lens vignette
          vec2 dc = (vUv - 0.5) * 1.414;
          float r2 = dot(dc, dc);
          float vig = 1.0 - 0.16 * smoothstep(0.35, 1.05, r2);
          col *= vig;

          // Subtle nocturnal anti-banding micro-grain
          float n = fract(sin(dot(vUv * uResolution + uTime * 37.0, vec2(12.9898, 78.233))) * 43758.5453);
          col += (n - 0.5) * 0.007;

          gl_FragColor = vec4(max(col, 0.0), base.a);
        }
      `,
    };

    this.uniforms = shader.uniforms;
    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: shader.vertexShader,
      fragmentShader: shader.fragmentShader,
      depthTest: false,
      depthWrite: false,
    });
    this._fsQuad = new FullScreenQuad(this.material);
  }

  render(renderer, writeBuffer, readBuffer) {
    this.uniforms.tColor.value = readBuffer.texture;
    this.uniforms.tDepth.value = readBuffer.depthTexture;
    this.uniforms.uNear.value = this.camera.near;
    this.uniforms.uFar.value = this.camera.far;

    if (this.renderToScreen) {
      renderer.setRenderTarget(null);
      this._fsQuad.render(renderer);
    } else {
      renderer.setRenderTarget(writeBuffer);
      if (this.clear) renderer.clear();
      this._fsQuad.render(renderer);
    }
  }

  setSize(width, height) {
    this.uniforms.uResolution.value.set(Math.max(1, width), Math.max(1, height));
  }

  dispose() {
    this.material.dispose();
    this._fsQuad.dispose();
  }
}
