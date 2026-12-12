/* Art engine: every garment, accessory and landscape on the site is drawn here as SVG.
   No stock photos, no borrowed product shots — the textiles (khaddar, khes, ajrak,
   karandi, velvet, knit, quilting, phulkari) are generated as patterns.
   Output is an SVG string, which the app turns into an image URL. */
(function () {
  const KW = (window.KW = window.KW || {});

  /* ---------------- utils ---------------- */
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const hex2rgb = (h) => { h = h.replace('#', ''); return [0, 2, 4].map((i) => parseInt(h.substr(i, 2), 16)); };
  function mix(a, b, t) {
    const A = hex2rgb(a), B = hex2rgb(b);
    return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
  }
  const dk = (c, t) => mix(c, '#000000', t);
  const lt = (c, t) => mix(c, '#ffffff', t);
  const r2 = (n) => Math.round(n * 100) / 100;
  // mirror every "x,y" pair around x = 200
  const mir = (d) => d.replace(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g, (m, x, y) => `${r2(400 - +x)},${y}`);
  let UID = 0;
  KW.rng = rng; KW.mix = mix; KW.dk = dk; KW.lt = lt;

  /* ---------------- shared defs ---------------- */
  const grainFilter = (id, freq = 0.95, alpha = 0.55) => `
    <filter id="${id}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="2" seed="7" stitchTiles="stitch"/>
      <feColorMatrix type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  ${alpha * 2} 0 0 0 ${-alpha * 0.8}"/>
    </filter>`;
  const shadowFilter = (id, o = 0.24) => `
    <filter id="${id}" x="-25%" y="-10%" width="150%" height="130%">
      <feDropShadow dx="6" dy="14" stdDeviation="11" flood-color="#2a1d12" flood-opacity="${o}"/>
    </filter>`;
  const blurFilter = (id, s) => `<filter id="${id}" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="${s}"/></filter>`;

  function lin(id, x1, y1, x2, y2, stops) {
    return `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops
      .map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join('')}</linearGradient>`;
  }
  function foldGrad(id, R, strength, x1, x2, n = 9) {
    const stops = [];
    for (let i = 0; i <= n; i++) {
      const o = Math.min(1, Math.max(0, i / n + (R() - 0.5) * 0.05));
      const a = i % 2 ? strength * (0.45 + R() * 0.55) : strength * R() * 0.15;
      stops.push([o.toFixed(3), i % 2 ? '#000' : '#fff', a.toFixed(3)]);
    }
    return lin(id, x1, 0, x2, 0, stops);
  }

  /* ---------------- fabrics (fills + textures) ---------------- */
  function fabric(p, id, R) {
    const b = p.base;
    let defs = '', fill = b, texture = '';
    switch (p.fabric) {
      case 'khaddar': {
        // slub: short irregular threads
        let lines = '';
        for (let i = 0; i < 260; i++) {
          const x = 50 + R() * 300, y = 50 + R() * 560, l = 5 + R() * 22;
          const c = R() > 0.5 ? lt(b, 0.22) : dk(b, 0.22);
          lines += `<path d="M${r2(x)},${r2(y)} l${r2(l)},${r2((R() - 0.5) * 1.2)}" stroke="${c}" stroke-width="${r2(0.6 + R() * 1.1)}" stroke-opacity="${r2(0.35 + R() * 0.4)}" stroke-linecap="round"/>`;
        }
        texture = lines;
        break;
      }
      case 'khes': {
        const ink = p.ink, rust = p.accent;
        defs += `<pattern id="${id}-pat" width="42" height="42" patternUnits="userSpaceOnUse" patternTransform="rotate(-1.2)">
          <rect width="42" height="42" fill="${b}"/>
          <rect x="5" width="4.5" height="42" fill="${ink}" opacity=".82"/><rect x="12.5" width="1.6" height="42" fill="${ink}" opacity=".7"/>
          <rect y="5" width="42" height="4.5" fill="${ink}" opacity=".82"/><rect y="12.5" width="42" height="1.6" fill="${ink}" opacity=".7"/>
          <rect x="29" width="1.3" height="42" fill="${rust}" opacity=".85"/><rect y="29" width="42" height="1.3" fill="${rust}" opacity=".85"/>
          <path d="M0,22 h42 M22,0 v42" stroke="${lt(b, 0.35)}" stroke-width=".6" opacity=".5"/>
        </pattern>`;
        fill = `url(#${id}-pat)`;
        break;
      }
      case 'ajrak': {
        const ind = b, red = p.accent, blk = '#141318', crm = '#efe4cc';
        let dots = '';
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
          dots += `<circle cx="${r2(Math.cos(a) * 13.5)}" cy="${r2(Math.sin(a) * 13.5)}" r="1.15" fill="${crm}"/>`;
        }
        const corner = (x, y) => `<circle cx="${x}" cy="${y}" r="7.5" fill="${blk}"/><circle cx="${x}" cy="${y}" r="3.2" fill="${red}"/><circle cx="${x}" cy="${y}" r="1" fill="${crm}"/>`;
        defs += `<pattern id="${id}-pat" width="44" height="44" patternUnits="userSpaceOnUse">
          <rect width="44" height="44" fill="${ind}"/>
          <g transform="translate(22,22)">
            <rect x="-9.5" y="-9.5" width="19" height="19" fill="${red}"/>
            <rect x="-9.5" y="-9.5" width="19" height="19" fill="${red}" transform="rotate(45)"/>
            <circle r="6.2" fill="${ind}"/><circle r="3.6" fill="${blk}"/><circle r="1.6" fill="${crm}"/>
            ${dots}
          </g>
          ${corner(0, 0)}${corner(44, 0)}${corner(0, 44)}${corner(44, 44)}
          <path d="M0,22 h4 M40,22 h4 M22,0 v4 M22,40 v4" stroke="${crm}" stroke-width="1.1"/>
        </pattern>
        <pattern id="${id}-border" width="22" height="34" patternUnits="userSpaceOnUse">
          <rect width="22" height="34" fill="${red}"/>
          <rect y="0" width="22" height="4" fill="${blk}"/><rect y="30" width="22" height="4" fill="${blk}"/>
          <path d="M0,26 L11,9 L22,26 Z" fill="${blk}"/><path d="M5,26 L11,16 L17,26 Z" fill="${ind}"/>
          <circle cx="11" cy="22" r="1.3" fill="${crm}"/><circle cx="0" cy="12" r="1.2" fill="${crm}"/><circle cx="22" cy="12" r="1.2" fill="${crm}"/>
        </pattern>`;
        fill = `url(#${id}-pat)`;
        break;
      }
      case 'karandi': {
        defs += `<pattern id="${id}-pat" width="7" height="7" patternUnits="userSpaceOnUse">
          <rect width="7" height="7" fill="${b}"/><path d="M-1,8 L8,-1" stroke="${lt(b, 0.14)}" stroke-width="1.6"/>
          <path d="M-1,4.5 L4.5,-1 M2.5,8 L8,2.5" stroke="${dk(b, 0.25)}" stroke-width=".7"/>
        </pattern>`;
        fill = `url(#${id}-pat)`;
        let s = '';
        for (let i = 0; i < 420; i++) s += `<circle cx="${r2(50 + R() * 300)}" cy="${r2(50 + R() * 560)}" r="${r2(0.4 + R() * 0.8)}" fill="${lt(b, 0.45)}" opacity="${r2(0.2 + R() * 0.35)}"/>`;
        texture = s;
        break;
      }
      case 'velvet': {
        defs += `<radialGradient id="${id}-sheen1" cx="150" cy="210" r="170" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity=".2"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
                 <radialGradient id="${id}-sheen2" cx="262" cy="350" r="120" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity=".12"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>`;
        texture = `<rect x="0" y="0" width="400" height="660" fill="url(#${id}-sheen1)"/><rect x="0" y="0" width="400" height="660" fill="url(#${id}-sheen2)"/>`;
        break;
      }
      case 'knit': {
        defs += `<pattern id="${id}-pat" width="7" height="6" patternUnits="userSpaceOnUse">
          <rect width="7" height="6" fill="${b}"/><path d="M0,3 Q1.75,0 3.5,3 Q5.25,6 7,3" fill="none" stroke="${dk(b, 0.16)}" stroke-width="1"/>
          <path d="M0,0.5 Q1.75,-2.5 3.5,0.5" fill="none" stroke="${lt(b, 0.18)}" stroke-width=".7"/>
        </pattern>`;
        fill = `url(#${id}-pat)`;
        break;
      }
      case 'quilt': {
        defs += `<pattern id="${id}-pat" width="26" height="26" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="26" height="26" fill="${b}"/>
          <circle cx="13" cy="13" r="11" fill="${lt(b, 0.12)}" opacity=".55"/>
          <path d="M0,0.8 H26 M0.8,0 V26" stroke="${dk(b, 0.45)}" stroke-width="1.6"/>
          <path d="M0,2.6 H26 M2.6,0 V26" stroke="${lt(b, 0.2)}" stroke-width=".7" stroke-dasharray="2 1.6"/>
        </pattern>`;
        fill = `url(#${id}-pat)`;
        break;
      }
      case 'phulkari': {
        const g = p.accent, o = p.accent2, m = '#cf3b74';
        defs += `<pattern id="${id}-pat" width="34" height="34" patternUnits="userSpaceOnUse">
          <rect width="34" height="34" fill="${b}"/>
          <g transform="translate(17,17)">
            <path d="M0,-13 L13,0 L0,13 L-13,0 Z" fill="${g}"/>
            <path d="M0,-13 L13,0 L0,13 L-13,0 Z" fill="none" stroke="${dk(g, 0.25)}" stroke-width=".6" stroke-dasharray="1 1.2"/>
            <path d="M0,-8 L8,0 L0,8 L-8,0 Z" fill="${b}"/>
            <path d="M0,-5 L5,0 L0,5 L-5,0 Z" fill="${o}"/>
            <path d="M-9,-4 L-4,-9 M4,9 L9,4 M-9,4 L-4,9 M4,-9 L9,-4" stroke="${lt(g, 0.3)}" stroke-width=".8"/>
          </g>
          <path d="M0,-4 L4,0 L0,4 L-4,0 Z M34,-4 L38,0 L34,4 L30,0 Z M0,30 L4,34 L0,38 L-4,34 Z M34,30 L38,34 L34,38 L30,34 Z" fill="${m}"/>
        </pattern>
        <pattern id="${id}-border" width="56" height="56" patternUnits="userSpaceOnUse">
          <rect width="56" height="56" fill="${g}"/>
          <g transform="translate(28,28)"><path d="M0,-22 L22,0 L0,22 L-22,0 Z" fill="${b}"/><path d="M0,-15 L15,0 L0,15 L-15,0 Z" fill="${o}"/><path d="M0,-8 L8,0 L0,8 L-8,0 Z" fill="${m}"/><path d="M0,-3 L3,0 L0,3 L-3,0 Z" fill="${g}"/></g>
        </pattern>`;
        fill = `url(#${id}-pat)`;
        break;
      }
    }
    return { defs, fill, texture };
  }

  /* ---------------- hanger ---------------- */
  const HANGER_C = '#211d19';
  const hangerBack = (w = 104) => `<path d="M200,64 L${200 - w},99 L${200 + w},99 Z" fill="none" stroke="${HANGER_C}" stroke-width="3.4" stroke-linejoin="round"/>`;
  const hangerHook = `<path d="M200,70 L200,36 C200,25 211,23 211,13 C211,5 205,2 200,2 C194,2 190,6 190,11" fill="none" stroke="${HANGER_C}" stroke-width="3.4" stroke-linecap="round"/>`;

  /* ---------------- silhouettes ---------------- */
  const KURTA = {
    body: 'M166,60 L94,94 L106,184 L110,598 Q200,608 290,598 L294,184 L306,94 L234,60 C228,86 172,86 166,60 Z',
    bodyBack: 'M166,60 L94,94 L106,184 L110,598 Q200,608 290,598 L294,184 L306,94 L234,60 C224,67 176,67 166,60 Z',
    sleeve: 'M94,94 C80,98 72,110 70,128 L60,394 L104,400 L114,192 C112,150 106,116 94,94 Z',
    hem: 600,
  };
  const SWEATER = {
    body: 'M164,62 L90,98 L98,186 L100,410 L300,410 L302,186 L310,98 L236,62 C228,84 172,84 164,62 Z',
    bodyBack: 'M164,62 L90,98 L98,186 L100,410 L300,410 L302,186 L310,98 L236,62 C226,70 174,70 164,62 Z',
    sleeve: 'M90,98 C74,104 66,120 64,140 L56,396 L108,402 L114,196 C112,152 104,118 90,98 Z',
    hem: 410,
  };
  const JACKET = {
    body: 'M168,60 L94,96 L104,186 L106,432 Q200,438 294,432 L296,186 L306,96 L232,60 C226,82 174,82 168,60 Z',
    bodyBack: 'M168,60 L94,96 L104,186 L106,432 Q200,438 294,432 L296,186 L306,96 L232,60 C224,68 176,68 168,60 Z',
    sleeve: 'M94,96 C78,100 70,114 68,132 L58,398 L106,404 L114,194 C112,150 106,118 94,96 Z',
    hem: 434,
  };
  const WAISTCOAT = {
    body: 'M170,60 L118,84 C124,116 140,160 124,198 L126,394 Q162,404 200,414 Q238,404 274,394 L276,198 C260,160 276,116 282,84 L230,60 C226,84 174,84 170,60 Z',
    bodyBack: 'M170,60 L118,84 C124,116 140,160 124,198 L126,398 Q200,408 274,398 L276,198 C260,160 276,116 282,84 L230,60 C224,67 176,67 170,60 Z',
    hem: 410,
  };

  function shawlGeom(R) {
    const pts = [];
    const n = 34;
    for (let i = 0; i <= n; i++) {
      const t = i / n, x = 66 + t * 268;
      const y = 588 + Math.sin(t * Math.PI * 5) * 6 + Math.sin(t * 17 + 1) * 1.5;
      pts.push([x, y]);
    }
    const hem = pts.map(([x, y]) => `${r2(x)},${r2(y)}`).join(' L');
    const body = `M200,56 C176,56 128,70 90,96 C84,240 76,420 66,${r2(pts[0][1])} L${hem} C324,420 316,240 310,96 C272,70 224,56 200,56 Z`;
    return { body, pts };
  }

  /* ---------------- garment ---------------- */
  function garmentParts(p, opts, id) {
    const view = opts.view || 'front';
    const R = rng(p.seed * 31 + (view === 'back' ? 7 : 0));
    const fab = fabric(p, id, rng(p.seed));
    const b = p.base;
    const inner = dk(b, 0.45);
    const lum = hex2rgb(b).reduce((a, v, i) => a + v * [0.299, 0.587, 0.114][i], 0) / 255;
    const grainO = r2(0.5 - lum * 0.38);
    let defs = fab.defs + grainFilter(`${id}-grain`) + blurFilter(`${id}-blur`, 5);
    let under = '', main = '', over = '';
    const hang = opts.hanger !== false;
    if (hang) under += hangerBack(p.type === 'waistcoat' ? 80 : 104);

    const lightStops = [[0, '#fff', 0.1], [0.3, '#fff', 0], [0.66, '#000', 0.05], [1, '#000', 0.24]];

    if (p.type === 'shawl') {
      const g = shawlGeom(R);
      defs += `<clipPath id="${id}-clip"><path d="${g.body}"/></clipPath>`;
      defs += lin(`${id}-light`, 66, 0, 334, 0, lightStops);
      defs += foldGrad(`${id}-fold`, R, 0.3, 66, 334, 13);
      defs += lin(`${id}-vert`, 0, 56, 0, 600, [[0, '#fff', 0.14], [0.12, '#fff', 0], [0.8, '#000', 0.02], [1, '#000', 0.16]]);
      main += `<path d="${g.body}" fill="${fab.fill}"/>`;
      if (fab.texture) main += `<g clip-path="url(#${id}-clip)">${fab.texture}</g>`;
      // borders
      let border = '';
      if (p.fabric === 'karandi') {
        border += `<rect x="40" y="532" width="320" height="5" fill="${p.accent}"/><rect x="40" y="541" width="320" height="2" fill="${p.accent2}"/>
                   <rect x="40" y="547" width="320" height="16" fill="${p.accent}" opacity=".18"/><rect x="40" y="566" width="320" height="2" fill="${p.accent2}"/><rect x="40" y="572" width="320" height="5" fill="${p.accent}"/>`;
        border += `<path d="M92,98 L70,588 L76,588 L98,98 Z" fill="${p.accent}" opacity=".85"/><path d="M308,98 L330,588 L324,588 L302,98 Z" fill="${p.accent}" opacity=".85"/>`;
      } else {
        border += `<rect x="40" y="520" width="320" height="64" fill="url(#${id}-border)"/>`;
        border += `<rect x="40" y="514" width="320" height="4" fill="${p.accent}"/>`;
        border += `<path d="M90,98 L68,588 L80,588 L101,98 Z" fill="${p.accent}"/><path d="M310,98 L332,588 L320,588 L299,98 Z" fill="${p.accent}"/>`;
      }
      main += `<g clip-path="url(#${id}-clip)">${border}
          <rect x="0" y="0" width="400" height="660" fill="url(#${id}-fold)"/>
          <rect x="0" y="0" width="400" height="660" fill="url(#${id}-light)"/>
          <rect x="0" y="0" width="400" height="660" fill="url(#${id}-vert)"/>
          <rect x="0" y="0" width="400" height="660" filter="url(#${id}-grain)" opacity="${grainO}"/>
          <path d="M200,58 C176,58 128,72 90,98" fill="none" stroke="${lt(b, 0.3)}" stroke-width="3" opacity=".5"/>
        </g>`;
      // fringe
      let fr = '';
      const fc = p.fabric === 'phulkari' ? p.accent : lt(b, 0.25);
      for (let i = 0; i < g.pts.length - 1; i++) {
        const [x0, y0] = g.pts[i], [x1, y1] = g.pts[i + 1];
        for (let k = 0; k < 4; k++) {
          const t = k / 4, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
          const len = 16 + R() * 8;
          fr += `<path d="M${r2(x)},${r2(y - 1)} q${r2((R() - 0.5) * 3)},${r2(len / 2)} ${r2((R() - 0.5) * 4)},${r2(len)}" stroke="${fc}" stroke-width="1.5" fill="none" stroke-linecap="round" opacity=".9"/>`;
        }
        fr += `<circle cx="${r2(x0)}" cy="${r2(y0 + 4)}" r="1.6" fill="${dk(fc, 0.2)}"/>`;
      }
      over += fr;
      if (hang) over = `<path d="M200,58 L200,36 C200,25 211,23 211,13 C211,5 205,2 200,2 C194,2 190,6 190,11" fill="none" stroke="${HANGER_C}" stroke-width="3.4" stroke-linecap="round"/>` + over;
      return { defs, svg: under + main + over };
    }

    const S = { kurta: KURTA, sweater: SWEATER, jacket: JACKET, waistcoat: WAISTCOAT }[p.type];
    const body = view === 'back' ? S.bodyBack : S.body;
    const hasSleeves = !!S.sleeve;
    const sl = S.sleeve, sr = hasSleeves ? mir(S.sleeve) : '';

    defs += `<clipPath id="${id}-cbody"><path d="${body}"/></clipPath>`;
    defs += `<clipPath id="${id}-call"><path d="${body}"/>${hasSleeves ? `<path d="${sl}"/><path d="${sr}"/>` : ''}</clipPath>`;
    defs += lin(`${id}-light`, 94, 0, 306, 0, lightStops);
    defs += foldGrad(`${id}-fold`, R, p.type === 'kurta' ? 0.12 : 0.08, 100, 300, 9);
    defs += lin(`${id}-vert`, 0, 60, 0, S.hem, [[0, '#fff', 0.12], [0.2, '#fff', 0], [0.85, '#000', 0.04], [1, '#000', 0.16]]);
    defs += lin(`${id}-sl`, 56, 0, 114, 0, [[0, '#fff', 0.08], [0.55, '#000', 0.04], [1, '#000', 0.34]]);
    defs += lin(`${id}-sr`, 286, 0, 344, 0, [[0, '#000', 0.3], [0.5, '#000', 0.12], [1, '#000', 0.3]]);

    // inside of the neck (back collar + inner back panel)
    const neckIn = view === 'front'
      ? `<path d="M164,52 C176,59 224,59 236,52 L234,62 C226,90 174,90 166,62 Z" fill="${inner}"/>
         <path d="M164,52 C176,59 224,59 236,52 L235,57 C224,64 176,64 165,57 Z" fill="${dk(b, 0.25)}"/>`
      : '';
    under += neckIn;
    if (hang && view === 'front') under += hangerHook;
    if (hang && view === 'back') under += hangerHook;

    main += `<path d="${body}" fill="${fab.fill}"/>`;
    // ajrak hem border
    if (p.fabric === 'ajrak') main += `<g clip-path="url(#${id}-cbody)"><rect x="80" y="566" width="240" height="40" fill="url(#${id}-border)"/></g>`;
    if (p.fabric === 'quilt' || p.fabric === 'knit' || p.fabric === 'khes') {/* pattern carries texture */}
    main += `<g clip-path="url(#${id}-cbody)">
        <rect x="0" y="0" width="400" height="660" fill="url(#${id}-fold)"/>
        <rect x="0" y="0" width="400" height="660" fill="url(#${id}-light)"/>
        <rect x="0" y="0" width="400" height="660" fill="url(#${id}-vert)"/>
        ${hasSleeves ? `<path d="${sl}" transform="translate(7,6)" fill="#000" opacity=".28" filter="url(#${id}-blur)"/><path d="${sr}" transform="translate(-4,6)" fill="#000" opacity=".22" filter="url(#${id}-blur)"/>` : ''}
      </g>`;

    // body details (between body and sleeves)
    let det = '';
    const stitch = (d, c = lt(b, 0.3), w = 1, o = 0.7) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-dasharray="3 2.4" opacity="${o}"/>`;

    if (p.type === 'kurta') {
      if (view === 'front') {
        const pk = p.fabric === 'ajrak' ? `url(#${id}-border)` : 'none';
        det += `<path d="M193,80 L207,80 L207,236 L193,236 Z" fill="${p.fabric === 'ajrak' ? pk : dk(b, 0.04)}" stroke="${dk(b, 0.35)}" stroke-width="1"/>`;
        det += stitch('M195.5,84 L195.5,233', lt(b, 0.35), 0.8);
        const bc = p.fabric === 'khes' ? '#efe6d2' : p.fabric === 'khaddar' ? p.accent : '#e9dfc9';
        [102, 132, 162, 192, 222].forEach((y) => { det += `<circle cx="200" cy="${y + 1.2}" r="3.6" fill="#000" opacity=".25"/><circle cx="200" cy="${y}" r="3.4" fill="${bc}"/><circle cx="199" cy="${y - 1}" r="1" fill="#fff" opacity=".6"/>`; });
        // collar band
        det += `<path d="M164,52 C170,77 230,77 236,52 L234,61 C228,88 172,88 166,61 Z" fill="${fab.fill}"/><path d="M164,52 C170,77 230,77 236,52 L234,61 C228,88 172,88 166,61 Z" fill="#000" opacity=".1"/>`;
        det += stitch('M168,60 C174,82 226,82 232,60', lt(b, 0.35), 0.8);
        if (p.fabric === 'khaddar') {
          // neckline embroidery
          let e = '';
          for (let i = 0; i <= 14; i++) {
            const t = i / 14;
            const x = 166 + 68 * t, y = 88 + Math.sin(t * Math.PI) * 12;
            e += `<path d="M${r2(x - 3)},${r2(y)} l3,-4 l3,4 l-3,4 Z" fill="${p.accent}" opacity=".9"/>`;
          }
          det += e;
          det += `<path d="M190,240 L200,252 L210,240" fill="none" stroke="${p.accent}" stroke-width="1.6"/>`;
        }
      } else {
        det += `<path d="M164,52 C176,58 224,58 236,52 L234,61 C224,68 176,68 166,61 Z" fill="${fab.fill}"/><path d="M164,52 C176,58 224,58 236,52 L234,61 C224,68 176,68 166,61 Z" fill="#000" opacity=".12"/>`;
        det += stitch('M104,134 Q200,146 296,134', lt(b, 0.3), 1);
        det += `<path d="M104,132 Q200,144 296,132" fill="none" stroke="${dk(b, 0.3)}" stroke-width="1"/>`;
        if (p.fabric === 'khaddar') {
          let z = 'M112,142';
          for (let x = 112; x <= 288; x += 8) z += ` L${x + 4},${(x / 8) % 2 ? 150 : 158}`;
          det += `<path d="${z}" fill="none" stroke="${p.accent}" stroke-width="1.8" stroke-linejoin="round"/>`;
          let dots = '';
          for (let x = 116; x <= 284; x += 12) dots += `<circle cx="${x}" cy="166" r="1.8" fill="${p.accent}"/>`;
          det += dots;
        }
      }
      // side slits + hem stitch
      det += `<path d="M112,476 L113,598 M288,476 L287,598" stroke="${dk(b, 0.45)}" stroke-width="1.2" opacity=".7"/>`;
      det += stitch('M112,590 Q200,600 288,590', lt(b, 0.3), 0.9, 0.6);
    }

    if (p.type === 'waistcoat') {
      const gold = p.accent;
      if (view === 'front') {
        det += `<path d="M200,82 L200,412" stroke="${dk(b, 0.6)}" stroke-width="1.6"/><path d="M202,82 L202,410" stroke="${gold}" stroke-width="1.6"/>`;
        [108, 144, 180, 216, 252, 288, 324].forEach((y) => { det += `<circle cx="210" cy="${y + 1.5}" r="4.4" fill="#000" opacity=".3"/><circle cx="210" cy="${y}" r="4.2" fill="${gold}"/><circle cx="208.6" cy="${y - 1.4}" r="1.3" fill="#fff" opacity=".7"/>`; });
        det += `<path d="M236,168 L270,162" stroke="${gold}" stroke-width="5" stroke-linecap="round"/><path d="M236,168 L270,162" stroke="${dk(b, 0.5)}" stroke-width="1.6" stroke-linecap="round"/>`;
        det += `<path d="M138,326 L180,330 M220,330 L262,326" stroke="${gold}" stroke-width="5" stroke-linecap="round"/><path d="M138,326 L180,330 M220,330 L262,326" stroke="${dk(b, 0.5)}" stroke-width="1.6" stroke-linecap="round"/>`;
        det += `<path d="M168,52 C174,76 226,76 232,52 L230,61 C226,86 174,86 170,61 Z" fill="${b}"/><path d="M168,52 C174,76 226,76 232,52" fill="none" stroke="${gold}" stroke-width="2"/>`;
        det += `<path d="M118,84 C124,116 140,160 124,198 M282,84 C276,116 260,160 276,198 M126,394 Q162,404 200,414 Q238,404 274,394" fill="none" stroke="${gold}" stroke-width="2.2"/>`;
      } else {
        det += `<path d="M168,52 C176,58 224,58 232,52 L230,61 C224,68 176,68 170,61 Z" fill="${b}"/><path d="M168,52 C176,58 224,58 232,52" fill="none" stroke="${gold}" stroke-width="2"/>`;
        det += `<path d="M200,68 L200,404" stroke="${dk(b, 0.5)}" stroke-width="1.2"/>`;
        // tilla boteh (paisley) on the back
        const boteh = (tx, ty, s, rot) => `<g transform="translate(${tx},${ty}) rotate(${rot}) scale(${s})">
            <path d="M0,-40 C26,-40 40,-12 26,14 C14,36 -16,38 -22,18 C-28,-2 -10,-10 2,-2 C12,4 8,16 -2,16" fill="none" stroke="${gold}" stroke-width="2.4" stroke-linecap="round"/>
            <path d="M0,-40 C10,-30 14,-20 12,-8" fill="none" stroke="${gold}" stroke-width="1.6"/>
            ${[...Array(9)].map((_, i) => { const a = -1.9 + i * 0.42; return `<circle cx="${r2(Math.cos(a) * 34 + 4)}" cy="${r2(Math.sin(a) * 34 + 2)}" r="2" fill="${gold}"/>`; }).join('')}
          </g>`;
        det += boteh(200, 190, 1.35, -12);
        det += boteh(150, 300, 0.6, 20) + boteh(250, 300, 0.6, -40);
        det += `<path d="M126,398 Q200,408 274,398 M118,84 C124,116 140,160 124,198 M282,84 C276,116 260,160 276,198" fill="none" stroke="${gold}" stroke-width="2.2"/>`;
      }
    }

    if (p.type === 'sweater') {
      const rib = (clip, y0, y1) => {
        let s = `<g clip-path="url(#${clip})"><rect x="40" y="${y0}" width="320" height="${y1 - y0}" fill="${dk(b, 0.06)}"/>`;
        for (let x = 44; x < 360; x += 4) s += `<path d="M${x},${y0} V${y1}" stroke="${dk(b, 0.28)}" stroke-width="1.3"/>`;
        return s + `</g>`;
      };
      det += rib(`${id}-cbody`, 384, 412);
      if (view === 'front' || view === 'back') {
        const cable = (cx) => {
          let s = `<path d="M${cx - 15},96 V382 M${cx + 15},96 V382" stroke="${dk(b, 0.3)}" stroke-width="2.4"/>`;
          for (let y = 100; y < 380; y += 26) {
            s += `<path d="M${cx - 8},${y} C${cx - 8},${y + 9} ${cx + 8},${y + 9} ${cx + 8},${y + 22}" fill="none" stroke="${lt(b, 0.18)}" stroke-width="6" stroke-linecap="round"/>`;
            s += `<path d="M${cx + 8},${y} C${cx + 8},${y + 9} ${cx - 8},${y + 9} ${cx - 8},${y + 22}" fill="none" stroke="${dk(b, 0.22)}" stroke-width="6" stroke-linecap="round"/>`;
            s += `<path d="M${cx + 8},${y} C${cx + 8},${y + 9} ${cx - 8},${y + 9} ${cx - 8},${y + 22}" fill="none" stroke="${b}" stroke-width="3.2" stroke-linecap="round"/>`;
          }
          return s;
        };
        det += `<g clip-path="url(#${id}-cbody)">${view === 'front' ? cable(146) + cable(200) + cable(254) : cable(200)}</g>`;
      }
      // neck rib
      if (view === 'front') det += `<path d="M160,54 C168,80 232,80 240,54 L236,62 C228,86 172,86 164,62 Z" fill="${dk(b, 0.05)}" stroke="${dk(b, 0.3)}" stroke-width="1"/>`;
      else det += `<path d="M160,54 C174,62 226,62 240,54 L236,62 C226,72 174,72 164,62 Z" fill="${dk(b, 0.05)}" stroke="${dk(b, 0.3)}" stroke-width="1"/>`;
    }

    if (p.type === 'jacket') {
      const pip = p.accent;
      if (view === 'front') {
        det += `<path d="M200,80 L200,436" stroke="${pip}" stroke-width="2.4"/>`;
        [112, 162, 212, 262, 312, 362, 410].forEach((y) => { det += `<circle cx="207" cy="${y + 1.4}" r="3.8" fill="#000" opacity=".3"/><circle cx="207" cy="${y}" r="3.6" fill="${dk(b, 0.55)}" stroke="${lt(b, 0.25)}" stroke-width=".8"/>`; });
        const pocket = (x) => `<path d="M${x},300 L${x + 58},300 L${x + 56},372 Q${x + 29},378 ${x + 2},372 Z" fill="${dk(b, 0.04)}" stroke="${pip}" stroke-width="2"/><path d="M${x + 2},314 L${x + 57},314" stroke="${dk(b, 0.4)}" stroke-width="1"/>`;
        det += pocket(126) + pocket(216);
        det += `<path d="M162,46 C168,74 232,74 238,46 L232,61 C226,84 174,84 168,61 Z" fill="${fab.fill}" stroke="${pip}" stroke-width="2"/>`;
      } else {
        det += `<path d="M162,46 C176,54 224,54 238,46 L232,61 C224,70 176,70 168,61 Z" fill="${fab.fill}" stroke="${pip}" stroke-width="2"/>`;
        det += `<path d="M98,150 Q200,162 302,150" fill="none" stroke="${pip}" stroke-width="2"/>`;
      }
      det += `<path d="M106,432 Q200,438 294,432" fill="none" stroke="${pip}" stroke-width="2.4"/>`;
    }

    // texture over body (slub, speckles, sheen)
    main += det;

    // sleeves
    let sleeves = '';
    if (hasSleeves) {
      sleeves += `<path d="${sl}" fill="${fab.fill}"/><path d="${sr}" fill="${fab.fill}"/>`;
      sleeves += `<path d="${sl}" fill="url(#${id}-sl)"/><path d="${sr}" fill="url(#${id}-sr)"/>`;
      // cuffs
      if (p.type === 'sweater') {
        defs += `<clipPath id="${id}-csl"><path d="${sl}"/><path d="${sr}"/></clipPath>`;
        let rb = `<g clip-path="url(#${id}-csl)"><rect x="40" y="370" width="320" height="40" fill="${dk(b, 0.08)}"/>`;
        for (let x = 40; x < 360; x += 4) rb += `<path d="M${x},370 V410" stroke="${dk(b, 0.3)}" stroke-width="1.3"/>`;
        sleeves += rb + `</g>`;
      } else {
        const c = p.type === 'jacket' ? p.accent : dk(b, 0.35);
        sleeves += `<path d="M61,380 L104,386 M339,380 L296,386" stroke="${c}" stroke-width="${p.type === 'jacket' ? 2.2 : 1.2}"/>`;
        sleeves += stitch('M61,386 L104,392 M339,386 L296,392', lt(b, 0.3), 0.8, 0.55);
      }
    }
    main += sleeves;

    // global textures + grain
    main += `<g clip-path="url(#${id}-call)">${fab.texture}<rect x="0" y="0" width="400" height="660" filter="url(#${id}-grain)" opacity="${p.fabric === 'velvet' ? 0.25 : grainO}"/></g>`;
    // edge definition
    main += `<path d="${body}" fill="none" stroke="#000" stroke-opacity=".18" stroke-width="1"/>`;
    if (hasSleeves) main += `<path d="${sl}" fill="none" stroke="#000" stroke-opacity=".2" stroke-width="1"/><path d="${sr}" fill="none" stroke="#000" stroke-opacity=".2" stroke-width="1"/>`;

    return { defs, svg: under + main + over };
  }

  KW.garmentSVG = function (p, opts = {}) {
    const id = 'g' + (++UID);
    const parts = garmentParts(p, opts, id);
    const shadow = opts.shadow !== false;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-30 0 460 660" width="460" height="660"><defs>${parts.defs}${shadowFilter(id + '-ds', opts.shadowOpacity || 0.24)}</defs><g ${shadow ? `filter="url(#${id}-ds)"` : ''}>${parts.svg}</g></svg>`;
  };

  /* ---------------- mannequin (for the try-on) ---------------- */
  // shares the garment coordinate system; viewBox extends above (head) and below (shalwar, chappals)
  KW.MANNEQUIN_VB = { x: -30, y: -110, w: 460, h: 1120 };
  KW.mannequinSVG = function () {
    const id = 'm' + (++UID);
    const skin = '#cdc4b6';
    const base = { type: 'kurta', fabric: 'khaddar', base: '#ece4d3', accent: '#d9cbb0', seed: 5 };
    const kurta = garmentParts(base, { view: 'front', hanger: false }, id + 'k');
    const shalwar = '#e6ddca';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-30 -110 460 1120" width="460" height="1120">
      <defs>${kurta.defs}
        <radialGradient id="${id}-head" cx="185" cy="-70" r="70" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${lt(skin, 0.35)}"/><stop offset="1" stop-color="${dk(skin, 0.12)}"/></radialGradient>
        ${lin(id + '-neck', 182, 0, 218, 0, [[0, dk(skin, 0.1), 1], [0.4, lt(skin, 0.15), 1], [1, dk(skin, 0.22), 1]])}
        ${lin(id + '-sh', 96, 0, 304, 0, [[0, '#fff', 0.2], [0.5, '#000', 0.02], [1, '#000', 0.16]])}
        ${blurFilter(id + '-gb', 9)}${grainFilter(id + '-gr')}
        <clipPath id="${id}-csh"><path d="M114,560 L286,560 C300,660 306,760 298,858 L262,872 Q242,880 222,870 L214,640 Q200,610 186,640 L178,870 Q158,880 138,872 L102,858 C94,760 100,660 114,560 Z"/></clipPath>
      </defs>
      <ellipse cx="200" cy="990" rx="150" ry="14" fill="#000" opacity=".16" filter="url(#${id}-gb)"/>
      <!-- shalwar -->
      <path d="M114,560 L286,560 C300,660 306,760 298,858 L262,872 Q242,880 222,870 L214,640 Q200,610 186,640 L178,870 Q158,880 138,872 L102,858 C94,760 100,660 114,560 Z" fill="${shalwar}"/>
      <g clip-path="url(#${id}-csh)">
        <rect x="80" y="540" width="240" height="360" fill="url(#${id}-sh)"/>
        ${[120, 140, 158, 176].map((x, i) => `<path d="M${x},610 Q${x + 6},${740} ${x + 22 + i * 2},866" fill="none" stroke="#000" stroke-opacity=".08" stroke-width="5"/>`).join('')}
        ${[230, 248, 266, 282].map((x, i) => `<path d="M${x},610 Q${x - 6},${740} ${x - 2 - i * 4},866" fill="none" stroke="#000" stroke-opacity=".08" stroke-width="5"/>`).join('')}
        <path d="M200,630 L200,870" stroke="#000" stroke-opacity=".12" stroke-width="2"/>
        <rect x="80" y="846" width="240" height="30" fill="#000" opacity=".06"/>
        <rect x="80" y="540" width="240" height="360" filter="url(#${id}-gr)" opacity=".35"/>
      </g>
      <!-- chappals -->
      <path d="M134,870 Q122,896 140,906 L180,906 Q192,900 186,872 Z" fill="${skin}"/>
      <path d="M128,898 L188,898 L190,912 Q160,918 126,912 Z" fill="#5e3a23"/>
      <path d="M136,880 Q158,872 182,882 L184,892 Q158,884 134,892 Z" fill="#7a4b2c"/>
      <path d="M266,870 Q278,896 260,906 L220,906 Q208,900 214,872 Z" fill="${skin}"/>
      <path d="M272,898 L212,898 L210,912 Q240,918 274,912 Z" fill="#5e3a23"/>
      <path d="M264,880 Q242,872 218,882 L216,892 Q242,884 266,892 Z" fill="#7a4b2c"/>
      <!-- hands -->
      <path d="M62,392 C56,420 60,448 74,454 C88,458 100,444 102,420 L104,398 Z" fill="${skin}"/>
      <path d="M338,392 C344,420 340,448 326,454 C312,458 300,444 298,420 L296,398 Z" fill="${dk(skin, 0.08)}"/>
      <!-- neck + head -->
      <path d="M183,-8 L217,-8 L222,64 L178,64 Z" fill="url(#${id}-neck)"/>
      <ellipse cx="200" cy="-52" rx="37" ry="47" fill="url(#${id}-head)"/>
      <path d="M176,-12 Q200,4 224,-12" fill="none" stroke="#000" stroke-opacity=".08" stroke-width="3"/>
      <!-- base kurta -->
      ${kurta.svg}
    </svg>`;
  };

  /* ---------------- accessories ---------------- */
  KW.khussaSVG = function (it) {
    const id = 'k' + (++UID);
    const b = it.base, g = it.accent;
    const one = (tx, ty, s, shade) => `<g transform="translate(${tx},${ty}) scale(${s})">
      <path d="M22,138 L22,84 C22,76 30,74 38,78 C66,92 98,100 130,98 C170,95 200,84 232,81 C262,78 284,70 300,54 C298,78 286,104 262,122 C242,136 220,144 194,146 L36,146 C26,146 22,144 22,138 Z" fill="${shade ? dk(b, 0.18) : b}"/>
      <path d="M40,82 C68,96 100,104 132,102 C150,101 166,98 180,94 C166,90 150,90 132,92 C100,94 70,88 40,82 Z" fill="${dk(b, 0.55)}"/>
      <path d="M18,140 L198,146 C232,146 258,136 272,122 L278,126 C262,144 234,156 198,156 L28,154 C20,154 16,148 18,140 Z" fill="#2a1a10"/>
      <path d="M30,140 L196,144" stroke="${g}" stroke-width="1.4" stroke-dasharray="3 2" opacity=".8"/>
      <path d="M200,92 C226,90 256,84 286,66" fill="none" stroke="${g}" stroke-width="2.2"/>
      <g fill="${g}">
        <circle cx="224" cy="112" r="9"/><circle cx="224" cy="112" r="4" fill="${b}"/>
        ${[0, 1, 2, 3, 4, 5].map((i) => { const a = i * Math.PI / 3; return `<ellipse cx="${r2(224 + Math.cos(a) * 15)}" cy="${r2(112 + Math.sin(a) * 15)}" rx="5" ry="2.6" transform="rotate(${r2(a * 57.3)} ${r2(224 + Math.cos(a) * 15)} ${r2(112 + Math.sin(a) * 15)})"/>`; }).join('')}
        <circle cx="178" cy="120" r="4"/><circle cx="262" cy="98" r="4"/><circle cx="150" cy="126" r="3"/>
        ${[60, 78, 96, 114].map((x) => `<circle cx="${x}" cy="128" r="2.4"/>`).join('')}
      </g>
      <path d="M150,112 C170,104 192,104 206,110" fill="none" stroke="${g}" stroke-width="1.6" stroke-dasharray="2 2"/>
      <path d="M22,84 L22,138" stroke="${g}" stroke-width="2"/>
    </g>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 330 210" width="330" height="210"><defs>${shadowFilter(id + '-ds', 0.22)}</defs>
      <g filter="url(#${id}-ds)">${one(18, 18, 0.92, true)}${one(4, 40, 0.98, false)}</g></svg>`;
  };

  KW.topiSVG = function (it) {
    const id = 't' + (++UID);
    const b = it.base, g = it.accent;
    let mirrors = '';
    for (let row = 0; row < 3; row++) {
      for (let i = 0; i < 9; i++) {
        const x = 38 + i * 15.5 + (row % 2) * 7, y = 74 + row * 20;
        if (x > 82 && x < 118 && y > 84) continue;
        mirrors += `<circle cx="${x}" cy="${y}" r="5.2" fill="${g}"/><circle cx="${x}" cy="${y}" r="3.2" fill="#d9dde2"/><circle cx="${x - 1}" cy="${y - 1}" r="1.1" fill="#fff"/>`;
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 170" width="200" height="170"><defs>${shadowFilter(id + '-ds', 0.25)}
        <clipPath id="${id}-c"><path fill-rule="evenodd" d="M28,140 L30,62 C30,44 62,36 100,36 C138,36 170,44 170,62 L172,140 Z M82,140 L82,104 C82,90 118,90 118,104 L118,140 Z"/></clipPath>
        ${lin(id + '-l', 28, 0, 172, 0, [[0, '#000', 0.3], [0.3, '#fff', 0.1], [0.7, '#000', 0], [1, '#000', 0.35]])}</defs>
      <g filter="url(#${id}-ds)">
        <path d="M82,140 L82,104 C82,90 118,90 118,104 L118,140 Z" fill="${dk(b, 0.55)}"/>
        <ellipse cx="100" cy="46" rx="70" ry="14" fill="${dk(b, 0.2)}"/>
        <g clip-path="url(#${id}-c)">
          <rect width="200" height="170" fill="${b}"/>
          <path d="M20,64 H180 M20,130 H180" stroke="${g}" stroke-width="4"/>
          <path d="M20,58 L180,58" stroke="${g}" stroke-width="1.4" stroke-dasharray="4 3"/>
          ${mirrors}
          ${[...Array(12)].map((_, i) => `<path d="M${30 + i * 13},136 l6,-8 l6,8" fill="none" stroke="${g}" stroke-width="1.6"/>`).join('')}
          <path d="M82,140 L82,104 C82,90 118,90 118,104 L118,140" fill="none" stroke="${g}" stroke-width="3"/>
          <rect width="200" height="170" fill="url(#${id}-l)"/>
        </g>
        <ellipse cx="100" cy="40" rx="70" ry="13" fill="${lt(b, 0.06)}" stroke="${g}" stroke-width="2"/>
        <ellipse cx="100" cy="40" rx="40" ry="6" fill="none" stroke="${g}" stroke-width="1.4" stroke-dasharray="3 3"/>
      </g></svg>`;
  };

  KW.potliSVG = function (it) {
    const id = 'p' + (++UID);
    const b = it.base, g = it.accent;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 170 220" width="170" height="220"><defs>${shadowFilter(id + '-ds', 0.24)}
        <radialGradient id="${id}-r" cx="70" cy="120" r="90" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity=".18"/><stop offset="1" stop-color="#000" stop-opacity=".25"/></radialGradient>
        <clipPath id="${id}-c"><path d="M50,78 C20,100 18,170 42,190 C70,208 100,208 128,190 C152,170 150,100 120,78 Z"/></clipPath></defs>
      <g filter="url(#${id}-ds)">
        <path d="M85,4 C70,20 60,40 58,72 M85,4 C100,20 110,40 112,72" fill="none" stroke="${g}" stroke-width="2.4"/>
        <path d="M50,78 C20,100 18,170 42,190 C70,208 100,208 128,190 C152,170 150,100 120,78 Z" fill="${b}"/>
        <g clip-path="url(#${id}-c)">
          ${[0, 1, 2, 3, 4].map((i) => `<path d="M10,${118 + i * 16} Q85,${128 + i * 16} 160,${118 + i * 16}" fill="none" stroke="${g}" stroke-width="${i === 2 ? 6 : 2}" opacity="${i === 2 ? 0.9 : 0.75}"/>`).join('')}
          ${[...Array(7)].map((_, i) => `<circle cx="${40 + i * 15}" cy="${152 + (i % 2) * 3}" r="2.8" fill="#f6efe0"/>`).join('')}
          <rect width="170" height="220" fill="url(#${id}-r)"/>
        </g>
        <path d="M54,80 C44,58 60,46 74,58 C80,44 92,44 98,58 C110,46 128,58 116,80 Z" fill="${lt(b, 0.08)}" stroke="${g}" stroke-width="2"/>
        <path d="M48,80 Q85,92 122,80" fill="none" stroke="${g}" stroke-width="4"/>
        <path d="M62,84 L54,140 M108,84 L118,146" stroke="${g}" stroke-width="2"/>
        <path d="M50,140 l4,22 l4,-22 Z M114,146 l4,22 l4,-22 Z" fill="${g}"/>
      </g></svg>`;
  };

  /* ---------------- landscapes ---------------- */
  function ridge(R, { base, amp, peaks = [], n = 200, rough = 0.5, sharp = true }) {
    const ph = [...Array(7)].map(() => R() * Math.PI * 2);
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const x = (i / n) * 1600;
      let y = base, a = amp, f = 1 / 260;
      for (let k = 0; k < 6; k++) {
        const s = Math.sin(x * f + ph[k]);
        y -= a * (sharp ? 1 - Math.abs(s) : (s + 1) / 2);
        a *= rough; f *= 2.05;
      }
      peaks.forEach((p) => { y -= p.h * Math.exp(-(((x - p.x) / p.w) ** 2)); });
      pts.push([x, y]);
    }
    return pts;
  }
  const poly = (pts, bottom = 1000) => `M0,${bottom} L` + pts.map(([x, y]) => `${r2(x)},${r2(y)}`).join(' L') + ` L1600,${bottom} Z`;

  function sceneNorth() {
    const R = rng(2026);
    let s = `<defs>
      ${lin('nsky', 0, 0, 0, 760, [[0, '#28304a', 1], [0.42, '#6b6a87', 1], [0.75, '#d49d7c', 1], [1, '#f1c9a1', 1]])}
      <radialGradient id="nsun" cx="1090" cy="520" r="260" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ffe6c4" stop-opacity=".95"/><stop offset=".18" stop-color="#ffd9b0" stop-opacity=".5"/><stop offset="1" stop-color="#ffd9b0" stop-opacity="0"/></radialGradient>
      ${lin('nmist', 0, 560, 0, 760, [[0, '#f3d3b5', 0], [0.5, '#f3d3b5', 0.55], [1, '#f3d3b5', 0]])}
      ${lin('nfloor', 0, 760, 0, 1000, [[0, '#3a3446', 1], [1, '#1d1a24', 1]])}
      ${grainFilter('ngr', 0.8, 0.35)}
    </defs>
    <rect width="1600" height="1000" fill="url(#nsky)"/>`;
    for (let i = 0; i < 70; i++) s += `<circle cx="${r2(R() * 1600)}" cy="${r2(R() * 300)}" r="${r2(0.6 + R() * 1.2)}" fill="#fff" opacity="${r2(0.2 + R() * 0.5)}"/>`;
    s += `<rect width="1600" height="1000" fill="url(#nsun)"/><circle cx="1090" cy="520" r="44" fill="#fff1dc"/>`;
    const layers = [
      { base: 560, amp: 120, col: '#b8b0c4', snow: 470, peaks: [{ x: 1180, h: 300, w: 150 }, { x: 420, h: 170, w: 120 }] },
      { base: 640, amp: 110, col: '#8a86a1', snow: 520, peaks: [{ x: 760, h: 170, w: 140 }] },
      { base: 700, amp: 80, col: '#5d5a74', snow: 0, peaks: [{ x: 260, h: 110, w: 160 }] },
      { base: 770, amp: 50, col: '#3a3647', snow: 0, peaks: [] },
    ];
    layers.forEach((L, li) => {
      const pts = ridge(R, { base: L.base, amp: L.amp, peaks: L.peaks, rough: 0.52 });
      s += `<path d="${poly(pts)}" fill="${L.col}"/>`;
      if (L.snow) {
        // snow cap: rock overlay shifted down where the ridge is low
        const ph1 = R() * 6, ph2 = R() * 6;
        const rock = pts.map(([x, y], i) => {
          const k = 0.32 + 0.18 * Math.sin(x / 90 + ph1) + 0.1 * Math.sin(x / 23 + ph2) + (i % 2 ? 0.12 : 0) * R();
          return [x, y + Math.max(0, L.snow - y) * k + 2];
        });
        s += `<path d="${poly(pts)}" fill="#f4efe8"/><path d="${poly(rock)}" fill="${L.col}"/>`;
        // shadow sides

      }
      if (li === 1) s += `<rect y="560" width="1600" height="200" fill="url(#nmist)"/>`;
    });
    // valley floor with houses and poplars
    s += `<path d="M0,800 Q400,770 800,790 T1600,780 L1600,1000 L0,1000 Z" fill="url(#nfloor)"/>`;
    for (let i = 0; i < 9; i++) {
      const x = 180 + i * 150 + R() * 60, y = 800 + R() * 20, w = 40 + R() * 30;
      s += `<rect x="${r2(x)}" y="${r2(y - 22)}" width="${r2(w)}" height="22" fill="#26222e"/><rect x="${r2(x + w * 0.3)}" y="${r2(y - 14)}" width="6" height="6" fill="#f6c27a" opacity="${r2(0.5 + R() * 0.5)}"/>`;
    }
    for (let c = 0; c < 7; c++) {
      const cx = 100 + c * 240 + R() * 80;
      for (let k = 0; k < 5; k++) {
        const x = cx + k * 16 + R() * 6, h = 90 + R() * 110, yb = 805 + R() * 20;
        s += `<ellipse cx="${r2(x)}" cy="${r2(yb - h / 2)}" rx="${r2(5 + R() * 4)}" ry="${r2(h / 2)}" fill="#1e1a24" opacity=".92"/>`;
      }
    }
    s += `<rect width="1600" height="1000" filter="url(#ngr)" opacity=".5"/>`;
    return s;
  }

  function sceneFog() {
    const R = rng(1999);
    const far = '#b4aba0', mid = '#a0968a';
    let s = `<defs>
      ${lin('fsky', 0, 0, 0, 1000, [[0, '#d9d3ca', 1], [0.6, '#cfc7bc', 1], [1, '#bfb6aa', 1]])}
      ${lin('ffog', 0, 380, 0, 760, [[0, '#ddd6cc', 0], [0.55, '#ddd6cc', 0.75], [1, '#ddd6cc', 0.2]])}
      ${lin('froad', 0, 700, 0, 1000, [[0, '#a59c90', 1], [1, '#7d756b', 1]])}
      <radialGradient id="flamp" r=".5"><stop offset="0" stop-color="#ffcf87" stop-opacity=".95"/><stop offset=".25" stop-color="#ffcf87" stop-opacity=".35"/><stop offset="1" stop-color="#ffcf87" stop-opacity="0"/></radialGradient>
      ${grainFilter('fgr', 0.75, 0.3)}
    </defs>
    <rect width="1600" height="1000" fill="url(#fsky)"/>`;
    // mosque silhouette (stylised)
    const m = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}"/>`;
    const dome = (cx, by, w, h) => `<path d="M${cx - w / 2},${by} C${cx - w / 2},${by - h * 0.7} ${cx - w * 0.12},${by - h * 0.82} ${cx},${by - h} C${cx + w * 0.12},${by - h * 0.82} ${cx + w / 2},${by - h * 0.7} ${cx + w / 2},${by} Z"/><rect x="${cx - 1.5}" y="${by - h - 24}" width="3" height="26"/>`;
    const minaret = (x, top, w) => `${m(x, top, w, 700 - top)}${m(x - 6, top + 90, w + 12, 8)}${m(x - 6, top + 210, w + 12, 8)}${dome(x + w / 2, top, w + 14, 40)}${m(x - 7, top - 4, w + 14, 6)}`;
    s += `<g fill="${far}" opacity=".85">${m(560, 590, 640, 110)}${m(790, 500, 180, 200)}${dome(880, 500, 200, 150)}${dome(700, 590, 110, 80)}${dome(1060, 590, 110, 80)}${minaret(520, 330, 26)}${minaret(1214, 330, 26)}${minaret(640, 430, 18)}${minaret(1102, 430, 18)}</g>`;
    s += `<rect width="1600" height="1000" fill="url(#ffog)"/>`;
    // tree line
    let trees = '';
    for (let i = 0; i < 60; i++) { const x = i * 28 + R() * 20, r = 26 + R() * 30, y = 700 - R() * 30; trees += `<circle cx="${r2(x)}" cy="${r2(y)}" r="${r2(r)}"/>`; }
    s += `<g fill="${mid}" opacity=".75">${trees}</g><rect y="640" width="1600" height="120" fill="#d6cfc4" opacity=".55"/>`;
    // road in perspective with lamps
    s += `<path d="M640,705 L960,705 L1460,1000 L140,1000 Z" fill="url(#froad)"/>`;
    s += `<path d="M800,712 L800,1000" stroke="#e8e1d4" stroke-width="4" stroke-dasharray="40 40" opacity=".55"/>`;
    for (let i = 0; i < 6; i++) {
      const t = i / 5, sc = 0.25 + t * 1.1;
      const yb = 706 + t * t * 290;
      [-1, 1].forEach((side) => {
        const x = 800 + side * (170 + t * 560);
        const h = 160 * sc;
        s += `<path d="M${r2(x)},${r2(yb)} L${r2(x)},${r2(yb - h)} L${r2(x - side * 22 * sc)},${r2(yb - h)}" stroke="#6f675d" stroke-width="${r2(3 * sc)}" fill="none" opacity="${r2(0.4 + t * 0.5)}"/>`;
        s += `<circle cx="${r2(x - side * 22 * sc)}" cy="${r2(yb - h + 4 * sc)}" r="${r2(70 * sc)}" fill="url(#flamp)"/>`;
      });
    }
    for (let i = 0; i < 9; i++) { const x = 300 + R() * 900, y = 160 + R() * 200; s += `<path d="M${r2(x)},${r2(y)} q7,-6 14,0 q7,-6 14,0" fill="none" stroke="#857c71" stroke-width="2" opacity=".6"/>`; }
    s += `<rect width="1600" height="1000" fill="#e7e1d7" opacity=".12"/><rect width="1600" height="1000" filter="url(#fgr)" opacity=".5"/>`;
    return s;
  }

  function sceneSnow() {
    const R = rng(77);
    let s = `<defs>
      ${lin('ssky', 0, 0, 0, 800, [[0, '#0b1426', 1], [0.6, '#1b2a48', 1], [1, '#3a4d72', 1]])}
      ${lin('sground', 0, 700, 0, 1000, [[0, '#b9c8dc', 1], [1, '#e9eff6', 1]])}
      <radialGradient id="smoon" cx="1220" cy="190" r="200" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#f3efe1" stop-opacity=".6"/><stop offset="1" stop-color="#f3efe1" stop-opacity="0"/></radialGradient>
      <radialGradient id="swin" r=".5"><stop offset="0" stop-color="#ffc56b" stop-opacity=".9"/><stop offset="1" stop-color="#ffc56b" stop-opacity="0"/></radialGradient>
      ${blurFilter('sblur', 14)}${grainFilter('sgr', 0.8, 0.3)}
    </defs>
    <rect width="1600" height="1000" fill="url(#ssky)"/><rect width="1600" height="1000" fill="url(#smoon)"/><circle cx="1220" cy="190" r="42" fill="#f4f0e4"/>`;
    for (let i = 0; i < 90; i++) s += `<circle cx="${r2(R() * 1600)}" cy="${r2(R() * 420)}" r="${r2(0.5 + R())}" fill="#fff" opacity="${r2(0.2 + R() * 0.6)}"/>`;
    const pine = (x, yb, h, col, snow) => {
      const w = h * 0.42;
      let d = '';
      for (let k = 0; k < 4; k++) {
        const t0 = k / 4, top = yb - h + t0 * h * 0.75, bw = w * (0.45 + t0 * 0.55);
        d += `M${r2(x)},${r2(top)} L${r2(x + bw / 2)},${r2(top + h * 0.38)} L${r2(x - bw / 2)},${r2(top + h * 0.38)} Z `;
      }
      let sn = '';
      if (snow) for (let k = 0; k < 4; k++) { const t0 = k / 4, top = yb - h + t0 * h * 0.75, bw = w * (0.45 + t0 * 0.55); sn += `M${r2(x - bw * 0.1)},${r2(top + h * 0.1)} L${r2(x + bw * 0.35)},${r2(top + h * 0.36)} `; }
      return `<path d="${d}" fill="${col}"/><rect x="${r2(x - 2)}" y="${r2(yb - h * 0.12)}" width="4" height="${r2(h * 0.12)}" fill="${col}"/>${snow ? `<path d="${sn}" stroke="#dfe8f2" stroke-width="${r2(Math.max(0.8, h / 140))}" stroke-linecap="round" opacity=".4" fill="none"/>` : ''}`;
    };
    const hills = [
      { base: 600, amp: 60, col: '#20304d', n: 90, h: [30, 60] },
      { base: 680, amp: 50, col: '#16233b', n: 70, h: [50, 95] },
    ];
    hills.forEach((H) => {
      const pts = ridge(R, { base: H.base, amp: H.amp, sharp: false, rough: 0.5 });
      s += `<path d="${poly(pts)}" fill="${H.col}"/>`;
      for (let i = 0; i < H.n; i++) {
        const idx = Math.floor(R() * pts.length);
        const [x, y] = pts[idx];
        s += pine(x, y + 6, H.h[0] + R() * (H.h[1] - H.h[0]), H.col, R() > 0.4);
      }
    });
    s += `<path d="M0,760 Q500,700 900,740 T1600,720 L1600,1000 L0,1000 Z" fill="url(#sground)"/>`;
    // cabin
    s += `<g transform="translate(360,690)">
      <circle cx="70" cy="40" r="120" fill="url(#swin)" opacity=".55"/>
      <rect x="0" y="20" width="150" height="70" fill="#2a2230"/>
      <path d="M-14,24 L75,-30 L164,24 Z" fill="#e7eef6"/><path d="M-14,24 L75,-30 L164,24 L156,30 L75,-20 L-6,30 Z" fill="#c2cfdf"/>
      <rect x="22" y="42" width="26" height="22" fill="#ffc56b"/><rect x="98" y="42" width="26" height="22" fill="#ffc56b"/>
      <rect x="64" y="50" width="22" height="40" fill="#18131c"/>
      <rect x="112" y="-16" width="14" height="30" fill="#2a2230"/>
      <g fill="#c8d2df" opacity=".35" filter="url(#sblur)"><circle cx="122" cy="-40" r="16"/><circle cx="134" cy="-80" r="22"/><circle cx="150" cy="-130" r="28"/></g>
    </g>`;
    s += pine(120, 980, 420, '#0b1322', true) + pine(1480, 1000, 480, '#0b1322', true) + pine(1330, 990, 300, '#0e182a', true);
    s += `<rect width="1600" height="1000" filter="url(#sgr)" opacity=".45"/>`;
    return s;
  }

  KW.sceneSVG = function (kind) {
    const body = kind === 'north' ? sceneNorth() : kind === 'fog' ? sceneFog() : sceneSnow();
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" width="1600" height="1000" preserveAspectRatio="xMidYMid slice">${body}</svg>`;
  };

  /* small ajrak tile for CSS backgrounds (footer letters) */
  KW.ajrakTileSVG = function (scale = 1) {
    const p = { fabric: 'ajrak', base: '#1d2a5c', accent: '#9e1f26' };
    const f = fabric(p, 'aj', rng(1));
    const s = 44 * 4;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${s * scale}" height="${s * scale}" viewBox="0 0 ${s} ${s}"><defs>${f.defs}</defs><rect width="${s}" height="${s}" fill="url(#aj-pat)"/></svg>`;
  };

  KW.svgURL = function (svg) {
    return URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  };
})();
