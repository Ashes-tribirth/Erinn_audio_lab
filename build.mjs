import {build} from 'esbuild';
import {mkdir,cp,copyFile} from 'node:fs/promises';
await mkdir('dist',{recursive:true});
await cp('soundfont','dist/soundfont',{recursive:true,filter:path=>!path.endsWith(".sh")});
await copyFile('node_modules/spessasynth_lib/dist/spessasynth_processor.min.js','dist/soundfont/processor.js');
await copyFile('node_modules/spessasynth_lib/LICENSE','dist/soundfont/SPESSASYNTH-LICENSE.txt');
await cp('dettato','dist/dettato',{recursive:true,filter:path=>!path.endsWith('.sh')});
await mkdir('dist/dettato/vendor/ort-1.23',{recursive:true});
for(const name of ['ort.wasm.min.mjs','ort-wasm-simd-threaded.mjs','ort-wasm-simd-threaded.wasm']) await copyFile('node_modules/onnxruntime-web/dist/'+name,'dist/dettato/vendor/ort-1.23/'+name);
for(const name of ['index.html','style.css','bootstrap.js','ridge-compare.js','ridge-compare-worker.js','backing-worker.js','backing.js'])await copyFile(name,'dist/'+name);
await cp('node_modules/@spotify/basic-pitch/model','dist/model',{recursive:true,filter:path=>!path.endsWith(".sh")});
await copyFile('node_modules/@spotify/basic-pitch/LICENSE','dist/model/LICENSE.txt');
await mkdir('dist/licenses',{recursive:true});
const {readdir}=await import('node:fs/promises');
for(const name of await readdir('node_modules/@tensorflow/tfjs-backend-wasm/dist'))
 if(name.endsWith('.wasm'))await copyFile('node_modules/@tensorflow/tfjs-backend-wasm/dist/'+name,'dist/model/'+name);
for (const scope of ['@tensorflow','@tonejs','@spotify'])for(const dep of await readdir('node_modules/'+scope)){
 const path='node_modules/'+scope+'/'+dep;
 for(const name of await readdir(path))if(/^(license|notice)(\.|$)/i.test(name))await copyFile(path+'/'+name,'dist/licenses/'+dep+'-'+name);
}
await build({entryPoints:['pitch-runtime.js'],bundle:true,format:'esm',minify:true,outfile:'dist/pitch-runtime.js',legalComments:'eof'});
await build({entryPoints:['app.js'],bundle:true,external:['./dettato/js/engine.js','./pitch-runtime.js'],minify:true,outfile:'dist/app.js',legalComments:'eof'});
await build({entryPoints:['rebalance-worker.js'],bundle:true,format:'iife',minify:true,outfile:'dist/rebalance-worker.js',legalComments:'eof'});

await build({entryPoints:["beat-advisor-worker.mjs"],bundle:true,format:"esm",minify:true,outfile:"dist/beat-advisor-worker.js",legalComments:"eof"});
