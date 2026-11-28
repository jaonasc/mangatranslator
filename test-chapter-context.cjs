const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('fs'),path=require('path'),os=require('os');
const {buildChapterContext}=require('./chapter-context');
function fixture(){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'quadro-history-'));
 const chapter={files:['a','b','c','d'],pages:{}};
 for(const f of chapter.files){const output=path.join(root,f+'.png');chapter.pages[f]={status:'concluída',output};
 fs.writeFileSync(output+'.review.json',JSON.stringify({source_language:'en',reading_order:[1,0],regions:[{original_text:f+' bottom',text:f+' abaixo',reasons:[]},{original_text:f+' top',text:f+' acima',reasons:[]}]}));}
 return chapter;
}
test('only preceding two pages and their recorded reading order are used',()=>{
 const chapter=fixture();assert.deepEqual(buildChapterContext(chapter,'a','en'),[]);
 assert.deepEqual(buildChapterContext(chapter,'d','en').map(p=>p.original),['b top','b bottom','c top','c bottom']);
 assert.deepEqual(buildChapterContext(chapter,'c','ja'),[]);
 assert.deepEqual(buildChapterContext(chapter,'c','en',false),[]);
 assert.deepEqual(buildChapterContext({files:['x'],pages:{}},'x','en'),[]);
});
test('unreviewed risks, corrupt metadata and legacy unknown languages are excluded',()=>{
 const chapter=fixture();chapter.pages.b.status='revisar';
 assert.equal(buildChapterContext(chapter,'c','en').length,2);
 fs.writeFileSync(chapter.pages.a.output+'.review.json','broken');assert.deepEqual(buildChapterContext(chapter,'c','en'),[]);
 chapter.pages.b.status='revisada';fs.writeFileSync(chapter.pages.b.output+'.review.json',JSON.stringify({regions:[{original_text:'SECRET',text:'segredo'}]}));
 assert.deepEqual(buildChapterContext(chapter,'c','en'),[]);
});
test('history is bounded and reordering never reads a later page',()=>{
 const chapter=fixture();chapter.files=['d','c','b','a'];
 assert.deepEqual(buildChapterContext(chapter,'c','en').map(p=>p.original),['d top','d bottom']);
 for(const f of chapter.files)fs.writeFileSync(chapter.pages[f].output+'.review.json',JSON.stringify({source_language:'en',reading_order:[0],regions:[{original_text:'한'.repeat(4000),text:'á'.repeat(4000)}]}));
 const context=buildChapterContext(chapter,'a','en');assert.ok(context.length<=8);assert.ok(Buffer.byteLength(JSON.stringify(context),'utf8')<=1600);
});
