const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),os=require('os'),path=require('path');
const {CorrectionStore}=require('./correction-store');
test('corrections are changed-only, scoped, editable and removable',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'quadro-memory-')); const store=new CorrectionStore(path.join(dir,'memory.json'));
 const before=[{original_text:'WAIT!',text:'Espere!'},{original_text:'Hello',text:'Olá'}];
 store.learn('book1','en',before,[{original_text:'WAIT!',text:'Espere por mim!'},{original_text:'Hello',text:'Olá'}]);
 assert.equal(store.list('book1').length,1);assert.deepEqual(store.forJob('book2','en'),{});assert.deepEqual(store.forJob('book1','ja'),{});
 assert.equal(store.forJob('book1','en')['WAIT!'],'Espere por mim!');
 assert.equal(new CorrectionStore(path.join(dir,'memory.json')).forJob('book1','en')['WAIT!'],'Espere por mim!');
 const entry=store.list('book1')[0];store.edit('book1',entry.id,'Aguarde!');assert.equal(store.forJob('book1','en')['WAIT!'],'Aguarde!');
 store.remove('book1',entry.id);assert.equal(store.list('book1').length,0);
 fs.writeFileSync(path.join(dir,'memory.json'),'broken');assert.deepEqual(store.forJob('book1','en'),{});
});
