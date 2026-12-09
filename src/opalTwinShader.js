// Opal optical shader, extracted verbatim from Lee Norman's SOLARIUM / Opal Light Box
// viewer (src/ThreeOpalViewer.tsx, applyOpticalDiffractionShader, restyled package
// verified 10 Oct 2026). Only the React refs were swapped for a plain shared-uniform
// object (U). The diagnostic debug modes were left out. A UV-torch visualisation is
// appended at <dithering_fragment>. The original comments are kept.
import * as THREE from 'three';

// Optical constants: these must match the numpy model the maps were baked with.
export const OPAL_N_SILICA = 1.45;
export const OPAL_D_GREEN_NM = 184.0;
export const OPAL_D_BLUE_NM = 158.0;
export const OPAL_FLASH_GAIN = 0.80;   // v5.8: restored to the v3/v4 value matched to the LED photograph
export const KEY_LIGHT_INTENSITY = 2.0;
// Opening pose fitted to the reference video (degrees, Euler XYZ)
export const HERO_POSE_DEG = { pitch: -10.2, yaw: 9.0, roll: -5.5 };
// Measured flat front face of the GLB, in its local space
export const MEASURED_FRONT_LOCAL = new THREE.Vector3(-0.183, -0.215, 0.959).normalize();

export function createOpalUniforms() {
  return {
    keyLightDir: { value: new THREE.Vector3(0.3, 0.75, 0.6).normalize() },
    keyLightStrength: { value: 1 },
    flashTexelSize: { value: new THREE.Vector2(1 / 2048, 1 / 2048) },
    specimenFront: { value: MEASURED_FRONT_LOCAL.clone() },
    debugMode: { value: 6 },          // 6 = the viewer's production optical mode
    flashMask: { value: null },
    domainMap: { value: null },
    hasMaps: { value: false },
    uv: { value: 0 },                 // UV torch blend (0..1), artistic visualisation only
  };
}

export function applyOpalShader(mat, U, isOpalSeam = false) {
  mat.customProgramCacheKey = () => (isOpalSeam ? 'opal-diffract-seam-v7-app' : 'opal-diffract-matrix-v7-app');
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uOpalCenter = { value: new THREE.Vector3(0.35, 0.45, 0.65) };
      shader.uniforms.uOpalRadius = { value: 0.95 };
      shader.uniforms.uLocalBoundsMin = { value: new THREE.Vector3(-0.951144, -0.555493, -0.546964) };
      shader.uniforms.uLocalBoundsMax = { value: new THREE.Vector3(0.950102, 0.554592, 0.548624) };
      shader.uniforms.uKeyLightDir = U.keyLightDir;
      shader.uniforms.uKeyLightStrength = U.keyLightStrength;
      shader.uniforms.uFlashTexelSize = U.flashTexelSize;
      shader.uniforms.uSpecimenFrontLocal = U.specimenFront;
      shader.uniforms.uSpecimenUpLocal = { value: new THREE.Vector3(0.0, 1.0, 0.0).normalize() };
      shader.uniforms.uDebugMode = U.debugMode;
      // Shared with the loader below: filled in when the two PNGs arrive.
      shader.uniforms.uPreciousOpalMask = U.flashMask;
      shader.uniforms.uDomainMap = U.domainMap;
      shader.uniforms.uHasPreciousOpalMask = U.hasMaps;
      shader.uniforms.uNSilica = { value: OPAL_N_SILICA };
      shader.uniforms.uDGreen = { value: OPAL_D_GREEN_NM };
      shader.uniforms.uDBlue = { value: OPAL_D_BLUE_NM };
      shader.uniforms.uFlashGain = { value: OPAL_FLASH_GAIN };

      shader.vertexShader = shader.vertexShader.replace(
        '#include <common>',
        `#include <common>
        varying vec3 vOpalLocalPos;
        varying vec3 vOpalWorldPos;
        varying vec3 vOpalWorldNormal;
        varying vec3 vOpalLocalNormal;
        varying mat3 vOpalWorldRotation;
`
      );

      shader.vertexShader = shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vOpalLocalPos = position;
        vOpalLocalNormal = normal;
        vOpalWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
        vOpalWorldNormal = normalize((modelMatrix * vec4(normal, 0.0)).xyz);
        vOpalWorldRotation = mat3(modelMatrix);
`
      );

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <common>',
        `#include <common>
        varying vec3 vOpalLocalPos;
        varying vec3 vOpalLocalNormal;
        varying vec3 vOpalWorldPos;
        varying vec3 vOpalWorldNormal;
        varying mat3 vOpalWorldRotation;

        uniform vec3 uOpalCenter;
        uniform float uOpalRadius;
        uniform vec3 uLocalBoundsMin;
        uniform vec3 uLocalBoundsMax;
        uniform vec3 uKeyLightDir;
        uniform float uKeyLightStrength;
        uniform vec2 uFlashTexelSize;
        uniform vec3 uSpecimenFrontLocal;
        uniform vec3 uSpecimenUpLocal;
        uniform int uDebugMode;
        uniform sampler2D uPreciousOpalMask;   // R green potential, G blue potential (baked from the video)
        uniform sampler2D uDomainMap;          // RGB = opal-layer direction (local space) * 0.5 + 0.5
        uniform bool uHasPreciousOpalMask;
        uniform float uNSilica;
        uniform float uDGreen;
        uniform float uDBlue;
        uniform float uFlashGain;
        
        // Global mask variables for optical separation
        float g_preciousOpalMask = 0.0;
        float g_greenFireMask = 0.0;
        float g_blueFireMask = 0.0;
        float g_totalFireMask = 0.0;
        vec3 g_opalFire = vec3(0.0);

        // Forensic Occurrence Autopsy Variables (Directive 17B Isolation Diagnostics)
        float g_testGreenLodeRaw = 0.0;
        float g_testBlueShoulderRaw = 0.0;
        float g_testGreenMatrixPass = 0.0;
        float g_testGreenFrontFaceLock = 0.0;
        float g_testGreenBaseCutoff = 0.0;
        float g_testGreenLeftBaseCutoff = 0.0;
        float g_testGreenAllGates = 0.0;
        float g_testBlueMatrixPass = 0.0;
        float g_testBlueFrontFaceLock = 0.0;
        float g_testBlueBaseCutoff = 0.0;
        float g_testBlueLeftBaseCutoff = 0.0;
        float g_testBlueAllGates = 0.0;
        float g_testOutGreenDomain = 0.0;
        float g_testOutBlueDomain = 0.0;
        float g_testGreenLodeRawXY = 0.0;
        float g_testDepthEnvelope = 0.0;
        float g_testFrontFaceLock = 0.0;
        float g_testSpecimenPosZ = 0.0;

        // --- CONTINUOUS 3D NOISE & OPTICAL ORIENTATION FIELD ENGINE ---
        // Developed with Jim Shaw: Replaces discrete Cartesian grid quantization (floor)
        // with smooth, multi-scale C1-continuous domain-warped orientation fields.

        // Fast C1-continuous 3D value-gradient noise with quintic Hermite interpolation
        float opalHash13(vec3 p) {
          p = fract(p * 0.1031);
          p += dot(p, p.zyx + 31.32);
          return fract((p.x + p.y) * p.z);
        }

        vec3 opalHash33(vec3 p) {
          p = fract(p * vec3(443.897, 441.423, 437.195));
          p += dot(p, p.yxz + 19.19);
          return fract((p.xxy + p.yxx) * p.zyx) * 2.0 - 1.0;
        }

        float opalNoise3D(vec3 p) {
          vec3 i = floor(p);
          vec3 f = fract(p);
          // Quintic Hermite interpolation curve (C1 smooth derivatives, zero grid seams)
          vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);

          float n000 = dot(opalHash33(i + vec3(0.0, 0.0, 0.0)), f - vec3(0.0, 0.0, 0.0));
          float n100 = dot(opalHash33(i + vec3(1.0, 0.0, 0.0)), f - vec3(1.0, 0.0, 0.0));
          float n010 = dot(opalHash33(i + vec3(0.0, 1.0, 0.0)), f - vec3(0.0, 1.0, 0.0));
          float n110 = dot(opalHash33(i + vec3(1.0, 1.0, 0.0)), f - vec3(1.0, 1.0, 0.0));
          float n001 = dot(opalHash33(i + vec3(0.0, 0.0, 1.0)), f - vec3(0.0, 0.0, 1.0));
          float n101 = dot(opalHash33(i + vec3(1.0, 0.0, 1.0)), f - vec3(1.0, 0.0, 1.0));
          float n011 = dot(opalHash33(i + vec3(0.0, 1.0, 1.0)), f - vec3(0.0, 1.0, 1.0));
          float n111 = dot(opalHash33(i + vec3(1.0, 1.0, 1.0)), f - vec3(1.0, 1.0, 1.0));

          return mix(
            mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y),
            mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y),
            u.z
          );
        }

        // Domain warping to organically disrupt all Cartesian XYZ alignment
        vec3 opalDomainWarp(vec3 p) {
          vec3 q = vec3(
            opalNoise3D(p + vec3(0.0, 0.0, 0.0)),
            opalNoise3D(p + vec3(5.2, 1.3, 2.8)),
            opalNoise3D(p + vec3(2.1, 7.8, 4.4))
          );
          return p + q * 0.45;
        }

        // Continuous fractional Brownian motion in warped object space
        float opalFBM(vec3 p) {
          vec3 wp = opalDomainWarp(p);
          float value = 0.0;
          float amp = 0.55;
          float freq = 1.0;
          for (int i = 0; i < 3; i++) {
            value += amp * opalNoise3D(wp * freq);
            freq *= 2.15;
            amp *= 0.48;
          }
          return value;
        }

        // Multi-scale continuous optical orientation field (macro, meso, micro)
        // Produces cohesive organic sheets with subtle internal undulation (max ±5.5° deviation)
        vec3 opalOrientationField(vec3 localPos, vec3 baseNormal) {
          vec3 wp = opalDomainWarp(localPos * 4.5);
          
          // Macro domain (low frequency, smooth organic ribbon flow)
          vec3 macroPerturb = vec3(
            opalNoise3D(wp * 2.2 + vec3(0.0, 1.2, 3.4)),
            opalNoise3D(wp * 2.2 + vec3(4.1, 0.5, 1.9)),
            opalNoise3D(wp * 2.2 + vec3(2.3, 3.8, 0.7))
          ) * 0.085;

          // Meso domain (mid frequency, internal facet undulation)
          vec3 mesoPerturb = vec3(
            opalNoise3D(wp * 7.5 + vec3(1.1, 2.3, 0.5)),
            opalNoise3D(wp * 7.5 + vec3(3.2, 0.9, 4.1)),
            opalNoise3D(wp * 7.5 + vec3(0.4, 4.7, 2.2))
          ) * 0.038;

          // Micro domain (subtle high frequency organic microfacet texture, zero pixel glitter)
          vec3 microPerturb = vec3(
            opalNoise3D(localPos * 24.0),
            opalNoise3D(localPos * 24.0 + vec3(5.0, 2.0, 1.0)),
            opalNoise3D(localPos * 24.0 + vec3(2.0, 7.0, 4.0))
          ) * 0.012;

          return normalize(baseNormal + macroPerturb + mesoPerturb + microPerturb);
        }

        // Keep the baked region and its fitted mean direction. A small continuous
        // tangent field breaks up simultaneous flat flashes without inventing new
        // colour locations or sampling across unrelated UV islands.
        vec3 opalBakedOrientation(vec2 uv, vec3 localPos, vec3 surfaceNormal) {
          vec3 bakedDir = texture2D(uDomainMap, uv).rgb * 2.0 - 1.0;
          float bakedLen = length(bakedDir);
          vec3 baseDirection = bakedLen > 0.2 ? bakedDir / bakedLen : normalize(surfaceNormal);
          vec3 organicDirection = opalOrientationField(localPos, baseDirection);
          return normalize(mix(baseDirection, organicDirection, 0.65));
        }

        vec3 opalFilteredPotential(vec2 uv) {
          // One texel footprint rounds sampling edges; keep the centre dominant
          // so the measured mask does not spread into the surrounding matrix.
          vec3 centre = texture2D(uPreciousOpalMask, uv).rgb;
          vec3 neighbours = texture2D(uPreciousOpalMask, uv + vec2(uFlashTexelSize.x, 0.0)).rgb
            + texture2D(uPreciousOpalMask, uv - vec2(uFlashTexelSize.x, 0.0)).rgb
            + texture2D(uPreciousOpalMask, uv + vec2(0.0, uFlashTexelSize.y)).rgb
            + texture2D(uPreciousOpalMask, uv - vec2(0.0, uFlashTexelSize.y)).rgb;
          return mix(centre, neighbours * 0.25, 0.12) * smoothstep(0.02, 0.10, max(centre.r, centre.g));
        }

        // Spatially correlated continuous silica sphere lattice spacing variation (delta d < 0.05nm/pixel)
        float opalSpacingField(vec3 localPos) {
          vec3 wp = opalDomainWarp(localPos * 6.0);
          return opalNoise3D(wp * 3.5);
        }

        vec3 spectralDiffractionRGB(float wl) {
          wl = clamp(wl, 380.0, 700.0);
          float r = 0.0, g = 0.0, b = 0.0;
          if (wl < 440.0) { r = -(wl - 440.0) / 60.0; b = 1.0; }
          else if (wl < 490.0) { g = (wl - 440.0) / 50.0; b = 1.0; }
          else if (wl < 510.0) { g = 1.0; b = -(wl - 510.0) / 20.0; }
          else if (wl < 580.0) { r = (wl - 510.0) / 70.0; g = 1.0; }
          else if (wl < 645.0) { r = 1.0; g = -(wl - 645.0) / 65.0; }
          else { r = 1.0; }
          float factor = 1.0;
          if (wl < 420.0) factor = 0.35 + 0.65 * (wl - 380.0) / 40.0;
          else if (wl > 650.0) factor = 0.35 + 0.65 * (700.0 - wl) / 50.0;
          return vec3(r, g, b) * factor;
        }

        // =========================================================================
        // --- DIRECTIVE 16: FORENSIC VIDEO-DERIVED OCCURRENCE MASK ENGINE ---
        // Defines the physical silica seam path, widths, and geological boundaries
        // completely independent of the GLB albedo texture.
        // =========================================================================

        // Point-to-line-segment Euclidean distance in 2D specimen space (X, Y)
        float opalDistToSegment2D(vec2 p, vec2 a, vec2 b) {
          vec2 ba = b - a;
          vec2 pa = p - a;
          float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
          return length(pa - ba * h);
        }

        // Computes the authoritative precious opal occurrence mask [0.0 - 1.0]
        // and regional domain classification in NORMALIZED SPECIMEN SPACE [-1.0, +1.0]^3:
        // X = -1 (left) to +1 (right)
        // Y = -1 (base) to +1 (top crest)
        // Z = -1 (back) to +1 (front facet)
        void opalEvaluateOccurrence(
          vec3 localPos, 
          vec3 localNormal, 
          out float outPreciousMask, 
          out float outGreenDomain, 
          out float outBlueDomain
        ) {
          // Normalized Specimen Coordinate System [-1, +1]^3
          vec3 specimenPos = clamp(((localPos - uLocalBoundsMin) / (uLocalBoundsMax - uLocalBoundsMin)) * 2.0 - 1.0, -1.0, 1.0);

          // Domain warp for organic geological boundaries
          vec3 wp = opalDomainWarp(specimenPos * 6.0);
          float geoJitter = (opalNoise3D(wp * 4.5) * 0.015) + (opalNoise3D(specimenPos * 24.0) * 0.006);

          // Front-facing depth envelope: precious facets are on front face (Z > 0.0 in specimen space)
          float specimenFrontDepth = dot(specimenPos, normalize(uSpecimenFrontLocal));
          float depthEnvelope = smoothstep(0.0, 0.35, specimenFrontDepth);

          // -------------------------------------------------------------------------
          // 1. DOMAIN A — PRIMARY GREEN LODE (Right-central facet & right flank)
          // Seam traversing right flank and right-central facet in specimen space
          // -------------------------------------------------------------------------
          vec2 G0 = vec2(0.15, -0.25); // Lower-right matrix entry
          vec2 G1 = vec2(0.35, 0.05);  // Right-central lower wedge
          vec2 G2 = vec2(0.55, 0.35);  // Primary emerald facet core
          vec2 G3 = vec2(0.65, 0.60);  // Right flank crest
          vec2 G4 = vec2(0.50, 0.78);  // Upper right flank taper

          float dG01 = opalDistToSegment2D(specimenPos.xy, G0, G1);
          float dG12 = opalDistToSegment2D(specimenPos.xy, G1, G2);
          float dG23 = opalDistToSegment2D(specimenPos.xy, G2, G3);
          float dG34 = opalDistToSegment2D(specimenPos.xy, G3, G4);

          // Vein widths in normalized specimen space [-1, 1]
          float sG01 = smoothstep(0.20, 0.06, dG01 + geoJitter);
          float sG12 = smoothstep(0.24, 0.07, dG12 + geoJitter);
          float sG23 = smoothstep(0.25, 0.07, dG23 + geoJitter);
          float sG34 = smoothstep(0.18, 0.05, dG34 + geoJitter);

          float greenLodeRawXY = max(max(sG01, sG12), max(sG23, sG34));
          float greenLodeRaw = greenLodeRawXY * depthEnvelope;

          // -------------------------------------------------------------------------
          // 2. DOMAIN B — COBALT / VIOLET SHOULDER (Upper-left shoulder / bevel)
          // Spatially distinct from green lode, angled bevel orientation
          // -------------------------------------------------------------------------
          vec2 B0 = vec2(-0.45, 0.20); // Lower-left shoulder transition
          vec2 B1 = vec2(-0.30, 0.50); // Cobalt shoulder core
          vec2 B2 = vec2(-0.15, 0.72); // Upper shoulder crest

          float dB01 = opalDistToSegment2D(specimenPos.xy, B0, B1);
          float dB12 = opalDistToSegment2D(specimenPos.xy, B1, B2);

          float sB01 = smoothstep(0.18, 0.06, dB01 + geoJitter);
          float sB12 = smoothstep(0.20, 0.06, dB12 + geoJitter);

          float blueShoulderRawXY = max(sB01, sB12);
          float blueShoulderRaw = blueShoulderRawXY * depthEnvelope;

          // -------------------------------------------------------------------------
          // 3. CENTRAL MATRIX EXCLUSION (Dark notch observed between the two domains)
          // Physical potch/host sandstone notch interrupting upper-central area
          // -------------------------------------------------------------------------
          vec2 notchPos = vec2(0.05, 0.55);
          float notchDist = length(specimenPos.xy - notchPos);
          float matrixPass = smoothstep(0.10, 0.22, notchDist + geoJitter * 0.5);

          // -------------------------------------------------------------------------
          // 4. ORIENTATION & BOUNDARY EXCLUSIONS
          // - Reverse / back face: non-diffractive (normal facing away from front facet)
          // - Lower base (Y < -0.35): non-diffractive finger-grip host matrix
          // - Left flank base (X < -0.50): non-diffractive host matrix
          // -------------------------------------------------------------------------
          float frontFacing = dot(normalize(localNormal), normalize(uSpecimenFrontLocal));
          float frontFaceLock = smoothstep(-0.10, 0.20, frontFacing);
          float baseCutoff = smoothstep(-0.45, -0.25, specimenPos.y);
          float leftBaseCutoff = smoothstep(-0.60, -0.40, specimenPos.x);

          // Gate combinations for Green
          float greenMatrixPass = greenLodeRaw * matrixPass;
          float greenFrontFace = greenLodeRaw * frontFaceLock;
          float greenBaseCutoff = greenLodeRaw * baseCutoff;
          float greenLeftBaseCutoff = greenLodeRaw * leftBaseCutoff;
          float activeGreen = greenLodeRaw * matrixPass * frontFaceLock * baseCutoff * leftBaseCutoff;

          // Gate combinations for Blue
          float blueMatrixPass = blueShoulderRaw * matrixPass;
          float blueFrontFace = blueShoulderRaw * frontFaceLock;
          float blueBaseCutoff = blueShoulderRaw * baseCutoff;
          float blueLeftBaseCutoff = blueShoulderRaw * leftBaseCutoff;
          float activeBlue = blueShoulderRaw * matrixPass * frontFaceLock * baseCutoff * leftBaseCutoff;

          // EXPOSE DIAGNOSTICS FOR 17E
          g_testGreenLodeRawXY = greenLodeRawXY;
          g_testDepthEnvelope = depthEnvelope;
          g_testFrontFaceLock = frontFaceLock;
          g_testSpecimenPosZ = specimenFrontDepth;

          // Assign Forensic Isolation Test Variables (Directive 17B)
          g_testGreenLodeRaw = greenLodeRaw;
          g_testBlueShoulderRaw = blueShoulderRaw;
          g_testGreenMatrixPass = greenMatrixPass;
          g_testGreenFrontFaceLock = greenFrontFace;
          g_testGreenBaseCutoff = greenBaseCutoff;
          g_testGreenLeftBaseCutoff = greenLeftBaseCutoff;
          g_testGreenAllGates = activeGreen;

          g_testBlueMatrixPass = blueMatrixPass;
          g_testBlueFrontFaceLock = blueFrontFace;
          g_testBlueBaseCutoff = blueBaseCutoff;
          g_testBlueLeftBaseCutoff = blueLeftBaseCutoff;
          g_testBlueAllGates = activeBlue;

          // -------------------------------------------------------------------------
          // 5. TOTAL PRECIOUS OPAL OCCURRENCE & SPECTRAL DOMAIN CLASSIFICATION
          // -------------------------------------------------------------------------
          float totalOccurrence = clamp(max(activeGreen, activeBlue), 0.0, 1.0);

          float blueWeight = 0.0;
          if (totalOccurrence > 0.001) {
            blueWeight = clamp(activeBlue / (activeGreen + activeBlue + 0.0001), 0.0, 1.0);
          }
          float greenWeight = clamp(1.0 - blueWeight, 0.0, 1.0);

          outPreciousMask = totalOccurrence;
          outGreenDomain = totalOccurrence * greenWeight;
          outBlueDomain = totalOccurrence * blueWeight;
          
          g_testOutGreenDomain = outGreenDomain;
          g_testOutBlueDomain = outBlueDomain;
        }
        `
      );

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        #if defined( USE_MAP )
          // UNIFIED PRECIOUS OPAL OCCURRENCE & DOMAIN CLASSIFICATION
          // Completely decoupled from the GLB texture albedo green coloration
          if (uHasPreciousOpalMask) {
            // Baked from the reference video: where, on the real stone, green
            // (R) and blue/violet (G) play-of-colour was actually seen.
            vec3 flashPotential = opalFilteredPotential(vMapUv);
            // Fine object-space variation restores organic internal detail to the
            // smoothed map. It is fixed in the stone; it never scrolls with time.
            float organicDensity = 0.75 + 0.35 * smoothstep(-0.22, 0.22, opalFBM(vOpalLocalPos * 23.0));
            flashPotential *= organicDensity;
            g_greenFireMask = smoothstep(0.16, 0.58, flashPotential.r);
            g_blueFireMask  = smoothstep(0.16, 0.58, flashPotential.g) * (1.0 - 0.8 * g_greenFireMask);
            g_preciousOpalMask = max(g_greenFireMask, g_blueFireMask);
          } else {
            float tempPrecious = 0.0;
            float tempGreen = 0.0;
            float tempBlue = 0.0;
            opalEvaluateOccurrence(
              vOpalLocalPos, 
              vOpalLocalNormal, 
              tempPrecious, 
              tempGreen, 
              tempBlue
            );
            g_preciousOpalMask = tempPrecious;
            g_greenFireMask = tempGreen;
            g_blueFireMask = tempBlue;
          }
        #else
          // Procedural fallback for geometry testing
          float distToSeam = length(vOpalLocalPos - uOpalCenter);
          float isOpal = ${isOpalSeam ? '1.0' : '0.0'};
          float seamWeight = max(isOpal, smoothstep(uOpalRadius, uOpalRadius * 0.4, distToSeam));
          if (seamWeight > 0.01) {
            float pPattern = sin(vOpalLocalPos.x * 6.5 + vOpalLocalPos.z * 5.2);
            g_preciousOpalMask = seamWeight;
            g_greenFireMask = seamWeight * smoothstep(0.1, 0.5, pPattern);
            g_blueFireMask = seamWeight * smoothstep(0.1, 0.5, -pPattern);
          }
        #endif

        g_totalFireMask = clamp(g_greenFireMask + g_blueFireMask, 0.0, 1.0);

        // Neutralise and darken the underlying potch in verified precious opal regions
        #if defined( USE_MAP )
          float linearLuma = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
          // Substrate potch tone: desaturated dark ironstone/potch background (30% luma) providing high optical contrast
          vec3 linearNeutral = vec3(linearLuma * 0.32, linearLuma * 0.30, linearLuma * 0.28);
          if (uDebugMode != 0 && uDebugMode != 1 && uDebugMode != 2) {
            if (uHasPreciousOpalMask) {
              // DE-BAKE. The scan's texture has the green of the video baked into it
              // (the photos were taken with the flash on). Keep its light/dark detail,
              // but replace its colour with the real stone's plain warm-grey body, so the
              // only colour left on the stone is the colour the shader makes.
              float bodyDetail = pow(clamp(linearLuma / 0.055, 0.15, 3.0), 0.55);
              vec3 stoneBody = vec3(0.165, 0.146, 0.126) * bodyDetail;
              // opal-bearing areas sit on a darker, cooler potch
              vec3 opalPotch = stoneBody * vec3(0.62, 0.66, 0.76);
              diffuseColor.rgb = mix(stoneBody, opalPotch, g_totalFireMask);
            } else {
              diffuseColor.rgb = mix(diffuseColor.rgb, linearNeutral, g_totalFireMask * 0.92);
            }
          }
        #endif
        `
      );

      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <tonemapping_fragment>',
        `// SPECIMEN-DRIVEN COMPUTATIONAL OPTICAL MODEL (LINEAR RADIANCE INTEGRATION)
        // Calibrated against physical specimen reference video observations:
        // - Primary face: Broad emerald-to-lime green play-of-colour facet with cyan border shifts
        // - Shoulder bevel: Distinct electric cobalt/violet-blue patch that fires on angled upper edge
        // - Ironstone matrix: Non-diffractive host rock with zero colour bleed

        // Mode 5 (Optical Only): Zero base PBR radiance before accumulating optical radiance
        if (uDebugMode == 5) {
          gl_FragColor.rgb = vec3(0.0);
        }

        // Mode 4 (Orientation Field Diagnostic): Visualises smooth continuous normal gradients
        if (uDebugMode == 4) {
          if (g_totalFireMask > 0.005) {
            vec3 localDomainNormal = opalOrientationField(vOpalLocalPos, vOpalLocalNormal);
            #if defined( USE_MAP )
              if (uHasPreciousOpalMask) {
                localDomainNormal = opalBakedOrientation(vMapUv, vOpalLocalPos, vOpalLocalNormal);
              }
            #endif
            vec3 domainNormal = normalize(vOpalWorldRotation * localDomainNormal);
            gl_FragColor.rgb = domainNormal * 0.5 + 0.5;
          } else {
            gl_FragColor.rgb = vOpalWorldNormal * 0.5 + 0.5;
          }
        }

        // Angle-dependent Bragg-Snell diffraction evaluated on known fire regions in linear radiance space
        if (uDebugMode == 5 || uDebugMode == 6) {
          if (g_totalFireMask > 0.005) {
            vec3 L = normalize(uKeyLightDir);
            vec3 V = normalize(cameraPosition - vOpalWorldPos);
            vec3 H = normalize(L + V);

            // CONTINUOUS OPTICAL DOMAIN ORIENTATION FIELD (Developed with Jim Shaw)
            // Evaluates multi-scale continuous 3D domain-warped perturbation in object space.
            // Eliminates all discrete Cartesian polygon/triangle/diamond cell quantisation.
            // Which way do the opal layers face at this point of the stone?
            //  - with the baked images: read straight from the orientation image,
            //    which was fitted so each patch fires where the video shows it firing
            //  - without them: the original procedural orientation field
            vec3 localDomainNormal;
            localDomainNormal = opalOrientationField(vOpalLocalPos, vOpalLocalNormal);
            #if defined( USE_MAP )
              if (uHasPreciousOpalMask) {
                localDomainNormal = opalBakedOrientation(vMapUv, vOpalLocalPos, vOpalLocalNormal);
              }
            #endif
            vec3 domainNormal = normalize(vOpalWorldRotation * localDomainNormal);
            domainNormal = gl_FrontFacing ? domainNormal : -domainNormal;

            float cosThetaI = clamp(dot(domainNormal, L), 0.0, 1.0);
            float cosThetaV = clamp(dot(domainNormal, V), 0.0, 1.0);
            float cosHalf = clamp(dot(domainNormal, H), 0.0, 1.0);

            if (cosThetaI > 0.01 && cosThetaV > 0.01) {
              // Bragg: wavelength = 2 d sqrt(n^2 - sin^2(theta)). Smaller angle -> longer
              // wavelength, larger angle -> shifts toward blue, as on a real opal.
              float sinThetaSq = 1.0 - cosThetaI * cosThetaI;
              float rootTerm = max(0.0, uNSilica * uNSilica - sinThetaSq);

              // Spatially correlated continuous lattice parameter variation
              float spacingShift = opalSpacingField(vOpalLocalPos);
              float dGreen = uDGreen + spacingShift * 5.0;
              float dBlue = uDBlue + spacingShift * 4.5;
              float lambdaGreen = 2.0 * dGreen * sqrt(rootTerm);
              float lambdaBlue = 2.0 * dBlue * sqrt(rootTerm);

              // v5.8b pinfire: opal's colour comes in tiny patches, each a slightly different
              // lattice spacing and tilt, so each lights at its own angle and its own hue.
              // Fixed in the stone; the view direction moves which patches are lit.
              vec3 pf = vOpalLocalPos;
              float cellA = opalNoise3D(pf * 150.0 + H * 2.6);
              float cellB = opalNoise3D(pf * 310.0 - H * 3.4 + 7.7);
              float cellC = opalNoise3D(pf * 78.0 + 3.3);
              float pinTilt = 0.5 + 0.5 * (cellA * 0.7 + cellB * 0.5);
              float pin = smoothstep(0.22, 0.78, pinTilt);
              float hueShift = (cellC * 0.9 + cellB * 0.5) * 38.0;
              float dGreenP = dGreen + hueShift * 0.5;
              lambdaGreen = 2.0 * dGreenP * sqrt(rootTerm);
              lambdaBlue = 2.0 * (dBlue + hueShift * 0.3) * sqrt(rootTerm);
              vec3 spectralGreen = spectralDiffractionRGB(lambdaGreen);
              vec3 spectralBlue = spectralDiffractionRGB(lambdaBlue);

              // Flash profile: a broad shoulder plus a sharp core. It fades out over roughly
              // 25-35 degrees of turning, which is what the video shows. The same function is
              // used to bake the orientation image - keep them in step.
              float lobe = 0.15 * pow(cosHalf, 10.0) + 0.30 * pow(cosHalf, 30.0) + 0.55 * pow(cosHalf, 80.0);
              float lobeP = 0.15 * pow(clamp(cosHalf + (cellA - 0.1) * 0.10, 0.0, 1.0), 10.0) + 0.30 * pow(clamp(cosHalf + (cellB + 0.05) * 0.09, 0.0, 1.0), 30.0) + 0.55 * pow(cosHalf, 80.0);
              float flashFactor = mix(lobe, lobeP, 0.8) * cosThetaI * uFlashGain * uKeyLightStrength * (0.22 + 1.25 * pin);

              // Material reflected play-of-colour (additive strictly to stone surface in linear space)
              vec3 greenFire = spectralGreen * (flashFactor * g_greenFireMask);
              vec3 blueFire = spectralBlue * (flashFactor * g_blueFireMask);
              vec3 totalFire = greenFire + blueFire;

              // COLOUR-OVER-SPECULAR REPLACEMENT:
              // When diffraction fires at direct specular alignment (high cosHalf / flashFactor),
              // the uncoloured broadband white specular reflection is replaced by the resonant spectral radiance,
              // matching physical wave-optics interference where reflected energy is filtered into the Bragg band.
              if (uDebugMode == 6) {
                float specularSuppression = clamp(flashFactor * g_totalFireMask * 0.85, 0.0, 0.90);
                // Suppress white specular glare under the flash so the emerald/cobalt radiance dominates
                gl_FragColor.rgb *= (1.0 - specularSuppression);
              }

              // Held back and composited after tone mapping (below) so it stays a pure colour
              g_opalFire = totalFire;
            }
          }
        }

        #include <tonemapping_fragment>

        // The play of colour is light the stone gives back, not paint on it. Add it after tone
        // mapping (still linear) so ACES does not wash saturated greens and blues toward mint
        // or white. A soft shoulder stops hard clipping at the brightest flash.
        {
          float fireMax = max(max(g_opalFire.r, g_opalFire.g), max(g_opalFire.b, 1e-5));
          vec3 fireHue = pow(g_opalFire / fireMax, vec3(1.6));
          gl_FragColor.rgb += fireHue * (1.0 - exp(-1.6 * fireMax));
        }`
      );

      // The scan's material maps describe a shiny, metallic-looking surface. The real
      // stone is a matte, waxy grey ironstone with a soft sheen; the colour is the opal's job.
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        if (uHasPreciousOpalMask) { roughnessFactor = max(roughnessFactor, 0.62); }
        `
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        if (uHasPreciousOpalMask) { metalnessFactor = 0.0; }
        `
      );
    };

  // --- appended for the homepage concept: light stages driven by scroll.
  // The brief fluorescence blend on entering the afterglow stage is a visualisation (neutral blue-violet);
  // the afterglow itself is matched to the real photograph. The opal-level UV photographs are real images, not this shader.
  // the hyperspectral view is illustrative (false colour), not this stone's data.
  for (const k of ['hyper', 'band', 'phosMode', 'phosLevel', 'treat', 'torchMode', 'torchOn', 'torchR', 'glow']) if (!U[k]) U[k] = { value: 0 };
  if (!U.torchPx) U.torchPx = { value: new THREE.Vector2() };
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    prev(shader, renderer);
    shader.uniforms.uUV = U.uv;
    shader.uniforms.uHyper = U.hyper; shader.uniforms.uBand = U.band;
    shader.uniforms.uPhosMode = U.phosMode; shader.uniforms.uPhosLevel = U.phosLevel;
    shader.uniforms.uTreat = U.treat;
    shader.uniforms.uTorchMode = U.torchMode; shader.uniforms.uTorchOn = U.torchOn; shader.uniforms.uTorchR = U.torchR;
    shader.uniforms.uTorchPx = U.torchPx; shader.uniforms.uGlow = U.glow;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n        uniform float uUV; uniform float uHyper; uniform float uBand; uniform float uPhosMode; uniform float uPhosLevel; uniform float uTreat;\n        uniform float uTorchMode; uniform float uTorchOn; uniform float uTorchR; uniform vec2 uTorchPx; uniform float uGlow;')
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        float opalM = clamp(g_preciousOpalMask, 0.0, 1.0);
        // treatment illustration: the rock darkens, the opal does not
        if (uTreat > 0.001) {
          float hostK = 1.0 - smoothstep(0.08, 0.5, opalM);
          vec3 carbon = gl_FragColor.rgb * vec3(0.10, 0.095, 0.09);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, carbon, uTreat * hostK);
          gl_FragColor.rgb *= 1.0 + uTreat * opalM * 0.35;
        }
        // hyperspectral (illustrative false colour): one narrow band at a time,
        // mapped olive -> gold -> pale yellow
        if (uHyper > 0.001) {
          vec3 c = gl_FragColor.rgb;
          float b = uBand;                       // 0 = 400 nm ... 1 = 1000 nm
          vec3 w = vec3(smoothstep(0.15, 0.55, b) * (1.0 - smoothstep(0.75, 1.0, b) * 0.4),
                        1.0 - abs(b - 0.32) * 2.2, 1.0 - smoothstep(0.0, 0.3, b));
          w = max(w, vec3(0.08));
          float band = dot(c, w) / (w.r + w.g + w.b);
          float grain = opalFBM(vOpalLocalPos * 34.0 + vec3(b * 6.0));
          float glint = smoothstep(0.15, 0.6, grain) * opalM * (0.55 + 0.45 * sin(b * 18.0 + grain * 9.0));
          float host = 0.5 + 0.5 * opalFBM(vOpalLocalPos * 9.0 + vec3(b * 2.0));
          float v = clamp(pow(band, 0.9) * 1.05 * (0.35 + 0.8 * host * host) + glint * 1.1 + opalM * 0.18, 0.0, 1.4);
          vec3 hs = mix(vec3(0.07, 0.065, 0.025), vec3(0.36, 0.34, 0.12), smoothstep(0.0, 0.35, v));
          hs = mix(hs, vec3(0.86, 0.68, 0.22), smoothstep(0.3, 0.8, v));
          hs = mix(hs, vec3(1.0, 0.95, 0.66), smoothstep(0.85, 1.3, v));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, hs, uHyper);
        }
        // UV room: fluorescence while the lamp is on, then the afterglow fading
        if (uUV > 0.001) {
          float lum = dot(gl_FragColor.rgb, vec3(0.3333));
          vec3 violet = vec3(0.07, 0.025, 0.16) * (0.35 + 0.9 * lum);
          float n = opalFBM(vOpalLocalPos * 11.0);
          vec3 glow = mix(vec3(0.34, 0.46, 0.95), vec3(0.62, 0.70, 1.00), smoothstep(-0.25, 0.35, n));
          glow *= 0.35 + 0.65 * smoothstep(-0.35, 0.45, n);
          float host = 0.06 * smoothstep(0.0, 0.5, opalFBM(vOpalLocalPos * 27.0) + 0.2);
          vec3 fluo = violet + glow * (opalM * 0.85 + host);
          float pn = 0.55 + 0.45 * smoothstep(-0.3, 0.4, opalFBM(vOpalLocalPos * 8.0 + 3.1));
          // colour matched to the real afterglow photograph of this stone: green across opal and host rock
          float body = 0.45 + 0.55 * smoothstep(-0.4, 0.5, opalFBM(vOpalLocalPos * 19.0 + 1.7));
          vec3 phos = vec3(0.13, 0.80, 0.46) * pn * (opalM * 0.75 + 0.42 * body) * uPhosLevel
                    + vec3(0.012, 0.010, 0.016) * lum;
          vec3 uvCol = mix(fluo, phos, uPhosMode);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, uvCol, uUV);
        }
        // v5.8 hand-held 365 nm UV torch (visualisation). The room goes dark; the torch spot shows its
        // visible violet spill, and the stone's response uses the green of our afterglow photograph
        // of this stone. Torch off: that green fades over about five seconds, as photographed.
        if (uTorchMode > 0.001) {
          float lumT = dot(gl_FragColor.rgb, vec3(0.3333));
          float dT = length(gl_FragCoord.xy - uTorchPx) / max(uTorchR, 1.0);
          float spot = 1.0 - smoothstep(0.45, 1.0, dT);
          float pnT = 0.55 + 0.45 * smoothstep(-0.3, 0.4, opalFBM(vOpalLocalPos * 8.0 + 3.1));
          float bodyT = 0.45 + 0.55 * smoothstep(-0.4, 0.5, opalFBM(vOpalLocalPos * 19.0 + 1.7));
          vec3 greenT = vec3(0.13, 0.80, 0.46) * pnT * (opalM * 0.75 + 0.42 * bodyT);
          vec3 darkT = gl_FragColor.rgb * 0.05;
          vec3 violetT = vec3(0.11, 0.04, 0.26) * (0.22 + 1.1 * lumT);
          vec3 onCol = darkT + (violetT + greenT * 0.5) * spot;
          vec3 offCol = darkT * 0.5 + greenT * uGlow;
          gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(offCol, onCol, uTorchOn), uTorchMode);
        }`);
  };
}
