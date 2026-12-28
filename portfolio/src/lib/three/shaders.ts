import * as THREE from "three";

export function createCaptainCoreMaterial(
  accentHex: number,
  secondaryHex: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPulse: { value: 0 },
      uAccent: { value: new THREE.Color(accentHex) },
      uSecondary: { value: new THREE.Color(secondaryHex) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;
      uniform float uTime;
      uniform float uPulse;

      void main() {
        vLocalPos = position;
        float ripple =
          sin(position.y * 5.0 + uTime * 2.6) *
          cos(position.x * 4.5 - uTime * 2.1) *
          (0.025 + uPulse * 0.08);
        vec3 displaced = position + normal * ripple;
        vec4 mvPosition = modelViewMatrix * vec4(displaced, 1.0);
        vViewPos = -mvPosition.xyz;
        vNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying vec3 vLocalPos;
      uniform float uTime;
      uniform float uPulse;
      uniform vec3 uAccent;
      uniform vec3 uSecondary;

      void main() {
        vec3 N = normalize(vNormal);
        vec3 V = normalize(vViewPos);
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.2);
        float bands = 0.5 + 0.5 * sin(vLocalPos.y * 12.0 - uTime * 3.8 + sin(vLocalPos.x * 7.0 + uTime));
        vec3 baseCol = mix(uAccent * 0.85, uSecondary * 1.15, bands * 0.6 + fresnel * 0.4);
        float energy = 1.25 + fresnel * (1.85 + uPulse * 1.35) + uPulse * 0.8;
        gl_FragColor = vec4(baseCol * energy, 1.0);
      }
    `,
    toneMapped: false,
  });
}

export function createConduitMaterial(
  accentHex: number,
  secondaryHex: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPulse: { value: 0 },
      uAccent: { value: new THREE.Color(accentHex) },
      uSecondary: { value: new THREE.Color(secondaryHex) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uPulse;
      uniform vec3 uAccent;
      uniform vec3 uSecondary;

      void main() {
        float flow = fract(vUv.x * 3.2 - uTime * (0.65 + uPulse * 0.9));
        float packet = smoothstep(0.0, 0.14, flow) * smoothstep(0.45, 0.16, flow);
        vec3 col = mix(uAccent * 0.42, mix(uAccent, uSecondary, 0.45) * (2.3 + uPulse * 1.4), packet);
        float alpha = 0.38 + packet * 0.62;
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}

export function createVortexParticlesMaterial(
  accentHex: number,
  secondaryHex: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uPulse: { value: 0 },
      uAccent: { value: new THREE.Color(accentHex) },
      uSecondary: { value: new THREE.Color(secondaryHex) },
    },
    vertexShader: /* glsl */ `
      attribute float aScale;
      attribute float aMix;
      varying float vMix;
      varying float vAlpha;
      uniform float uTime;
      uniform float uPixelRatio;
      uniform float uPulse;

      void main() {
        vMix = aMix;
        vec3 pos = position;
        float angle = uTime * (0.12 + aMix * 0.14);
        float c = cos(angle);
        float s = sin(angle);
        pos.xz = mat2(c, -s, s, c) * pos.xz;
        pos.y += sin(uTime * 0.9 + aMix * 12.0) * 0.25;
        vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = aScale * (120.0 + uPulse * 55.0) * uPixelRatio / max(1.0, -mvPosition.z);
        vAlpha = 0.38 + 0.42 * sin(uTime * 1.8 + aMix * 19.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vMix;
      varying float vAlpha;
      uniform vec3 uAccent;
      uniform vec3 uSecondary;

      void main() {
        float d = length(gl_PointCoord - vec2(0.5));
        if (d > 0.5) discard;
        float soft = smoothstep(0.5, 0.08, d);
        vec3 col = mix(uAccent, uSecondary, vMix) * 1.45;
        gl_FragColor = vec4(col, soft * vAlpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
}

export function createShockwaveMaterial(accentHex: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uProgress: { value: 1.0 },
      uAccent: { value: new THREE.Color(accentHex) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uProgress;
      uniform vec3 uAccent;

      void main() {
        if (uProgress >= 0.999) discard;
        float dist = length(vUv - vec2(0.5)) * 2.0;
        float radius = mix(0.06, 0.98, uProgress);
        float ring = smoothstep(radius - 0.09, radius, dist) * smoothstep(radius + 0.03, radius, dist);
        float fade = pow(1.0 - uProgress, 1.65);
        gl_FragColor = vec4(uAccent * 2.4, ring * fade * 0.9);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}

export function createDuskSkyMaterial(accentHex: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uAccent: { value: new THREE.Color(accentHex) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vWorldDir;
      uniform float uTime;
      uniform vec3 uAccent;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      void main() {
        vec3 d = normalize(vWorldDir);
        float h = clamp(d.y, -0.2, 1.0);

        // Deep dark dusk sunset palette
        vec3 zenith = vec3(0.025, 0.022, 0.068);
        vec3 midSky = vec3(0.095, 0.042, 0.13);
        vec3 sunsetBand = vec3(0.32, 0.095, 0.16);
        vec3 horizonGlow = vec3(0.68, 0.28, 0.14);

        vec3 col = mix(sunsetBand, midSky, smoothstep(0.02, 0.26, h));
        col = mix(col, zenith, smoothstep(0.22, 0.72, h));

        // Directional setting-sun glow behind the amphitheater
        vec3 sunDir = normalize(vec3(-0.42, 0.09, -0.90));
        float sunDot = max(dot(d, sunDir), 0.0);
        float wideGlow = pow(sunDot, 3.2) * smoothstep(0.55, -0.05, h);
        float coreSun = pow(sunDot, 36.0) * smoothstep(-0.04, 0.04, h);
        float horizonBand = exp(-abs(h - 0.02) * 9.5);

        col += horizonGlow * horizonBand * 0.42;
        col += vec3(0.92, 0.34, 0.18) * wideGlow * 0.55;
        col += vec3(1.0, 0.62, 0.34) * coreSun * 0.85;
        col += uAccent * horizonBand * 0.05;

        // Subtle atmospheric horizon cloud wisps
        float cloud = sin(d.x * 9.0 + uTime * 0.03) * cos(d.z * 7.0 - uTime * 0.02);
        col += vec3(0.18, 0.06, 0.09) * smoothstep(0.04, 0.18, h) * smoothstep(0.42, 0.16, h) * (0.35 + 0.35 * cloud);

        // Faint twilight stars high in the sky
        if (h > 0.18) {
          vec2 starUv = floor(vec2(atan(d.z, d.x) * 42.0, d.y * 85.0));
          float n = hash21(starUv);
          if (n > 0.992) {
            float twinkle = 0.5 + 0.5 * sin(uTime * 2.2 + n * 180.0);
            col += vec3(0.85, 0.90, 1.0) * twinkle * smoothstep(0.18, 0.52, h) * 0.65;
          }
        }

        // Ground-bounce darkness below horizon
        if (h < 0.0) {
          col = mix(col, vec3(0.025, 0.022, 0.04), smoothstep(0.0, -0.18, h));
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
  });
}
