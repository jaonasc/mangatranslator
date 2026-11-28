"""Reproducible layout evaluation using known dialogue, plus a local real comic page."""
import asyncio,json,os,time,sys
sys.stdout.reconfigure(encoding="utf-8")
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
from manga_translation.application import build_pipeline
from manga_translation.cli import _load_config,_apply_options
from manga_translation.config.options import Language
from manga_translation.core.context import PageContext
root=Path('output-layout-qa');root.mkdir(exist_ok=True)
font=ImageFont.truetype('fonts/NotoSans-Regular.ttf',25)
cjk=ImageFont.truetype('fonts/NotoSansCJKjp-Regular.otf',28)
def make(name,blocks,language='en'):
 im=Image.new('RGB',(1000,1200),'white');d=ImageDraw.Draw(im)
 for x,y,w,h,text,kind in blocks:
  if kind=='bubble':d.ellipse((x-25,y-25,x+w+25,y+h+25),outline='black',width=3)
  elif kind=='caption':d.rectangle((x-12,y-12,x+w+12,y+h+12),fill='#eeeeee',outline='black',width=2)
  selected=cjk if language in ('ja','ko','zh') else font
  bbox=d.multiline_textbbox((0,0),text,font=selected,spacing=7)
  position=(x+(w-(bbox[2]-bbox[0]))/2,y+(h-(bbox[3]-bbox[1]))/2-bbox[1]) if kind=='bubble' else (x,y)
  d.multiline_text(position,text,font=selected,fill='black',spacing=7)
 path=root/(name+'.png');im.save(path);return path
cases=[]
cases.append((make('01-staggered',[(560,80,310,120,'WHERE IS THE KEY?','bubble'),(80,290,310,120,'IT IS ON THE TABLE.','bubble'),(510,610,340,120,'WE MUST LEAVE NOW!','bubble'),(90,930,310,120,'WAIT FOR ME!','bubble')]),'en',4))
cases.append((make('02-captions',[(40,30,460,65,'THREE DAYS LATER...','caption'),(440,260,450,65,'THE DOOR IS OPEN.','none'),(40,580,460,65,'I CAN HEAR SOMEONE.','none'),(470,970,400,65,'DO NOT LOOK BACK!','caption')]),'en',4))
cases.append((make('03-close-bubbles',[(40,90,360,120,'ARE YOU READY?','bubble'),(540,140,360,120,'YES. LET US GO!','bubble'),(30,920,370,140,'THANK YOU FOR\nYOUR HELP.','bubble'),(540,960,360,120,'YOU ARE WELCOME!','bubble')]),'en',4))
cases.append((make('04-japanese',[(560,100,260,90,'こんにちは！','bubble'),(110,310,260,90,'ありがとう。','bubble'),(510,680,260,90,'学校へ行こう。','bubble'),(100,960,260,90,'待って！','bubble')],'ja'),'ja',4))
cases.append((make('06-korean',[(100,160,760,150,'안녕하세요','bubble'),(100,650,760,150,'감사합니다','caption')],'ko'),'ko',2))
cases.append((make('07-chinese',[(100,160,760,150,'请不要打开那扇门。','bubble'),(100,650,760,150,'我们现在必须离开。','caption')],'zh'),'zh',2))
cases.append((make('08-vertical',[(600,100,140,420,'こ\nん\nに\nち\nは','bubble'),(150,650,180,280,'待\nっ\nて','bubble')],'ja'),'ja',2))
cases.append((make('09-complex',[(40,40,410,90,'THREE DAYS LATER','caption'),(560,160,340,140,'WHERE IS THE KEY?','bubble'),(50,400,400,140,'DO NOT OPEN THE DOOR!','bubble'),(480,650,450,100,'WE ARE NOT ALONE.','none'),(80,930,350,140,'WAIT FOR ME!','bubble')]),'en',5))
if Path('test-upscaled.png').exists():cases.append((Path('test-upscaled.png'),'en',4))
# Contrast and edge placements without balloons, over a geometric background.
im=Image.new('RGB',(1000,1200),'#303544');draw=ImageDraw.Draw(im)
for x in range(0,1000,80): draw.line((x,0,1000-x,1200),fill='#454c60',width=2)
for xy,text in [((20,20),'WE ARE NOT ALONE.'),((520,270),'TURN OFF THE LIGHT!'),((25,710),'CAN YOU HEAR ME?'),((510,1110),'I WILL FIND YOU.')]:
 draw.text(xy,text,font=font,fill='white',stroke_width=1,stroke_fill='#303544')
path=root/'05-dark-art.png';im.save(path);cases.append((path,'en',4))
if os.environ.get('QA_ONLY'): cases=[case for case in cases if os.environ['QA_ONLY'] in case[0].name]
os.environ['QUADRO_CONTEXTUAL']='1';os.environ['QUADRO_TRANSLATOR']='gemma';os.environ['QUADRO_PERSISTENT_LLM']='1'
pipelines={};report=[]
for path,lang,expected in cases:
 os.environ['QUADRO_READING_DIRECTION']='rtl' if lang=='ja' else 'ltr'
 if lang not in pipelines:
  cfg=_apply_options(_load_config(path,Path('quadro.yaml')),None,Language(lang),Language.PT,root/'translated');pipelines[lang]=build_pipeline(cfg)
 t=time.perf_counter();c=asyncio.run(pipelines[lang].run(PageContext(path)))
 regions=c.artifacts['text_regions'];record={'page':path.name,'language':lang,'expected':expected,'seconds':round(time.perf_counter()-t,2),'regions':[{'original':r.original_text,'translation':r.translated_text,'box':list(r.box.as_tuple())} for r in regions],'review':c.artifacts.get('review_regions',[])};report.append(record)
 record['detected']=len(regions);record['detection_complete']=len(regions)==expected
 record['empty_ocr']=sum(not (r.original_text or '').strip() for r in regions)
 record['review_flags']=sum(bool(r.get('reasons')) for r in c.artifacts.get('review_regions',[]))
 (root/('report-'+os.environ['QA_ONLY']+'.json' if os.environ.get('QA_ONLY') else 'report.json')).write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf8');print(path.name,record['seconds'],json.dumps(record,ensure_ascii=False),flush=True)
