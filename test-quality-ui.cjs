const {_electron}=require('playwright-core');
const fs=require('fs'),path=require('path'),os=require('os'),assert=require('node:assert/strict');
(async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'quadro-quality-'));
 const book=path.join(root,'Obra teste');fs.mkdirSync(book);
 fs.copyFileSync('motor/output-layout-qa/01-staggered.png',path.join(book,'pagina.png'));
 const executable=process.env.QUADRO_TEST_EXE || path.resolve('node_modules/electron/dist/electron.exe');
 const args=process.env.QUADRO_TEST_EXE?[]:[path.resolve('.')];
 const app=await _electron.launch({executablePath:executable,args:[...args,'--user-data-dir='+path.join(root,'userdata')]});
 try {
  const p=await app.firstWindow();p.setDefaultTimeout(20000);await p.getByText('Biblioteca',{exact:true}).first().waitFor();
  await app.evaluate(({dialog},dir)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[dir]})},book);
  await p.getByText('Adicionar pastas').first().click();
  await p.getByText('Ajustes',{exact:true}).click();await p.locator('#source').selectOption('en');
  await p.locator('#engine-path').fill(path.resolve('motor'));await p.locator('#translator').selectOption('gemma');await p.locator('#save-settings').click();
  const diagnostic=await p.evaluate(()=>api.engineStatus());assert.equal(diagnostic.ready,true);assert.ok(diagnostic.freeBytes>0);
  await p.getByText('Biblioteca',{exact:true}).click();await p.getByText('Obra teste',{exact:true}).click();
  async function finished(){const deadline=Date.now()+240000;while(Date.now()<deadline){const s=await p.evaluate(()=>api.get()),c=s.books[0]?.chapters[0];if(c && c.files.every(f=>c.pages[f] && ['concluída','revisar','erro'].includes(c.pages[f].status)))return;await new Promise(r=>setTimeout(r,500));}throw Error('Queue timeout');}
  async function translate(){await p.getByText('Traduzir',{exact:true}).click();await finished();}
  await translate();let s=await p.evaluate(()=>api.get()),b=s.books[0],c=b.chapters[0],f=c.files[0];
  assert.ok(c.pages[f].output && fs.existsSync(c.pages[f].output),JSON.stringify(c.pages[f]));
  await p.getByText('Ver páginas').click();await p.locator('[data-page="0"]').click();await p.locator('#review').click();
  await p.locator('#review-text').fill('Aguarde por mim, por favor!');await p.locator('#review-save').click();
  await p.locator('#review-canvas').waitFor({state:'detached'});
  let entries=await p.evaluate(bid=>api.memoryList(bid),b.id);assert.equal(entries.length,1);assert.equal(entries[0].text,'Aguarde por mim, por favor!');
  await p.locator('#close').click();
  // Run the real queue again using the learned human correction.
  await p.evaluate(bid=>api.queue(bid,null),b.id);
  await finished();
  s=await p.evaluate(()=>api.get());const output=s.books[0].chapters[0].pages[f].output;
  assert.ok(JSON.parse(fs.readFileSync(output+'.review.json')).regions.some(r=>r.text==='Aguarde por mim, por favor!'));
  assert.equal(s.performanceHistory.length,2);
  await p.getByText('Ajustes',{exact:true}).click();await p.locator('#memory-book').selectOption(b.id);
  await p.locator('[data-memory-text]').fill('Espere aqui!');await p.locator('[data-memory-save]').click();
  await p.getByText('Salva',{exact:true}).waitFor();entries=await p.evaluate(bid=>api.memoryList(bid),b.id);assert.equal(entries[0].text,'Espere aqui!');
  await p.locator('[data-memory-delete]').click();await p.getByText('Nenhuma correção lembrada nesta obra.').waitFor();
  // Optional memory failure must not lose a saved review or trap the editor.
  fs.mkdirSync(path.join(root,'userdata','corrections.json.tmp'));
  const latest=await p.evaluate(()=>api.get()),old=latest.books[0].chapters[0].pages[f].output;
  const metadata=JSON.parse(fs.readFileSync(old+'.review.json'));metadata.regions[0].text='Correção com memória indisponível';
  const image='data:image/png;base64,'+fs.readFileSync(old).toString('base64');
  const clean='data:image/png;base64,'+fs.readFileSync(old+'.clean.png').toString('base64');
  const saved=await p.evaluate(({bid,cid,f,old,data})=>api.reviewSave(bid,cid,f,old,data),{bid:b.id,cid:c.id,f,old,data:{image,clean,regions:metadata.regions,remember:true}});
  assert.ok(fs.existsSync(saved));const persisted=JSON.parse(fs.readFileSync(path.join(root,'userdata','library.json')));
  assert.equal(persisted.books[0].chapters[0].pages[f].output,saved);
  assert.match(persisted.books[0].chapters[0].pages[f].message,/não foi possível guardar/);
  console.log('PASS: packaged settings, real queue, human correction, memory reuse, editing/deletion and timing history. Artifacts: '+root);
 }finally{await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
