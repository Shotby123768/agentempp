/**
 * Leitura de foto do Flow: interpretação da IA. Só mexe na saída da IA (nome
 * e gramas dos itens); nunca no cálculo nem na escolha de catálogo. Cada
 * melhoria fica atrás de uma chave de ambiente desligada por padrão.
 */
import type { VisionMealAnalysis } from '@mpp/providers'
import { canonicalVisionFoodName, VISION_FOOD_SYNONYMS } from './vision-catalogue-choice.js'
import { applyVisionGramsRange } from './vision-grams-range.js'

export type BatteryLevel = '0' | '1' | '2' | '3' | '4a' | '4b' | '5'

export interface MealInterpretationFlags {
  strictContract: boolean
  canonicalNames: boolean
  gramsRange: boolean
  dualRead: {
    secondModel: string
    portionRule: 'cautious' | 'confident'
    judge: boolean
  } | null
}

const on = (value: string | undefined): boolean => value === 'true'

export function mealInterpretationFlagsFromEnv(
  env: Record<string, string | undefined>,
): MealInterpretationFlags {
  const secondModel = env.VISION_SECOND_READER_MODEL
  return {
    strictContract: on(env.VISION_STRICT_MEAL_CONTRACT),
    canonicalNames: on(env.VISION_CANONICAL_NAMES),
    gramsRange: on(env.VISION_GRAMS_RANGE),
    dualRead:
      on(env.VISION_DUAL_READ) && secondModel
        ? {
            secondModel,
            portionRule:
              env.VISION_DUAL_READ_PORTION_RULE === 'confident' ? 'confident' : 'cautious',
            judge: on(env.VISION_DUAL_READ_JUDGE),
          }
        : null,
  }
}

export function mealInterpretationFlagsForLevel(
  level: BatteryLevel,
  secondModel: string | null,
): MealInterpretationFlags {
  const rank = { '0': 0, '1': 1, '2': 2, '3': 3, '4a': 4, '4b': 4, '5': 4 }[level]
  return {
    strictContract: rank >= 1,
    canonicalNames: rank >= 2,
    gramsRange: rank >= 3,
    dualRead:
      rank >= 4 && secondModel
        ? {
            secondModel,
            portionRule: level === '4b' ? 'confident' : 'cautious',
            judge: level === '5',
          }
        : null,
  }
}

export function canonicalNamesPromptAppendix(): string {
  const names = VISION_FOOD_SYNONYMS.map((entry) => `- ${entry.canonical}`).join('\n')
  const example = JSON.stringify(
    {
      items: [{ name: 'açaí na tigela', quantity_g_estimate: 300, confidence: 0.9 }],
      meal_context: 'meal',
      nutrition_label_visible: false,
      shared_preparation: false,
      personal_portion_scope: 'single_serving',
    },
    null,
    2,
  )
  return [
    'Use exatamente estes nomes quando o alimento for um deles:',
    names,
    '',
    'Exemplo de resposta (mesmos campos, mesmo formato):',
    example,
  ].join('\n')
}

export interface ItemAdjustment {
  index: number
  name_original: string | null
  quantity_g_original: number | null
  grams_bound: 'max' | 'min' | null
}

const COUNT_PREFIX = /^(\d+)\s*[x×]\s*/

export function postProcessMealItems(
  items: VisionMealAnalysis['items'],
  flags: Pick<MealInterpretationFlags, 'canonicalNames' | 'gramsRange'>,
): { items: VisionMealAnalysis['items']; adjustments: ItemAdjustment[] } {
  if (!flags.canonicalNames && !flags.gramsRange) return { items, adjustments: [] }
  const adjustments: ItemAdjustment[] = []
  const out = items.map((item, index) => {
    const countMatch = COUNT_PREFIX.exec(item.name)
    const prefix = countMatch?.[0] ?? ''
    const count = countMatch ? Number(countMatch[1]) : null
    const bare = item.name.slice(prefix.length)
    let name = item.name
    let nameOriginal: string | null = null
    if (flags.canonicalNames) {
      const canonical = canonicalVisionFoodName(bare).name
      if (canonical !== bare) {
        name = `${prefix}${canonical}`
        nameOriginal = item.name
      }
    }
    let grams = item.quantity_g_estimate
    let gramsOriginal: number | null = null
    let bound: 'max' | 'min' | null = null
    if (flags.gramsRange) {
      const range = applyVisionGramsRange({
        name: canonicalVisionFoodName(bare).name,
        quantity_g: item.quantity_g_estimate,
        count,
      })
      if (range.adjusted) {
        grams = range.quantity_g ?? grams
        gramsOriginal = item.quantity_g_estimate
        bound = range.bound
      }
    }
    if (nameOriginal === null && bound === null) return item
    adjustments.push({
      index,
      name_original: nameOriginal,
      quantity_g_original: gramsOriginal,
      grams_bound: bound,
    })
    return { ...item, name, quantity_g_estimate: grams }
  })
  return { items: out, adjustments }
}
