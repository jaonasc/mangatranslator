const {_electron}=require('playwright-core'),fs=require('fs'),path=require('path'),os=require('os'),assert=require('node:assert/strict'),{spawnSync}=require('child_process');
(async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'quadro-cross-page-')),book=path.join(root,'Obra contexto');fs.mkdirSync(book);
 const fixture=spawnSync(path.resolve('motor/.venv/Scripts/python.exe'),['-c',
  "from PIL import Image,ImageDraw,ImageFont; from pathlib import Path; import sys; root=Path(sys.argv[1]); font=ImageFont.truetype('motor/fonts/NotoSans-Regular.ttf',25); pages=[['ELISA IS THE DOCTOR.','SHE IS MY SISTER.','WE MUST LEAVE NOW!','WAIT FOR ME!'],['IS SHE READY?','IT IS ON THE TABLE.','WE MUST LEAVE NOW!','WAIT FOR ME!']]; blocks=[(560,80,310,120),(80,290,310,120),(510,610,340,120),(90,930,310,120)];\nfor i,texts in enumerate(pages):\n im=Image.new('RGB',(1000,1200),'white');d=ImageDraw.Draw(im)\n for (x,y,w,h),text in zip(blocks,texts):\n  d.ellipse((x-25,y-25,x+w+25,y+h+25),outline='black',width=3);bbox=d.textbbox((0,0),text,font=font);d.text((x+(w-(bbox[2]-bbox[0]))/2,y+(h-(bbox[3]-bbox[1]))/2-bbox[1]),text,font=font,fill='black')\n im.save(root/(str(i+1)+'.png'))",book],{encoding:'utf8',windowsHide:true});
 assert.equal(fixture.status,0,fixture.stderr);
 const executable=process.env.QUADRO_TEST_EXE||path.resolve('node_modules/electron/dist/electron.exe');
 const args=process.env.QUADRO_TEST_EXE?[]:[path.resolve('.')];const userData=path.join(root,'data');
 const launch=()=>_electron.launch({executablePath:executable,args:[...args,'--user-data-dir='+userData]});
 let app=await launch();
 try{
  let p=await app.firstWindow();p.setDefaultTimeout(20000);
  await app.evaluate(({dialog},dir)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[dir]})},book);
  await p.evaluate(()=>api.import());
  await p.evaluate(engine=>api.settings({source:'en',translator:'gemma',enginePath:engine,threads:4,crossPageContext:true}),path.resolve('motor'));
  let s=await p.evaluate(()=>api.get());const bid=s.books[0].id,cid=s.books[0].chapters[0].id;
  await p.evaluate(({bid,cid})=>api.queue(bid,cid),{bid,cid});
  const deadline=Date.now()+240000;
  while(Date.now()<deadline){s=await p.evaluate(()=>api.get());const c=s.books[0].chapters[0];if(c.files.every(f=>c.pages[f]&&['concluída','revisar','erro'].includes(c.pages[f].status)))break;await new Promise(r=>setTimeout(r,500));}
  const c=s.books[0].chapters[0];const metadata=c.files.map(f=>{assert.ok(c.pages[f].output,JSON.stringify(c.pages[f]));return JSON.parse(fs.readFileSync(c.pages[f].output+'.review.json','utf8'))});
  assert.equal(metadata[0].context_pairs,0);assert.ok(metadata[1].context_pairs>0);assert.ok(metadata[0].reading_order.length>0);
  const translation=metadata[1].regions.map(r=>r.text).join(' ');assert.match(translation,/pronta/i);assert.doesNotMatch(translation,/Elisa|médic/i);
  assert.ok(s.diagnostics.contextPairs>0);
  await p.getByText('Ajustes',{exact:true}).click();assert.equal(await p.locator('#cross-page-context').isChecked(),true);
  await p.locator('#cross-page-context').uncheck();await p.locator('#save-context').click();
  s=await p.evaluate(()=>api.get());assert.equal(s.crossPageContext,false);
  await app.close();app=await launch();p=await app.firstWindow();s=await p.evaluate(()=>api.get());assert.equal(s.crossPageContext,false);
  console.log('PASS: two real pages, page-2 reference, current-text-only output, settings opt-out persisted after restart. Artifacts: '+root);
 }finally{await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
