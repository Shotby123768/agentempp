/**
 * Correção 3 do Luan (08/12/2026): teto e mínimo de gramas por tipo de
 * alimento na leitura de foto do Flow. Uma tabela simples por categoria, com
 * valores razoáveis para uma porção humana. Fora da faixa, o valor é limitado
 * ao teto ou ao mínimo e o item fica marcado como "ajustado", com o valor
 * original preservado (nunca escondido).
 *
 * Quando a visão informa a contagem ("3x quibe", "8x maçã"), as gramas são o
 * total das unidades e a faixa vale por unidade × contagem. Sem contagem, a
 * faixa vale para a linha inteira.
 *
 * Gramas 0/ausentes não são tocadas: significam "quantidade ilegível" e o app
 * pergunta a porção. Só roda no caminho da foto; hoje, só na bateria.
 */

export const VISION_GRAMS_RANGE_VERSION = 'vision-grams-range.v1'

export interface GramsRangeCategory {
  id: string
  /** Aplica-se ao nome normalizado (minúsculas, sem acento). */
  match: RegExp
  /** Faixa em gramas. Com contagem, vale por unidade. */
  min_g: number
  max_g: number
}

/** A primeira categoria que casar vale; a última é o padrão. */
export const VISION_GRAMS_RANGES: readonly GramsRangeCategory[] = [
  {
    id: 'ervas_temperos',
    match: /cheiro verde|coentro|cebolinha|salsa|hortela|manjericao|oregano|pimenta|tempero|alho/,
    min_g: 1,
    max_g: 40,
  },
  {
    id: 'molhos_gorduras',
    match:
      /molho|vinagrete|raita|maionese|ketchup|mostarda|azeite|oleo|manteiga|margarina|caldo de/,
    min_g: 3,
    max_g: 250,
  },
  {
    id: 'sobremesas_doces',
    match: /torta|bolo|sorvete|pudim|brigadeiro|doce|chocolate|sobremesa|mousse|gelatina/,
    min_g: 20,
    max_g: 400,
  },
  { id: 'ovos', match: /\bovos?\b/, min_g: 20, max_g: 100 },
  {
    id: 'oleaginosas_complementos',
    match:
      /granola|coco|amendoa|castanha|nozes?|amendoim|semente|chia|linhaca|passas?|azeitona|aveia/,
    min_g: 2,
    max_g: 100,
  },
  {
    id: 'saladas_legumes',
    match:
      /salada|alface|tomate|cenoura|couve|brocolis|pepino|cebola|pimentao|legume|verdura|abobrinha|chuchu|vagem|espinafre|beterraba|repolho|rucula|agriao|palmito/,
    min_g: 5,
    max_g: 400,
  },
  {
    id: 'salgados_unidades',
    match:
      /pao de queijo|coxinha|pastel|quibe|kibe|esfiha|empada|acaraje|bolinho|salgad|croquete|pao frances|pao de forma|torrada|biscoito|bolacha/,
    min_g: 15,
    max_g: 200,
  },
  {
    id: 'bebidas',
    match:
      /suco|cafe|\bcha\b|leite|refrigerante|agua|vitamina|iogurte|smoothie|cerveja|vinho|bebida/,
    min_g: 30,
    max_g: 700,
  },
  {
    id: 'queijos_frios',
    match: /queijo|presunto|peito de peru|mortadela|salame|requeijao|paneer|ricota|mussarela/,
    min_g: 5,
    max_g: 250,
  },
  {
    id: 'pratos_mistos',
    match:
      /feijoada|moqueca|biryani|acai|strogonoff|lasanha|risoto|sopa|ensopado|vatapa|caruru|bobo|prato|marmita|sanduiche|hamburguer|pizza/,
    min_g: 60,
    max_g: 800,
  },
  {
    id: 'frutas',
    match:
      /maca|banana|laranja|pera\b|manga|mamao|melancia|melao|uva|morango|abacaxi|kiwi|limao|goiaba|abacate|mexerica|tangerina|pessego|ameixa|caqui|fruta/,
    min_g: 5,
    max_g: 500,
  },
  {
    id: 'carnes_peixes',
    match:
      /carne|bife|frango|peixe|file|linguica|bacon|salmao|camarao|porco|costela|sobrecoxa|picanha|tilapia|atum|sardinha|peito/,
    min_g: 20,
    max_g: 500,
  },
  {
    id: 'cereais_leguminosas_tuberculos',
    match:
      /arroz|feijao|macarrao|massa|batata|mandioca|aipim|inhame|cuscuz|tapioca|farofa|pure|lentilha|grao|quinoa|milho|pao\b/,
    min_g: 10,
    max_g: 500,
  },
  { id: 'geral', match: /.*/, min_g: 5, max_g: 800 },
]

const normalize = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()

export function gramsRangeCategory(name: string): GramsRangeCategory {
  const key = normalize(name)
  return (
    VISION_GRAMS_RANGES.find((category) => category.match.test(key)) ??
    (VISION_GRAMS_RANGES.at(-1) as GramsRangeCategory)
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
  /** Faixa já multiplicada pela contagem, em gramas. */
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
  const factor = count ?? 1
  const range_g: [number, number] = [category.min_g * factor, category.max_g * factor]
  const base = {
    version: VISION_GRAMS_RANGE_VERSION,
    original_g: item.quantity_g,
    category: category.id,
    range_g,
    count,
  } as const
  const grams = item.quantity_g
  if (grams === null || !Number.isFinite(grams) || grams <= 0)
    return { ...base, quantity_g: grams, adjusted: false, bound: null }
  if (grams > range_g[1]) return { ...base, quantity_g: range_g[1], adjusted: true, bound: 'max' }
  if (grams < range_g[0]) return { ...base, quantity_g: range_g[0], adjusted: true, bound: 'min' }
  return { ...base, quantity_g: grams, adjusted: false, bound: null }
}
