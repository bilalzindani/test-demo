// Decoder for the packed photoscanned models (see tools/build_models.mjs).
export function decodeModels(json, buf) {
  const out = {};
  for (const [id, m] of Object.entries(json.models)) {
    const dec = (l) => ({
      n: l.n, tris: l.t / 3, uvr: l.uvr,
      pos: new Uint16Array(buf, l.p, l.n * 4), nrm: new Int8Array(buf, l.nr, l.n * 4), uv: new Uint16Array(buf, l.uv, l.n * 2),
      idx: l.i32 ? new Uint32Array(buf, l.ix, l.t) : new Uint16Array(buf, l.ix, l.t),
    });
    out[id] = { id, min: m.min, max: m.max, plant: m.plant, parts: m.parts.map(p => ({ tex: p.tex, leaf: p.leaf, l0: dec(p.l0), l1: dec(p.l1) })) };
  }
  return { models: out, textures: json.textures };
}

// binary data travels as gzipped base64 text, which any static host will serve
export async function fetchPacked(url) {
  const bin = atob(await (await fetch(url)).text()), u = new Uint8Array(bin.length); for (let i = 0; i < u.length; i++) u[i] = bin.charCodeAt(i);
  return new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
export async function loadModels(base) {
  const [json, buf] = await Promise.all([fetch(base + '/models.json').then(r => r.json()), fetchPacked(base + '/models.b64.txt')]);
  return decodeModels(json, buf);
}
