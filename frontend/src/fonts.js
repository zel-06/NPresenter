// Lyric fonts. look.font is one of:
//   - a key below (fonts that ship with Windows, so the projector PC needs no internet),
//   - "media:<id>" for a font file uploaded to NPresenter (works on every device),
//   - any other family name, for a font installed on this computer.
const PRESETS = [
  ['Clean', [
    ['sans', 'Segoe UI', "'Segoe UI', system-ui, -apple-system, Roboto, sans-serif"],
    ['arial', 'Arial', 'Arial, Helvetica, sans-serif'],
    ['calibri', 'Calibri', 'Calibri, Carlito, sans-serif'],
    ['verdana', 'Verdana', 'Verdana, Geneva, sans-serif'],
    ['tahoma', 'Tahoma', 'Tahoma, Geneva, sans-serif'],
    ['trebuchet', 'Trebuchet MS', "'Trebuchet MS', sans-serif"],
    ['corbel', 'Corbel', 'Corbel, sans-serif'],
    ['candara', 'Candara', 'Candara, sans-serif'],
    ['franklin', 'Franklin Gothic', "'Franklin Gothic Medium', 'Arial Narrow', sans-serif"],
  ]],
  ['Bold & display', [
    ['condensed', 'Bahnschrift', "Bahnschrift, 'Arial Narrow', 'Roboto Condensed', sans-serif"],
    ['impact', 'Impact', 'Impact, Haettenschweiler, sans-serif'],
    ['arialblack', 'Arial Black', "'Arial Black', Arial, sans-serif"],
  ]],
  ['Classic', [
    ['serif', 'Georgia', "Georgia, Cambria, 'Times New Roman', serif"],
    ['times', 'Times New Roman', "'Times New Roman', Times, serif"],
    ['cambria', 'Cambria', 'Cambria, Georgia, serif'],
    ['constantia', 'Constantia', 'Constantia, Georgia, serif'],
    ['palatino', 'Palatino', "'Palatino Linotype', Palatino, 'Book Antiqua', serif"],
    ['sitka', 'Sitka', "'Sitka Text', Georgia, serif"],
  ]],
  ['Friendly & handwritten', [
    ['rounded', 'Rounded', "'Arial Rounded MT Bold', 'Varela Round', 'Segoe UI', sans-serif"],
    ['comic', 'Comic Sans', "'Comic Sans MS', 'Comic Neue', cursive"],
    ['inkfree', 'Ink Free', "'Ink Free', 'Segoe Print', cursive"],
    ['segoeprint', 'Segoe Print', "'Segoe Print', cursive"],
    ['segoescript', 'Segoe Script', "'Segoe Script', cursive"],
    ['gabriola', 'Gabriola', 'Gabriola, serif'],
    ['mvboli', 'MV Boli', "'MV Boli', cursive"],
  ]],
]

export const FONT_GROUPS = PRESETS.map(([group, fonts]) => ({
  group,
  fonts: fonts.map(([key, name, css]) => ({ key, name, css })),
}))

export const FONTS = Object.fromEntries(FONT_GROUPS.flatMap((g) => g.fonts.map((f) => [f.key, f])))

export const WEIGHTS = [
  [300, 'Light'],
  [400, 'Regular'],
  [500, 'Medium'],
  [600, 'Semibold'],
  [700, 'Bold'],
  [800, 'Extra bold'],
  [900, 'Black'],
]

// Uploaded fonts are registered with the browser once, under a private family name.
const registered = new Map()

export function ensureFont(id, url) {
  if (!url || registered.has(id) || typeof FontFace === 'undefined') return
  const face = new FontFace(`np-media-${id}`, `url("${url}")`)
  registered.set(id, face)
  document.fonts.add(face)
  face.load().catch(() => {
    document.fonts.delete(face)
    registered.delete(id)
  })
}

export function familyCss(font, url) {
  if (FONTS[font]) return FONTS[font].css
  if (font?.startsWith('media:')) {
    const id = font.slice(6)
    ensureFont(id, url)
    return `'np-media-${id}', 'Segoe UI', sans-serif`
  }
  return font ? `"${font}", 'Segoe UI', sans-serif` : FONTS.sans.css
}

export function fontCss(look) {
  return familyCss(look.font, look.fontUrl)
}
