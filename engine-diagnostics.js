const fs=require('fs'),path=require('path');
const sizes={
 'models/comictextdetector.pt.onnx':94669756,'models/lama/lama_fp32.onnx':208044816,
 'models/nllb-200-distilled-600M/encoder_model.onnx':419120483,
 'models/nllb-200-distilled-600M/decoder_model.onnx':470533055,
 'models/nllb-200-distilled-600M/tokenizer.json':17331224,
 'fonts/NotoSans-Regular.ttf':621572,
 'models/manga-ocr/encoder_model.onnx':343473846,'models/manga-ocr/decoder_model_merged.onnx':98606033,
 'models/manga-ocr/vocab.txt':24072,
 'models/paddleocr/en/model.onnx':7830888,'models/paddleocr/ko/model.onnx':13401252,'models/paddleocr/zh/model.onnx':84468836,
 'gemma-model/translategemma-4b_Q4_K_M.gguf':2489909312,'llm-model/qwen2.5-3b-instruct-q4_k_m.gguf':2104932768
};
function inspectEngine(engine,source='ja',translator='gemma') {
 const required=['.venv/Scripts/python.exe','models/comictextdetector.pt.onnx','models/lama/lama_fp32.onnx',
 'models/nllb-200-distilled-600M/encoder_model.onnx','models/nllb-200-distilled-600M/decoder_model.onnx',
 'models/nllb-200-distilled-600M/tokenizer.json','fonts/NotoSans-Regular.ttf',
 ...(source==='ja'?['models/manga-ocr/encoder_model.onnx','models/manga-ocr/decoder_model_merged.onnx','models/manga-ocr/vocab.txt']:
 [`models/paddleocr/${source}/model.onnx`,`models/paddleocr/${source}/dict.txt`]),
 ...(translator==='nllb'?[]:['llama/llama-completion.exe','llama/llama-server.exe',translator==='qwen'?'llm-model/qwen2.5-3b-instruct-q4_k_m.gguf':'gemma-model/translategemma-4b_Q4_K_M.gguf'])];
 const present=f=>{try{return fs.statSync(path.join(engine,f)).isFile()&&fs.statSync(path.join(engine,f)).size>0}catch{return false}};
 const files=required.map(file=>({file,present:present(file)}));
 let freeBytes=null,ancestor=path.resolve(engine);
 try {while(!fs.existsSync(ancestor)&&path.dirname(ancestor)!==ancestor)ancestor=path.dirname(ancestor);const s=fs.statfsSync(ancestor);freeBytes=s.bavail*s.bsize;}catch{}
 let partialDownloads=0;
 for(const dir of ['models','fonts','gemma-model','llm-model'].map(d=>path.join(engine,d))) {
   try {partialDownloads+=fs.readdirSync(dir,{recursive:true}).filter(f=>f.endsWith('.part')||f.endsWith('.chunks')).length;}catch{}
 }
 return {ready:files.every(f=>f.present),files,engine,gemma:present('gemma-model/translategemma-4b_Q4_K_M.gguf'),qwen:present('llm-model/qwen2.5-3b-instruct-q4_k_m.gguf'),
 freeBytes,estimatedMissingBytes:files.filter(f=>!f.present).reduce((n,f)=>n+(sizes[f.file]||0),0),partialDownloads};
}
module.exports={inspectEngine};
