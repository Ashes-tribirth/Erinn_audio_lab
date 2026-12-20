import {scaleVolume} from './dynamics.js';
import {parseMML} from './arrange.js';
import {validSunoRoles} from './suno-stems.js';

const key = 'erinn-audio-lab:score:v1';
const allowedNames = new Set(['リュート','マンドリン','ピアノ','フルート','バイオリン','シャリュモー','シロフォン','バスドラム']);
const inRange = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;

// Only persist the finished score. Never serialize source names, files or audio.
function normalize({voices, parts, bpm, instruments, volumes, split, sunoRoles}) {
  if (!inRange(parts, 1, 6) || !inRange(bpm, 32, 255)) return null;
  if (!Array.isArray(voices) || voices.length !== 6) return null;
  for (const list of [instruments, volumes]) {
    if (!Array.isArray(list) || !inRange(list.length, parts, 6)) return null;
  }
  if(sunoRoles!=null&&(parts!==6||!validSunoRoles(sunoRoles)))return null;
  const score = [], names = [], levels = [];
  for (let index = 0; index < 6; index++) {
    const voice = voices[index];
    if (voice?.index !== index || typeof voice.mml !== 'string') return null;
    const {mml} = voice;
    if (index >= parts && mml) return null;
    const name = index < parts ? instruments[index] : instruments[index] ?? 'ピアノ';
    const volume = index < parts ? volumes[index] : volumes[index] ?? 12;
    if (!allowedNames.has(name) || !inRange(volume, 0, 15)) return null;
    const reference=voice.reference??mml.replace(/^T[0-9]+V[0-9]+/,'T'+bpm+'V12');
    if(typeof reference!=='string'||scaleVolume(reference,volume)!==mml)return null;
    if(mml && (!reference.startsWith('T'+bpm+'V') || [...reference.matchAll(/V([0-9]+)/g)].some(m=>Number(m[1])>12)))return null;
    const notes = parseMML(mml);
    if (mml && !notes.length) return null;
    if (notes.some(n => !inRange(n.pitch, 0, 127) || !Number.isFinite(n.start) ||
        !Number.isFinite(n.duration) || n.duration <= 0 || n.velocity > volume / 15)) return null;
    score.push({index, mml, reference, outOfRange: notes.some(n => n.pitch < 28 || n.pitch > 101)});
    names.push(name);
    levels.push(volume);
  }
  return score.some(v => v.mml) ? {voices:score, parts, bpm, instruments:names, volumes:levels, ...(split === true ? {split:true} : {}), ...(sunoRoles==null?{}:{sunoRoles})} : null;
}

export function saveDraft(value) {
  try {
    const score = normalize(value);
    if (!score) return false;
    localStorage.setItem(key, JSON.stringify(score));
    return true;
  } catch { return false; }
}

export function readDraft() {
  try {
    const raw = localStorage.getItem(key);
    return raw ? normalize(JSON.parse(raw)) : null;
  } catch { return null; }
}

export function clearDraft() {
  try {
    localStorage.removeItem(key);
    return true;
  } catch { return false; }
}
