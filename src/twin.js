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
      { el: 'Sr', name: 'Strontium', ppm: 7, sd: 1 }
