/** Funções puras do runner remoto: argumentos, custo e saída do curl. */

// Custo desconhecido conta como uma leitura média por chamada, não como zero.
export const UNKNOWN_COST_PER_CALL_USD = 0.007

export function parseFinite(name: string, raw: string | undefined, fallback: string): number {
  const value = Number(raw ?? fallback)
  if (raw !== undefined && (raw.trim() === '' || raw.startsWith('--')))
    throw new Error(`--${name}: valor ausente ou inválido`)
  if (!Number.isFinite(value)) throw new Error(`--${name}: não é um número`)
  return value
}

export function parseMaxCost(raw: string | undefined): number {
  const value = parseFinite('max-cost', raw, '10')
  if (value <= 0) throw new Error('--max-cost deve ser maior que zero')
  return value
}

export function parseRepeats(raw: string | undefined): number {
  const value = parseFinite('repeats', raw, '3')
  if (!Number.isInteger(value) || value < 1 || value > 50) throw new Error('--repeats 1..50')
  return value
}

/** Custo de uma linha: só valores finitos entram; senão o padrão por chamada. */
export function rowCostUsd(row: Record<string, unknown>): number {
  const cost = row.cost_usd
  if (typeof cost === 'number' && Number.isFinite(cost) && cost >= 0) return cost
  const calls = Array.isArray(row.calls) ? row.calls.length : 1
  return UNKNOWN_COST_PER_CALL_USD * Math.max(1, calls)
}

/** `curl -w '\n%{http_code}'`: separa o corpo do status HTTP. */
export function splitCurlOutput(stdout: string): { status: number; body: string } {
  const index = stdout.lastIndexOf('\n')
  const status = Number(stdout.slice(index + 1).trim())
  return {
    status: Number.isInteger(status) ? status : 0,
    body: stdout.slice(0, Math.max(index, 0)),
  }
}

export function curlArgs(headerFile: string, payloadFile: string): string[] {
  return [
    '-sS',
    '-w',
    '\n%{http_code}',
    '-X',
    'POST',
    '-H',
    `@${headerFile}`,
    '-H',
    'content-type: application/json',
    '--data-binary',
    `@${payloadFile}`,
  ]
}
