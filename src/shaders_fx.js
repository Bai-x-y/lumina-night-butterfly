import * as THREE from 'three';

/**
 * Inject animated underwater caustic light patterns onto MeshStandardMaterial / MeshPhysicalMaterial.
 * Modulates outgoingLight before tone mapping & fog so caustics blend naturally with abyssal depth.
 */
export function patchUnderwaterCausticsMaterial(material, sharedUniforms, opts = {}) {
  const intensity = typeof opts.intensity === 'number' ? opts.intensity : 0.42;
  const scale = typeof opts.scale === 'number' ? opts.scale : 0.14;
  const color = new THREE.Color(opts.color !== undefined ? opts.color : 0x26c6ff);
  const cacheKey = `lumina_caustics_${opts.key || 'std'}`;

  material.customProgramCacheKey = () => cacheKey;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uCausticTime = sharedUniforms.uCausticTime;
    shader.uniforms.uCausticBoost = sharedUniforms.uCausticBoost;
    shader.uniforms.uCausticColor = { value: color };
    shader.uniforms.uCausticIntensity = { value: intensity };
    shader.uniforms.uCausticScale = { value: scale };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vCausticWPos;
        varying vec3 vCausticWNrm;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 cWPos = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          cWPos = instanceMatrix * cWPos;
        #endif
        cWPos = modelMatrix * cWPos;
        vCausticWPos = cWPos.xyz;
        mat3 cNrmMat = mat3( modelMatrix );
        #ifdef USE_INSTANCING
          cNrmMat = cNrmMat * mat3( instanceMatrix );
        #endif
        vCausticWNrm = normalize( cNrmMat * objectNormal );`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uCausticTime;
        uniform float uCausticBoost;
        uniform vec3 uCausticColor;
        uniform float uCausticIntensity;
        uniform float uCausticScale;
        varying vec3 vCausticWPos;
        varying vec3 vCausticWNrm;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `vec2 cUv = vCausticWPos.xz * uCausticScale;
        float ct = uCausticTime * 0.72;
        float ca = sin( cUv.x * 1.45 + ct + cos( cUv.y * 1.25 - ct * 0.65 ) );
        float cb = cos( cUv.y * 1.55 - ct * 0.85 + sin( cUv.x * 1.15 + ct * 0.55 ) );
        float cc = sin( ( cUv.x + cUv.y ) * 1.05 - ct * 0.48 );
        float cNet = pow( max( 0.0001, 0.5 + 0.34 * ca * cb + 0.16 * cc ), 3.2 );
        float cUp = smoothstep( -0.10, 0.72, normalize( vCausticWNrm ).y );
        float cFade = smoothstep( 104.0, 16.0, length( vCausticWPos.xz ) );
        float cMod = cNet * cUp * cFade * ( 1.0 + uCausticBoost * 0.65 );
        outgoingLight += uCausticColor * cMod * uCausticIntensity;
        #include <opaque_fragment>`,
      );
  };
  material.needsUpdate = true;
  return material;
}

/**
 * Add backlit subsurface scattering (SSS) & soft bioluminescent Fresnel rim to organic materials.
 */
export function patchBiolumSssMaterial(material, opts = {}) {
  const color = new THREE.Color(opts.color !== undefined ? opts.color : 0x45f0ff);
  const rimStrength = typeof opts.rimStrength === 'number' ? opts.rimStrength : 0.34;
  const sssStrength = typeof opts.sssStrength === 'number' ? opts.sssStrength : 0.28;
  const rimPower = typeof opts.rimPower === 'number' ? opts.rimPower : 2.6;
  const lightDir = (opts.lightDir ? opts.lightDir.clone() : new THREE.Vector3(-0.35, 0.82, -0.45)).normalize();
  const cacheKey = `lumina_sss_${opts.key || 'std'}`;

  material.customProgramCacheKey = () => cacheKey;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSssColor = { value: color };
    shader.uniforms.uRimStrength = { value: rimStrength };
    shader.uniforms.uSssStrength = { value: sssStrength };
    shader.uniforms.uRimPower = { value: rimPower };
    shader.uniforms.uSssLightDir = { value: lightDir };

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSssColor;
        uniform float uRimStrength;
        uniform float uSssStrength;
        uniform float uRimPower;
        uniform vec3 uSssLightDir;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `vec3 sN = normalize( normal );
        vec3 sV = normalize( vViewPosition );
        float sNdv = clamp( abs( dot( sN, sV ) ), 0.0, 1.0 );
        float sRim = pow( max( 0.0001, 1.0 - sNdv ), uRimPower );
        vec3 sLView = normalize( ( viewMatrix * vec4( uSssLightDir, 0.0 ) ).xyz );
        float sBack = pow( max( 0.0001, clamp( dot( sV, -sLView ) * 0.5 + 0.5, 0.0, 1.0 ) ), 2.4 );
        outgoingLight += uSssColor * ( sRim * uRimStrength + sBack * uSssStrength );
        #include <opaque_fragment>`,
      );
  };
  material.needsUpdate = true;
  return material;
}

/**
 * Concentric low-altitude ground/water height-mist curtains that hug terrain/water
 * without graying out the upper starry sky or aurora.
 */
export function createHeightMistBand(opts = {}) {
  const group = new THREE.Group();
  let targetBaseY = typeof opts.baseY === 'number' ? opts.baseY : -11.5;
  group.position.y = targetBaseY;

  const layers = [];
  const specs = [
    { radius: 48, height: 7.5, opacity: 0.085, speed: 0.14 },
    { radius: 84, height: 11.5, opacity: 0.072, speed: -0.10 },
    { radius: 122, height: 18.0, opacity: 0.088, speed: 0.06 },
  ];

  for (const sp of specs) {
    const geo = new THREE.CylinderGeometry(sp.radius, sp.radius, sp.height, 48, 1, true);
    geo.translate(0, sp.height * 0.5, 0);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      fog: false,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color(opts.colorHex !== undefined ? opts.colorHex : 0x2898d8) },
        uOpacity: { value: sp.opacity },
        uSpeed: { value: sp.speed },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uColor;
        uniform float uOpacity;
        uniform float uSpeed;
        varying vec2 vUv;
        void main() {
          float yFade = pow(max(0.0001, 1.0 - vUv.y), 2.1) * smoothstep(0.0, 0.18, vUv.y);
          float w1 = 0.5 + 0.5 * sin(vUv.x * 18.84955 + uTime * uSpeed + sin(vUv.y * 4.2 - uTime * 0.25));
          float w2 = 0.5 + 0.5 * cos(vUv.x * 12.56637 - uTime * uSpeed * 0.8 + vUv.y * 3.1);
          float wisp = smoothstep(0.18, 0.96, w1 * 0.58 + w2 * 0.42);
          float a = yFade * wisp * uOpacity;
          gl_FragColor = vec4(uColor * a, a);
        }
      `,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = -2;
    group.add(mesh);
    layers.push({ mesh, mat, baseOpacity: sp.opacity });
  }

  function setColor(hexOrColor) {
    for (const l of layers) {
      if (hexOrColor && hexOrColor.isColor) {
        l.mat.uniforms.uColor.value.copy(hexOrColor);
      } else {
        l.mat.uniforms.uColor.value.setHex(hexOrColor);
      }
    }
  }

  function setBaseY(y) {
    targetBaseY = y;
    group.position.y = y;
  }

  function update(dt, t, playerPos, mistMul = 1.0) {
    if (playerPos) {
      group.position.x += (playerPos.x - group.position.x) * Math.min(1, dt * 1.8);
      group.position.z += (playerPos.z - group.position.z) * Math.min(1, dt * 1.8);
    }
    group.position.y += (targetBaseY - group.position.y) * Math.min(1, dt * 3.0);
    for (const l of layers) {
      l.mat.uniforms.uTime.value = t;
      l.mat.uniforms.uOpacity.value = l.baseOpacity * (0.75 + 0.35 * mistMul);
    }
  }

  return { group, setColor, setBaseY, update };
}

/**
 * Inject GPU vertex wind/current sway into MeshStandardMaterial / MeshPhysicalMaterial.
 * Supports both single meshes and THREE.InstancedMesh with per-instance world phase offsets.
 */
export function patchWindSwayMaterial(material, sharedUniforms, opts = {}) {
  const amp = typeof opts.amp === 'number' ? opts.amp : 0.35;
  const freq = typeof opts.freq === 'number' ? opts.freq : 1.25;
  const speed = typeof opts.speed === 'number' ? opts.speed : 1.1;
  const minY = typeof opts.minY === 'number' ? opts.minY : 0.0;
  const span = typeof opts.span === 'number' ? opts.span : 10.0;
  const power = typeof opts.power === 'number' ? opts.power : 1.6;
  const vertLift = typeof opts.vertLift === 'number' ? opts.vertLift : 0.15;
  const useUvY = opts.axis === 'uvY';
  const cacheKey = `lumina_wind_${opts.key || 'std'}_${useUvY ? 'uv' : 'y'}`;

  const prevCompile = Object.prototype.hasOwnProperty.call(material, 'onBeforeCompile') ? material.onBeforeCompile : null;
  const prevCacheKey = Object.prototype.hasOwnProperty.call(material, 'customProgramCacheKey') ? material.customProgramCacheKey : null;

  material.customProgramCacheKey = function customWindCacheKey() {
    const baseKey = typeof prevCacheKey === 'function' ? prevCacheKey.call(this) : '';
    return baseKey ? `${baseKey}|${cacheKey}` : cacheKey;
  };

  material.onBeforeCompile = function onBeforeCompileWind(shader, renderer) {
    if (typeof prevCompile === 'function') {
      prevCompile.call(this, shader, renderer);
    }
    shader.uniforms.uWindTime = sharedUniforms.uWindTime;
    shader.uniforms.uWindAmp = { value: amp };
    shader.uniforms.uWindFreq = { value: freq };
    shader.uniforms.uWindSpeed = { value: speed };
    shader.uniforms.uWindMinY = { value: minY };
    shader.uniforms.uWindSpan = { value: span };
    shader.uniforms.uWindPower = { value: power };
    shader.uniforms.uWindVertLift = { value: vertLift };

    const weightExpr = useUvY
      ? 'float wH = pow( max( 0.0001, clamp( uv.y, 0.0, 1.0 ) ), uWindPower );'
      : 'float wH = pow( max( 0.0001, clamp( ( position.y - uWindMinY ) / max( 0.001, uWindSpan ), 0.0, 1.0 ) ), uWindPower );';

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWindTime;
        uniform float uWindAmp;
        uniform float uWindFreq;
        uniform float uWindSpeed;
        uniform float uWindMinY;
        uniform float uWindSpan;
        uniform float uWindPower;
        uniform float uWindVertLift;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec2 wSeed = modelMatrix[3].xz;
        #ifdef USE_INSTANCING
          wSeed += instanceMatrix[3].xz;
        #endif
        ${weightExpr}
        float wPhase = uWindTime * uWindSpeed + ( wSeed.x * 0.21 + wSeed.y * 0.17 ) + ( position.y + position.z ) * uWindFreq * 0.12;
        float wSwayX = sin( wPhase ) + 0.35 * sin( wPhase * 2.13 + 1.1 );
        float wSwayZ = cos( wPhase * 0.87 + 0.7 ) + 0.30 * sin( wPhase * 1.71 - 0.5 );
        transformed.x += wSwayX * uWindAmp * wH;
        transformed.z += wSwayZ * uWindAmp * 0.72 * wH;
        transformed.y += sin( wPhase * 1.35 ) * uWindAmp * uWindVertLift * wH;`,
      );
  };
  material.needsUpdate = true;
  return material;
}
