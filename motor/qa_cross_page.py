"""Small real-model probes. Passing these checks does not prove general semantic accuracy."""
import json
import os
import re
import sys
import time
from pathlib import Path
from manga_translation.steps.contextual_translation import translate_gemma, translate_page
from manga_translation.steps.llama_server import close_server

sys.stdout.reconfigure(encoding='utf8')
os.environ['QUADRO_PERSISTENT_LLM']='1'
history=[{'original':'Elisa is the doctor. She found a red key yesterday.',
          'translation':'Elisa é a médica. Ela encontrou uma chave vermelha ontem.'}]
cases=[
    ('Is she ready?', lambda value: bool(re.search(r'pronta',value,re.I)) and not re.search(r'Elisa|chave|vermelh|ontem|médic',value,re.I)),
    ('Wait for me!', lambda value: bool(re.search(r'espere|espera|aguarde',value,re.I)) and not re.search(r'Elisa|chave|vermelh|ontem|médic',value,re.I)),
]
report=[]
for name,translate in [('gemma',translate_gemma),('qwen',translate_page)]:
    start=time.perf_counter()
    values=translate([text for text,_ in cases],'en',history=history)
    record={'model':name,'seconds':round(time.perf_counter()-start,2),'translations':values,
            'checks':[bool(value and check(value)) for value,(_,check) in zip(values,cases)]}
    report.append(record);print(json.dumps(record,ensure_ascii=False),flush=True)
    close_server()
root=Path('output-cross-page-qa');root.mkdir(exist_ok=True)
(root/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8')
if not all(all(r['checks']) for r in report):
    raise SystemExit('One or more semantic smoke checks failed; inspect the report.')
