// The brush library: every pen, grouped into the sets shown in the pen case.
//
// Engines (kind):
//   line  - round, pressure-sized segments            w(size, pressure) -> width
//   nib   - a flat nib swept along the path, so width depends on direction
//   flat  - one even translucent path
//   dash  - an even path broken into dashes or dots   dash [on, off] in pen widths
//   rake  - several parallel lines                    off [offsets], lw line width, in pen widths
//   glow  - a bright core with a coloured halo
//   stamp - textured dabs stamped along the path (shapes live in textures.js)
//
// Stamp settings, all relative to the pen size:
//   w [base, +pressure]  a [opacity, +pressure]  gap spacing  asp height/width  sc scatter
//   rot 'rand' | 'path' | angle   jw / ja random size / opacity   tw / ta tilt widening / lightening
//   dry how quickly the brush runs out of paint
export const PENS = {
  // ---- Sketching
  pencil:   { label: 'Pencil',            kind: 'stamp', sizes: [3.5, 6, 10],  palette: 'pencil', dab: 'grain' },
  hard:     { label: 'Hard pencil',       kind: 'stamp', sizes: [2, 3.2, 5],   palette: 'pencil', dab: 'grain', w: [.7, .3], a: [.12, .45], gap: .25, rot: 'rand', tw: 4, ta: .6 },
  soft:     { label: 'Soft pencil',       kind: 'stamp', sizes: [6, 10, 16],   palette: 'pencil', dab: 'grain', w: [.5, .7], a: [.25, .7], gap: .16, rot: 'rand', tw: 5, ta: .55 },
  mech:     { label: 'Mechanical pencil', kind: 'stamp', sizes: [2, 2.8, 4],   palette: 'pencil', dab: 'grain', w: [.95, .1], a: [.45, .4], gap: .2, rot: 'rand' },
  colour:   { label: 'Coloured pencil',   kind: 'stamp', sizes: [5, 8, 13],    palette: 'bright', dab: 'chalk', w: [.6, .5], a: [.12, .5], gap: .2, rot: 'rand', tw: 4, ta: .5 },
  graphite: { label: 'Graphite stick',    kind: 'stamp', sizes: [20, 36, 60],  palette: 'pencil', dab: 'charcoal', w: [.8, .3], a: [.05, .28], gap: .12, asp: .45, rot: 'path' },

  // ---- Inking
  pen:      { label: 'Gel pen',           kind: 'line',  sizes: [2.5, 4.5, 8], palette: 'ink', w: (s, p) => s * (0.35 + p * 1.3) },
  ball:     { label: 'Ballpoint',         kind: 'line',  sizes: [1.6, 2.6, 4], palette: 'ink', w: (s, p) => s * (0.8 + p * 0.4) },
  fine:     { label: 'Fineliner',         kind: 'line',  sizes: [1.5, 2.5, 4], palette: 'ink', w: (s) => s },
  mono:     { label: 'Monoline',          kind: 'line',  sizes: [6, 10, 16],   palette: 'ink', w: (s) => s },
  tech:     { label: 'Technical pen',     kind: 'line',  sizes: [2, 3.5, 6],   palette: 'ink', w: (s, p) => s * (0.85 + p * 0.3), taper: true },
  brush:    { label: 'Brush pen',         kind: 'line',  sizes: [3, 6, 11],    palette: 'ink', w: (s, p) => s * (0.1 + p * 2.3), taper: true, tiltW: 1.4 },
  comic:    { label: 'Comic inker',       kind: 'line',  sizes: [4, 8, 14],    palette: 'ink', w: (s, p) => s * (0.05 + p * p * 2.6), taper: true, tiltW: 0.6 },
  dryink:   { label: 'Dry ink',           kind: 'stamp', sizes: [6, 11, 18],   palette: 'ink', dab: 'chalk', w: [.25, 1.1], a: [.5, .5], gap: .12, rot: 'rand' },
  bleed:    { label: 'Ink bleed',         kind: 'stamp', sizes: [4, 7, 12],    palette: 'ink', dab: 'blot', w: [.7, .8], a: [.8, .2], gap: .3, rot: 'rand', jw: .45 },

  // ---- Calligraphy
  fountain: { label: 'Fountain pen',      kind: 'nib',   sizes: [2, 3.5, 6],   palette: 'ink', nib: 1.05, core: 0.45, angle: -0.6 },
  callig:   { label: 'Calligraphy',       kind: 'nib',   sizes: [4, 7, 12],    palette: 'ink', nib: 1.5, core: 0.12, angle: -0.785 },
  broad:    { label: 'Broad edge',        kind: 'nib',   sizes: [8, 14, 22],   palette: 'ink', nib: 1.5, core: 0.06, angle: -0.52 },
  italic:   { label: 'Upright italic',    kind: 'nib',   sizes: [4, 7, 12],    palette: 'ink', nib: 1.3, core: 0.1, angle: 0 },
  script:   { label: 'Pointed script',    kind: 'line',  sizes: [2.5, 4.5, 8], palette: 'ink', w: (s, p) => s * (0.18 + p * p * 3.2), taper: true },
  scroll:   { label: 'Scroll nib',        kind: 'rake',  sizes: [4, 7, 11],    palette: 'ink', off: [-1.3, 0.55, 1.3], lw: 0.55, angle: -0.6 },
  dryscript:{ label: 'Dry brush script',  kind: 'stamp', sizes: [12, 22, 36],  palette: 'ink', dab: 'bristle', w: [.35, .9], a: [.55, .45], gap: .05, asp: 1, rot: 'path' },

  // ---- Markers
  marker:   { label: 'Marker',            kind: 'flat',  sizes: [5, 9, 15],    palette: 'ink', alpha: 0.86, wk: 1.5 },
  hl:       { label: 'Highlighter',       kind: 'flat',  sizes: [2.5, 4.5, 8], palette: 'hl', alpha: 0.38, wk: 4.2, multiply: true },
  felt:     { label: 'Felt tip',          kind: 'line',  sizes: [5, 9, 15],    palette: 'bright', w: (s, p) => s * (0.9 + p * 0.25) },
  alcohol:  { label: 'Blending marker',   kind: 'flat',  sizes: [9, 16, 28],   palette: 'bright', alpha: 0.45, wk: 1.5, multiply: true },
  chisel:   { label: 'Chisel marker',     kind: 'nib',   sizes: [8, 14, 24],   palette: 'bright', nib: 1, core: 0.3, angle: -0.785 },
  dryer:    { label: 'Worn-out marker',   kind: 'stamp', sizes: [12, 22, 36],  palette: 'bright', dab: 'bristle', w: [.9, .2], a: [.2, .4], gap: .05, rot: 'path' },

  // ---- Charcoal & pastel
  charcoal: { label: 'Charcoal',          kind: 'stamp', sizes: [12, 22, 38],  palette: 'pencil', dab: 'charcoal', w: [.5, .7], a: [.15, .55], gap: .14, rot: 'rand', tw: 2.5, ta: .5 },
  willow:   { label: 'Willow charcoal',   kind: 'stamp', sizes: [18, 32, 54],  palette: 'pencil', dab: 'charcoal', w: [.8, .4], a: [.05, .22], gap: .12, rot: 'rand', tw: 1.5, ta: .4 },
  chalk:    { label: 'Chalk',             kind: 'stamp', sizes: [12, 20, 34],  palette: 'bright', dab: 'chalk', w: [.8, .3], a: [.2, .5], gap: .16, rot: 'rand' },
  pastel:   { label: 'Soft pastel',       kind: 'stamp', sizes: [20, 36, 60],  palette: 'bright', dab: 'chalk', w: [.8, .4], a: [.06, .26], gap: .1, rot: 'rand' },
  oilpastel:{ label: 'Oil pastel',        kind: 'stamp', sizes: [14, 24, 40],  palette: 'bright', dab: 'sponge', w: [.8, .3], a: [.45, .5], gap: .14, rot: 'rand' },
  crayon:   { label: 'Wax crayon',        kind: 'stamp', sizes: [9, 15, 24],   palette: 'bright', dab: 'charcoal', w: [.85, .25], a: [.35, .5], gap: .18, rot: 'rand' },

  // ---- Painting
  round:    { label: 'Round brush',       kind: 'stamp', sizes: [12, 24, 44],  palette: 'bright', dab: 'hard', w: [.15, 1.05], a: [.6, .4], gap: .07, rot: 'rand' },
  gouache:  { label: 'Gouache',           kind: 'stamp', sizes: [16, 30, 52],  palette: 'bright', dab: 'sponge', w: [.6, .5], a: [.7, .3], gap: .08, rot: 'path' },
  flatb:    { label: 'Flat brush',        kind: 'stamp', sizes: [20, 38, 64],  palette: 'bright', dab: 'bristleFull', w: [.8, .25], a: [.4, .5], gap: .04, rot: 'path' },
  drybrush: { label: 'Dry brush',         kind: 'stamp', sizes: [20, 38, 64],  palette: 'bright', dab: 'bristle', w: [.7, .4], a: [.25, .45], gap: .05, rot: 'path', dry: .0016 },
  oil:      { label: 'Oil bristle',       kind: 'stamp', sizes: [18, 34, 58],  palette: 'bright', dab: 'bristleFull', w: [.7, .4], a: [.65, .35], gap: .04, rot: 'path', jw: .06 },
  knife:    { label: 'Palette knife',     kind: 'stamp', sizes: [22, 40, 70],  palette: 'bright', dab: 'slab', w: [.9, .2], a: [.35, .5], gap: .03, rot: -0.785 },

  // ---- Water
  water:    { label: 'Watercolour',       kind: 'stamp', sizes: [12, 22, 38],  palette: 'water', dab: 'soft', multiply: true },
  wash:     { label: 'Broad wash',        kind: 'stamp', sizes: [50, 85, 140], palette: 'water', dab: 'wash', multiply: true, w: [.8, .3], a: [.03, .05], gap: .1, rot: 'rand', jw: .15 },
  wetedge:  { label: 'Wet edge',          kind: 'stamp', sizes: [18, 32, 54],  palette: 'water', dab: 'ring', multiply: true, w: [.6, .5], a: [.05, .08], gap: .12, rot: 'rand', jw: .2 },
  bloom:    { label: 'Blooms',            kind: 'stamp', sizes: [30, 55, 95],  palette: 'water', dab: 'ring', multiply: true, w: [.5, .6], a: [.12, .2], gap: .55, rot: 'rand', jw: .7, sc: .35 },
  inkwash:  { label: 'Ink wash',          kind: 'stamp', sizes: [16, 30, 52],  palette: 'pencil', dab: 'wash', multiply: true, w: [.25, 1], a: [.05, .12], gap: .09, rot: 'rand' },
  drops:    { label: 'Water drops',       kind: 'stamp', sizes: [30, 55, 90],  palette: 'water', dab: 'splat', multiply: true, w: [.7, .5], a: [.25, .3], gap: .7, rot: 'rand', jw: .5, sc: .4 },

  // ---- Airbrush & spray
  air:      { label: 'Soft airbrush',     kind: 'stamp', sizes: [40, 80, 150], palette: 'bright', dab: 'air', w: [.8, .3], a: [.01, .09], gap: .09, rot: 0 },
  airmed:   { label: 'Medium airbrush',   kind: 'stamp', sizes: [24, 46, 80],  palette: 'bright', dab: 'soft', w: [.8, .3], a: [.04, .2], gap: .08, rot: 0 },
  airhard:  { label: 'Hard airbrush',     kind: 'stamp', sizes: [14, 28, 50],  palette: 'bright', dab: 'hard', w: [.95, .1], a: [.05, .5], gap: .06, rot: 0 },
  spray:    { label: 'Spray can',         kind: 'stamp', sizes: [40, 75, 130], palette: 'bright', dab: 'mist', w: [.8, .3], a: [.12, .4], gap: .1, rot: 'rand' },
  fatcap:   { label: 'Fat cap',           kind: 'stamp', sizes: [60, 110, 180],palette: 'bright', dab: 'mist', w: [.9, .2], a: [.3, .5], gap: .07, rot: 'rand' },
  splatter: { label: 'Paint splatter',    kind: 'stamp', sizes: [45, 85, 150], palette: 'bright', dab: 'splat', w: [.6, .5], a: [.8, .2], gap: .55, rot: 'rand', jw: .5, sc: .4 },
  flick:    { label: 'Toothbrush flick',  kind: 'stamp', sizes: [60, 110, 180],palette: 'bright', dab: 'fleck', w: [.8, .3], a: [.6, .4], gap: .3, rot: 'rand', sc: .3 },

  // ---- Textures
  stipple:  { label: 'Stipple',           kind: 'stamp', sizes: [30, 55, 95],  palette: 'ink', dab: 'fleck', w: [.8, .3], a: [.7, .3], gap: .35, rot: 'rand' },
  sponge:   { label: 'Sponge',            kind: 'stamp', sizes: [40, 75, 130], palette: 'bright', dab: 'sponge', w: [.8, .3], a: [.15, .4], gap: .3, rot: 'rand', jw: .3 },
  concrete: { label: 'Concrete',          kind: 'stamp', sizes: [50, 90, 160], palette: 'pencil', dab: 'charcoal', w: [.9, .2], a: [.04, .2], gap: .3, rot: 'rand', jw: .3, sc: .1 },
  halftone: { label: 'Halftone dots',     kind: 'stamp', sizes: [40, 70, 120], palette: 'ink', dab: 'halftone', w: [1, 0], a: [.6, .4], gap: 1, rot: 'path' },
  hatch:    { label: 'Hatching',          kind: 'stamp', sizes: [30, 55, 90],  palette: 'ink', dab: 'hatch', w: [1, 0], a: [.5, .5], gap: .92, rot: 'path' },
  cross:    { label: 'Cross-hatch',       kind: 'stamp', sizes: [30, 55, 90],  palette: 'ink', dab: 'cross', w: [1, 0], a: [.5, .5], gap: .92, rot: 'path' },
  weave:    { label: 'Fabric weave',      kind: 'stamp', sizes: [40, 70, 120], palette: 'bright', dab: 'weave', w: [1, 0], a: [.5, .5], gap: 1, rot: 'path' },

  // ---- Nature
  leaves:   { label: 'Leaves',            kind: 'stamp', sizes: [22, 38, 62],  palette: 'nature', dab: 'leaf', w: [.6, .6], a: [.85, .15], gap: .55, rot: 'rand', jw: .45, sc: .7 },
  grass:    { label: 'Grass',             kind: 'stamp', sizes: [34, 60, 100], palette: 'nature', dab: 'grass', w: [.6, .6], a: [.85, .15], gap: .22, rot: 0, jw: .4 },
  petals:   { label: 'Petals',            kind: 'stamp', sizes: [16, 28, 46],  palette: 'blossom', dab: 'petal', w: [.6, .6], a: [.6, .35], gap: .9, rot: 'rand', jw: .5, sc: 1.2 },
  blossom:  { label: 'Blossoms',          kind: 'stamp', sizes: [24, 42, 70],  palette: 'blossom', dab: 'flower', w: [.6, .6], a: [.85, .15], gap: .9, rot: 'rand', jw: .4, sc: .5 },
  clouds:   { label: 'Clouds',            kind: 'stamp', sizes: [70, 120, 200],palette: 'sky', dab: 'cloud', w: [.7, .5], a: [.05, .16], gap: .16, rot: 'rand', jw: .5, sc: .25 },
  snow:     { label: 'Snowfall',          kind: 'stamp', sizes: [60, 100, 170],palette: 'sky', dab: 'snow', w: [.8, .3], a: [.7, .3], gap: .5, rot: 'rand', sc: .4 },
  rain:     { label: 'Rain',              kind: 'stamp', sizes: [60, 100, 170],palette: 'sky', dab: 'rain', w: [.8, .3], a: [.4, .4], gap: .45, rot: 0.2, sc: .4 },
  bubbles:  { label: 'Bubbles',           kind: 'stamp', sizes: [22, 40, 70],  palette: 'sky', dab: 'bubble', w: [.5, .6], a: [.7, .3], gap: .8, rot: 0, jw: .75, sc: .8 },
  fur:      { label: 'Fur',               kind: 'stamp', sizes: [26, 46, 76],  palette: 'pencil', dab: 'fur', w: [.7, .4], a: [.35, .5], gap: .1, rot: 'path', jw: .3, sc: .15 },

  // ---- Light
  neon:     { label: 'Neon',              kind: 'glow',  sizes: [5, 9, 15],    palette: 'light', halo: 4.5, white: .75 },
  lightpen: { label: 'Light pen',         kind: 'glow',  sizes: [3, 5, 9],     palette: 'light', halo: 7, white: .9 },
  glow:     { label: 'Soft glow',         kind: 'stamp', sizes: [50, 90, 160], palette: 'light', dab: 'air', w: [.8, .3], a: [.02, .14], gap: .12, rot: 0 },
  sparkle:  { label: 'Sparkles',          kind: 'stamp', sizes: [22, 40, 68],  palette: 'light', dab: 'star', w: [.5, .7], a: [.75, .25], gap: .9, rot: 0, jw: .75, sc: .9 },
  bokeh:    { label: 'Bokeh',             kind: 'stamp', sizes: [40, 70, 120], palette: 'light', dab: 'bokeh', w: [.5, .6], a: [.15, .3], gap: .6, rot: 0, jw: .65, sc: .8 },
  glitter:  { label: 'Glitter',           kind: 'stamp', sizes: [40, 70, 120], palette: 'light', dab: 'glitter', w: [.8, .3], a: [.6, .4], gap: .25, rot: 'rand' },

  // ---- Lines & patterns
  dashed:   { label: 'Dashed line',       kind: 'dash',  sizes: [2.5, 4, 7],   palette: 'ink', dash: [4, 3.2] },
  dotted:   { label: 'Dotted line',       kind: 'dash',  sizes: [4, 7, 12],    palette: 'ink', dash: [0, 2.2] },
  dashdot:  { label: 'Dash and dot',      kind: 'dash',  sizes: [2.5, 4, 7],   palette: 'ink', dash: [5, 3, 0, 3] },
  twin:     { label: 'Double line',       kind: 'rake',  sizes: [2.5, 4, 7],   palette: 'ink', off: [-1.6, 1.6], lw: 0.9, angle: -0.785 },
  stave:    { label: 'Five-line rake',    kind: 'rake',  sizes: [6, 10, 16],   palette: 'ink', off: [-3, -1.5, 0, 1.5, 3], lw: 0.28, angle: -1.571 },
  stitch:   { label: 'Stitches',          kind: 'stamp', sizes: [16, 26, 42],  palette: 'bright', dab: 'stitch', w: [1, 0], a: [1, 0], gap: 1.05, rot: 'path' },
  chain:    { label: 'Chain',             kind: 'stamp', sizes: [16, 26, 42],  palette: 'ink', dab: 'link', w: [1, 0], a: [1, 0], gap: .78, rot: 'path' },
  hearts:   { label: 'Hearts',            kind: 'stamp', sizes: [18, 30, 50],  palette: 'blossom', dab: 'heart', w: [1, .1], a: [1, 0], gap: 1.15, rot: 0 },
};

export const GROUPS = [
  { id: 'sketch',  label: 'Sketching',   pens: ['pencil', 'hard', 'soft', 'mech', 'colour', 'graphite'] },
  { id: 'ink',     label: 'Inking',      pens: ['pen', 'ball', 'fine', 'mono', 'tech', 'brush', 'comic', 'dryink', 'bleed'] },
  { id: 'callig',  label: 'Calligraphy', pens: ['fountain', 'callig', 'broad', 'italic', 'script', 'scroll', 'dryscript'] },
  { id: 'marker',  label: 'Markers',     pens: ['marker', 'hl', 'felt', 'alcohol', 'chisel', 'dryer'] },
  { id: 'charcoal',label: 'Charcoal & pastel', pens: ['charcoal', 'willow', 'chalk', 'pastel', 'oilpastel', 'crayon'] },
  { id: 'paint',   label: 'Painting',    pens: ['round', 'gouache', 'flatb', 'drybrush', 'oil', 'knife'] },
  { id: 'water',   label: 'Water',       pens: ['water', 'wash', 'wetedge', 'bloom', 'inkwash', 'drops'] },
  { id: 'spray',   label: 'Airbrush & spray', pens: ['air', 'airmed', 'airhard', 'spray', 'fatcap', 'splatter', 'flick'] },
  { id: 'texture', label: 'Textures',    pens: ['stipple', 'sponge', 'concrete', 'halftone', 'hatch', 'cross', 'weave'] },
  { id: 'nature',  label: 'Nature',      pens: ['leaves', 'grass', 'petals', 'blossom', 'clouds', 'snow', 'rain', 'bubbles', 'fur'] },
  { id: 'light',   label: 'Light',       pens: ['neon', 'lightpen', 'glow', 'sparkle', 'bokeh', 'glitter'] },
  { id: 'lines',   label: 'Lines & patterns', pens: ['dashed', 'dotted', 'dashdot', 'twin', 'stave', 'stitch', 'chain', 'hearts'] },
];
for (const g of GROUPS) for (const id of g.pens) PENS[id].group = g.id;

export const PALETTES = {
  ink: ['#1d1d1f', '#2457c5', '#c62f2f', '#2f7d4a', '#8a5a2b', '#f7f3ea'],
  pencil: ['#3a3a3c', '#7a7a80', '#2457c5', '#c62f2f', '#2f7d4a', '#d9822b'],
  hl: ['#ffd84a', '#8ee07a', '#ff9ec4', '#7cc8ff', '#ffb062'],
  water: ['#2f6fb0', '#d0533f', '#3f8f5a', '#e0a030', '#7a4fa0', '#5a5a5a'],
  bright: ['#d8433b', '#2f6fd0', '#2f9a5a', '#f0a92e', '#7d4fb5', '#1d1d1f', '#f7f3ea'],
  nature: ['#4f8a3c', '#2f6b3a', '#8fae3f', '#c98a2c', '#b5482f', '#6b4a2b'],
  blossom: ['#ef8fb0', '#d8433b', '#f5c1d3', '#f0a92e', '#a77bd0', '#f7f3ea'],
  sky: ['#8fb8dc', '#5f8fc0', '#b9c4d0', '#7a8592', '#ffffff'],
  light: ['#ff4fa3', '#2fc4ff', '#ffb52e', '#4fe08a', '#a56bff', '#ff5a3c'],
};
