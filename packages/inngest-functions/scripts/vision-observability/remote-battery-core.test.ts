import { describe, expect, it } from 'vitest'
import {
  curlArgs,
  parseMaxCost,
  parseRepeats,
  rowCostUsd,
  splitCurlOutput,
  UNKNOWN_COST_PER_CALL_USD,
} from './remote-battery-core.js'

describe('remote battery core', () => {
  it('rejeita teto de custo inválido, que desligaria o limite', () => {
    for (const bad of ['abc', '--out', '', '0', '-1', 'Infinity', 'NaN'])
      expect(() => parseMaxCost(bad), bad).toThrow()
    expect(parseMaxCost(undefined)).toBe(10)
    expect(parseMaxCost('2.5')).toBe(2.5)
  })

  it('valida repeats', () => {
    for (const bad of ['x', '0', '51', '1.5']) expect(() => parseRepeats(bad)).toThrow()
    expect(parseRepeats('3')).toBe(3)
  })

  it('custo: só finitos entram; desconhecido escala com as chamadas', () => {
    expect(rowCostUsd({ cost_usd: 0.02 })).toBe(0.02)
    for (const cost_usd of ['abc', Number.NaN, null, undefined, -1, Infinity])
      expect(rowCostUsd({ cost_usd, calls: [{}, {}] })).toBeCloseTo(UNKNOWN_COST_PER_CALL_USD * 2)
    expect(rowCostUsd({ cost_usd: null })).toBeCloseTo(UNKNOWN_COST_PER_CALL_USD)
  })

  it('separa corpo e status HTTP', () => {
    expect(splitCurlOutput('{"a":1}\n200')).toEqual({ status: 200, body: '{"a":1}' })
    expect(splitCurlOutput('\n404')).toEqual({ status: 404, body: '' })
  })

  it('o código de acesso não vai nos argumentos do curl', () => {
    const args = curlArgs('/s/header', '/s/payload').join(' ')
    expect(args).toContain('@/s/header')
    expect(args).not.toContain('x-vision-battery-token')
  })
})
