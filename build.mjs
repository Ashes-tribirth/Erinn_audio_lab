import {build} from 'esbuild';
import {mkdir,cp,copyFile} from 'node:fs/promises';
await mkdir('dist',{recursive:true});
for(const name of ['index.html','style.css','sample.wav'])await copyFile(name,'dist/'+name);
await cp('node_modules/@spotify/basic-pitch/model','dist/model',{recursive:true});
await copyFile('node_modules/@spotify/basic-pitch/LICENSE','dist/model/LICENSE.txt');
await mkdir('dist/licenses',{recursive:true});
const {readdir}=await import('node:fs/promises');
for(const name of await readdir('node_modules/@tensorflow/tfjs-backend-wasm/dist'))
 if(name.endsWith('.wasm'))await copyFile('node_modules/@tensorflow/tfjs-backend-wasm/dist/'+name,'dist/model/'+name);
for (const scope of ['@tensorflow','@tonejs','@spotify'])for(const dep of await readdir('node_modules/'+scope)){
 const path='node_modules/'+scope+'/'+dep;
 for(const name of await readdir(path))if(/^(license|notice)(\.|$)/i.test(name))await copyFile(path+'/'+name,'dist/licenses/'+dep+'-'+name);
}
await build({entryPoints:['app.js'],bundle:true,minify:true,outfile:'dist/app.js',legalComments:'eof'});
