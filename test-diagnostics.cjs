const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),os=require('os');
const {inspectEngine}=require('./engine-diagnostics');
test('missing selected translator and partial downloads are diagnosed without crashing',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'quadro-diagnostic-'));
 const r=inspectEngine(root,'en','gemma');assert.equal(r.ready,false);
 assert.ok(r.files.some(f=>f.file.includes('gemma')));assert.ok(r.estimatedMissingBytes>0);assert.ok(r.freeBytes>0);
 fs.mkdirSync(path.join(root,'gemma-model'));fs.writeFileSync(path.join(root,'gemma-model/translategemma-4b_Q4_K_M.gguf.part'),'partial');
 assert.equal(inspectEngine(root,'en','gemma').partialDownloads,1);
 assert.doesNotThrow(()=>inspectEngine(path.join(root,'absent'),'ja','qwen'));
 const files=inspectEngine(root,'en','nllb').files;
 for(const f of files){fs.mkdirSync(path.dirname(path.join(root,f.file)),{recursive:true});fs.writeFileSync(path.join(root,f.file),'ok');}
 assert.equal(inspectEngine(root,'en','nllb').ready,true);
 assert.equal(inspectEngine(root,'en','gemma').ready,false);
});
