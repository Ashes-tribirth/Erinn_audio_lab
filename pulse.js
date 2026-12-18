// Bin boundaries are rounded independently to avoid cumulative drift at
// sample rates such as 22050 Hz, even for a long file.
export function energyBins(samples, rate) {
  if (!Number.isFinite(rate) || rate < 100) throw RangeError('Invalid sample rate');
  const bins = new Float32Array(Math.ceil(samples.length * 100 / rate));
  let start = 0;
  for (let i = 0; i < bins.length; i++) {
    const end = Math.min(samples.length, Math.round((i + 1) * rate / 100));
    let sum = 0;
    for (let j = start; j < end; j++) sum += samples[j] * samples[j];
    if (start === end) return bins.subarray(0, i);
    bins[i] = sum / (end - start);
    start = end;
  }
  return bins;
}

// Onset autocorrelation. Bound work on long recordings and ignore silence.
export function estimatePulse(energy) {
  if (!energy || energy.length < 400) return null;
  const count = Math.min(energy.length - 1, 24000);
  const offset = Math.floor((energy.length - 1 - count) / 2);
  const attacks = new Float32Array(count);
  let positives = 0;
  for (let i = 0; i < count; i++) {
    const rise = Math.sqrt(energy[offset+i+1]) - Math.sqrt(energy[offset+i]);
    if (rise > 0) { attacks[i] = rise; positives++; }
  }
  if (positives < 4) return null;
  // Limit the influence of exceptionally strong transients.
  const cap = attacks.slice().sort()[count - Math.ceil(positives * .04)];
  let mean = 0;
  for (let i = 0; i < count; i++) mean += (attacks[i] = Math.min(attacks[i], cap));
  mean /= count;
  let power = 0;
  for (let i = 0; i < count; i++) power += (attacks[i] -= mean) ** 2;
  if (!(power > 1e-12)) return null;
  const correlations = new Float32Array(550);
  for (let lag = 29; lag < correlations.length; lag++) {
    let sum = 0;
    for (let j = lag; j < count; j++) sum += attacks[j] * attacks[j-lag];
    correlations[lag] = sum / power;
  }
  // Use multiple periods to distinguish sub-beats from the main pulse.
  let best = .16, bpm = null;
  const corr = i => .5*correlations[i] + .25*(correlations[i-1] + correlations[i+1]);
  for (let candidate = 55; candidate <= 200; candidate += .25) {
    let score = 0;
    for (let beats = 1; beats <= 5; beats++) {
      const lag = 6000 * beats / candidate;
      const i = Math.floor(lag), frac = lag - i;
      score += ((1-frac)*corr(i) + frac*corr(i+1)) / Math.sqrt(beats);
    }
    // With comparable evidence, prefer a moderate tempo over double time.
    if (candidate <= 100) score -= Math.max(0, corr(Math.round(3000/candidate)) - .2) * 2;
    if (candidate <= 200/3) score -= Math.max(0, corr(Math.round(2000/candidate)) - .2) * 2;
    if (candidate < 80) score *= .9;
    if (candidate > 160) score *= .8;
    if (score > best) { best = score; bpm = candidate; }
  }
  return bpm === null ? null : Math.round(bpm);
}
