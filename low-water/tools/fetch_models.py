#!/usr/bin/env python3
"""Download the CC0 glTF scans used by tools/build_models.mjs from Poly Haven.

usage: fetch_models.py <folder> [id ...]      (ids default to every `src:` named in build_models.mjs)
"""
import json, os, re, sys, urllib.request, concurrent.futures as cf

OUT = sys.argv[1]; HERE = os.path.dirname(os.path.abspath(__file__))
ids = sys.argv[2:] or sorted(set(re.findall(r"src: '([^']+)'", open(os.path.join(HERE, 'build_models.mjs')).read())) | {'lifebuoy', 'trashbag'})
def get(u): return urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'asset-fetch'}), timeout=300).read()
def fetch(job):
    url, path, size = job; root = os.path.realpath(OUT); path = os.path.realpath(path)
    if not path.startswith(root + os.sep): raise ValueError('path outside the folder: ' + path)
    if not (os.path.exists(path) and os.path.getsize(path) == size):
        os.makedirs(os.path.dirname(path), exist_ok=True); open(path, 'wb').write(get(url))
jobs = []
for i in ids:
    g = json.loads(get('https://api.polyhaven.com/files/' + i))['gltf']['1k']['gltf']; base = os.path.join(OUT, i)
    jobs += [(g['url'], f'{base}/{i}.gltf', g['size'])] + [(x['url'], f'{base}/{p}', x['size']) for p, x in g['include'].items()]
with cf.ThreadPoolExecutor(8) as ex: list(ex.map(fetch, jobs))
print(len(ids), 'models,', len(jobs), 'files')
