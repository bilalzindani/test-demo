// Everything that can be picked up. Weapon names are our own.
// dmg at the muzzle, falling to far x dmg at range r1; v muzzle speed; rpm; spread in degrees (hip / aimed); rec: kick up, kick side (degrees); ads seconds; load seconds (with a round in / empty)
export const GUNS = {
  pistol: { name: 'Corvin P.9', short: 'Corvin', cls: 'Pistol', ammo: '9mm', mag: 8, dmg: 27, far: 0.6, r0: 25, r1: 90, v: 350, rpm: 420, auto: 0, hip: 1.7, aim: 0.28, rec: [1.5, 0.45], ads: 0.16, load: [1.7, 2.1], move: 1.0, zoom: 1.18, loud: 130 },
  m1911: { name: 'Hallam .45', short: 'Hallam', cls: 'Pistol', ammo: '.45', mag: 7, dmg: 36, far: 0.55, r0: 22, r1: 80, v: 270, rpm: 360, auto: 0, hip: 1.9, aim: 0.3, rec: [2.1, 0.55], ads: 0.17, load: [1.7, 2.2], move: 1.0, zoom: 1.18, loud: 130 },
  smg: { name: 'Mercer Tube Gun', short: 'Mercer', cls: 'Submachine gun', ammo: '9mm', mag: 32, dmg: 25, far: 0.5, r0: 30, r1: 120, v: 380, rpm: 620, auto: 1, hip: 2.1, aim: 0.42, rec: [0.62, 0.34], ads: 0.21, load: [2.2, 2.8], move: 0.97, zoom: 1.2, loud: 140 },
  shotgun: { name: 'Beecher Side-by-Side', short: 'Beecher', cls: 'Shotgun', ammo: '12 bore', mag: 2, dmg: 15, far: 0.25, r0: 9, r1: 42, v: 390, rpm: 240, auto: 0, pellets: 9, choke: 2.0, hip: 1.2, aim: 0.4, rec: [4.2, 0.9], ads: 0.24, load: [2.7, 2.9], move: 0.95, zoom: 1.15, loud: 190 },
  akm: { name: 'Volkov 47', short: 'Volkov', cls: 'Assault rifle', ammo: '7.62', mag: 30, dmg: 36, far: 0.62, r0: 60, r1: 320, v: 715, rpm: 590, auto: 1, hip: 2.6, aim: 0.2, rec: [0.98, 0.46], ads: 0.27, load: [2.5, 3.2], move: 0.92, zoom: 1.3, loud: 240 },
  l1a1: { name: 'Redgrave SLR', short: 'Redgrave', cls: 'Battle rifle', ammo: '.303', mag: 20, dmg: 49, far: 0.7, r0: 90, r1: 420, v: 820, rpm: 400, auto: 0, hip: 2.9, aim: 0.11, rec: [1.75, 0.5], ads: 0.31, load: [2.6, 3.3], move: 0.9, zoom: 1.4, loud: 260 },
  rifle: { name: 'Lockyer Marksman', short: 'Lockyer', cls: 'Sniper rifle', ammo: '.303', mag: 5, dmg: 86, far: 0.8, r0: 150, r1: 600, v: 850, rpm: 46, auto: 0, bolt: 1.15, hip: 4.0, aim: 0.03, rec: [3.4, 0.5], ads: 0.36, load: [3.0, 3.6], move: 0.89, zoom: 4.5, scope: 1, loud: 280 },
};
export const MELEE = { fists: { name: 'Bare hands', dmg: 18, reach: 1.5, t: 0.55 }, crowbar: { name: 'Crowbar', dmg: 45, reach: 1.8, t: 0.75 }, hatchet: { name: 'Hatchet', dmg: 52, reach: 1.65, t: 0.7 }, machete: { name: 'Machete', dmg: 55, reach: 1.85, t: 0.7 }, bat: { name: 'Bat', dmg: 48, reach: 2.0, t: 0.8 } };
export const AMMO = { '9mm': { box: 30, w: 0.35 }, '.45': { box: 21, w: 0.4 }, '12 bore': { box: 8, w: 1.2 }, '7.62': { box: 30, w: 0.5 }, '.303': { box: 15, w: 0.6 } };
export const USE = { bandage: { name: 'Bandage', t: 3.2, hp: 20, cap: 80, w: 3 }, medbox: { name: 'First aid box', t: 6.0, hp: 100, cap: 100, w: 12 } };
export const THROW = { grenade: { name: 'Stick grenade', w: 8 }, smoke: { name: 'Smoke pot', w: 8 } };
export const GEAR = { vest1: { name: 'Canvas vest', slot: 'vest', lv: 1, dur: 60, cut: 0.28 }, vest2: { name: 'Steel-plate vest', slot: 'vest', lv: 2, dur: 110, cut: 0.42 }, helmet1: { name: 'Steel helmet', slot: 'helmet', lv: 1, dur: 70, cut: 0.45 }, pack1: { name: 'Haversack', slot: 'pack', lv: 1, cap: 90 } };
export const CARRY = 70;

export function itemName(k) { return GUNS[k]?.name || MELEE[k]?.name || USE[k]?.name || THROW[k]?.name || GEAR[k]?.name || (AMMO[k] ? k + ' rounds' : k); }
// what lies where: weights by the kind of place
const T = {
  house: [['pistol', 10], ['m1911', 11], ['smg', 13], ['shotgun', 12], ['akm', 6], ['l1a1', 3.5], ['rifle', 2.5], ['bandage', 15], ['medbox', 4], ['vest1', 7], ['helmet1', 5], ['pack1', 6], ['grenade', 3], ['smoke', 3], ['crowbar', 3], ['hatchet', 3], ['bat', 3], ['ammo', 14]],
  mil: [['pistol', 3], ['m1911', 4], ['smg', 13], ['shotgun', 6], ['akm', 16], ['l1a1', 13], ['rifle', 9], ['bandage', 9], ['medbox', 6], ['vest1', 5], ['vest2', 7], ['helmet1', 9], ['pack1', 4], ['grenade', 8], ['smoke', 4], ['machete', 2], ['ammo', 14]],
  med: [['bandage', 40], ['medbox', 28], ['vest1', 5], ['pack1', 8], ['pistol', 6], ['ammo', 6]],
};
export function rollLoot(kind, rng) { const L = T[kind] || T.house, s = L.reduce((a, b) => a + b[1], 0); let r = rng.next() * s; for (const [k, w] of L) if ((r -= w) <= 0) { if (k === 'ammo') { const a = rng.pick(['9mm', '9mm', '.45', '12 bore', '7.62', '7.62', '.303']); return { k: a, n: AMMO[a].box }; } return { k, n: k === 'bandage' ? rng.i(1, 3) : 1 }; } return { k: 'bandage', n: 1 }; }
export const kindOf = (k) => GUNS[k] ? 'gun' : MELEE[k] ? 'melee' : AMMO[k] ? 'ammo' : USE[k] ? 'use' : THROW[k] ? 'throw' : GEAR[k] ? 'gear' : '';
export const weightOf = (k, n = 1) => (AMMO[k]?.w || USE[k]?.w || THROW[k]?.w || 0) * n;
