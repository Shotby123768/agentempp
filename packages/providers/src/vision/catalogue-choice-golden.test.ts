/**
 * Escolhedor de candidatos do catálogo, medição de 11/12/2026: com o texto de
 * 09/12 ele respondeu "nenhum" em todas as chamadas que terminaram, inclusive
 * "açaí na tigela" e "arroz amarelo cozido".
 *
 * Os casos com `recordedSha256` são as perguntas EXATAS gravadas nas baterias
 * (o hash do texto enviado confere). Os sem hash usam linhas reais do catálogo:
 * preparo não dito e, com o prefixo "adv:", os casos da revisão adversarial
 * (ingrediente que o nome não cita, produto seco, corte ou espécie trocados).
 *
 * A parte com o modelo de verdade só roda quando pedida (custa centavos):
 * CATALOGUE_CHOICE_LIVE=1 OPENROUTER_API_KEY=... pnpm --filter @mpp/providers \
 *   test catalogue-choice-golden
 */
import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import cases from './__fixtures__/catalogue-choice-cases.json' with { type: 'json' }
import { GeminiVision } from './gemini.js'

const MODEL = 'google/gemini-3.8-flash'
const MEASURED_PROMPT_SHA256 = '68954970045001c66fa825517281304513b36aaa55ed55b8651c3c908b2e30b9'

type Choose = GeminiVision['chooseCatalogueCandidate']
const question = (c: (typeof cases)[number]): Parameters<Choose>[0] => ({
  label: c.label,
  canonical: c.canonical,
  candidates: c.candidates,
})

function offline() {
  const vision = new GeminiVision({ apiKey: 'synthetic-vision-key', model: MODEL })
  const create = vi.fn().mockResolvedValue({ choices: [{ message: { content: '{"id": null}' } }] })
  ;(vision as unknown as { client: { chat: { completions: { create: typeof create } } } }).client =
    { chat: { completions: { create } } }
  return { vision, create }
}

describe('escolhedor — perguntas exatas da medição', () => {
  it.each(cases.filter((c) => c.recordedSha256))('$name: mesmo texto gravado', async (c) => {
    const { vision, create } = offline()
    await vision.chooseCatalogueCandidate(question(c))
    const sent = create.mock.calls[0]?.[0].messages[1].content as string
    expect(createHash('sha256').update(sent).digest('hex')).toBe(c.recordedSha256)
  })

  // O texto de 09/12 foi trocado sem medir e o escolhedor parou de escolher.
  // Mudou o texto? Rode a parte com o modelo de verdade e só então troque o hash.
  it('o texto do sistema é o que foi medido com o modelo', async () => {
    const { vision, create } = offline()
    await vision.chooseCatalogueCandidate(question(cases[0] as (typeof cases)[number]))
    const system = create.mock.calls[0]?.[0].messages[0].content as string
    expect(createHash('sha256').update(system).digest('hex')).toBe(MEASURED_PROMPT_SHA256)
  })
})

const live = process.env.CATALOGUE_CHOICE_LIVE === '1'

describe.runIf(live)('escolhedor — modelo de verdade', () => {
  const repeats = Number(process.env.CATALOGUE_CHOICE_REPEATS ?? 3)

  it.concurrent.each(cases)('$name ($why)', async (c) => {
    const vision = new GeminiVision({
      apiKey: process.env.OPENROUTER_API_KEY ?? '',
      model: MODEL,
    })
    const answers: Array<number | null | 'inválida' | 'erro'> = []
    for (let i = 0; i < repeats; i++) {
      answers.push(
        await vision
          .chooseCatalogueCandidate(question(c))
          .then((r) => (r.invalid ? ('inválida' as const) : r.id))
          .catch(() => 'erro' as const),
      )
    }
    console.log(`[escolhedor] ${c.name}: ${answers.map((a) => a ?? 'nenhum').join(', ')}`)
    const answered = answers.filter((a) => a !== 'erro')
    // Tempo esgotado não é resposta; sem nenhuma resposta o caso não foi medido.
    // Id inventado ou JSON quebrado é resposta errada.
    expect(answered.length).toBeGreaterThan(0)
    for (const answer of answered) expect(c.expected).toContain(answer)
  }, 120_000)
})
