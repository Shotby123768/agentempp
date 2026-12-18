/**
 * Bateria de leitura de foto contra a rota de preview
 * (`POST /api/internal/vision-battery`), um nível por vez.
 *
 * Cada leitura roda na Vercel (mesmo caminho do worker, com as chaves do
 * nível); a rota devolve a linha `vision_reading.v1` e este script grava o
 * jsonl local. Nada vai para banco.
 *
 * O código de acesso vem de `VISION_BATTERY_TOKEN` (ambiente, ou `--env-file`
 * opcional) e nunca é impresso. Vai para o `vercel curl` pelo argumento -H.
 *
 * Uso:
 *   VISION_BATTERY_TOKEN=... tsx remote-battery.ts --deployment <url> \
 *     --photos <pasta> --levels 0,1 --repeats 3 [--cases acai,feijoada] \
 *     [--second-model <id>] [--env-file <arquivo>] --max-cost 10 --out <pasta>
 *
 * Na pasta de fotos, um `manifest.json` opcional (como em battery.ts).
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, extname, join, resolve } from 'node:path'
import { arg } from './common.js'

interface PhotoCase {
  file: string
  caption?: string
  type?: string
}

const MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.heic': 'image/heic',
}
const LEVELS = ['0', '1', '2', '3', '4a', '4b', '5']
// Custo desconhecido conta como uma leitura média, não como zero.
const UNKNOWN_COST_USD = 0.007

function loadCases(dir: string): PhotoCase[] {
  const manifest = join(dir, 'manifest.json')
  if (existsSync(manifest)) return JSON.parse(readFileSync(manifest, 'utf8')) as PhotoCase[]
  return readdirSync(dir)
    .filter((f) => MIME[extname(f).toLowerCase()])
    .sort()
    .map((file) => ({ file }))
}

/** Carrega KEY=VALUE de um arquivo sem sobrescrever o que já está no ambiente. */
function loadEnvFile(path: string) {
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line)
    if (!match?.[1] || match[2] === undefined) continue
    if (process.env[match[1]] !== undefined) continue
    process.env[match[1]] = match[2].trim().replace(/^(['"])(.*)\1$/, '$2')
  }
}

function levelDir(out: string, level: string, secondModel: string | undefined): string {
  const needsModel = level === '4a' || level === '4b' || level === '5'
  const suffix = needsModel && secondModel ? `-${secondModel.replace(/[^A-Za-z0-9._-]/g, '_')}` : ''
  return join(out, `${level}${suffix}`)
}

function callRoute(
  deployment: string,
  token: string,
  payloadFile: string,
): Record<string, unknown> {
  const run = spawnSync(
    'vercel',
    [
      'curl',
      '/api/internal/vision-battery',
      '--deployment',
      deployment,
      '--',
      '-sS',
      '-X',
      'POST',
      '-H',
      `x-vision-battery-token: ${token}`,
      '-H',
      'content-type: application/json',
      '--data-binary',
      `@${payloadFile}`,
    ],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  )
  // Nunca ecoar a linha de comando: ela leva o código de acesso.
  if (run.status !== 0) throw new Error(`vercel curl falhou (status ${run.status ?? 'sinal'})`)
  try {
    const parsed = JSON.parse(run.stdout) as Record<string, unknown>
    if (parsed.schema !== 'vision_reading.v1')
      throw new Error(`resposta inesperada: ${String(parsed.error ?? 'sem schema')}`)
    return parsed
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('resposta inesperada')) throw error
    throw new Error('resposta da rota não é JSON (rota fechada ou deploy sem a rota?)')
  }
}

function main() {
  const envFile = arg('env-file')
  if (envFile) loadEnvFile(resolve(envFile))
  const token = process.env.VISION_BATTERY_TOKEN
  const deployment = arg('deployment')
  const photos = arg('photos')
  const out = resolve(arg('out', `vision-battery-${new Date().toISOString().slice(0, 10)}`) ?? '')
  const levels = (arg('levels', '0') ?? '').split(',').map((l) => l.trim())
  const repeats = Number(arg('repeats', '3'))
  const maxCost = Number(arg('max-cost', '10'))
  const secondModel = arg('second-model')
  const onlyCases = arg('cases')
    ?.split(',')
    .map((c) => c.trim())
    .filter(Boolean)
  if (!token) throw new Error('VISION_BATTERY_TOKEN ausente (ambiente ou --env-file)')
  if (!deployment) throw new Error('--deployment <url> é obrigatório')
  if (!photos) throw new Error('--photos <pasta> é obrigatório')
  if (levels.some((l) => !LEVELS.includes(l))) throw new Error(`--levels: use ${LEVELS.join(',')}`)
  if (levels.some((l) => ['4a', '4b', '5'].includes(l)) && !secondModel)
    throw new Error('--second-model é obrigatório nos níveis 4a, 4b e 5')
  if (!Number.isInteger(repeats) || repeats < 1 || repeats > 50) throw new Error('--repeats 1..50')

  const cases = loadCases(photos).filter(
    (c) => !onlyCases || onlyCases.some((name) => c.file.includes(name)),
  )
  if (cases.length === 0) throw new Error('Nenhuma foto encontrada')
  const scratch = join(tmpdir(), `vision-battery-${process.pid}`)
  mkdirSync(scratch, { recursive: true })
  const payloadFile = join(scratch, 'payload.json')

  let spent = 0
  let stopped = false
  for (const level of levels) {
    if (stopped) break
    const dir = levelDir(out, level, secondModel)
    mkdirSync(dir, { recursive: true })
    const jsonl = join(dir, 'vision_readings.jsonl')
    writeFileSync(jsonl, '')
    for (const photo of cases) {
      const bytes = readFileSync(join(photos, photo.file))
      const mime = MIME[extname(photo.file).toLowerCase()] ?? 'image/jpeg'
      for (let repeat = 1; repeat <= repeats; repeat += 1) {
        if (spent > maxCost) {
          console.warn(`Teto de custo atingido (US$ ${spent.toFixed(4)}). Parando.`)
          stopped = true
          break
        }
        writeFileSync(
          payloadFile,
          JSON.stringify({
            image_base64: bytes.toString('base64'),
            mime,
            ...(photo.caption ? { caption: photo.caption } : {}),
            level,
            ...(secondModel && ['4a', '4b', '5'].includes(level)
              ? { second_model: secondModel }
              : {}),
            repeat,
            photo_file: basename(photo.file),
          }),
        )
        const row = callRoute(deployment, token, payloadFile)
        writeFileSync(jsonl, `${JSON.stringify(row)}\n`, { flag: 'a' })
        spent +=
          row.cost_usd === null || row.cost_usd === undefined
            ? UNKNOWN_COST_USD
            : Number(row.cost_usd)
        console.log(
          `nível ${level} ${photo.file} #${repeat}: ${String(row.result_status ?? '-')} | US$ ${spent.toFixed(4)}`,
        )
        if (stopped) break
      }
      if (stopped) break
    }
  }
  rmSync(scratch, { recursive: true, force: true })
  console.log(`\nConcluído: US$ ${spent.toFixed(4)}. Saída em ${out}`)
}

try {
  main()
} catch (error) {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
}
