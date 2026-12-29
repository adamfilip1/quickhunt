// What each quality level costs. lod0/lod1/... are EFFECTIVE metres: real distance times zoom factor (tan(fov/2) / tan(29 deg)).
const HIGH = { msaa: 4, scale: 1, taps: 9, shadow: 4096, shadowLod: 1, dyn: 1024, groundTex: 1024, barkTex: 1024, aniso: 8, terrainNear: 34, lod0: 19, lod1: 50, bushFar: 120, cardTile: 192, cardLod: 0,
  grass: 1, coverNear: 9, coverMid: 26, coverFar: 72, ao: 1, aoSteps: 4, vol: 22, volDiv: 4, bloom: 6, dofTaps: 28, particles: 1 };
export const QUALITY = {
  low: { ...HIGH, msaa: 0, scale: 0.8, taps: 4, shadow: 2048, shadowLod: 2, dyn: 512, groundTex: 512, barkTex: 512, aniso: 2, terrainNear: 16, lod0: 8, lod1: 22, bushFar: 60, cardTile: 96, cardLod: 1, grass: 0.4, coverNear: 0, coverMid: 13, coverFar: 34, ao: 0, vol: 0, bloom: 4, dofTaps: 12, particles: 0.3 },
  medium: { ...HIGH, msaa: 2, scale: 0.9, taps: 6, shadow: 3072, dyn: 768, barkTex: 512, aniso: 4, terrainNear: 24, lod0: 13, lod1: 36, bushFar: 90, cardTile: 128, grass: 0.7, coverNear: 5, coverMid: 19, coverFar: 50, ao: 1, aoSteps: 3, vol: 14, volDiv: 4, bloom: 5, dofTaps: 18, particles: 0.6 },
  high: HIGH,
  ultra: { ...HIGH, taps: 14, dyn: 2048, aniso: 16, terrainNear: 60, lod0: 30, lod1: 80, bushFar: 160, cardTile: 256, grass: 1.25, coverNear: 14, coverMid: 38, coverFar: 100, ao: 1, aoSteps: 6, vol: 32, volDiv: 3, dofTaps: 40 },
};
export const quality = q => QUALITY[q] || QUALITY.high;
