# Observabilidade da leitura de foto (`vision_reading.v1`)

Objetivo: descobrir por que a mesma comida sai com calorias diferentes. Esta
fase **só mede**; nenhum comportamento do app muda. Plano de origem:
`performe-observabilidade-leitura-foto.md` (Luan, 07/12/2026).

## O que foi instrumentado

| Ponto | Onde | O que grava |
|---|---|---|
| Chamada ao modelo | `packages/providers/src/vision/vision-reading-recorder.ts`, ligado em `private-conversation-media-dependencies.ts` | Cada chamada física ao OpenRouter (classificação, refeição, releitura, rótulo): parâmetros, modelo e provedor efetivos, `id` da geração, tokens, custo, latência, status e resposta bruta. Imagem e legenda só como hash. |
| Resolução no catálogo | `packages/agent/src/catalogue-observation.ts` (observador em `matchFood`) + `apps/admin/src/lib/mobile-api/conversation-meal-vision-observation.ts` | Por item: rótulo, gramas, top 5 candidatos com score, referência escolhida, kcal/100 g, kcal calculada, regra aplicada; status do registro e se houve pergunta de porção. |
| Depois (correções) | já existe em `private.conversation_meal_edit_operations` | Lido na exportação pela função `public.vision_observability_meal_effects`. |

Garantias:

- O gravador repassa a mesma requisição e lê uma **cópia** da resposta; os
  testes provam que a leitura sai idêntica com e sem gravação.
- A gravação é agendada em segundo plano. No worker, só é aguardada (até 3 s)
  **depois** de a mídia estar concluída; no BFF, via `after()` do Next, depois
  da resposta. Falha de gravação só gera log.
- Tudo desligado por padrão: sem `VISION_OBSERVABILITY_ENABLED=true`, o código
  segue exatamente o caminho anterior.

## Banco (migração `20261208120000_vision_reading_observability.sql`)

- `public.vision_readings`: uma linha por leitura, append-only, índices em
  `image_sha256`, `created_at`, `model_effective`, `attachment_id`.
- `public.vision_reading_outcomes`: eventos `resolution`/`closing`, append-only.
- O JSON bruto pode conter texto lido da própria imagem (rótulo, embalagem); por isso a limpeza em 30 dias abaixo. Usuário e legenda entram só como hash.
- Retenção: `vision_raw_json` e o corpo bruto das chamadas são limpos após 30
  dias (cron diário `performe-vision-reading-raw-retention`); o resto fica.
- Acesso só por `service_role` (RLS ligado, sem políticas; anon/authenticated revogados).

## Ligar em homologação (worker e BFF)

Variáveis de ambiente:

```text
VISION_OBSERVABILITY_ENABLED=true
VISION_OBSERVABILITY_USER_SALT=<segredo aleatório; nunca reutilizar em produção>
VISION_OBSERVABILITY_FREEZE_LABEL=<rótulo da coleta, ex. bateria-2026-12-08>
VISION_OBSERVABILITY_CATALOG_VERSION=<revisão do catálogo congelada>
```

No worker privado de mídia (`process-v2`), a gravação só passa pela lista fechada
de saída (`apps/admin/src/lib/mobile-api/private-media-egress-policy.ts`) com
`VISION_OBSERVABILITY_ENABLED=true`: apenas `POST /rest/v1/vision_readings`, sem
query string. Qualquer outro método ou tabela segue recusado.

Ordem: aplicar a migração → publicar worker e BFF desta branch com as variáveis
→ congelar modelo/prompt/catálogo (não mexer em `global_config` `vision.%`
nem no catálogo durante a coleta).

## Bateria (seção 5)

Roda daqui contra a homologação, sem deploy, pelo mesmo `GeminiVision` e a
mesma config do banco. O cálculo usa cliente só de leitura (não grava diário).
Diferença conhecida: não passa pelo intérprete do BFF (perguntas de porção).

```bash
set -a; . ./apps/admin/.env.local; set +a
export SUPABASE_URL="$NEXT_PUBLIC_SUPABASE_URL" OPENROUTER_API_KEY=<chave dedicada>
pnpm --filter @mpp/inngest-functions exec ../../scripts/node_modules/.bin/tsx \
  scripts/vision-observability/battery.ts --photos <pasta> --repeats 10 \
  --label bateria-2026-12-08 --out <saida> --max-cost 3 [--write-db]
```

`manifest.json` opcional na pasta de fotos:
`[{ "file": "maca.jpg", "caption": "uma maçã", "type": "item_unico" }]`.

Saída: `vision_readings.jsonl` (uma linha por leitura), `summary.json`
(métricas da seção 6 por foto e diagnóstico rótulo/gramas/catálogo/infra),
`prompts/<sha256>.txt` (texto exato dos prompts) e `versions.json`.

A resolução segue o mapeamento do app (`draftFromVisionItems`: tira o "Nx",
mantém as gramas da visão) e marca `portion_question_expected` quando o app
pediria a porção (quantidade 0 ou confiança abaixo de
`vision.meal.confidence_threshold`). Para refazer só essa etapa sobre leituras
já pagas, sem chamar o modelo:

```bash
pnpm --filter @mpp/inngest-functions exec ../../scripts/node_modules/.bin/tsx \
  scripts/vision-observability/reresolve.ts --dir <saida>
```

## Exportação (seção 7)

```bash
pnpm --filter @mpp/inngest-functions exec ../../scripts/node_modules/.bin/tsx \
  scripts/vision-observability/export.ts --from 2026-12-08T00:00:00Z \
  --out <saida> [--channel app|qa] [--backfill-generations]
```

`--backfill-generations` consulta `GET /api/v1/generation` do OpenRouter para
confirmar provedor e custo de cada `id` de geração.

## Contrato estrito da leitura de refeição (correção 1 do Luan)

`VISION_STRICT_MEAL_CONTRACT=true` (valor exato) liga, no worker de foto do
Flow, o contrato `json_schema` estrito com `personal_portion_scope` obrigatório
(`single|multiple|shared|unclear`), um reenvio único se a resposta vier fora do
contrato, e `seed`/`top_p` fixos (20261208 / 0,1). Ausente, vazio ou qualquer
outro valor, o comportamento é o anterior. O valor ligado fica registrado em
`versions.strict_meal_contract` de cada leitura. Medido na bateria de
08–09/12/2026: `personal_portion_scope` ausente de 63% para 0%, leituras que
pedem porção de 79% para 22%, maçã limpa de 1/10 para 10/10
(`qa-vision-battery/correcoes-luan/RESULTADO.md`).

Só ligar em ambiente de staging, com autorização do Eduardo e do Luan. As
correções 2 (catálogo) e 3 (faixa de gramas) não têm ligação no app.

## Regras do casamento (correção 2) e faixa de gramas (correção 3)

Da conferência da rodada 3 contra a TACO (11/12/2026), travadas em
`packages/agent/src/vision-catalogue-conferencia.test.ts`. Valem só no caminho
`calcVisionMealWithCatalogueChoice`, e só sobre casamento aproximado ou dúvida.
Histórico, rótulo, preparo pendente e **correção ativa do paciente** não são
tocados (nem pelas regras nem pela IA).

- **Equivalentes declarados**, sempre uma linha **verificada** do catálogo:
  paneer → queijo minas frescal (TACO); raita → iogurte natural (TACO); granola →
  *Cereals ready-to-eat, granola, homemade* (USDA, a TACO não tem); açaí na
  tigela → *Açaí, polpa, com xarope de guaraná e glucose* (TACO, `TACO4:167`,
  110,3 kcal/100 g; decisão do Eduardo em 11/12/2026). Valem para o
  nome inteiro; um prato que contém o alimento não entra. A linha `granola`
  (id 121) é um apelido não verificado: o banco recusa gravar refeição com ela.
- **Prato composto:** um item não herda a linha de um prato só porque o nome do
  prato o contém ("granola" × "Açaí com granola"); usa a linha verificada com o
  próprio nome ou, sem ela, a estimativa da categoria.
- **Legume ou tempero puro** nunca fica na estimativa de prato (150 kcal/100 g):
  depois da IA, usa a linha crua do mesmo legume; sem ela, 30 kcal/100 g. Só vale
  quando o nome é o vegetal, a cor e um preparo sem gordura extra.
- **Nome com alternativa ("X ou Y"):** valor provisório pela primeira opção;
  frito e empanado mantêm o cálculo do motor. Esta parte também vale no app:
  `draftFromVisionItems` marca o item como `low_confidence`, e ele vira pergunta.
- **Faixa de gramas:** gordura (azeite, óleo, manteiga, margarina e a maionese
  pura) 1–40 g; molhos 10–250 g. Maionese de batata ou com legumes é salada.
- **Escolhedor (a IA):** responde "nenhum" quando o preparo, o corte ou a espécie
  não foram ditos, e quando o candidato traz um ingrediente que o nome não cita;
  desempata só tipo ou variedade do mesmo alimento. O "açaí na tigela" não chega
  a ele: tem equivalente declarado. O texto está travado por hash em
  `packages/providers/src/vision/catalogue-choice-golden.test.ts`: mudar exige
  rodar os casos com o modelo (`CATALOGUE_CHOICE_LIVE=1`).

**Referência de prato pronto (decisão da equipe):** TACO primeiro, IBGE só quando
a TACO não tem o prato. A feijoada usa a linha da TACO (`TACO4:540`,
116,93 kcal/100 g, `food_db` id 33), gravada no staging em 11/12/2026; "Feijoada
caseira" do IBGE (152) continua no catálogo. No caminho
`calcVisionMealWithCatalogueChoice`, a descrição do prato ("feijoada caseira",
"feijoada (feijão preto com carnes e linguiça)") vira "feijoada", e um pedido de
feijoada nunca recebe feijão como candidato.

## Fora do escopo

Passos 2 e 3 do plano (endpoint interno e webhook) não foram feitos: para o
diagnóstico, banco + exportação bastam.
