// Content for the SOLID of Lee Norman's Andamooka hard matrix opal.
// The XRF table is a real one-spot handheld reading of this stone. Hyperspectral imagery remains illustrative.
export const TWIN = {
  id: 'APP-001',
  name: 'Andamooka hard matrix opal',
  type: 'Hard matrix opal, treated to darken the background',
  data: {
    pattern: 'Green mosaic and a blue flash',
    hues: 'Emerald green, cobalt blue',
  },
  // Real handheld XRF, one spot on this stone (Lee, 7 Dec 2026). Full table: research/xrf-solid-01.json
  xrfIsExample: false,
  xrf: {
    major: [
      { el: 'LE', name: 'Light elements', ppm: 542500, sd: 633 },
      { el: 'Si', name: 'Silicon', ppm: 443800, sd: 633 },
      { el: 'Al', name: 'Aluminium', ppm: 8580, sd: 227 },
    ],
    minor: [
      { el: 'K', name: 'Potassium', ppm: 1380, sd: 33 },
      { el: 'S', name: 'Sulfur', ppm: 1100, sd: 40 },
      { el: 'P', name: 'Phosphorus', ppm: 773, sd: 33 },
      { el: 'Fe', name: 'Iron', ppm: 657, sd: 13 },
      { el: 'Ti', name: 'Titanium', ppm: 360, sd: 93 },
      { el: 'Ca', name: 'Calcium', ppm: 285, sd: 20 },
      { el: 'Zr', name: 'Zirconium', ppm: 249, sd: 2 },
      { el: 'Ba', name: 'Barium', ppm: 123, sd: 10 },
    ],
    trace: [
      { el: 'Zn', name: 'Zinc', ppm: 90, sd: 2 },
      { el: 'Cu', name: 'Copper', ppm: 48, sd: 3 },
      { el: 'Rb', name: 'Rubidium', ppm: 14, sd: 1 },
      { el: 'Mo', name: 'Molybdenum', ppm: 10, sd: 1 },
      { el: 'Sr', name: 'Strontium', ppm: 7, sd: 1 },
      { el: 'Ag', name: 'Silver', ppm: 3, sd: 1 },
      { el: 'Y', name: 'Yttrium', ppm: 2, sd: 1 },
    ],
  },
};

// Handheld XRF of opal-level material that fluoresces red under 254 nm shortwave.
// One spot, Geochem 3-beam, 30 s, instrument reading "Sep 27-2".
// Percents are as reported. ppm = percent × 10,000. sd is the instrument's ±3σ.
// Readings whose 3σ is nearly as large as the value itself are kept in `edge`, not plotted.
export const RED_LAYER = {
  xrf: {
    major: [
      { el: 'LE', name: 'Light elements', ppm: 610400, sd: 5200, wt: '61.04%', sdText: '± 0.52%' },
      { el: 'Si', name: 'Silicon', ppm: 224200, sd: 3100, wt: '22.42%', sdText: '± 0.31%' },
      { el: 'Al', name: 'Aluminium', ppm: 75400, sd: 2200, wt: '7.54%', sdText: '± 0.22%' },
      { el: 'S', name: 'Sulfur', ppm: 32550, sd: 600, wt: '3.255%', sdText: '± 0.060%' },
      { el: 'Mg', name: 'Magnesium', ppm: 21900, sd: 6500, wt: '2.19%', sdText: '± 0.65%' },
      { el: 'Ca', name: 'Calcium', ppm: 20820, sd: 360, wt: '2.082%', sdText: '± 0.036%' },
    ],
    minor: [
      { el: 'Ti', name: 'Titanium', ppm: 6270, sd: 540 },
      { el: 'Fe', name: 'Iron', ppm: 5280, sd: 160 },
      { el: 'K', name: 'Potassium', ppm: 1390, sd: 130 },
    ],
    trace: [
      { el: 'P', name: 'Phosphorus', ppm: 380, sd: 130 },
      { el: 'Ba', name: 'Barium', ppm: 213, sd: 64 },
      { el: 'Zr', name: 'Zirconium', ppm: 209, sd: 7 },
      { el: 'Sr', name: 'Strontium', ppm: 59, sd: 4 },
      { el: 'Cu', name: 'Copper', ppm: 39, sd: 12 },
      { el: 'Rb', name: 'Rubidium', ppm: 26, sd: 3 },
      { el: 'Nb', name: 'Niobium', ppm: 11, sd: 4 },
      { el: 'Pb', name: 'Lead', ppm: 8, sd: 4 },
      { el: 'Y', name: 'Yttrium', ppm: 7, sd: 3 },
    ],
  },
};

// Real media slots. Leave null to show the visualisation; set a path under /media/
// (e.g. '/media/uv-fluorescence.webp', '/media/afterglow.mp4') to swap in Lee's real imagery.
export const MEDIA = {
  // Real photographs of this stone (SolOptics, SolLab). Low-resolution for now; swap for full-size files.
  ledPhoto: '/media/solid-led45-cut.webp',          // LED light at 45 degrees
  afterglowPhoto: '/media/solid-afterglow-cut.webp', // phosphorescence, 5 s after the 365 nm UV torch is switched off
  afterglowVideo: null,   // this stone after the 365 nm UV torch is switched off (phosphorescence)
  afterglowPoster: null,
};

// Views for the palette. Each sets the turntable angle and the lamp; the optical
// shader decides what flashes.
export const VIEWS = [
  { key: 'front', label: 'Front face', sub: 'The opening pose, green mosaic on', solve: 'green' },
  { key: 'blue', label: 'Blue shoulder', sub: 'Turned until the blue patch fires', solve: 'blue' },
  { key: 'raking', label: 'Raking light', sub: 'Light low across the face, colour off', yaw: 0.0, lampAz: -80, lampEl: 12 },
  { key: 'reverse', label: 'Reverse', sub: 'The quiet back of the stone', yaw: Math.PI, lampAz: 30, lampEl: 45 },
];

// Representative domain orientations in the stone's local space
export const GREEN_LOCAL = [0.008, 0.268, 0.963];
export const BLUE_LOCAL = [-0.524, 0.764, 0.377];
