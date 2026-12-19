# Como testar a leitura de foto do Flow (PR #19)

Guia para um agente (Claude Code) ou pessoa testar o branch
`thiago/vision-interpretation`. O PR é o corehealth-app/agentempp#19, com base em
`claude/performe-vision-correcoes-luan`.

## O que está sendo testado

O PR muda **só como a IA lê a foto da refeição**. O cálculo
(`calcMealMacros`, catálogo `food_db`) não foi alterado. Tudo vem **desligado por
padrão**. Cada melhoria é ligada por uma variável de ambiente no worker de mídia
(`apps/admin`, projeto Vercel `agentempp-media-worker-staging`):

| Variável | Para testar | Efeito |
|---|---|---|
| `VISION_STRICT_MEAL_CONTRACT=true` | ligar | A IA responde num formato fechado. Com isso, o limite de tokens sobe para 4096. |
| `VISION_CANONICAL_NAMES=true` | ligar | A IA usa nomes padronizados que casam com o catálogo |
| `VISION_GRAMS_RANGE` | deixar desligada | Faixa de gramas por categoria. Pode subir porções pequenas. |
| `VISION_DUAL_READ*`, `VISION_DUAL_READ_JUDGE` | deixar desligadas | Segunda leitura e juiz. São mais caras e não ganharam das 2 chaves acima. |

**Critério de sucesso.** Com as 2 chaves ligadas:
- o app **pede a porção menos vezes** que hoje (`portion_question_expected`);
- as **calorias variam menos** entre repetições da mesma foto;
- não aparecem **erros** novos (`result_status` diferente de `ready`).

Na medição original (36 fotos × 5 rodadas), o app pedia a porção em 48% das leituras
com tudo desligado e em ~22% com as chaves ligadas. O custo e a latência ficaram
iguais ou menores.

## Regras de segurança (leia antes)

- **Nunca** tocar na produção antiga: Supabase `xuxehkhdvjivitduarvb` e
  `agentempp.vercel.app`. **Nunca** rodar `bash scripts/deploy.sh` nem `vercel --prod`.
- Todo deploy é de **preview** e precisa de autorização explícita do Eduardo.
- Não imprimir no chat o valor de chaves ou tokens. Guarde-os num arquivo com
  permissão 600 e passe o caminho.
- Não gravar no diário de pacientes. A rota da bateria (caminho A) não grava em banco
  nenhum.

## Caminho A: bateria de fotos, sem o app (recomendado, ~15 min)

Uma rota temporária do worker,
`POST /api/internal/vision-battery`, roda a leitura de foto com qualquer combinação
de chaves e devolve o resultado. A rota só responde num deployment de **preview**
(`VERCEL_ENV=preview`) e exige o header `x-vision-battery-token`, que precisa ser
igual à env `VISION_BATTERY_TOKEN` do deployment.

1. **Deployment.** Já existe um preview com o branch:
   `https://agentempp-media-worker-staging-2qe8uf8ro-gestao-9664s-projects.vercel.app`.
   Para usar um novo, publique um preview do projeto `agentempp-media-worker-staging`
   a partir deste branch (Root Directory `apps/admin`).
   Antes do deploy, apague o `.env.local` que o `vercel link` cria.
2. **Token.** Use o `VISION_BATTERY_TOKEN` (env de Preview) que o Thiago passar no
   privado. Se preferir, cadastre um novo: `vercel env add VISION_BATTERY_TOKEN preview
   --sensitive` e depois publique um preview novo. Salve-o num arquivo:
   `printf 'VISION_BATTERY_TOKEN=%s\n' "<token>" > ~/.vision-battery.env && chmod 600 ~/.vision-battery.env`.
3. **Chave da IA.** A rota usa a `OPENROUTER_API_KEY` do worker. Se ela estiver sem
   crédito (erro 402), defina `VISION_BATTERY_OPENROUTER_KEY=qa` no Preview para usar
   a `PERFORME_OPENROUTER_QA_RC_KEY` e publique de novo.
4. **Fotos.** Coloque `.jpg` numa pasta. Opcionalmente, inclua um `manifest.json`
   (`[{"file":"x.jpg","type":"prato_misturado","caption":"..."}]`). Não suba fotos de
   pacientes no repositório, porque ele é público.
5. **Rodar**, da raiz do repositório (é preciso a Vercel CLI logada no time
   `gestao-9664s-projects`):

   ```bash
   npx -y -p tsx@4.19.2 tsx packages/inngest-functions/scripts/vision-observability/remote-battery.ts \
     --env-file ~/.vision-battery.env \
     --deployment https://agentempp-media-worker-staging-2qe8uf8ro-gestao-9664s-projects.vercel.app \
     --photos <pasta-com-fotos> --levels 0,2 --repeats 3 --max-cost 2 --out /tmp/bateria
   ```

   Níveis: `0` = como é hoje (tudo desligado); `2` = as 2 chaves recomendadas.
   Também existem `1` (só o contrato), `3` (+ faixa de gramas) e `4a/4b/5`
   (segunda leitura, que exige `--second-model`).
   Custo típico: ~US$0,007 por leitura.
6. **Comparar**:

   ```bash
   python3 -I packages/inngest-functions/scripts/vision-observability/remote-battery-aggregate.py /tmp/bateria <pasta-com-fotos>
   ```

   O script mostra, por nível, o % de leituras que pedem a porção, o mínimo e o
   máximo de kcal por foto, os erros, a latência e o custo. O nível `2` deve pedir a
   porção menos vezes que o `0`, sem erros novos.

## Caminho B: no app (iPhone), pelo staging

Este é o teste real, mas o worker que o app usa só aceita um candidato
**qualificado** pelo transporte v2.

1. Coloque crédito na `OPENROUTER_API_KEY` do worker.
2. No Preview do `agentempp-media-worker-staging`, defina
   `VISION_STRICT_MEAL_CONTRACT=true` e `VISION_CANONICAL_NAMES=true`. Mantenha
   `MOBILE_CONVERSATION_PROCESSING_SOURCE_SHA` igual ao HEAD do branch.
3. Publique o preview candidato e qualifique-o seguindo
   `docs/runbooks/conversation-media-processing-transport-v2.md`. Isso inclui o
   `prepare_…`, o POST de setup e
   `configure_conversation_media_processing_transport_v2(true,'xitugspwfxkcluxvrdeg')`.
4. No app, mande fotos de refeição, inclusive de **porções pequenas**. Compare com o
   candidato anterior: quantas vezes o Flow pede a porção, e se os alimentos e as kcal
   fazem sentido.
5. Para voltar atrás, aponte o transporte para o candidato anterior.

## Limitações conhecidas

- A medição original contou quantas vezes o app pede a porção e a estabilidade das kcal.
  **Não** houve comparação com comida pesada na balança, e porções pequenas não foram
  medidas. Fotos com peso conhecido são o próximo teste útil.
- O cuscuz teve 1 timeout em 5 leituras. O pão de queijo numa cesta compartilhada
  continua pedindo a porção, o que é esperado.

## Antes do merge

Remover o que existe só para a bateria:
- `apps/admin/src/app/api/internal/vision-battery/route.ts`;
- a entrada dela em `apps/admin/src/lib/public-api-path.ts`;
- os `remote-battery*` em `packages/inngest-functions/scripts/vision-observability/`;
- este guia.

Também é preciso remover os previews de teste do `agentempp-media-worker-staging`.
