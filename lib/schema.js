import { AnimeCharError, isPlainObject } from './util.js'

// 每个字段是一个「中文标签 → 英文提示词片段」的映射表。
// 界面、提示词、AI 补全都以这里为唯一数据源，避免三处选项对不上。
export const GROUPS = [
  { id: 'appearance', label: '外貌', hint: '性别气质、身形、发型发色、瞳色与角色特征' },
  { id: 'outfit', label: '服装', hint: '服装风格、主配色、衣着单品与随身配饰' },
  { id: 'pose', label: '动作与镜头', hint: '动作、表情、视线、取景与机位' },
  { id: 'scene', label: '画面', hint: '场景、光线、氛围、画风与画幅' },
]

const opt = (id, zh, en) => ({ id, zh, en })

export const FIELDS = [
  // ── 外貌 ────────────────────────────────────────────────
  {
    key: 'gender', group: 'appearance', label: '性别气质', type: 'select', default: 'female',
    options: [
      opt('female', '少女', '1girl, solo'),
      opt('male', '少年', '1boy, solo'),
      opt('androgynous', '中性', 'androgynous, solo'),
    ],
  },
  {
    key: 'age', group: 'appearance', label: '年龄感', type: 'select', default: 'young',
    options: [
      opt('youthful', '少年感', 'youthful'),
      opt('young', '青年', 'young adult'),
      opt('mature', '成熟', 'mature'),
    ],
  },
  {
    key: 'build', group: 'appearance', label: '身形', type: 'select', default: 'slender',
    options: [
      opt('slender', '纤细', 'slender'),
      opt('petite', '娇小', 'petite'),
      opt('average', '匀称', 'average build'),
      opt('athletic', '健美', 'athletic'),
    ],
  },
  {
    key: 'hairStyle', group: 'appearance', label: '发型', type: 'select', default: 'long',
    options: [
      opt('long', '长直发', 'long hair, straight hair'),
      opt('short', '短发', 'short hair'),
      opt('bob', '波波头', 'bob cut'),
      opt('medium', '中长发', 'medium hair'),
      opt('twintails', '双马尾', 'twintails'),
      opt('ponytail', '马尾', 'ponytail'),
      opt('hime', '姬发式', 'hime cut'),
      opt('bun', '丸子头', 'hair bun'),
      opt('braid', '麻花辫', 'braid'),
      opt('wavy', '波浪卷发', 'wavy hair, curly hair'),
      opt('ahoge', '呆毛', 'ahoge'),
      opt('messy', '蓬松碎发', 'messy hair'),
    ],
  },
  {
    key: 'hairColor', group: 'appearance', label: '发色', type: 'select', default: 'silver',
    options: [
      opt('black', '黑发', 'black hair'),
      opt('brown', '栗棕', 'brown hair'),
      opt('blonde', '金发', 'blonde hair'),
      opt('silver', '银白', 'silver hair'),
      opt('white', '纯白', 'white hair'),
      opt('blue', '蓝发', 'blue hair'),
      opt('pink', '粉发', 'pink hair'),
      opt('red', '红发', 'red hair'),
      opt('purple', '紫发', 'purple hair'),
      opt('green', '绿发', 'green hair'),
      opt('orange', '橙发', 'orange hair'),
      opt('gradient', '渐变挑染', 'gradient hair, multicolored hair'),
    ],
  },
  {
    key: 'eyeColor', group: 'appearance', label: '瞳色', type: 'select', default: 'red',
    options: [
      opt('red', '红瞳', 'red eyes'),
      opt('blue', '蓝瞳', 'blue eyes'),
      opt('green', '绿瞳', 'green eyes'),
      opt('gold', '金瞳', 'golden eyes'),
      opt('purple', '紫瞳', 'purple eyes'),
      opt('pink', '粉瞳', 'pink eyes'),
      opt('brown', '棕瞳', 'brown eyes'),
      opt('black', '黑瞳', 'black eyes'),
      opt('silver', '银瞳', 'silver eyes'),
      opt('heterochromia', '异色瞳', 'heterochromia'),
      opt('gradient', '渐变瞳', 'gradient eyes'),
    ],
  },
  {
    key: 'eyeShape', group: 'appearance', label: '眼型', type: 'select', default: 'big',
    options: [
      opt('big', '圆润大眼', 'large eyes'),
      opt('sharp', '狭长凤眼', 'sharp eyes'),
      opt('droopy', '下垂眼', 'droopy eyes'),
      opt('tsurime', '上挑吊眼', 'tsurime'),
      opt('sleepy', '慵懒半睁眼', 'half-closed eyes'),
    ],
  },
  {
    key: 'skin', group: 'appearance', label: '肤色', type: 'select', default: 'fair',
    options: [
      opt('fair', '白皙', 'fair skin'),
      opt('pale', '冷白', 'pale skin'),
      opt('warm', '暖调', 'warm complexion'),
      opt('tan', '小麦色', 'tan skin'),
    ],
  },
  {
    key: 'marks', group: 'appearance', label: '特征配件', type: 'multi', default: [],
    hint: '可多选：兽耳、尾巴、泪痣、眼镜等',
    options: [
      opt('catEars', '猫耳', 'cat ears'),
      opt('foxEars', '狐耳', 'fox ears'),
      opt('bunnyEars', '兔耳', 'rabbit ears'),
      opt('wings', '翅膀', 'wings'),
      opt('horns', '角', 'horns'),
      opt('halo', '光环', 'halo'),
      opt('tail', '尾巴', 'tail'),
      opt('mole', '泪痣', 'mole under eye'),
      opt('freckles', '雀斑', 'freckles'),
      opt('scar', '疤痕', 'scar'),
      opt('bandaid', '创可贴', 'bandaid'),
      opt('glasses', '眼镜', 'glasses'),
      opt('eyepatch', '眼罩', 'eyepatch'),
      opt('fangs', '小虎牙', 'fangs'),
      opt('elfEars', '精灵耳', 'pointy ears'),
    ],
  },

  // ── 服装 ────────────────────────────────────────────────
  {
    key: 'outfitStyle', group: 'outfit', label: '服装风格', type: 'select', default: 'casual',
    options: [
      opt('casual', '休闲日常', 'casual clothes'),
      opt('schoolUniform', '校园制服', 'school uniform'),
      opt('sailor', '水手服', 'sailor uniform'),
      opt('dress', '连衣裙', 'dress'),
      opt('lolita', '洛丽塔', 'lolita fashion'),
      opt('gothicLolita', '哥特洛丽塔', 'gothic lolita'),
      opt('hanfu', '国风汉服', 'hanfu, chinese clothes'),
      opt('kimono', '和风和服', 'kimono'),
      opt('yukata', '夏日浴衣', 'yukata'),
      opt('qipao', '旗袍', 'qipao'),
      opt('cyberpunk', '赛博机能', 'cyberpunk, techwear'),
      opt('fantasyArmor', '奇幻铠甲', 'fantasy armor'),
      opt('knight', '骑士装', 'knight armor'),
      opt('mage', '法师长袍', 'mage robe'),
      opt('witch', '魔女装', 'witch, witch hat'),
      opt('idol', '舞台偶像', 'idol outfit'),
      opt('maid', '女仆装', 'maid outfit'),
      opt('military', '军装风', 'military uniform'),
      opt('sporty', '运动装', 'sportswear'),
      opt('hoodie', '卫衣', 'hoodie'),
    ],
  },
  {
    key: 'palette', group: 'outfit', label: '主配色', type: 'select', default: 'whiteBlue',
    options: [
      opt('whiteBlue', '白蓝', 'white and blue color scheme'),
      opt('blackRed', '黑红', 'black and red color scheme'),
      opt('pinkWhite', '粉白', 'pink and white color scheme'),
      opt('pastel', '马卡龙粉彩', 'pastel colors'),
      opt('monochrome', '黑白单色', 'monochrome, black and white'),
      opt('goldWhite', '金白', 'white and gold color scheme'),
      opt('purpleBlack', '紫黑', 'purple and black color scheme'),
      opt('greenWhite', '青白', 'green and white color scheme'),
      opt('redGold', '红金', 'red and gold color scheme'),
      opt('blueSilver', '蓝银', 'blue and silver color scheme'),
      opt('dark', '暗色系', 'dark color palette'),
      opt('rainbow', '多彩撞色', 'colorful, vibrant colors'),
    ],
  },
  {
    key: 'pieces', group: 'outfit', label: '衣着单品', type: 'multi', default: [],
    hint: '可多选：外套、披风、长袜、靴子等',
    options: [
      opt('jacket', '外套', 'jacket'),
      opt('cape', '披风', 'cape'),
      opt('coat', '长款大衣', 'long coat'),
      opt('scarf', '围巾', 'scarf'),
      opt('ribbon', '蝴蝶结', 'ribbon'),
      opt('necktie', '领带', 'necktie'),
      opt('skirt', '短裙', 'skirt'),
      opt('pleatedSkirt', '百褶裙', 'pleated skirt'),
      opt('shorts', '短裤', 'shorts'),
      opt('thighhighs', '过膝长袜', 'thighhighs'),
      opt('stockings', '连裤袜', 'pantyhose'),
      opt('boots', '靴子', 'boots'),
      opt('loafers', '乐福鞋', 'loafers'),
      opt('gloves', '手套', 'gloves'),
      opt('belt', '腰带', 'belt'),
      opt('armorPlates', '护甲', 'armor plates'),
      opt('hat', '帽子', 'hat'),
      opt('headphones', '耳机', 'headphones'),
      opt('backpack', '背包', 'backpack'),
      opt('sleeves', '宽袖', 'wide sleeves'),
    ],
  },
  {
    key: 'accessories', group: 'outfit', label: '随身配饰 / 道具', type: 'multi', default: [],
    hint: '可多选：武器、法杖、乐器、饰品等',
    options: [
      opt('hairOrnament', '发饰', 'hair ornament'),
      opt('hairpin', '发簪', 'hairpin'),
      opt('earrings', '耳环', 'earrings'),
      opt('necklace', '项链', 'necklace'),
      opt('bracelet', '手链', 'bracelet'),
      opt('sword', '长剑', 'sword'),
      opt('katana', '太刀', 'katana'),
      opt('staff', '法杖', 'staff'),
      opt('scythe', '镰刀', 'scythe'),
      opt('bow', '弓箭', 'bow'),
      opt('grimoire', '魔导书', 'grimoire'),
      opt('book', '书本', 'book'),
      opt('parasol', '洋伞', 'parasol'),
      opt('fan', '折扇', 'folding fan'),
      opt('lantern', '灯笼', 'lantern'),
      opt('flower', '花束', 'flower'),
      opt('microphone', '麦克风', 'microphone'),
      opt('guitar', '吉他', 'guitar'),
      opt('plushie', '玩偶', 'plush toy'),
      opt('smartphone', '手机', 'smartphone'),
      opt('teaCup', '茶杯', 'cup'),
      opt('camera', '相机', 'camera'),
    ],
  },

  // ── 动作与镜头 ───────────────────────────────────────────
  {
    key: 'action', group: 'pose', label: '动作', type: 'select', default: 'standing',
    options: [
      opt('standing', '站立', 'standing'),
      opt('sitting', '坐姿', 'sitting'),
      opt('walking', '行走', 'walking'),
      opt('running', '奔跑', 'running'),
      opt('jumping', '跃起', 'jumping'),
      opt('floating', '漂浮飞行', 'floating'),
      opt('leaning', '倚靠前倾', 'leaning forward'),
      opt('lookingBack', '回眸', 'looking back, over shoulder'),
      opt('reachingOut', '伸手邀请', 'reaching towards viewer, outstretched hand'),
      opt('reading', '阅读', 'reading'),
      opt('castingSpell', '施法', 'casting spell'),
      opt('swordStance', '持剑架势', 'holding sword, combat stance'),
      opt('aiming', '举枪瞄准', 'aiming'),
      opt('thinking', '托腮思考', 'thinking, hand on chin'),
      opt('stretching', '伸懒腰', 'stretching'),
      opt('dancing', '起舞', 'dancing'),
      opt('crouching', '蹲姿', 'crouching'),
      opt('sleeping', '小憩', 'sleeping'),
      opt('eating', '吃点心', 'eating'),
      opt('hugging', '抱玩偶', 'hugging plush toy'),
    ],
  },
  {
    key: 'expression', group: 'pose', label: '表情', type: 'select', default: 'smile',
    options: [
      opt('smile', '微笑', 'smile'),
      opt('happy', '开朗大笑', 'happy, open mouth'),
      opt('smirk', '自信坏笑', 'smirk'),
      opt('shy', '害羞', 'blush, shy'),
      opt('serious', '认真', 'serious'),
      opt('cool', '冷酷', 'expressionless, cold stare'),
      opt('surprised', '惊讶', 'surprised, wide eyes'),
      opt('pout', '傲娇鼓脸', 'pout'),
      opt('wink', '俏皮眨眼', 'wink'),
      opt('tears', '含泪', 'tears'),
      opt('determined', '坚毅', 'determined'),
      opt('relaxed', '惬意', 'relaxed'),
      opt('sleepy', '迷糊', 'sleepy'),
    ],
  },
  {
    key: 'gaze', group: 'pose', label: '视线', type: 'select', default: 'atViewer',
    options: [
      opt('atViewer', '看向镜头', 'looking at viewer'),
      opt('away', '看向别处', 'looking away'),
      opt('side', '侧目', 'looking to the side'),
      opt('down', '低头', 'looking down'),
      opt('up', '仰望', 'looking up'),
      opt('closed', '闭眼', 'closed eyes'),
    ],
  },
  {
    key: 'framing', group: 'pose', label: '取景', type: 'select', default: 'fullBody',
    options: [
      opt('fullBody', '全身', 'full body'),
      opt('cowboy', '七分身', 'cowboy shot'),
      opt('upperBody', '半身', 'upper body'),
      opt('portrait', '胸像', 'portrait'),
      opt('closeup', '面部特写', 'close-up'),
    ],
  },
  {
    key: 'angle', group: 'pose', label: '机位', type: 'select', default: 'eyeLevel',
    options: [
      opt('eyeLevel', '平视', 'eye level'),
      opt('front', '正面', 'front view'),
      opt('threeQuarter', '四分之三侧', 'three-quarter view'),
      opt('side', '侧面', 'from side'),
      opt('back', '背影', 'from behind'),
      opt('low', '仰视', 'from below'),
      opt('high', '俯视', 'from above'),
      opt('dutch', '倾斜构图', 'dutch angle'),
    ],
  },

  // ── 画面 ────────────────────────────────────────────────
  {
    key: 'background', group: 'scene', label: '场景', type: 'select', default: 'simpleWhite',
    options: [
      opt('simpleWhite', '纯白背景', 'simple background, white background'),
      opt('classroom', '教室', 'classroom'),
      opt('rooftop', '天台', 'rooftop'),
      opt('cityStreet', '都市街道', 'city street'),
      opt('nightCity', '霓虹夜景', 'night, neon lights, city'),
      opt('sakura', '樱花树下', 'cherry blossoms, park'),
      opt('forest', '森林', 'forest'),
      opt('meadow', '花海草原', 'flower field, meadow'),
      opt('beach', '海边', 'beach, ocean'),
      opt('starrySky', '星空', 'starry sky'),
      opt('library', '图书馆', 'library'),
      opt('cafe', '咖啡厅', 'cafe'),
      opt('shrine', '神社鸟居', 'shrine, torii'),
      opt('moon', '月夜', 'full moon, night sky'),
      opt('rain', '雨天', 'rain'),
      opt('ruins', '遗迹废墟', 'ruins'),
      opt('stage', '舞台灯光', 'stage, spotlights'),
      opt('space', '宇宙', 'outer space'),
      opt('bedroom', '室内房间', 'indoors, bedroom'),
      opt('sky', '蓝天白云', 'blue sky, clouds'),
      opt('alicization', '水晶幻想空间', 'fantasy crystal background'),
    ],
  },
  {
    key: 'lighting', group: 'scene', label: '光线', type: 'select', default: 'soft',
    options: [
      opt('soft', '柔和自然光', 'soft lighting'),
      opt('goldenHour', '黄昏逆光', 'golden hour, backlighting'),
      opt('rimLight', '轮廓光', 'rim light'),
      opt('studio', '棚拍光', 'studio lighting'),
      opt('neon', '霓虹光', 'neon lighting'),
      opt('moonlight', '月光', 'moonlight'),
      opt('dramatic', '戏剧光', 'dramatic lighting'),
      opt('dappled', '斑驳树影', 'dappled sunlight'),
      opt('glow', '发光粒子', 'glowing particles, light particles'),
      opt('volumetric', '体积光', 'volumetric lighting'),
    ],
  },
  {
    key: 'mood', group: 'scene', label: '氛围', type: 'select', default: 'gentle',
    options: [
      opt('cheerful', '元气', 'cheerful'),
      opt('gentle', '温柔', 'gentle'),
      opt('cool', '清冷', 'cool tone'),
      opt('mysterious', '神秘', 'mysterious'),
      opt('epic', '史诗', 'epic'),
      opt('melancholic', '忧郁', 'melancholic'),
      opt('dreamy', '梦幻', 'dreamy'),
      opt('energetic', '热血', 'energetic'),
    ],
  },
  {
    key: 'artStyle', group: 'scene', label: '画风', type: 'select', default: 'cel',
    options: [
      opt('cel', '赛璐璐动画', 'anime style, cel shading'),
      opt('illustration', '精细插画', 'detailed illustration'),
      opt('watercolor', '水彩', 'watercolor'),
      opt('impasto', '厚涂', 'painterly, impasto'),
      opt('flat', '扁平插画', 'flat design'),
      opt('chibi', 'Q 版', 'chibi'),
      opt('sketch', '线稿淡彩', 'sketch, light color'),
      opt('pixel', '像素', 'pixel art'),
      opt('ink', '水墨国风', 'chinese ink painting'),
      opt('oil', '油画', 'oil painting'),
      opt('retro', '复古赛璐璐', 'retro anime'),
      opt('3d', '3D 渲染', '3d render, toon shading'),
    ],
  },
  {
    key: 'aspect', group: 'scene', label: '画幅', type: 'select', default: '3:4',
    options: [
      opt('1:1', '1:1 方形', '1:1'),
      opt('3:4', '3:4 竖版', '3:4'),
      opt('2:3', '2:3 海报竖版', '2:3'),
      opt('9:16', '9:16 手机竖屏', '9:16'),
      opt('4:3', '4:3 横向', '4:3'),
      opt('16:9', '16:9 宽屏', '16:9'),
    ],
  },
  {
    key: 'quality', group: 'scene', label: '精细度', type: 'select', default: 'high',
    options: [
      opt('standard', '标准', 'best quality'),
      opt('high', '精细', 'masterpiece, best quality, highly detailed'),
      opt('ultra', '精雕细琢', 'masterpiece, best quality, absurdres, highly detailed, intricate details'),
    ],
  },
  {
    key: 'extra', group: 'scene', label: '补充提示词', type: 'text', default: '',
    hint: '自由填写额外画面元素，用逗号分隔；中英文都可以，英文标签在 SD 系模型里更稳',
  },
  {
    key: 'negativeExtra', group: 'scene', label: '额外负面词', type: 'text', default: '',
    hint: '不想出现的内容，用逗号分隔，会追加到负面提示词后面',
  },
]

export const FIELD_MAP = new Map(FIELDS.map(field => [field.key, field]))
export const FIELD_KEYS = FIELDS.map(field => field.key)
export const GROUP_MAP = new Map(GROUPS.map(group => [group.id, group]))

export const PROMPT_FORMATS = [
  { id: 'sd', label: 'SD 标签', hint: 'Stable Diffusion / SD WebUI 标签式提示词 + 负面词 + 推荐参数' },
  { id: 'nai', label: 'NovelAI', hint: 'NovelAI 风格的质量前缀与负面词' },
  { id: 'mj', label: 'Midjourney', hint: '自然语言 + 动漫模型参数 --niji 6 --ar' },
  { id: 'natural', label: '自然语言', hint: 'OpenAI 图像模型 / GPT-Image 等自然语言描述' },
]

export const ASPECT_SIZES = {
  '1:1': { width: 1024, height: 1024 },
  '3:4': { width: 896, height: 1152 },
  '2:3': { width: 832, height: 1216 },
  '9:16': { width: 864, height: 1536 },
  '4:3': { width: 1152, height: 896 },
  '16:9': { width: 1536, height: 864 },
}

const MAX_TEXT = 600
const MAX_NAME = 60
const MAX_BRIEF = 600

export function defaultFields() {
  const fields = {}
  for (const field of FIELDS) {
    fields[field.key] = field.type === 'multi' ? [...field.default] : field.default
  }
  return fields
}

function normalizeToken(value) {
  return String(value ?? '').trim().toLowerCase().replace(/[\s_]+/g, ' ')
}

// 允许用选项 id、中文标签或英文片段来指定一个值，方便 AI 与外部调用只记中文。
export function resolveOption(field, value) {
  if (value == null) return null
  const token = normalizeToken(value)
  if (!token) return null
  for (const option of field.options) {
    if (normalizeToken(option.id) === token) return option
    if (normalizeToken(option.zh) === token) return option
    if (normalizeToken(option.en) === token) return option
  }
  // 「猫耳, 尾巴」这种逗号串按单项再试
  const parts = token.split(/[,，、]/).map(part => part.trim()).filter(Boolean)
  if (parts.length === 1) {
    const single = parts[0]
    for (const option of field.options) {
      if (normalizeToken(option.id) === single || normalizeToken(option.zh) === single) return option
    }
  }
  return null
}

function coerceTextField(field, value) {
  if (value == null) return field.default
  if (typeof value !== 'string') {
    throw new AnimeCharError(`「${field.label}」必须是文本。`, 'INVALID_FIELD_VALUE')
  }
  const text = value.trim()
  if (text.length > MAX_TEXT) {
    throw new AnimeCharError(`「${field.label}」不能超过 ${MAX_TEXT} 个字符。`, 'INVALID_FIELD_VALUE')
  }
  return text
}

function coerceSelect(field, value, current, lenient, ignored) {
  if (value == null || value === '') return field.default
  const option = resolveOption(field, value)
  if (option) return option.id
  if (lenient) {
    ignored.push(field.label)
    return current ?? field.default
  }
  const allowed = field.options.map(item => `${item.id}（${item.zh}）`).join('、')
  throw new AnimeCharError(
    `「${field.label}」不支持的值：${String(value).slice(0, 40)}。可选：${allowed}`,
    'INVALID_FIELD_VALUE',
  )
}

function coerceMulti(field, value, current, lenient, ignored) {
  if (value == null) return [...(current ?? field.default)]
  const list = Array.isArray(value)
    ? value
    : typeof value === 'string'
      ? value.split(/[,，、;；]+/).map(part => part.trim()).filter(Boolean)
      : null
  if (!list) {
    throw new AnimeCharError(`「${field.label}」必须是数组或逗号分隔的文本。`, 'INVALID_FIELD_VALUE')
  }
  const result = []
  for (const item of list) {
    if (item == null || item === '') continue
    const option = resolveOption(field, item)
    if (!option) {
      if (lenient) {
        ignored.push(field.label)
        continue
      }
      const allowed = field.options.map(entry => `${entry.id}（${entry.zh}）`).join('、')
      throw new AnimeCharError(
        `「${field.label}」不支持的值：${String(item).slice(0, 40)}。可选：${allowed}`,
        'INVALID_FIELD_VALUE',
      )
    }
    if (!result.includes(option.id)) result.push(option.id)
  }
  return result
}

/**
 * 把用户/AI 传入的字段补丁合并到基准字段上。
 * strict（默认）：非法选项直接报错，用于界面、CLI、工具调用。
 * lenient：忽略无法识别的值并记录到 ignored，用于 AI 输出与历史数据加载。
 */
export function applyFieldPatch(base, patch, { lenient = false } = {}) {
  const result = { ...defaultFields(), ...(isPlainObject(base) ? base : {}) }
  const ignored = []
  if (!isPlainObject(patch)) return { fields: sanitizeFields(result, lenient), ignored }
  for (const [key, value] of Object.entries(patch)) {
    if (key === 'id' || key === '__proto__' || key === 'constructor' || key === 'prototype') continue
    const field = FIELD_MAP.get(key)
    if (!field) {
      if (!lenient) {
        throw new AnimeCharError(`未知的字段：${key}。可用字段见 schema。`, 'UNKNOWN_FIELD')
      }
      continue
    }
    if (field.type === 'multi') {
      result[key] = coerceMulti(field, value, result[key], lenient, ignored)
    } else if (field.type === 'select') {
      result[key] = coerceSelect(field, value, result[key], lenient, ignored)
    } else {
      result[key] = coerceTextField(field, value)
    }
  }
  return { fields: sanitizeFields(result, lenient), ignored }
}

function sanitizeFields(fields, lenient) {
  const result = defaultFields()
  for (const field of FIELDS) {
    const value = fields?.[field.key]
    if (field.type === 'multi') {
      result[field.key] = Array.isArray(value)
        ? value.filter(id => field.options.some(option => option.id === id))
        : []
    } else if (field.type === 'select') {
      result[field.key] = field.options.some(option => option.id === value) ? value : field.default
    } else {
      result[field.key] = typeof value === 'string' ? value.trim().slice(0, MAX_TEXT) : field.default
    }
  }
  return result
}

export function optionOf(fieldKey, optionId) {
  const field = FIELD_MAP.get(fieldKey)
  if (!field) return null
  return field.options?.find(option => option.id === optionId) || null
}

// 中文摘要：每个已选选项对应一个「外貌 · 银白」这样的短标签，界面与交接手稿共用。
export function describeFields(fields) {
  const safe = sanitizeFields(fields, true)
  const chips = []
  for (const field of FIELDS) {
    if (field.type === 'text') continue
    const value = safe[field.key]
    if (field.type === 'multi') {
      for (const id of value) {
        const option = optionOf(field.key, id)
        if (option) chips.push({ field: field.key, group: field.group, label: field.label, text: option.zh, en: option.en })
      }
    } else {
      const option = optionOf(field.key, value)
      if (option) chips.push({ field: field.key, group: field.group, label: field.label, text: option.zh, en: option.en })
    }
  }
  if (safe.extra) chips.push({ field: 'extra', group: 'scene', label: '补充', text: safe.extra, en: safe.extra })
  return chips
}

export function normalizeName(value, fallback = '未命名角色') {
  const text = typeof value === 'string' ? value.trim() : ''
  return (text || fallback).slice(0, MAX_NAME)
}

export function normalizeBrief(value) {
  const text = typeof value === 'string' ? value.trim() : ''
  return text.slice(0, MAX_BRIEF)
}

export function publicFieldSchema() {
  return {
    groups: GROUPS.map(group => ({ ...group })),
    fields: FIELDS.map(field => ({
      key: field.key,
      group: field.group,
      label: field.label,
      type: field.type,
      default: field.default,
      hint: field.hint || '',
      options: field.options ? field.options.map(option => ({ id: option.id, zh: option.zh, en: option.en })) : undefined,
      max: field.type === 'text' ? MAX_TEXT : undefined,
    })),
  }
}

// 内置预设：一键得到可用的完整角色，用户再微调就能出图。
export const PRESETS = [
  {
    id: 'genkiIdol',
    name: '星野元气偶像',
    tag: '元气 / 舞台',
    brief: '粉发双马尾的元气偶像少女，拿着麦克风在舞台灯光下朝镜头灿笑。',
    fields: {
      gender: 'female', age: 'young', build: 'petite', hairStyle: 'twintails', hairColor: 'pink',
      eyeColor: 'pink', eyeShape: 'big', skin: 'fair', marks: [],
      outfitStyle: 'idol', palette: 'pinkWhite', pieces: ['ribbon', 'pleatedSkirt', 'thighhighs', 'boots'],
      accessories: ['hairOrnament', 'microphone'],
      action: 'standing', expression: 'happy', gaze: 'atViewer', framing: 'cowboy', angle: 'threeQuarter',
      background: 'stage', lighting: 'studio', mood: 'cheerful', artStyle: 'cel', aspect: '3:4', quality: 'high',
      extra: 'dynamic pose, confetti', negativeExtra: '',
    },
  },
  {
    id: 'silverSwordsman',
    name: '银霜女剑士',
    tag: '清冷 / 奇幻',
    brief: '银发高马尾的冷峻女剑士，披着蓝银铠甲与披风，在遗迹中横剑而立。',
    fields: {
      gender: 'female', age: 'young', build: 'athletic', hairStyle: 'ponytail', hairColor: 'silver',
      eyeColor: 'blue', eyeShape: 'sharp', skin: 'pale', marks: ['mole'],
      outfitStyle: 'fantasyArmor', palette: 'blueSilver', pieces: ['armorPlates', 'cape', 'gloves', 'boots'],
      accessories: ['sword'],
      action: 'swordStance', expression: 'cool', gaze: 'atViewer', framing: 'fullBody', angle: 'low',
      background: 'ruins', lighting: 'dramatic', mood: 'epic', artStyle: 'illustration', aspect: '2:3', quality: 'ultra',
      extra: 'wind blowing hair, cape flowing', negativeExtra: '',
    },
  },
  {
    id: 'cyberCatgirl',
    name: '霓虹赛博猫娘',
    tag: '赛博 / 俏皮',
    brief: '紫发金瞳的猫耳赛博少女，机能外套配霓虹光，在夜色街头回头坏笑。',
    fields: {
      gender: 'female', age: 'young', build: 'slender', hairStyle: 'short', hairColor: 'purple',
      eyeColor: 'gold', eyeShape: 'tsurime', skin: 'fair', marks: ['catEars', 'tail', 'fangs'],
      outfitStyle: 'cyberpunk', palette: 'purpleBlack', pieces: ['jacket', 'belt', 'shorts', 'boots', 'gloves', 'headphones'],
      accessories: ['smartphone'],
      action: 'lookingBack', expression: 'smirk', gaze: 'atViewer', framing: 'cowboy', angle: 'threeQuarter',
      background: 'nightCity', lighting: 'neon', mood: 'cool', artStyle: 'cel', aspect: '3:4', quality: 'high',
      extra: 'glitch effect, holographic UI', negativeExtra: '',
    },
  },
  {
    id: 'hanfuFairy',
    name: '月下汉服仙子',
    tag: '国风 / 梦幻',
    brief: '墨发及腰的汉服少女，簪着发簪手持团扇，在月夜花影间轻轻漂浮。',
    fields: {
      gender: 'female', age: 'young', build: 'slender', hairStyle: 'long', hairColor: 'black',
      eyeColor: 'gold', eyeShape: 'droopy', skin: 'pale', marks: [],
      outfitStyle: 'hanfu', palette: 'greenWhite', pieces: ['sleeves', 'ribbon', 'skirt'],
      accessories: ['hairpin', 'fan', 'lantern'],
      action: 'floating', expression: 'smile', gaze: 'atViewer', framing: 'fullBody', angle: 'eyeLevel',
      background: 'moon', lighting: 'moonlight', mood: 'dreamy', artStyle: 'ink', aspect: '2:3', quality: 'ultra',
      extra: 'floating ribbons, petals in the wind', negativeExtra: '',
    },
  },
  {
    id: 'campusMage',
    name: '社团里的见习魔女',
    tag: '校园 / 魔法',
    brief: '黑长直的见习魔女，穿着改款校园制服，抱着魔导书在天台夕阳下露出小虎牙。',
    fields: {
      gender: 'female', age: 'youthful', build: 'petite', hairStyle: 'hime', hairColor: 'black',
      eyeColor: 'purple', eyeShape: 'big', skin: 'fair', marks: ['fangs', 'mole'],
      outfitStyle: 'schoolUniform', palette: 'purpleBlack', pieces: ['jacket', 'pleatedSkirt', 'necktie', 'loafers'],
      accessories: ['grimoire', 'hairOrnament'],
      action: 'standing', expression: 'wink', gaze: 'atViewer', framing: 'cowboy', angle: 'eyeLevel',
      background: 'rooftop', lighting: 'goldenHour', mood: 'gentle', artStyle: 'cel', aspect: '3:4', quality: 'high',
      extra: 'floating magic circle, sparkles', negativeExtra: '',
    },
  },
]

export const PRESET_MAP = new Map(PRESETS.map(preset => [preset.id, preset]))

export function publicPresets() {
  return PRESETS.map(preset => ({
    id: preset.id,
    name: preset.name,
    tag: preset.tag,
    brief: preset.brief,
    fields: sanitizeFields(preset.fields, true),
  }))
}
