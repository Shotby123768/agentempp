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
      quantity_g: 4000,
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
    expect(id('coco ralado')).toBe('oleaginosas_complementos')
    expect(id('arroz biryani temperado')).toBe('pratos_mistos')
    expect(id('café preto')).toBe('bebidas')
    expect(id('camarão seco')).toBe('carnes_peixes')
    expect(id('qualquer coisa')).toBe('geral')
  })
})
