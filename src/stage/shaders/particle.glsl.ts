export const PARTICLE_VERTEX_SHADER = /* glsl */ `
attribute vec3 aSeed;
attribute vec4 aRand;
attribute float aSize;

uniform float uBreak;
uniform float uFlow;
uniform vec3 uAttract[3];
uniform float uSettle;
uniform float uTime;
uniform float uSizeScale;
uniform float uFade;

varying float vAlpha;
varying vec4 vRand;
varying float vAngle;
varying float vGlint;

const float TWO_PI = 6.28318530718;

void main() {
  // 1. Keluar dari permukaan botol + drift curl-like deterministik (tanpa integrasi Euler)
  vec3 outDir = vec3(aSeed.x, (aSeed.y - 1.0) * 0.35, aSeed.z);
  float outLen = length(outDir);
  vec3 radial = outLen > 0.0001 ? outDir / outLen : vec3(0.0, 1.0, 0.0);

  float curlX = sin(aSeed.y * 3.1 + uTime * 0.7 + aRand.x * TWO_PI) * 0.45 +
                cos(uTime * 0.4 + aRand.y * TWO_PI) * 0.25;
  float curlY = cos(aSeed.x * 3.7 + uTime * 0.6 + aRand.y * TWO_PI) * 0.35 +
                sin(uTime * 0.5 + aRand.z * TWO_PI) * 0.2;
  float curlZ = sin(aSeed.z * 3.3 - uTime * 0.65 + aRand.z * TWO_PI) * 0.45 +
                cos(uTime * 0.35 + aRand.w * TWO_PI) * 0.25;

  vec3 driftOffset = radial * (0.75 + 2.2 * aRand.w) + vec3(curlX, curlY, curlZ);
  vec3 driftPos = aSeed + driftOffset * uBreak;

  // 2. Tarikan ke posisi 3 ikan (uAttract[0..2]) dengan spiral halus saat uFlow naik
  int fishIdx = int(mod(floor(aRand.w * 3.0), 3.0));
  vec3 attractTarget = fishIdx == 0 ? uAttract[0] : (fishIdx == 1 ? uAttract[1] : uAttract[2]);
  vec3 funnelOffset = vec3(
    cos(aRand.x * TWO_PI + uFlow * 5.0),
    sin(aRand.y * TWO_PI + uFlow * 4.0) * 0.5,
    sin(aRand.x * TWO_PI + uFlow * 5.0)
  ) * (1.0 - uFlow) * 0.45;
  float flowMix = smoothstep(0.0, 1.0, uFlow);
  vec3 flowPos = mix(driftPos, attractTarget + funnelOffset, flowMix);

  // 3. Mengendap di atas filet di piring top-down (uSettle)
  float r = sqrt(clamp(aRand.x, 0.0, 1.0));
  float ang = aRand.y * TWO_PI;
  vec3 filletTarget = vec3(cos(ang) * r * 1.05, 0.24 + aRand.z * 0.08, sin(ang) * r * 0.42);
  float settleMix = smoothstep(0.0, 1.0, uSettle);
  vec3 finalPos = mix(flowPos, filletTarget, settleMix);

  vec4 mvPosition = modelViewMatrix * vec4(finalPos, 1.0);
  gl_Position = projectionMatrix * mvPosition;

  // Variasi ukuran organik (serbuk halus -> serpihan pipih -> serat mikro) + tumbukan kilau cahaya
  float sizeSkew = mix(0.68, 1.65, aRand.z * aRand.z);
  float flowShrink = mix(1.0, 0.24, smoothstep(0.35, 1.0, uFlow) * (1.0 - settleMix));
  float perspectiveScale = clamp(7.2 / max(1.5, -mvPosition.z), 0.65, 2.35);
  gl_PointSize = max(1.4, aSize * sizeSkew * uSizeScale * flowShrink * perspectiveScale);

  // Rotasi lambat dan kilau polimer yang berkedip alami saat kepingan mikroplastik berputar
  float spinSpeed = mix(-1.4, 1.4, aRand.y);
  vAngle = aRand.x * TWO_PI + uTime * spinSpeed + uBreak * (aRand.z - 0.5) * 3.5;
  float tumble = sin(uTime * (1.2 + aRand.w * 2.4) + aRand.x * TWO_PI + aRand.y * 5.0);
  vGlint = pow(max(0.0, tumble), 5.0);
  vRand = aRand;

  // Opasitas lembut: terlihat saat keluar dari botol atau saat menyatu kembali di punchline
  float breakVis = smoothstep(0.0, 0.08, max(uBreak, max(uFlow, uSettle)));
  vAlpha = uFade * mix(0.28, 0.94, breakVis);
}
`;

export const PARTICLE_FRAGMENT_SHADER = /* glsl */ `
precision mediump float;

uniform vec3 uColor;
varying float vAlpha;
varying vec4 vRand;
varying float vAngle;
varying float vGlint;

void main() {
  // Putar koordinat sprite agar setiap serpihan/serat punya orientasi unik yang berputar pelan
  vec2 p = gl_PointCoord - vec2(0.5);
  float ca = cos(vAngle);
  float sa = sin(vAngle);
  vec2 rp = vec2(p.x * ca - p.y * sa, p.x * sa + p.y * ca);

  float kind = vRand.x;
  float mask = 0.0;
  float rimSheen = 0.0;

  if (kind < 0.54) {
    // 1. Kepingan PET pipih bertepi tidak beraturan (asymmetric angular flake)
    vec2 stretched = vec2(rp.x * mix(0.85, 1.45, vRand.y), rp.y * mix(1.1, 1.9, vRand.z));
    float ang = atan(stretched.y, stretched.x);
    float jag =
      0.34 +
      0.085 * sin(ang * 3.0 + vRand.w * 6.28) +
      0.055 * cos(ang * 5.0 - vRand.y * 6.28) +
      0.03 * sin(ang * 7.0 + vRand.z * 6.28);
    float d = length(stretched) - jag;
    mask = 1.0 - smoothstep(-0.04, 0.05, d);
    // Tepi kepingan plastik tipis menangkap pantulan lebih terang daripada bagian tengah bening
    float edgeBand = smoothstep(-0.18, -0.02, d) * mask;
    rimSheen = edgeBand * 0.55;
    mask *= mix(0.58, 1.0, edgeBand);
  } else if (kind < 0.78) {
    // 2. Serat mikroplastik (micro-fiber) melengkung tipis
    float bend = sin(rp.x * 5.5 + vRand.w * 6.28) * 0.09;
    float dy = abs(rp.y - bend);
    float dx = abs(rp.x);
    float fiberHalfLen = mix(0.28, 0.45, vRand.y);
    float thickness = mix(0.045, 0.085, vRand.z);
    float across = 1.0 - smoothstep(thickness * 0.45, thickness, dy);
    float along = 1.0 - smoothstep(fiberHalfLen * 0.72, fiberHalfLen, dx);
    mask = across * along * 0.92;
    rimSheen = (1.0 - smoothstep(0.0, thickness * 0.55, dy)) * along * 0.42;
  } else {
    // 3. Butiran serpihan keras bersudut (faceted micro-granule) dengan kilau tajam
    vec2 q = abs(rp * vec2(1.0 + vRand.y * 0.65, 1.0 + vRand.z * 0.65));
    float oct = max(q.x + q.y * 0.65, q.y + q.x * 0.55) - mix(0.22, 0.34, vRand.w);
    mask = 1.0 - smoothstep(-0.035, 0.045, oct);
    float facet = smoothstep(0.18, 0.0, length(rp - vec2(-0.08, -0.08)));
    rimSheen = facet * 0.75;
  }

  // Variasi warna polimer dingin alami (bening es, biru PET tipis, abu-laut) + kilau sudut cahaya
  vec3 petTint = mix(vec3(0.76, 0.90, 1.0), vec3(1.0, 1.0, 1.0), vRand.w);
  vec3 baseCol = uColor * petTint;
  vec3 finalCol = baseCol * (0.82 + rimSheen * 0.75) + vec3(0.55, 0.78, 0.98) * (vGlint * (0.45 + rimSheen));

  float alpha = mask * vAlpha * (0.72 + vGlint * 0.45);
  if (alpha <= 0.002) discard;
  gl_FragColor = vec4(finalCol, min(1.0, alpha));
}
`;
