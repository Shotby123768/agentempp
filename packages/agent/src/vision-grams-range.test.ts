/**
 * Correção 3 do Luan (08/12/2026): faixa de gramas por categoria. Os valores
 * de entrada são os da bateria de 08/12 (banana de feira com 3000 g, 8 maçãs,
 * 3 quibes, 4 acarajés, azeitona, ervas).
 */
import { describe, expect, it } from 'vitest'
import { applyVisionGramsRange, gramsRangeCategory } from './vision-grams-range.js'

const apply = (name: string, quantity_g: number | null, count: number | null = null) =>
  applyVisionGramsRange({ name, quantity_g, count })

describe('correção 3 — faixa de gramas', () => {
  it('banana de 3000 g (banca de feira) é limitada ao teto e marcada, com o original preservado', () => {
    expect(apply('banana', 3000)).toMatchObject({
      adjusted: true,
      bound: 'max',
      quantity_g: 500,
      original_g: 3000,
      category: 'frutas',
    })
  })

  it('quantidades normais passam sem ajuste', () => {
    for (const [name, grams, count] of [
      ['maçã', 150, null],
      ['banana', 100, null],
      ['2x banana', 200, 2],
      ['arroz branco cozido', 150, null],
      ['feijão carioca cozido', 100, null],
      ['ovo cozido', 50, null],
      ['2x ovo cozido', 100, 2],
      ['azeitona preta', 3, null],
      ['pimenta verde fresca', 5, null],
      ['presunto cozido', 15, null],
      ['açaí na tigela', 350, null],
      ['feijoada', 250, null],
    ] as const) {
      const r = apply(name, grams, count)
      expect(r, name).toMatchObject({ adjusted: false, quantity_g: grams, original_g: grams })
    }
  })

  it('com contagem, a faixa vale por unidade: 8 maçãs de 1100 g passam; 8 maçãs de 5000 g não', () => {
    expect(apply('maçã', 1100, 8).adjusted).toBe(false)
    expect(apply('maçã', 5000, 8)).toMatchObject({
      adjusted: true,
      quantity_g: 1500,
      original_g: 5000,
    })
    expect(apply('quibe frito recheado com requeijão', 210, 3).adjusted).toBe(false)
    expect(apply('bolinho de acarajé', 160, 4).adjusted).toBe(false)
  })

  it('abaixo do mínimo sobe ao mínimo, também marcado', () => {
    expect(apply('arroz branco cozido', 2)).toMatchObject({
      adjusted: true,
      bound: 'min',
      quantity_g: 10,
      original_g: 2,
    })
    expect(apply('maçã', 3, 1)).toMatchObject({
      adjusted: true,
      bound: 'min',
      quantity_g: 5,
      original_g: 3,
    })
  })

  it('gramas 0 ou ausentes não são tocadas: seguem como quantidade ilegível', () => {
    expect(apply('cuscuz de milho', 0)).toMatchObject({
      adjusted: false,
      quantity_g: 0,
      original_g: 0,
    })
    expect(apply('moqueca de peixe', null)).toMatchObject({ adjusted: false, quantity_g: null })
  })

  it('classifica as famílias da bateria', () => {
    const id = (name: string) =>
      gramsRangeCategory(name.normalize('NFD').replace(/\p{Diacritic}/gu, '')).id
    expect(id('torta de maçã')).toBe('sobremesas_doces')
    expect(id('molho de moqueca')).toBe('molhos_gorduras')
    expect(id('granola')).toBe('oleaginosas_complementos')
    expect(id('arroz biryani temperado')).toBe('pratos_mistos')
    expect(id('café preto')).toBe('bebidas')
    expect(id('camarão seco')).toBe('carnes_peixes')
    expect(id('qualquer coisa')).toBe('geral')
  })
})

describe('revisão adversarial — faixa de gramas', () => {
  it('H1/H2: ingrediente citado não rebaixa o prato (nenhum destes pode ser cortado)', () => {
    for (const [name, grams] of [
      ['pimentão refogado', 80],
      ['frango ao alho', 200],
      ['macarrão alho e óleo', 250],
      ['arroz com alho', 150],
      ['cuscuz com ovo', 250],
      ['hambúrguer com ovo', 250],
      ['açaí com granola', 400],
      ['mingau de aveia', 250],
      ['moqueca de peixe com leite de coco', 400],
      ['água de coco', 300],
      ['bife mal passado', 180],
      ['frango ao molho', 300],
      ['lasanha de presunto e queijo', 400],
      ['feijoada com couve', 500],
      ['macarrão à bolonhesa', 300],
    ] as const)
      expect(apply(name, grams), name).toMatchObject({ adjusted: false, quantity_g: grams })
  })

  it('H3: o mínimo não escala com a contagem e o teto absoluto pega a banca de feira contada', () => {
    expect(apply('15x camarão', 120, 15).adjusted).toBe(false)
    expect(apply('40x amendoim', 40, 40).adjusted).toBe(false)
    expect(apply('10x ovo de codorna', 100, 10).adjusted).toBe(false)
    expect(apply('25x banana', 3000, 25)).toMatchObject({
      adjusted: true,
      quantity_g: 1500,
      original_g: 3000,
    })
    expect(apply('¼ frango assado', 300, 0.25).adjusted).toBe(false)
  })

  it('acompanhamentos pequenos do acarajé (vatapá, caruru de 50 g) não sobem para o mínimo de um prato', () => {
    for (const food of ['vatapá', 'caruru']) {
      expect(gramsRangeCategory(food).id).toBe('acompanhamentos_cremosos')
      const result = apply(food, 50)
      expect(result.adjusted).toBe(false)
      expect(result.quantity_g).toBe(50)
    }
  })

  it('um prato de pão de queijo de 250 g sem contagem passa; 600 g continua sendo ajustado', () => {
    expect(apply('pão de queijo', 250).adjusted).toBe(false)
    const absurd = apply('pão de queijo', 600)
    expect(absurd).toMatchObject({ adjusted: true, bound: 'max', quantity_g: 300, original_g: 600 })
  })
})

describe('revisão adversarial — faixa de gramas, achados da 2ª passada', () => {
  const cat = (name: string) => gramsRangeCategory(name).id

  it('macarrão e macadâmia não caem em frutas; maçã e pera continuam', () => {
    expect(cat('macarrão ao molho')).toBe('cereais_leguminosas_tuberculos')
    // O núcleo é "macarrão" (antes de "à"): massa, não prato misto nem fruta.
    expect(cat('macarrão à bolonhesa')).toBe('cereais_leguminosas_tuberculos')
    expect(cat('macadâmia')).toBe('oleaginosas_complementos')
    expect(cat('maçã')).toBe('frutas')
    expect(cat('maçãs')).toBe('frutas')
    expect(cat('peras')).toBe('frutas')
  })

  it('ovos no plural ou mexidos sem contagem são porção, não um ovo', () => {
    expect(apply('Ovos mexidos', 150)).toMatchObject({ adjusted: false, category: 'ovos_porcao' })
    expect(apply('Ovos cozidos', 200)).toMatchObject({ adjusted: false })
    expect(apply('ovo', 150)).toMatchObject({ adjusted: true, bound: 'max', quantity_g: 100 })
    expect(apply('ovo frito', 50)).toMatchObject({ adjusted: false })
  })

  it('caldo, coco verde, aveia e alho-poró deixam de ser cortados como temperos e complementos', () => {
    expect(apply('caldo verde', 350).adjusted).toBe(false)
    expect(apply('caldo de cana', 400).adjusted).toBe(false)
    expect(apply('coco verde', 300).adjusted).toBe(false)
    expect(apply('aveia com banana', 250).adjusted).toBe(false)
    expect(apply('alho-poró', 100).adjusted).toBe(false)
    expect(cat('alho')).toBe('ervas_temperos')
  })

  it('gramas não finitas são ilegíveis, nunca passam adiante como Infinity', () => {
    const result = apply('banana', Number.POSITIVE_INFINITY)
    expect(result.quantity_g).toBeNull()
    expect(result.adjusted).toBe(false)
  })
})
