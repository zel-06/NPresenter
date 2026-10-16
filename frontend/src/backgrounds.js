// Output backgrounds. Kept dark enough that white lyrics stay readable.
export const BACKGROUNDS = {
  black: { name: 'Black', css: '#000' },
  green: { name: 'Deep green', css: '#06200f' },
  forest: { name: 'Forest', css: 'linear-gradient(160deg, #0f4a26 0%, #06210f 55%, #020a05 100%)' },
  emerald: { name: 'Emerald glow', css: 'radial-gradient(ellipse at 30% 25%, #1f8a52 0%, #0a3a20 45%, #020c06 100%)' },
  meadow: { name: 'Meadow', css: 'linear-gradient(150deg, #2f7d1f 0%, #165227 45%, #04170b 100%)' },
  spring: { name: 'Spring glow', css: 'radial-gradient(ellipse at 70% 15%, #4d9a1e 0%, #145a2c 40%, #03140a 100%)' },
  aurora: { name: 'Aurora', css: 'linear-gradient(135deg, #07332a 0%, #136b4d 35%, #1d3f72 70%, #0b1430 100%)' },
  ocean: { name: 'Ocean', css: 'linear-gradient(165deg, #0d3d66 0%, #072340 50%, #020a14 100%)' },
  dusk: { name: 'Dusk', css: 'linear-gradient(160deg, #4a2370 0%, #1d0f36 55%, #08040f 100%)' },
  sunrise: { name: 'Sunrise', css: 'linear-gradient(180deg, #c76b2a 0%, #8a2f2f 45%, #2a0d1c 100%)' },
  ember: { name: 'Ember', css: 'radial-gradient(ellipse at 50% 110%, #8f2d12 0%, #3a0f08 45%, #0a0302 100%)' },
  slate: { name: 'Slate', css: 'linear-gradient(160deg, #34404e 0%, #161c24 60%, #07090c 100%)' },
}

// The operator's own colour or gradient (look.background === 'custom').
export const CUSTOM_DEFAULT = { type: 'linear', from: '#16a34a', to: '#052e16', angle: 160 }

// Starting points for the custom picker; the first ones use the Northpraise logo colours.
export const CUSTOM_PRESETS = [
  { name: 'Logo green', custom: { type: 'radial', from: '#4caf3f', to: '#0b3a12' } },
  { name: 'Green & gold', custom: { type: 'linear', from: '#2f9e3a', to: '#c9a20a', angle: 135 } },
  { name: 'Logo orange', custom: { type: 'linear', from: '#f7941d', to: '#6b2a06', angle: 160 } },
  { name: 'Mint', custom: { type: 'linear', from: '#34d399', to: '#064e3b', angle: 160 } },
  { name: 'Royal', custom: { type: 'radial', from: '#3b5bdb', to: '#0b1030' } },
  { name: 'Wine', custom: { type: 'linear', from: '#9d174d', to: '#2a0614', angle: 150 } },
]

export function customCss(custom) {
  const c = { ...CUSTOM_DEFAULT, ...custom }
  if (c.type === 'solid') return c.from
  if (c.type === 'radial') return `radial-gradient(ellipse at 50% 35%, ${c.from} 0%, ${c.to} 100%)`
  return `linear-gradient(${c.angle}deg, ${c.from} 0%, ${c.to} 100%)`
}

export function backgroundCss(key, custom) {
  if (key === 'custom') return customCss(custom)
  return (BACKGROUNDS[key] ?? BACKGROUNDS.black).css
}

// The full background for a look as one CSS value, with the optional darkening layer on top.
// An uploaded image is included (used for slide thumbnails); a video shows as black here and
// is drawn by <Stage> as a real <video> element.
export function stageBackground(look) {
  const media = look.background === 'media' ? look.media : null
  const bg = media
    ? media.kind === 'image'
      ? `url("${media.url}") center / cover no-repeat #000`
      : '#000'
    : backgroundCss(look.background, look.custom)
  const dim = Number(look.dim) || 0
  return dim > 0 ? `linear-gradient(rgba(0, 0, 0, ${dim}), rgba(0, 0, 0, ${dim})), ${bg}` : bg
}
