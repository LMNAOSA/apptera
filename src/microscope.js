// v5.8 "Look closer": an illustration of how opal's silica spheres make colour.
// Not a micrograph. Drawn in greyscale like an electron-microscope image, with a faint tint
// for the colour each ordered domain diffracts (Bragg: wavelength ≈ 2.37 × sphere diameter for
// silica spheres, n ≈ 1.45). The mix of blue and green domains comes from the twin's own
// play-of-colour map at the spot being looked at.
import * as THREE from 'three';

const frag = /* glsl */`
precision highp float;
uniform vec2 uRes;
uniform float uNmPerPx;
uniform vec2 uPan;
uniform float uAlpha;
uniform float uTime;
uniform float uG;
uniform float uB;
uniform float uTint;
varying vec2 vUv;

#define DOM 5200.0

float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 h22(vec2 p) { float a = h21(p); return vec2(a, h21(p + a + 17.7)); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }

vec3 spectral(float l) {
  vec3 c;
  if (l < 440.0) c = vec3((440.0 - l) / 60.0, 0.0, 1.0);
  else if (l < 490.0) c = vec3(0.0, (l - 440.0) / 50.0, 1.0);
  else if (l < 510.0) c = vec3(0.0, 1.0, (510.0 - l) / 20.0);
  else if (l < 580.0) c = vec3((l - 510.0) / 70.0, 1.0, 0.0);
  else if (l < 645.0) c = vec3(1.0, (645.0 - l) / 65.0, 0.0);
  else c = vec3(1.0, 0.0, 0.0);
  return clamp(c, 0.0, 1.0);
}

// secondary-electron style shading of one sphere: brighter towards its tilted rim
float semSphere(vec2 n2, float r) {
  float h = sqrt(max(0.0, 1.0 - r * r));
  vec3 n = vec3(n2, h);
  float lam = clamp(dot(n, normalize(vec3(-0.42, 0.5, 0.76))), 0.0, 1.0);
  // secondary-electron look: soft body, bright tilted rim, darker where the sphere meets its neighbours
  return 0.06 + 0.66 * lam + 0.36 * pow(r, 4.0) - 0.25 * smoothstep(0.92, 1.0, r);
}

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) * uNmPerPx + uPan + vec2(37211.0, 18733.0);

  // domains: patches a few micrometres across, each one ordered or jumbled
  // grain boundaries wander: warp the lookup so no edge is a straight line
  vec2 pw = p + 1500.0 * (vec2(vn(p / 2300.0), vn(p / 2300.0 + 9.1)) - 0.5) + 380.0 * (vec2(vn(p / 640.0 + 3.0), vn(p / 640.0 + 5.5)) - 0.5);
  vec2 g = floor(pw / DOM), f = pw / DOM - g;
  float d1 = 8.0, d2 = 8.0; vec2 id = g;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 o = vec2(float(i), float(j));
    vec2 r = o + 0.15 + 0.7 * h22(g + o) - f;
    float d = dot(r, r);
    if (d < d1) { d2 = d1; d1 = d; id = g + o; } else if (d < d2) { d2 = d; }
  }
  float edgeNm = (sqrt(d2) - sqrt(d1)) * DOM * 0.5;
  float edgeThr = 40.0 + 140.0 * vn(p / 520.0) + 90.0 * vn(p / 170.0);   // ragged band of disordered spheres along each boundary

  float pot = 0.16 + 0.8 * (1.0 - clamp(uG + uB, 0.0, 1.0));
  float tot = uG + uB + pot;
  float pick = h21(id + 3.1) * tot;
  float kind = pick < uB ? 1.0 : (pick < uB + uG ? 2.0 : 0.0);   // 1 blue, 2 green, 0 jumbled
  float D = kind > 1.5 ? 216.0 + 14.0 * h21(id + 7.0) : 186.0 + 14.0 * h21(id + 7.0);

  float grey = 0.08;   // the gaps between spheres
  float cover = 0.0;
  vec3 tint = vec3(1.0);
  float aa = uNmPerPx * 1.2;

  bool ordered = kind > 0.5 && edgeNm > edgeThr;
  if (ordered) {
    // ordered: close-packed rows of near-identical spheres
    vec2 q = rot(h21(id + 11.0) * 1.0472) * p / D;
    vec2 s = vec2(1.0, 1.7320508);
    vec2 a = mod(q, s) - 0.5 * s;
    vec2 b = mod(q - 0.5 * s, s) - 0.5 * s;
    vec2 o = dot(a, a) < dot(b, b) ? a : b;
    float R = 0.485;
    float r = length(o) / R;
    cover = 1.0 - smoothstep(1.0 - aa / (R * D), 1.0, r);
    float sh = semSphere(o / R, min(r, 1.0));
    // the next layer down shows faintly in the hollows
    vec2 o2 = o - vec2(0.0, 0.577);
    float under = 0.05 + 0.1 * (1.0 - smoothstep(0.15, 0.45, length(o2)));
    sh += (vn(p / 5.0) - 0.5) * 0.045;   // fine surface grain
    grey = mix(under, sh, cover);
    tint = spectral(2.37 * D);
  } else {
    // jumbled: spheres of mixed sizes with no order, as in potch
    float cell = 250.0;
    vec2 gc = floor(p / cell), fc = p - gc * cell;
    float best = -1.0; vec2 bn = vec2(0.0); float br = 2.0; float bR = 100.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 o = vec2(float(i), float(j));
      vec2 c = gc + o;
      vec2 cen = (o + 0.2 + 0.6 * h22(c)) * cell;
      float Rr = 70.0 + 95.0 * h21(c + 9.0);
      vec2 dv = fc - cen;
      float r = length(dv) / Rr;
      if (r < 1.0) {
        float hgt = sqrt(1.0 - r * r) * Rr + h21(c + 5.0) * 60.0;
        if (hgt > best) { best = hgt; bn = dv / Rr; br = r; bR = Rr; }
      }
    }
    if (best > 0.0) {
      cover = 1.0 - smoothstep(1.0 - aa / bR, 1.0, br);
      grey = mix(0.1, semSphere(bn, br) * 0.92, cover);
    }
  }

  // domain boundaries read as faint seams
  grey *= 0.92 + 0.08 * vn(p / 90.0);
  // detector noise and a soft falloff, as in an electron-microscope image
  grey += (h21(gl_FragCoord.xy + floor(uTime * 24.0)) - 0.5) * 0.07;
  vec2 v = vUv - 0.5;
  grey *= 1.0 - 0.45 * dot(v, v) * 1.6;
  grey = clamp(grey, 0.0, 1.0);

  vec3 col = vec3(grey);
  if (ordered) col = mix(col, grey * (0.4 + 1.2 * tint), uTint * 0.3 * cover);
  gl_FragColor = vec4(col, uAlpha);
}`;

export function createMicroscope() {
  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uRes: { value: new THREE.Vector2(1, 1) }, uNmPerPx: { value: 40 }, uPan: { value: new THREE.Vector2() },
      uAlpha: { value: 0 }, uTime: { value: 0 }, uG: { value: 0.6 }, uB: { value: 0.2 }, uTint: { value: 1 },
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: frag,
    transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  scene.add(quad);
  return { scene, cam, U: mat.uniforms };
}

// nice scale-bar lengths, in nanometres
const NICE = [50, 100, 200, 250, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000];
export function scaleBar(fieldNm) {
  let v = NICE[0];
  for (const n of NICE) if (n <= fieldNm * 0.24) v = n;
  return { nm: v, label: v >= 1000 ? `${v / 1000} µm` : `${v} nm` };
}
