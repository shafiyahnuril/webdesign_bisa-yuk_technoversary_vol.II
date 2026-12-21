export const WATER_VERTEX_SHADER = /* glsl */ `
uniform float uTime;
uniform vec2 uSize;
uniform vec2 uCenterOffset;
uniform float uAmplitude;
uniform float uSpeed;
uniform float uWavelengthScale;
uniform vec4 uWave0;
uniform vec4 uWave1;
uniform vec4 uWave2;
uniform vec3 uWaveWeights;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec2 vUv;
varying float vHeightNorm;
varying float vJacobian;

const float TWO_PI = 6.28318530718;

void addGerstnerWave(
  vec4 wave,
  float weight,
  vec2 baseXZ,
  inout vec3 offset,
  inout vec3 dPdx,
  inout vec3 dPdz
) {
  float amp = uAmplitude * weight;
  if (amp <= 0.00001) return;

  float wavelength = max(0.1, wave.w * uWavelengthScale);
  float k = TWO_PI / wavelength;
  float c = sqrt(9.8 / k) * uSpeed;
  float h = min(amp * wave.z, 0.72 / (k * 3.0));
  float phase = k * (wave.x * baseXZ.x + wave.y * baseXZ.y) + c * uTime;
  float s = sin(phase);
  float cs = cos(phase);

  offset.x += wave.x * h * cs;
  offset.z += wave.y * h * cs;
  offset.y += amp * s;

  dPdx += vec3(
    -wave.x * wave.x * k * h * s,
    wave.x * k * amp * cs,
    -wave.x * wave.y * k * h * s
  );
  dPdz += vec3(
    -wave.x * wave.y * k * h * s,
    wave.y * k * amp * cs,
    -wave.y * wave.y * k * h * s
  );
}

void main() {
  vUv = uv;
  vec2 worldBaseXZ = position.xz * uSize + uCenterOffset;
  vec3 offset = vec3(0.0);
  vec3 dPdx = vec3(1.0, 0.0, 0.0);
  vec3 dPdz = vec3(0.0, 0.0, 1.0);

  addGerstnerWave(uWave0, uWaveWeights.x, worldBaseXZ, offset, dPdx, dPdz);
  addGerstnerWave(uWave1, uWaveWeights.y, worldBaseXZ, offset, dPdx, dPdz);
  addGerstnerWave(uWave2, uWaveWeights.z, worldBaseXZ, offset, dPdx, dPdz);

  vec3 localDisplaced = vec3(
    worldBaseXZ.x + offset.x - uCenterOffset.x,
    offset.y,
    worldBaseXZ.y + offset.z - uCenterOffset.y
  );

  vec4 worldPosition = modelMatrix * vec4(localDisplaced, 1.0);
  vWorldPos = worldPosition.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normalize(cross(dPdz, dPdx)));
  vHeightNorm = uAmplitude > 0.0001 ? clamp(offset.y / uAmplitude * 0.5 + 0.5, 0.0, 1.0) : 0.5;
  // Kompresi permukaan Gerstner (Jacobian 2D): nilai kecil menandakan puncak ombak curam siap berbuih
  vJacobian = dPdx.x * dPdz.z - dPdx.z * dPdz.x;

  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;

export const WATER_FRAGMENT_SHADER = /* glsl */ `
#ifdef LOW_QUALITY
precision mediump float;
#else
precision highp float;
#endif

uniform float uTime;
uniform float uMode;
uniform float uClean;
uniform float uTurbid;
uniform float uUnderwater;
uniform float uOpacity;
uniform float uCausticsEnabled;
uniform sampler2D tCaustics;
uniform vec3 uDeepColor;
uniform vec3 uShallowColor;
uniform vec3 uTurbidColor;
uniform vec3 uSkyColor;
uniform vec3 uFoamColor;
uniform vec3 uSunDir;
uniform float uSunIntensity;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform vec4 uFoamPoints[6];

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec2 vUv;
varying float vHeightNorm;
varying float vJacobian;

#ifndef LOW_QUALITY
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// footprint = ukuran satu piksel di dunia (fwidth); oktaf yang periodenya mendekati 1 piksel dimatikan.
float octaveVisibility(float footprint, float frequency) {
  return 1.0 - smoothstep(0.16, 0.4, footprint * frequency);
}

// Pola jaring busa berenda (ridged cellular noise 2 lapis) agar buih laut tampak organik
float lacyFoamNoise(vec2 p, float t, float footprint) {
  vec2 p1 = p * 1.65 + vec2(t * 0.28, -t * 0.19);
  vec2 p2 = p * 3.9 - vec2(t * 0.34, t * 0.27);
  float n1 = valueNoise(p1);
  float n2 = valueNoise(p2);
  float ridge = 1.0 - abs(n1 * 2.0 - 1.0);
  // lapis halus yang dipadamkan diganti nilai rata-ratanya agar kecerahan buih tetap stabil
  float fineVisible = octaveVisibility(footprint, 3.9);
  return ridge * 0.62 + mix(0.5, n2, fineVisible) * 0.38;
}

// Perturbasi normal mikro-riak 3 oktaf (gelombang kapiler & angin di permukaan air)
vec3 microRippleNormal(vec2 xz, float t, float distFade, float footprint) {
  float e = 0.04;
  float v1 = octaveVisibility(footprint, 1.9);
  float v2 = octaveVisibility(footprint, 4.8);
  float v3 = octaveVisibility(footprint, 11.2);
  vec2 p1 = xz * 1.9 + vec2(t * 0.42, t * 0.28);
  vec2 p2 = xz * 4.8 + vec2(-t * 0.56, t * 0.44);
  vec2 p3 = xz * 11.2 + vec2(t * 0.72, -t * 0.64);

  float w1 = 0.52 * v1;
  float w2 = 0.32 * v2;
  float w3 = 0.16 * v3;
  float h0 = valueNoise(p1) * w1 + valueNoise(p2) * w2 + valueNoise(p3) * w3;
  float hx = valueNoise(p1 + vec2(e, 0.0)) * w1 +
             valueNoise(p2 + vec2(e * 1.8, 0.0)) * w2 +
             valueNoise(p3 + vec2(e * 2.6, 0.0)) * w3;
  float hz = valueNoise(p1 + vec2(0.0, e)) * w1 +
             valueNoise(p2 + vec2(0.0, e * 1.8)) * w2 +
             valueNoise(p3 + vec2(0.0, e * 2.6)) * w3;

  float amp = 0.24 * distFade;
  return vec3((h0 - hx) / e * amp, 0.0, (h0 - hz) / e * amp);
}
#endif

void main() {
  vec3 viewVec = cameraPosition - vWorldPos;
  float dist = length(viewVec);
  // Ukuran satu piksel di bidang air (satuan dunia) untuk penyaringan detail frekuensi tinggi
  float footprint = length(fwidth(vWorldPos.xz));
  vec3 V = dist > 0.0001 ? viewVec / dist : vec3(0.0, 1.0, 0.0);

  vec3 N = normalize(vWorldNormal);
  if (!gl_FrontFacing) {
    N = -N;
  }

  // Mikro-riak permukaan berdasar jarak agar horizon tetap bersih tanpa aliasing
  float nearFade = 1.0 - smoothstep(14.0, 56.0, dist);
#ifndef LOW_QUALITY
  vec3 ripple = microRippleNormal(vWorldPos.xz, uTime, nearFade * (1.0 - 0.5 * uUnderwater), footprint);
  N = normalize(N + ripple);
#else
  float lowRipX = sin(vWorldPos.x * 2.4 + uTime * 1.1) * 0.03 * nearFade;
  float lowRipZ = cos(vWorldPos.z * 2.7 - uTime * 0.9) * 0.03 * nearFade;
  N = normalize(N + vec3(lowRipX, 0.0, lowRipZ));
#endif

  float NdotV = clamp(dot(N, V), 0.0, 1.0);
  float f1 = 1.0 - NdotV;
  float f2 = f1 * f1;
  // Schlick Fresnel air (F0 = 0.02 untuk IOR 1.333)
  float fresnel = 0.02 + 0.98 * (f2 * f2 * f1);

  // Gradasi warna kedalaman optis: palung dalam gelap -> lereng dangkal -> tepi sungai lebih terang
  float riverFlag = step(uMode, 0.5) + step(2.5, uMode);
  float bankShallow = smoothstep(0.18, 0.92, abs(vUv.y - 0.5) * 2.0) * clamp(riverFlag, 0.0, 1.0);
  float depthAngle = pow(NdotV, 0.65);
  float shallowMix = clamp(vHeightNorm * 0.52 + (1.0 - depthAngle) * 0.28 + bankShallow * 0.42, 0.0, 1.0);
  vec3 baseWater = mix(uDeepColor, uShallowColor, shallowMix);
  baseWater = mix(baseWater, uTurbidColor, clamp(uTurbid, 0.0, 1.0) * (1.0 - uClean));

  // Hamburan cahaya bawah permukaan (subsurface scattering) di puncak ombak tipis
  vec3 L = normalize(uSunDir);
  float waveThin = smoothstep(0.55, 0.96, vHeightNorm);
  float backLight = pow(clamp(dot(V, normalize(-L + N * 0.48)), 0.0, 1.0), 3.0);
  float sssFactor = waveThin * (0.28 + backLight * 0.72) * (0.35 + uSunIntensity * 0.65) * (1.0 - uTurbid * 0.55);
  vec3 sssTint = mix(uShallowColor * 1.42, vec3(0.24, 0.72, 0.74), 0.35 + uClean * 0.35);
  baseWater += sssTint * sssFactor * 0.36;

  // Pantulan langit lembut terarah refleksi (zenith gelap -> horizon berkabut lembut)
  vec3 R = reflect(-V, N);
  float skyHorizon = pow(1.0 - clamp(R.y, 0.0, 1.0), 2.4);
  vec3 skyZenith = mix(uDeepColor * 1.15, uSkyColor * 0.74, 0.55);
  vec3 skyRefl = mix(skyZenith, uSkyColor * 1.08, skyHorizon);
#ifndef LOW_QUALITY
  float skyCloud = valueNoise(R.xz / (abs(R.y) + 0.35) * 1.6 + vec2(uTime * 0.015, 0.0));
  skyRefl = mix(skyRefl, uSkyColor * 1.18, skyCloud * 0.16 * (1.0 - skyHorizon * 0.4));
#endif

  // Kilau matahari dingin 2 lapis (glint tajam mikro + sebaran lembut jalur cahaya di air)
  vec3 H = normalize(L + V);
  float NdotH = max(dot(N, H), 0.0);
#ifdef LOW_QUALITY
  float nh2 = NdotH * NdotH;
  float nh4 = nh2 * nh2;
  float nh16 = nh4 * nh4 * nh4 * nh4;
  float specSharp = nh16 * nh16 * uSunIntensity;
  float specBroad = nh4 * nh4 * uSunIntensity * 0.12;
#else
  float specSharp = pow(NdotH, mix(180.0, 260.0, uClean)) * uSunIntensity * 1.35;
  float specBroad = pow(NdotH, 24.0) * uSunIntensity * 0.16;
#endif

  // Buih alami: puncak ombak curam (crest + kompresi Jacobian) & cincin buih di tepi benda (dermaga/botol)
  float slopeSteep = clamp(1.0 - N.y, 0.0, 1.0);
  float jacobianFoam = smoothstep(0.92, 0.58, vJacobian);
  float crestFactor = smoothstep(0.62, 0.94, vHeightNorm) * 0.7 + jacobianFoam * 0.55 + slopeSteep * 0.4;

  // Cincin kontak buih di sekitar tiang dermaga & botol mengapung
  float contactFoam = 0.0;
  for (int i = 0; i < 6; i++) {
    vec4 fp = uFoamPoints[i];
    if (fp.w > 0.001) {
      float dObj = length(vWorldPos.xz - fp.xy) - fp.z;
      float collar = smoothstep(0.46, 0.0, abs(dObj)) * smoothstep(-0.18, 0.04, dObj);
      float rippleRing = 0.55 + 0.45 * sin(dObj * 18.0 - uTime * 3.4);
      contactFoam = max(contactFoam, collar * rippleRing * fp.w);
    }
  }

#ifdef LOW_QUALITY
  float foamMask = clamp(crestFactor * 0.42 + contactFoam * 0.65, 0.0, 1.0);
#else
  float lacy = lacyFoamNoise(vWorldPos.xz, uTime, footprint);
  float crestFoam = smoothstep(0.64, 0.88, lacy + crestFactor * 0.34);
  float edgeFoam = smoothstep(0.28, 0.72, contactFoam + lacy * 0.36 * step(0.02, contactFoam));
  float foamMask = clamp(max(crestFoam * 0.75, edgeFoam * 0.92), 0.0, 1.0);
#endif
  float foamStrength = foamMask * mix(0.48, 0.14, uClean) * (1.0 - 0.72 * uUnderwater);

  vec3 aboveColor = mix(baseWater, skyRefl, clamp(fresnel * 0.86, 0.0, 0.92));
  aboveColor += vec3(0.94, 0.98, 1.0) * (specSharp * 0.85 + specBroad);
  aboveColor = mix(aboveColor, uFoamColor, foamStrength);

  // Langit-langit bawah air (Snell's window + kaustik dua lapis halus pada HIGH)
  float snellWindow = smoothstep(0.24, 0.72, NdotV);
  float snellRim = smoothstep(0.18, 0.42, NdotV) * (1.0 - smoothstep(0.42, 0.68, NdotV));
  vec3 ceilingBase = mix(uDeepColor * 0.62, uSkyColor * 0.84, snellWindow);
  ceilingBase += uShallowColor * snellRim * 0.32;
#ifndef LOW_QUALITY
  if (uCausticsEnabled > 0.5) {
    vec2 cUv1 = vWorldPos.xz * 0.14 + vec2(uTime * 0.036, uTime * 0.022);
    vec2 cUv2 = vWorldPos.xz * 0.19 - vec2(uTime * 0.026, -uTime * 0.032);
    float c1 = texture2D(tCaustics, cUv1).r;
    float c2 = texture2D(tCaustics, cUv2).r;
    float caustic = pow(min(c1, c2) * 1.48, 1.25);
    aboveColor += vec3(0.52, 0.82, 0.92) * caustic * mix(0.1, 0.28, uClean) * (1.0 - uTurbid * 0.5);
    ceilingBase += vec3(0.62, 0.86, 0.98) * caustic * 0.62;
  }
#endif

  float underMix = gl_FrontFacing ? clamp(uUnderwater * 0.45, 0.0, 1.0) : max(0.86, uUnderwater);
  vec3 color = mix(aboveColor, ceilingBase, underMix);

  // Kabut eksponensial (selaras FogExp2 scene)
  if (uFogDensity > 0.0001) {
    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
    color = mix(color, uFogColor, clamp(fogFactor, 0.0, 1.0));
  }

  // Transparansi optis mulus (lebih tembus pandang saat melihat tegak lurus, memantul penuh di sudut datar)
  float edgeX = smoothstep(0.0, 0.06, vUv.x) * smoothstep(1.0, 0.94, vUv.x);
  float edgeZ = smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
  float edgeFade = mix(1.0, edgeX * edgeZ, step(uMode, 0.5) + step(2.5, uMode) * 0.5);
  float baseAlpha = mix(0.82, 0.97, clamp(fresnel + foamStrength * 0.45, 0.0, 1.0));
  baseAlpha = mix(baseAlpha, 0.74, uClean);
  baseAlpha = mix(baseAlpha, 0.9, underMix);

  gl_FragColor = vec4(color, clamp(baseAlpha * edgeFade * uOpacity, 0.0, 1.0));
}
`;
