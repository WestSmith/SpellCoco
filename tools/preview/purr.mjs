// One opt-in, trimmed recording for the local study. Never serve an input file
// or its name. Reject containers with extra chunks (tags, covers, provenance).
export function purrTag(wav, loop = false) {
  const tag = i => wav.toString('ascii', i, i + 4);
  const rate = wav.length >= 44 ? wav.readUInt32LE(24) : 0;
  const frames = (wav.length - 44) / 2;
  if (![16000, 22050, 24000, 44100, 48000].includes(rate) ||
      !Number.isInteger(frames) || frames < rate / 4 || frames > rate * 8 ||
      tag(0) !== 'RIFF' || wav.readUInt32LE(4) !== wav.length - 8 || tag(8) !== 'WAVE' ||
      tag(12) !== 'fmt ' || wav.readUInt32LE(16) !== 16 || wav.readUInt16LE(20) !== 1 ||
      wav.readUInt16LE(22) !== 1 || wav.readUInt32LE(28) !== rate * 2 ||
      wav.readUInt16LE(32) !== 2 || wav.readUInt16LE(34) !== 16 ||
      tag(36) !== 'data' || wav.readUInt32LE(40) !== frames * 2)
    throw new Error('Use a short, untagged 16-bit mono PCM WAV excerpt for the local purr.');
  return `<template id="pet-sample" data-rate="${rate}"${loop?' data-loop="true"':''}>${wav.subarray(44).toString('base64')}</template>`;
}
