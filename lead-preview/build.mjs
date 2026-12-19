// Builds a separate, opt-in test page. No production file is modified here.
import {build} from 'esbuild';
import {cp,copyFile,mkdir,readFile} from 'node:fs/promises';
import path from 'node:path';
const root=process.cwd();
const target=path.join(root,'dist','lead-check-v1');
await mkdir(target,{recursive:true});
for(const file of ['bootstrap.js','style.css','pitch-runtime.js','rebalance-worker.js','model','licenses','soundfont','dettato'])
 await cp(path.join(root,'dist',file),path.join(target,file),{recursive:true});
await copyFile('lead-preview/index.html',path.join(target,'index.html'));
const overrides=new Set(['app.js','arrange.js','draft.js']);
await build({entryPoints:['app.js'],bundle:true,external:['./dettato/js/engine.js','./pitch-runtime.js'],
 minify:true,outfile:path.join(target,'app.js'),legalComments:'eof',plugins:[{name:'lead-preview-overlay',setup(b){
 b.onLoad({filter:/\/(app|arrange|draft)\.js$/},async f=>{
  const name=path.basename(f.path);
  if(path.dirname(f.path)!==root||!overrides.has(name))return;
  return {loader:'js',resolveDir:root,contents:await readFile(path.join(root,'lead-preview',name),'utf8')};
 });
}}]});
