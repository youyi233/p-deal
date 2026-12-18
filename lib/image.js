import { AnimeCharError, clip } from './util.js'
import { optionOf } from './schema.js'

const HAIR_HEX = {
  black: '#2b2b36', brown: '#6b4630', blonde: '#f4d37a', silver: '#d7dcea', white: '#f3f4f8',
  blue: '#5b8def', pink: '#f48fb1', red: '#d9534f', purple: '#9b7ede', green: '#69b578',
  orange: '#f2994a', gradient: '#b197fc',
}

const EYE_HEX = {
  red: '#e05263', blue: '#3b82f6', green: '#22a06b', gold: '#e0a400', purple: '#8b5cf6',
  pink: '#ec4899', brown: '#8b5e3c', black: '#1f2937', silver: '#94a3b8', heterochromia: '#3b82f6',
  gradient: '#a855f7',
}

const SKIN_HEX = { fair: '#ffe4d6', pale: '#fff0e6', warm: '#ffd7bd', tan: '#e8b48f' }

const PALETTE_HEX = {
  whiteBlue: ['#f4f7ff', '#3b82f6', '#1e3a8a'],
  blackRed: ['#23232b', '#e11d48', '#f9fafb'],
  pinkWhite: ['#fff1f7', '#f472b6', '#be185d'],
  pastel: ['#fdf2f8', '#c4b5fd', '#93c5fd'],
  monochrome: ['#f5f5f5', '#262626', '#737373'],
  goldWhite: ['#fffdf5', '#d4a017', '#7c5c10'],
  purpleBlack: ['#221b33', '#a855f7', '#f0abfc'],
  greenWhite: ['#f0fdf4', '#10b981', '#065f46'],
  redGold: ['#fef2f2', '#dc2626', '#f59e0b'],
  blueSilver: ['#eff6ff', '#64748b', '#1d4ed8'],
  dark: ['#18181b', '#52525b', '#a1a1aa'],
  rainbow: ['#fce7f3', '#38bdf8', '#f59e0b'],
}

const BG_HEX = {
  simpleWhite: ['#f8fafc', '#e2e8f0'],
  nightCity: ['#111827', '#4c1d95'],
  stage: ['#3b0764', '#be185d'],
  moon: ['#0f172a', '#1e3a8a'],
  ruins: ['#27272a', '#52525b'],
  classroom: ['#fef3c7', '#bae6fd'],
  rooftop: ['#fde68a', '#fb923c'],
  cityStreet: ['#e0f2fe', '#bae6fd'],
  sakura: ['#fce7f3', '#fbcfe8'],
  forest: ['#dcfce7', '#86efac'],
  meadow: ['#fef9c3', '#bbf7d0'],
  beach: ['#e0f2fe', '#fde68a'],
  starrySky: ['#0b1026', '#312e81'],
  library: ['#f5e9d6', '#d6c3a1'],
  cafe: ['#f5ebe0', '#d5bdaf'],
  shrine: ['#fee2e2', '#fecaca'],
  rain: ['#e2e8f0', '#94a3b8'],
  space: ['#09090b', '#3b0764'],
  bedroom: ['#fdf2f8', '#e9d5ff'],
  sky: ['#bae6fd', '#e0f2fe'],
  alicization: ['#cffafe', '#a78bfa'],
}

function xml(value) {
  return String(value ?? '').replace(/[<>&"']/g, ch => ({
    '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;',
  }[ch]))
}

function zhOf(fields, key) {
  const value = fields[key]
  const field = optionOf(key, value)
  return field?.zh || ''
}

/**
 * 本地占位图：不联网，用当前参数拼一张 SVG 角色设定卡，
 * 让「参数 → 提示词 → 出图 → 画廊」这条链路在没有图像模型时也能走通。
 */
export function buildPlaceholderSvg(character, { width = 896, height = 1152, prompt = '' } = {}) {
  const fields = character?.fields || {}
  const W = Math.max(320, Math.round(width))
  const H = Math.max(320, Math.round(height))
  const cx = W / 2
  const headY = H * 0.36
  const headR = W * 0.145
  const hair = HAIR_HEX[fields.hairColor] || '#d7dcea'
  const eye = EYE_HEX[fields.eyeColor] || '#e05263'
  const skin = SKIN_HEX[fields.skin] || '#ffe4d6'
  const [main, accent, trim] = PALETTE_HEX[fields.palette] || PALETTE_HEX.whiteBlue
  const [bg1, bg2] = BG_HEX[fields.background] || ['#f5f3ff', '#fce7f3']
  const marks = Array.isArray(fields.marks) ? fields.marks : []
  const pieces = Array.isArray(fields.pieces) ? fields.pieces : []
  const darkTheme = ['nightCity', 'stage', 'moon', 'starrySky', 'space', 'ruins'].includes(fields.background)
  const ink = darkTheme ? '#f8fafc' : '#1f2937'
  const subInk = darkTheme ? 'rgba(248,250,252,.72)' : 'rgba(31,41,55,.64)'

  const hairBack = []
  // 后发 / 发型轮廓
  if (['long', 'wavy', 'hime', 'braid'].includes(fields.hairStyle)) {
    hairBack.push(`<path d="M ${cx - headR * 1.25} ${headY} Q ${cx - headR * 1.55} ${H * 0.62} ${cx - headR * 1.05} ${H * 0.72} L ${cx + headR * 1.05} ${H * 0.72} Q ${cx + headR * 1.55} ${H * 0.62} ${cx + headR * 1.25} ${headY} Z" fill="${hair}" opacity=".92"/>`)
  }
  if (fields.hairStyle === 'twintails') {
    hairBack.push(`<ellipse cx="${cx - headR * 1.5}" cy="${headY + headR * 0.85}" rx="${headR * 0.42}" ry="${headR * 1.25}" fill="${hair}" transform="rotate(14 ${cx - headR * 1.5} ${headY + headR * 0.85})"/>`)
    hairBack.push(`<ellipse cx="${cx + headR * 1.5}" cy="${headY + headR * 0.85}" rx="${headR * 0.42}" ry="${headR * 1.25}" fill="${hair}" transform="rotate(-14 ${cx + headR * 1.5} ${headY + headR * 0.85})"/>`)
  }
  if (fields.hairStyle === 'ponytail') {
    hairBack.push(`<ellipse cx="${cx + headR * 1.45}" cy="${headY + headR * 0.4}" rx="${headR * 0.34}" ry="${headR * 1.35}" fill="${hair}" transform="rotate(-22 ${cx + headR * 1.45} ${headY + headR * 0.4})"/>`)
  }
  if (fields.hairStyle === 'bun') {
    hairBack.push(`<circle cx="${cx}" cy="${headY - headR * 1.22}" r="${headR * 0.4}" fill="${hair}"/>`)
  }
  if (fields.hairStyle === 'bob') {
    hairBack.push(`<path d="M ${cx - headR * 1.15} ${headY - headR * 0.1} Q ${cx - headR * 1.25} ${headY + headR * 1.1} ${cx - headR * 0.85} ${headY + headR * 1.05} L ${cx - headR * 0.75} ${headY} Z" fill="${hair}"/>`)
    hairBack.push(`<path d="M ${cx + headR * 1.15} ${headY - headR * 0.1} Q ${cx + headR * 1.25} ${headY + headR * 1.1} ${cx + headR * 0.85} ${headY + headR * 1.05} L ${cx + headR * 0.75} ${headY} Z" fill="${hair}"/>`)
  }

  // 兽耳 / 角 / 光环
  const headTop = []
  if (marks.includes('catEars')) {
    headTop.push(`<path d="M ${cx - headR * 0.82} ${headY - headR * 0.62} L ${cx - headR * 0.92} ${headY - headR * 1.45} L ${cx - headR * 0.28} ${headY - headR * 0.98} Z" fill="${hair}" stroke="${accent}" stroke-width="${W * 0.006}"/>`)
    headTop.push(`<path d="M ${cx + headR * 0.82} ${headY - headR * 0.62} L ${cx + headR * 0.92} ${headY - headR * 1.45} L ${cx + headR * 0.28} ${headY - headR * 0.98} Z" fill="${hair}" stroke="${accent}" stroke-width="${W * 0.006}"/>`)
  }
  if (marks.includes('foxEars')) {
    headTop.push(`<path d="M ${cx - headR * 0.95} ${headY - headR * 0.4} L ${cx - headR * 0.75} ${headY - headR * 1.75} L ${cx - headR * 0.2} ${headY - headR * 0.95} Z" fill="${hair}" stroke="${accent}" stroke-width="${W * 0.006}"/>`)
    headTop.push(`<path d="M ${cx + headR * 0.95} ${headY - headR * 0.4} L ${cx + headR * 0.75} ${headY - headR * 1.75} L ${cx + headR * 0.2} ${headY - headR * 0.95} Z" fill="${hair}" stroke="${accent}" stroke-width="${W * 0.006}"/>`)
  }
  if (marks.includes('horns')) {
    headTop.push(`<path d="M ${cx - headR * 0.6} ${headY - headR * 0.85} q ${-headR * 0.1} ${-headR * 0.55} ${headR * 0.25} ${-headR * 0.85} q ${-headR * 0.05} ${headR * 0.35} ${headR * 0.18} ${headR * 0.72} Z" fill="${accent}"/>`)
    headTop.push(`<path d="M ${cx + headR * 0.6} ${headY - headR * 0.85} q ${headR * 0.1} ${-headR * 0.55} ${-headR * 0.25} ${-headR * 0.85} q ${headR * 0.05} ${headR * 0.35} ${-headR * 0.18} ${headR * 0.72} Z" fill="${accent}"/>`)
  }
  if (marks.includes('halo')) {
    headTop.push(`<ellipse cx="${cx}" cy="${headY - headR * 1.55}" rx="${headR * 0.85}" ry="${headR * 0.22}" fill="none" stroke="#fde047" stroke-width="${W * 0.012}"/>`)
  }
  if (marks.includes('wings')) {
    headTop.push(`<path d="M ${cx - headR * 1.1} ${headY + headR * 1.9} q ${-headR * 2.1} ${-headR * 1.0} ${-headR * 2.3} ${headR * 0.4} q ${headR * 0.9} ${-headR * 0.25} ${headR * 1.1} ${headR * 0.55} q ${headR * 0.2} ${-headR * 0.65} ${headR * 1.2} ${headR * 0.15} Z" fill="${accent}" opacity=".8"/>`)
    headTop.push(`<path d="M ${cx + headR * 1.1} ${headY + headR * 1.9} q ${headR * 2.1} ${-headR * 1.0} ${headR * 2.3} ${headR * 0.4} q ${-headR * 0.9} ${-headR * 0.25} ${-headR * 1.1} ${headR * 0.55} q ${-headR * 0.2} ${-headR * 0.65} ${-headR * 1.2} ${headR * 0.15} Z" fill="${accent}" opacity=".8"/>`)
  }
  // 呆毛
  if (fields.hairStyle === 'ahoge') {
    headTop.push(`<path d="M ${cx} ${headY - headR} q ${headR * 0.2} ${-headR * 0.7} ${headR * 0.55} ${-headR * 0.55}" fill="none" stroke="${hair}" stroke-width="${W * 0.016}" stroke-linecap="round"/>`)
  }

  // 五官
  const eyeY = headY + headR * 0.08
  const eyeDx = headR * 0.42
  const eyeR = headR * 0.17
  let eyes
  if (fields.expression === 'wink') {
    eyes = `<ellipse cx="${cx - eyeDx}" cy="${eyeY}" rx="${eyeR}" ry="${eyeR * 1.15}" fill="${eye}"/><circle cx="${cx - eyeDx - eyeR * 0.3}" cy="${eyeY - eyeR * 0.35}" r="${eyeR * 0.32}" fill="#fff"/><path d="M ${cx + eyeDx - eyeR} ${eyeY} q ${eyeR} ${-eyeR * 0.8} ${eyeR * 2} 0" fill="none" stroke="${ink}" stroke-width="${W * 0.008}" stroke-linecap="round"/>`
  } else if (fields.expression === 'cool' || fields.expression === 'serious' || fields.expression === 'determined') {
    eyes = `<ellipse cx="${cx - eyeDx}" cy="${eyeY}" rx="${eyeR}" ry="${eyeR * (fields.eyeShape === 'sharp' ? 0.85 : 1.05)}" fill="${eye}"/><circle cx="${cx - eyeDx - eyeR * 0.3}" cy="${eyeY - eyeR * 0.3}" r="${eyeR * 0.28}" fill="#fff"/><ellipse cx="${cx + eyeDx}" cy="${eyeY}" rx="${eyeR}" ry="${eyeR * (fields.eyeShape === 'sharp' ? 0.85 : 1.05)}" fill="${eye}"/><circle cx="${cx + eyeDx - eyeR * 0.3}" cy="${eyeY - eyeR * 0.3}" r="${eyeR * 0.28}" fill="#fff"/><path d="M ${cx - eyeDx - eyeR} ${eyeY - eyeR * 1.15} l ${eyeR * 1.8} ${eyeR * 0.28}" stroke="${ink}" stroke-width="${W * 0.007}" stroke-linecap="round"/><path d="M ${cx + eyeDx + eyeR} ${eyeY - eyeR * 1.15} l ${-eyeR * 1.8} ${eyeR * 0.28}" stroke="${ink}" stroke-width="${W * 0.007}" stroke-linecap="round"/><line x1="${cx - eyeR * 0.55}" y1="${headY + headR * 0.52}" x2="${cx + eyeR * 0.55}" y2="${headY + headR * 0.52}" stroke="${ink}" stroke-width="${W * 0.007}" stroke-linecap="round"/>`
  } else {
    const ry = fields.eyeShape === 'sleepy' ? eyeR * 0.62 : eyeR * 1.1
    eyes = `<ellipse cx="${cx - eyeDx}" cy="${eyeY}" rx="${eyeR}" ry="${ry}" fill="${eye}"/><circle cx="${cx - eyeDx - eyeR * 0.3}" cy="${eyeY - ry * 0.32}" r="${eyeR * 0.32}" fill="#fff"/><ellipse cx="${cx + eyeDx}" cy="${eyeY}" rx="${eyeR}" ry="${ry}" fill="${eye}"/><circle cx="${cx + eyeDx - eyeR * 0.3}" cy="${eyeY - ry * 0.32}" r="${eyeR * 0.32}" fill="#fff"/>`
    if (fields.expression === 'happy') {
      eyes += `<path d="M ${cx - eyeR * 0.7} ${headY + headR * 0.5} q ${eyeR * 0.7} ${eyeR * 0.85} ${eyeR * 1.4} 0 Z" fill="#dc2626"/><path d="M ${cx + eyeR * 1.0 - eyeR * 0.7} ${headY + headR * 0.5} q ${eyeR * 0.7} ${eyeR * 0.85} ${eyeR * 1.4} 0 Z" fill="#dc2626"/>`
    } else if (fields.expression === 'surprised') {
      eyes += `<ellipse cx="${cx}" cy="${headY + headR * 0.55}" rx="${eyeR * 0.42}" ry="${eyeR * 0.55}" fill="#9f1239"/>`
    } else if (fields.expression === 'smile' || fields.expression === 'shy' || fields.expression === 'relaxed') {
      eyes += `<path d="M ${cx - eyeR * 0.65} ${headY + headR * 0.46} q ${eyeR * 0.65} ${eyeR * 0.6} ${eyeR * 1.3} 0" fill="none" stroke="${ink}" stroke-width="${W * 0.007}" stroke-linecap="round"/>`
    } else {
      eyes += `<line x1="${cx - eyeR * 0.5}" y1="${headY + headR * 0.5}" x2="${cx + eyeR * 0.5}" y2="${headY + headR * 0.5}" stroke="${ink}" stroke-width="${W * 0.007}" stroke-linecap="round"/>`
    }
  }
  if (marks.includes('glasses')) {
    eyes += `<circle cx="${cx - eyeDx}" cy="${eyeY}" r="${eyeR * 1.55}" fill="none" stroke="${ink}" stroke-width="${W * 0.008}"/><circle cx="${cx + eyeDx}" cy="${eyeY}" r="${eyeR * 1.55}" fill="none" stroke="${ink}" stroke-width="${W * 0.008}"/><line x1="${cx - eyeDx + eyeR * 1.55}" y1="${eyeY}" x2="${cx + eyeDx - eyeR * 1.55}" y2="${eyeY}" stroke="${ink}" stroke-width="${W * 0.008}"/>`
  }
  if (marks.includes('eyepatch')) {
    eyes += `<rect x="${cx + eyeDx - eyeR * 1.35}" y="${eyeY - eyeR * 1.35}" width="${eyeR * 2.7}" height="${eyeR * 2.7}" rx="${eyeR * 0.5}" fill="#111827"/><line x1="${cx + eyeDx - eyeR * 1.3}" y1="${eyeY - eyeR * 1.2}" x2="${cx - headR * 1.05}" y2="${eyeY - headR * 0.55}" stroke="#111827" stroke-width="${W * 0.008}"/>`
  }
  if (marks.includes('mole')) {
    eyes += `<circle cx="${cx - eyeDx - eyeR * 0.55}" cy="${eyeY + eyeR * 0.95}" r="${W * 0.005}" fill="${ink}"/>`
  }
  if (marks.includes('blush') || fields.expression === 'shy') {
    eyes += `<ellipse cx="${cx - eyeDx - eyeR * 0.9}" cy="${eyeY + eyeR * 1.5}" rx="${eyeR * 0.65}" ry="${eyeR * 0.3}" fill="#fb7185" opacity=".4"/><ellipse cx="${cx + eyeDx + eyeR * 0.9}" cy="${eyeY + eyeR * 1.5}" rx="${eyeR * 0.65}" ry="${eyeR * 0.3}" fill="#fb7185" opacity=".4"/>`
  }

  // 刘海
  const bangs = `<path d="M ${cx - headR * 1.02} ${headY - headR * 0.05} Q ${cx - headR * 0.95} ${headY - headR * 1.15} ${cx} ${headY - headR * 1.12} Q ${cx + headR * 0.95} ${headY - headR * 1.15} ${cx + headR * 1.02} ${headY - headR * 0.05} Q ${cx + headR * 0.62} ${headY - headR * 0.55} ${cx + headR * 0.3} ${headY - headR * 0.22} Q ${cx} ${headY - headR * 0.6} ${cx - headR * 0.3} ${headY - headR * 0.22} Q ${cx - headR * 0.62} ${headY - headR * 0.55} ${cx - headR * 1.02} ${headY - headR * 0.05} Z" fill="${hair}"/>`

  // 身体与服装
  const shoulderY = headY + headR * 1.25
  const hemY = H * 0.86
  const dress = `<path d="M ${cx - headR * 0.55} ${shoulderY} L ${cx - headR * 1.45} ${shoulderY + (hemY - shoulderY) * 0.42} L ${cx - headR * 1.9} ${hemY} Q ${cx} ${hemY + headR * 0.35} ${cx + headR * 1.9} ${hemY} L ${cx + headR * 1.45} ${shoulderY + (hemY - shoulderY) * 0.42} L ${cx + headR * 0.55} ${shoulderY} Z" fill="${main}" stroke="${trim}" stroke-width="${W * 0.006}"/>`
  const collar = `<path d="M ${cx - headR * 0.5} ${shoulderY} Q ${cx} ${shoulderY + headR * 0.55} ${cx + headR * 0.5} ${shoulderY} L ${cx + headR * 0.2} ${shoulderY + headR * 0.42} L ${cx} ${shoulderY + headR * 0.22} L ${cx - headR * 0.2} ${shoulderY + headR * 0.42} Z" fill="#fff" opacity=".92"/>`
  const ribbon = pieces.includes('ribbon') || fields.outfitStyle === 'sailor'
    ? `<path d="M ${cx} ${shoulderY + headR * 0.28} l ${-headR * 0.42} ${-headR * 0.25} l 0 ${headR * 0.5} Z" fill="${accent}"/><path d="M ${cx} ${shoulderY + headR * 0.28} l ${headR * 0.42} ${-headR * 0.25} l 0 ${headR * 0.5} Z" fill="${accent}"/><circle cx="${cx}" cy="${shoulderY + headR * 0.28}" r="${headR * 0.11}" fill="${trim}"/>`
    : ''
  const belt = pieces.includes('belt') || pieces.includes('armorPlates')
    ? `<rect x="${cx - headR * 1.22}" y="${shoulderY + (hemY - shoulderY) * 0.36}" width="${headR * 2.44}" height="${headR * 0.22}" rx="${headR * 0.1}" fill="${accent}" opacity=".92"/>`
    : ''
  const cape = pieces.includes('cape')
    ? `<path d="M ${cx - headR * 0.95} ${shoulderY} Q ${cx - headR * 2.6} ${shoulderY + (hemY - shoulderY) * 0.5} ${cx - headR * 2.2} ${hemY * 0.98} L ${cx - headR * 1.4} ${hemY * 0.9} Q ${cx - headR * 2.2} ${shoulderY + (hemY - shoulderY) * 0.45} ${cx - headR * 0.75} ${shoulderY + headR * 0.3} Z" fill="${accent}" opacity=".55"/><path d="M ${cx + headR * 0.95} ${shoulderY} Q ${cx + headR * 2.6} ${shoulderY + (hemY - shoulderY) * 0.5} ${cx + headR * 2.2} ${hemY * 0.98} L ${cx + headR * 1.4} ${hemY * 0.9} Q ${cx + headR * 2.2} ${shoulderY + (hemY - shoulderY) * 0.45} ${cx + headR * 0.75} ${shoulderY + headR * 0.3} Z" fill="${accent}" opacity=".55"/>`
    : ''
  const tail = marks.includes('tail')
    ? `<path d="M ${cx + headR * 1.7} ${hemY - headR * 0.5} q ${headR * 1.2} ${-headR * 0.2} ${headR * 1.1} ${-headR * 1.3}" fill="none" stroke="${hair}" stroke-width="${W * 0.024}" stroke-linecap="round"/>`
    : ''

  const label = fields.quality === 'standard' ? '' : '◆'
  const chips = [
    zhOf(fields, 'outfitStyle'),
    zhOf(fields, 'action'),
    zhOf(fields, 'expression'),
    zhOf(fields, 'artStyle'),
  ].filter(Boolean).slice(0, 4)
  const chipWidths = chips.map(text => Math.min(W * 0.9, [...text].length * W * 0.026 + W * 0.045))
  const totalChip = chipWidths.reduce((sum, value) => sum + value, 0) + Math.max(0, chips.length - 1) * W * 0.014
  let chipX = (W - totalChip) / 2
  const chipY = H - H * 0.118
  const chipSvg = chips.map((text, index) => {
    const width = chipWidths[index]
    const node = `<rect x="${chipX}" y="${chipY}" width="${width}" height="${H * 0.036}" rx="${H * 0.018}" fill="${darkTheme ? 'rgba(255,255,255,.16)' : 'rgba(255,255,255,.72)'}" stroke="${darkTheme ? 'rgba(255,255,255,.32)' : 'rgba(31,35,41,.12)'}"/><text x="${chipX + width / 2}" y="${chipY + H * 0.0235}" text-anchor="middle" font-family="'PingFang SC','Microsoft YaHei',sans-serif" font-size="${Math.round(H * 0.017)}" fill="${ink}">${xml(text)}</text>`
    chipX += width + W * 0.014
    return node
  }).join('')

  const titleSize = Math.round(W * 0.052)
  const bgName = fields.background
  const sparkles = [
    [0.14, 0.16, 0.016], [0.86, 0.2, 0.012], [0.8, 0.56, 0.014], [0.18, 0.58, 0.011],
    [0.68, 0.1, 0.01], [0.3, 0.08, 0.012],
  ].map(([x, y, r]) => `<circle cx="${W * x}" cy="${H * y}" r="${W * r}" fill="#fff" opacity="${darkTheme ? 0.55 : 0.7}"/>`).join('')

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${xml(character?.name || 'anime character')}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${bg1}"/>
      <stop offset="1" stop-color="${bg2}"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="38%" r="55%">
      <stop offset="0" stop-color="#ffffff" stop-opacity="${darkTheme ? 0.22 : 0.65}"/>
      <stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>
  ${sparkles}
  ${tail}
  ${cape}
  ${hairBack.join('')}
  ${dress}
  <rect x="${cx - headR * 0.28}" y="${headY + headR * 0.82}" width="${headR * 0.56}" height="${headR * 0.5}" rx="${headR * 0.2}" fill="${skin}"/>
  ${collar}
  ${ribbon}
  ${belt}
  ${headTop.join('')}
  <circle cx="${cx}" cy="${headY}" r="${headR}" fill="${skin}"/>
  ${bangs}
  ${eyes}
  <text x="${cx}" y="${H - H * 0.158}" text-anchor="middle" font-family="'PingFang SC','Microsoft YaHei',sans-serif" font-size="${titleSize}" font-weight="700" fill="${ink}">${xml(clip(character?.name || '未命名角色', 24))} ${label}</text>
  <text x="${cx}" y="${H - H * 0.132}" text-anchor="middle" font-family="'PingFang SC','Microsoft YaHei',sans-serif" font-size="${Math.round(H * 0.016)}" fill="${subInk}">${xml(clip(character?.brief || '本地占位设定卡 · 配置图像模型后可生成正式立绘', 40))}</text>
  ${chipSvg}
  <text x="${cx}" y="${H - H * 0.038}" text-anchor="middle" font-family="ui-monospace,Consolas,monospace" font-size="${Math.round(H * 0.0135)}" fill="${subInk}">${xml(clip(bgName + ' · ' + fields.aspect + ' · placeholder', 48))}</text>
  <title>${xml(clip(prompt, 300))}</title>
</svg>`
}

function sniffImage(bytes, fallbackExt = 'png') {
  if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return { ext: 'png', mime: 'image/png' }
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' }
  }
  if (bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') {
    return { ext: 'webp', mime: 'image/webp' }
  }
  if (bytes.length >= 4 && bytes.toString('ascii', 0, 4) === 'GIF8') {
    return { ext: 'gif', mime: 'image/gif' }
  }
  return { ext: fallbackExt, mime: fallbackExt === 'svg' ? 'image/svg+xml' : 'image/png' }
}

function combineSignals(signal, timeoutMs) {
  const timeout = AbortSignal.timeout(timeoutMs)
  return { timeout, combined: signal ? AbortSignal.any([signal, timeout]) : timeout }
}

function wrapFetchError(error, signal, timeout, label) {
  if (signal?.aborted) return error
  if (timeout?.aborted || error?.name === 'TimeoutError') {
    return new AnimeCharError(`${label}请求超时，请检查服务是否在运行或调大超时时间。`, 'IMAGE_TIMEOUT', 504)
  }
  return new AnimeCharError(`${label}连接失败：${error?.message || '网络错误'}`, 'IMAGE_UNREACHABLE', 502)
}

async function readErrorMessage(response) {
  const text = await response.text().catch(() => '')
  try {
    const data = JSON.parse(text)
    const detail = data?.error?.message || data?.error || data?.detail || data?.message
    if (typeof detail === 'string' && detail.trim()) return detail.trim().slice(0, 500)
  } catch {
    // not JSON, fall through
  }
  return (text || `HTTP ${response.status}`).trim().slice(0, 500)
}

async function renderOpenAI({ config, prompt, negative, size, signal }) {
  const { baseUrl, model, apiKey, timeoutMs } = config.openai
  if (!apiKey) {
    throw new AnimeCharError(
      '还没有配置 OpenAI 兼容接口的 API Key：请在角色工坊设置里填写，或设置环境变量 DSH_ANIMECHAR_IMAGE_KEY。',
      'IMAGE_KEY_MISSING',
      400,
    )
  }
  const { timeout, combined } = combineSignals(signal, timeoutMs)
  const url = `${baseUrl}/images/generations`
  const body = {
    model,
    prompt: negative ? `${prompt}\n\nAvoid: ${negative}.` : prompt,
    n: 1,
    size,
  }
  if (/^dall-e/i.test(model)) body.response_format = 'b64_json'
  let response
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(body),
      signal: combined,
    })
  } catch (error) {
    throw wrapFetchError(error, signal, timeout, '图像接口')
  }
  if (!response.ok) {
    const detail = await readErrorMessage(response)
    throw new AnimeCharError(`图像接口返回错误（${response.status}）：${detail}`, 'IMAGE_REQUEST_FAILED', 502)
  }
  let data
  try {
    data = await response.json()
  } catch {
    throw new AnimeCharError('图像接口返回的不是有效的 JSON。', 'IMAGE_RESPONSE_INVALID', 502)
  }
  const item = Array.isArray(data?.data) ? data.data[0] : null
  if (!item) {
    const detail = typeof data?.error?.message === 'string' ? data.error.message : '响应里没有 data[0]'
    throw new AnimeCharError(`图像接口没有返回图片：${detail}`, 'IMAGE_RESPONSE_INVALID', 502)
  }
  if (typeof item.b64_json === 'string' && item.b64_json.trim()) {
    const bytes = Buffer.from(item.b64_json, 'base64')
    if (!bytes.length) throw new AnimeCharError('图像接口返回了空的图片数据。', 'IMAGE_RESPONSE_INVALID', 502)
    return { bytes, ...sniffImage(bytes), model }
  }
  if (typeof item.url === 'string' && /^https?:\/\//i.test(item.url)) {
    let imageResponse
    try {
      imageResponse = await fetch(item.url, { signal: combined })
    } catch (error) {
      throw wrapFetchError(error, signal, timeout, '图片下载')
    }
    if (!imageResponse.ok) {
      throw new AnimeCharError(`下载生成图片失败（${imageResponse.status}）。`, 'IMAGE_REQUEST_FAILED', 502)
    }
    const bytes = Buffer.from(await imageResponse.arrayBuffer())
    return { bytes, ...sniffImage(bytes), model }
  }
  throw new AnimeCharError('图像接口的响应既没有 b64_json 也没有 url。', 'IMAGE_RESPONSE_INVALID', 502)
}

async function renderSDWebUI({ config, prompt, negative, width, height, seed, signal }) {
  const sd = config.sdwebui
  const { timeout, combined } = combineSignals(signal, sd.timeoutMs)
  const url = `${sd.baseUrl}/sdapi/v1/txt2img`
  let response
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt,
        negative_prompt: negative,
        width,
        height,
        steps: sd.steps,
        cfg_scale: sd.cfgScale,
        sampler_name: sd.sampler,
        seed: Number.isInteger(seed) ? seed : -1,
        batch_size: 1,
        n_iter: 1,
      }),
      signal: combined,
    })
  } catch (error) {
    throw wrapFetchError(error, signal, timeout, 'SD WebUI')
  }
  if (!response.ok) {
    const detail = await readErrorMessage(response)
    throw new AnimeCharError(`SD WebUI 返回错误（${response.status}）：${detail}`, 'IMAGE_REQUEST_FAILED', 502)
  }
  let data
  try {
    data = await response.json()
  } catch {
    throw new AnimeCharError('SD WebUI 返回的不是有效的 JSON。', 'IMAGE_RESPONSE_INVALID', 502)
  }
  const raw = Array.isArray(data?.images) ? data.images[0] : ''
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new AnimeCharError('SD WebUI 没有返回图片，请确认模型已加载。', 'IMAGE_RESPONSE_INVALID', 502)
  }
  const clean = raw.replace(/^data:image\/[^;]+;base64,/, '')
  const bytes = Buffer.from(clean, 'base64')
  if (!bytes.length) throw new AnimeCharError('SD WebUI 返回了空的图片数据。', 'IMAGE_RESPONSE_INVALID', 502)
  return { bytes, ...sniffImage(bytes), model: 'sd-webui' }
}

export function openAISizeFor(width, height, model = '') {
  const portrait = height > width
  const square = height === width
  const ratio = width > 0 && height > 0 ? width / height : 1
  // 智谱 CogView / GLM-Image 只接受固定分辨率枚举，按画幅比例就近选择，避免接口报 size 非法。
  if (/cogview/i.test(model)) {
    if (square) return '1024x1024'
    if (portrait) return ratio <= 0.65 ? '768x1344' : '864x1152'
    return ratio >= 1 / 0.65 ? '1344x768' : '1152x864'
  }
  if (/glm-image/i.test(model)) {
    if (square) return '1280x1280'
    if (portrait) {
      if (ratio <= 0.6) return '960x1728'
      if (ratio <= 0.7) return '1056x1568'
      return '1088x1472'
    }
    if (ratio >= 1 / 0.6) return '1728x960'
    if (ratio >= 1 / 0.7) return '1568x1056'
    return '1472x1088'
  }
  if (/^dall-e/i.test(model)) {
    if (square) return '1024x1024'
    return portrait ? '1024x1792' : '1792x1024'
  }
  if (square) return '1024x1024'
  return portrait ? '1024x1536' : '1536x1024'
}

export async function renderImageWithProvider(options) {
  const {
    provider, config, prompt, negative = '', width, height, seed, character, signal,
  } = options
  if (provider === 'placeholder') {
    const svg = buildPlaceholderSvg(character, { width, height, prompt })
    return { bytes: Buffer.from(svg, 'utf8'), ext: 'svg', mime: 'image/svg+xml', model: 'local-placeholder-card' }
  }
  if (provider === 'openai') {
    const size = openAISizeFor(width, height, config.openai.model)
    return renderOpenAI({ config, prompt, negative, size, signal })
  }
  if (provider === 'sdwebui') {
    return renderSDWebUI({ config, prompt, negative, width, height, seed, signal })
  }
  throw new AnimeCharError(`不支持的图像提供方：${provider}`, 'UNKNOWN_PROVIDER', 400)
}

export const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'])
