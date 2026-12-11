/**
 * Correção 3 do Luan (08/12/2026): teto e mínimo de gramas por tipo de
 * alimento na leitura de foto do Flow. Uma tabela simples por categoria, com
 * valores razoáveis para uma porção humana. Fora da faixa, o valor é limitado
 * ao teto ou ao mínimo e o item fica marcado como "ajustado", com o valor
 * original preservado (nunca escondido).
 *
 * Quando a visão informa a contagem ("3x quibe", "8x maçã"), as gramas são o
 * total das unidades: o teto vale por unidade × contagem (limitado a 1.500 g
 * por linha) e o mínimo é o de uma unidade. Sem contagem, a faixa vale para a
 * linha inteira.
 *
 * Gramas 0/ausentes não são tocadas: significam "quantidade ilegível" e o app
 * pergunta a porção. Só roda no caminho da foto; hoje, só na bateria.
 */

export const VISION_GRAMS_RANGE_VERSION = 'vision-grams-range.v2'

export interface GramsRangeCategory {
  id: string
  /** Aplica-se ao nome normalizado (minúsculas, sem acento). */
  match: RegExp
  /** Casa também pelo nome inteiro, quando o núcleo enganaria. */
  full_name?: RegExp
  /** Faixa em gramas. Com contagem, vale por unidade. */
  min_g: number
  max_g: number
}

/**
 * A primeira categoria que casar vale, avaliada sobre o NÚCLEO do nome (o que
 * vem antes de "com", "ao", "na", "e"...): "cuscuz com ovo" é cuscuz, "frango
 * ao alho" é frango, "açaí com granola" é açaí. Pratos compostos vêm antes das
 * categorias de ingrediente, para que "lasanha de presunto e queijo" não caia
 * na faixa de queijo.
 */
export const VISION_GRAMS_RANGES: readonly GramsRangeCategory[] = [
  {
    id: 'ervas_temperos',
    match:
      /^(cheiro verde|coentro|cebolinha|salsa|hortela|manjericao|oregano|pimenta\b|tempero|alho\b(?!-?\s?poro))/,
    min_g: 1,
    max_g: 40,
  },
  // Gordura pura: 250 g de azeite seriam 2.200 kcal. Maionese só vale pelo nome
  // inteiro: "maionese de batata" e "maionese com legumes" são salada.
  {
    id: 'gorduras',
    match: /^(azeite\b|oleo\b|manteiga\b(?!\s+de\s+amendoim)|margarina\b)/,
    full_name: /^maionese( (caseira|light|tradicional|industrializada|verde))?$/,
    min_g: 1,
    max_g: 40,
  },
  { id: 'molhos', match: /^(molho|vinagrete|raita|ketchup|mostarda)/, min_g: 10, max_g: 250 },
  {
    // Acompanhamentos cremosos de porção pequena (um acarajé leva ~50 g de
    // vatapá ou de caruru): não são um prato inteiro, o mínimo é baixo.
    id: 'acompanhamentos_cremosos',
    match: /^(vatapa|caruru)/,
    min_g: 20,
    max_g: 400,
  },
  {
    id: 'pratos_mistos',
    match:
      /feijoada|moqueca|biryani|acai|strogonoff|lasanha|risoto|\bsopa|ensopado|bobo|^prato|marmita|sanduiche|hamburguer|pizza|bolonhesa|escondidinho|parmegiana/,
    min_g: 60,
    max_g: 800,
  },
  {
    id: 'bebidas',
    match:
      /^(suco|cafe|cha\b|leite|refrigerante|agua|vitamina|iogurte|smoothie|cerveja|vinho|bebida)/,
    min_g: 30,
    max_g: 700,
  },
  {
    id: 'sobremesas_doces',
    match: /^(torta|bolo\b|sorvete|pudim|brigadeiro|doce|chocolate|sobremesa|mousse|gelatina)/,
    min_g: 20,
    max_g: 400,
  },
  {
    id: 'salgados_unidades',
    match:
      /pao de queijo|coxinha|pastel|quibe|kibe|esfiha|empada|acaraje|bolinho|salgad|croquete|pao frances|pao de forma|torrada|biscoito|bolacha/,
    min_g: 15,
    // Um prato de pão de queijo passa de 200 g (10 unidades de 25 g = 250 g): o
    // teto só deve pegar o absurdo, não uma porção grande sem contagem.
    max_g: 300,
  },
  // "Ovos mexidos" ou "ovos" sem contagem são uma porção (2 a 4 ovos), não um ovo.
  { id: 'ovos_porcao', match: /^(ovos\b|ovo mexid)/, min_g: 20, max_g: 300 },
  { id: 'ovos', match: /^ovo\b/, min_g: 20, max_g: 100 },
  {
    id: 'queijos_frios',
    match: /^(queijo|presunto|peito de peru|mortadela|salame|requeijao|paneer|ricota|mussarela)/,
    min_g: 5,
    max_g: 250,
  },
  {
    id: 'oleaginosas_complementos',
    match:
      /^(granola|amendoa|castanha|nozes?\b|amendoim|semente|chia|linhaca|passas?\b|azeitona|macadamia)/,
    min_g: 2,
    max_g: 100,
  },
  {
    id: 'saladas_legumes',
    match:
      /^(salada|alface|tomate|cenoura|couve|brocolis|pepino|cebola|pimentao|legume|verdura|abobrinha|chuchu|vagem|espinafre|beterraba|repolho|rucula|agriao|palmito)/,
    min_g: 5,
    max_g: 400,
  },
  {
    id: 'frutas',
    match:
      /^(macas?\b|banana|laranja|peras?\b|manga|mamao|melancia|melao|uva|morango|abacaxi|kiwi|limao|goiaba|abacate|mexerica|tangerina|pessego|ameixa|caqui|fruta)/,
    min_g: 5,
    max_g: 500,
  },
  {
    id: 'carnes_peixes',
    match:
      /^(carne|bife|frango|peixe|file|linguica|bacon|salmao|camarao|porco|costela|sobrecoxa|picanha|tilapia|atum|sardinha|peito)/,
    min_g: 20,
    max_g: 500,
  },
  {
    id: 'cereais_leguminosas_tuberculos',
    match:
      /^(arroz|feijao|macarrao|massa|batata|mandioca|aipim|inhame|cuscuz|tapioca|farofa|pure|lentilha|grao|quinoa|milho|aveia|pao\b)/,
    min_g: 10,
    max_g: 500,
  },
  { id: 'geral', match: /.*/, min_g: 5, max_g: 800 },
]

/** Teto absoluto de uma linha, qualquer que seja a contagem (uma banca de feira não é uma porção). */
export const VISION_GRAMS_LINE_CAP_G = 1500

const normalize = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/^\s*(?:\d+\s*[x×]|[½¼¾])\s*/, '')
    .trim()

/** O núcleo do nome: antes de "com", "ao", "na", "e"... */
function nameCore(key: string): string {
  return key.split(/\s+(?:com|ao|a|na|no|em|e)(?=\s|$)|\s*\(/u)[0]?.trim() || key
}

export function gramsRangeCategory(name: string): GramsRangeCategory {
  const key = normalize(name)
  const core = nameCore(key)
  return (
    VISION_GRAMS_RANGES.find(
      (category) => category.full_name?.test(key) || category.match.test(core),
    ) ?? (VISION_GRAMS_RANGES.at(-1) as GramsRangeCategory)
  )
}

export interface GramsRangeResult {
  version: typeof VISION_GRAMS_RANGE_VERSION
  /** Gramas que seguem para o cálculo (limitadas, se ajustado). */
  quantity_g: number | null
  /** Gramas como a visão informou. Sempre preservadas. */
  original_g: number | null
  adjusted: boolean
  bound: 'max' | 'min' | null
  category: string
  /** Faixa efetiva da linha, em gramas. */
  range_g: [number, number]
  count: number | null
}

export function applyVisionGramsRange(item: {
  name: string
  quantity_g: number | null
  count: number | null
}): GramsRangeResult {
  const category = gramsRangeCategory(item.name)
  const count = item.count !== null && item.count > 0 ? item.count : null
  // Mínimo: o de UMA unidade (15 camarões de 8 g não sobem a 300 g). Teto: por
  // unidade vezes a contagem, nunca abaixo de 1 (¼ de frango não encolhe o teto
  // pela fração) e nunca acima do teto absoluto da linha.
  const factor = Math.max(1, count ?? 1)
  const range_g: [number, number] = [
    category.min_g,
    Math.min(category.max_g * factor, VISION_GRAMS_LINE_CAP_G),
  ]
  const base = {
    version: VISION_GRAMS_RANGE_VERSION,
    original_g: item.quantity_g,
    category: category.id,
    range_g,
    count,
  } as const
  const grams = item.quantity_g
  // Não finito (Infinity vindo de "1e999") é ilegível: segue como desconhecido.
  if (grams !== null && !Number.isFinite(grams))
    return { ...base, quantity_g: null, adjusted: false, bound: null }
  if (grams === null || grams <= 0)
    return { ...base, quantity_g: grams, adjusted: false, bound: null }
  if (grams > range_g[1]) return { ...base, quantity_g: range_g[1], adjusted: true, bound: 'max' }
  if (grams < range_g[0]) return { ...base, quantity_g: range_g[0], adjusted: true, bound: 'min' }
  return { ...base, quantity_g: grams, adjusted: false, bound: null }
}
