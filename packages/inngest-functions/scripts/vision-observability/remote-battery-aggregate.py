"""Agrega as linhas vision_reading.v1 da bateria remota.

Uso: python3 -I remote-battery-aggregate.py <pasta-da-rodada> <pasta-de-fotos>
Cada subpasta (0, 1, 2, 3, 4a-<modelo>, ...) vira uma coluna de nível.
"""
import hashlib
import json
import statistics
import sys
from pathlib import Path

run = Path(sys.argv[1])
photos = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).resolve().parent.parent / 'bateria-fotos'

sha_to_file = {}
for p in photos.glob('*.jpg'):
    sha_to_file[hashlib.sha256(p.read_bytes()).hexdigest()] = p.name


def items_of(outcome):
    return outcome.get('items') or []


def labels_key(row):
    return ' + '.join(sorted(i.get('label', '?') for i in (row.get('items') or [])))


levels = {}
for d in sorted(x for x in run.iterdir() if x.is_dir()):
    f = d / 'vision_readings.jsonl'
    if not f.exists():
        continue
    rows = [json.loads(line) for line in f.open() if line.strip()]
    levels[d.name] = rows

summary = {}
for level, rows in levels.items():
    by_photo = {}
    for r in rows:
        by_photo.setdefault(sha_to_file.get(r.get('image_sha256'), r.get('image_sha256', '?')[:10]), []).append(r)
    errors = sum(1 for r in rows if r.get('result_status') != 'ready')
    lat = [r['latency_ms'] for r in rows if isinstance(r.get('latency_ms'), (int, float))]
    cost = sum(r['cost_usd'] for r in rows if isinstance(r.get('cost_usd'), (int, float)))
    asked = [bool((r.get('outcomes') or [{}])[0].get('portion_question_expected')) for r in rows if r.get('outcomes')]
    sec_err = sum(1 for r in rows if ((r.get('versions') or {}).get('interpretation') or {}).get('secondary_error'))
    disagree = 0
    agree_total = 0
    for r in rows:
        ag = ((r.get('versions') or {}).get('interpretation') or {}).get('agreement') or []
        agree_total += len(ag)
        disagree += sum(1 for a in ag if a.get('status') != 'agreed')
    photos_out = {}
    for name, rs in sorted(by_photo.items()):
        kcals = [(r.get('outcomes') or [{}])[0].get('kcal_saved') for r in rs]
        kcals = [k for k in kcals if isinstance(k, (int, float))]
        photos_out[name] = {
            'n': len(rs),
            'kcal_min': min(kcals) if kcals else None,
            'kcal_max': max(kcals) if kcals else None,
            'kcal_var_pct': round(100 * (max(kcals) - min(kcals)) / statistics.median(kcals)) if kcals and statistics.median(kcals) else None,
            'rotulos_distintos': len({labels_key(r) for r in rs}),
            'pede_porcao': sum(1 for r in rs if r.get('outcomes') and (r['outcomes'][0].get('portion_question_expected'))),
            'rotulos': sorted({labels_key(r) for r in rs}),
        }
    summary[level] = {
        'leituras': len(rows),
        'erros': errors,
        'pede_porcao_pct': round(100 * sum(asked) / len(asked)) if asked else None,
        'latencia_mediana_ms': round(statistics.median(lat)) if lat else None,
        'custo_usd': round(cost, 4),
        'segunda_leitura_falhou': sec_err,
        'itens_em_desacordo': f'{disagree}/{agree_total}' if agree_total else None,
        'fotos': photos_out,
    }

out = run / 'resumo.json'
out.write_text(json.dumps(summary, ensure_ascii=False, indent=1))

print(f"{'nível':<34}{'leit':>5}{'erro':>5}{'porção%':>8}{'lat ms':>8}{'US$':>8}  desacordo")
for level, s in summary.items():
    print(f"{level:<34}{s['leituras']:>5}{s['erros']:>5}{str(s['pede_porcao_pct']):>8}{str(s['latencia_mediana_ms']):>8}{s['custo_usd']:>8}  {s['itens_em_desacordo']}")
print()
names = sorted({n for s in summary.values() for n in s['fotos']})
print('kcal mín–máx (rótulos distintos, pede porção) por foto:')
for n in names:
    cells = []
    for level, s in summary.items():
        p = s['fotos'].get(n)
        cells.append(f"{level}: {p['kcal_min']}–{p['kcal_max']} ({p['rotulos_distintos']}r,{p['pede_porcao']}p)" if p else f'{level}: -')
    print(f'  {n}: ' + ' | '.join(cells))
print(f'\nresumo completo: {out}')
