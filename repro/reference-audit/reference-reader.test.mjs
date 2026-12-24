import assert from 'node:assert/strict'
import {parsePart, readReferenceMML} from './reference-reader.mjs'
// Isolated syntax checks; no original music.
assert.equal(parsePart('T120N48').notes[0].pitch,60)
assert.equal(parsePart('T120O4C').notes[0].pitch,60)
assert.equal(parsePart('T120L8.N48').notes[0].duration,0.375)
assert.equal(parsePart('T120L8.C8').notes[0].duration,0.25)
assert.equal(parsePart('T120L8.C').notes[0].duration,0.375)
assert.equal(parsePart('T120L8C&C').notes[0].duration,0.5)
assert.equal(parsePart('T120L8.R').duration,0.375)
assert.equal(readReferenceMML('MML@T82R,R;')[1].duration,240/82/4)
assert.throws(()=>parsePart('T120N48&D'),/Mismatched tie/)
console.log('9 syntax controls passed')
