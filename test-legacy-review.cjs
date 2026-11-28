const {_electron}=require('playwright-core'),fs=require('fs'),path=require('path'),os=require('os'),assert=require('node:assert/strict');
(async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'quadro-legacy-'));
 const fixture='motor/output-layout-qa/translated/01-staggered.png';
 // Use the historical QA output without source-language metadata.
 const output=path.join(root,'page.png');
 for(const suffix of ['', '.clean.png','.original.png'])fs.copyFileSync(fixture+suffix,output+suffix);
 const metadata=JSON.parse(fs.readFileSync(fixture+'.review.json'));delete metadata.source_language;
 fs.writeFileSync(output+'.review.json',JSON.stringify(metadata));
 const dir=path.join(root,'data');fs.mkdirSync(dir);
 fs.writeFileSync(path.join(dir,'library.json'),JSON.stringify({books:[{id:'b',name:'Legado',chapters:[{id:'c',name:'Capítulo',files:[output],pages:{[output]:{status:'concluída',output}}}]}],source:'en',enginePath:path.resolve('motor')}));
 const app=await _electron.launch({executablePath:path.resolve('dist-teste/win-unpacked/Quadro.exe'),args:['--user-data-dir='+dir]});
 try{
  const p=await app.firstWindow();p.setDefaultTimeout(15000);
  const info=await p.evaluate(output=>api.reviewLoad('b','c',output),output);assert.equal(info.memoryAvailable,false);
  await p.evaluate(async({info,source})=>window.startReview({info,bookId:'b',chapterId:'c',source,onClose:()=>{}}),{info,source:output});
  assert.equal(await p.locator('#remember-corrections').isDisabled(),true);
  await p.locator('#review-cancel').click();await p.getByText('Ajustes',{exact:true}).click();
  await p.locator('#memory-book').waitFor();await p.locator('#engine-status').filter({hasText:'Espaço livre'}).waitFor();
  await p.locator('#gpu-status').filter({hasText:'AMD'}).waitFor();
  await p.screenshot({path:path.join(root,'settings.png'),fullPage:true});
  await p.locator('#memory-book').scrollIntoViewIfNeeded();
  await p.screenshot({path:path.join(root,'memory-settings.png')});
  console.log('PASS: final executable, legacy learning disabled, settings and disk diagnosis. Screenshot: '+path.join(root,'settings.png'));
 }finally{await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
