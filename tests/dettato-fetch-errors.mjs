import assert from 'node:assert/strict';
import {loadHCQT} from '../dettato/js/hcqt.js';
const original=globalThis.fetch;
try{
 globalThis.fetch=async()=>new Response('missing',{status:404});
 await assert.rejects(loadHCQT('/test'),/frontend\.json: HTTP 404/);
 globalThis.fetch=async()=>{throw new Error('network unavailable')};
 await assert.rejects(loadHCQT('/test'),/network unavailable/);
}finally{globalThis.fetch=original}
console.log('PASS missing model data and network error');
