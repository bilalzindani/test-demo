import type * as THREE from 'three';
import type { Selection } from '../../data/types';
import { SHELF_SPEC, shelvingDimensions } from '../../data/madeToMeasure';
import { box, group } from './geometry';
import type { Finish, Vec3 } from './geometry';
import type { FinishLibrary } from './finishes';

/**
 * Open grid shelving built like the real thing: full-height side panels, top/bottom/shelf boards
 * between them, short dividers between the boards, recessed plinth. No overlapping faces.
 */
export async function buildShelving(sel: Selection, lib: FinishLibrary): Promise<THREE.Group> {
  const { width: W, depth: D, height: H } = shelvingDimensions(sel);
  const cols = Number(sel.columns);
  const rows = Number(sel.rows);
  const { cellWidth, cellHeight, board: b, plinth } = SHELF_SPEC;
  const finish: Finish = sel.finish === 'white' ? await lib.lacquer('#f1eee8') : await lib.wood(sel.finish);
  const parts: THREE.Object3D[] = [];
  const edge = 0.0015; // eased edges, like real furniture board
  const add = (name: string, min: Vec3, max: Vec3, grain: 'x' | 'y', i = 0) =>
    parts.push(box(name, min, max, finish, { radius: edge, segments: 1, grain, uvOffset: [i * 0.173, i * 0.311] }));

  const back = -D / 2;
  const front = D / 2;
  // Side panels: floor to top.
  add('side-left', [-W / 2, 0, back], [-W / 2 + b, H, front], 'y', 1);
  add('side-right', [W / 2 - b, 0, back], [W / 2, H, front], 'y', 2);
  // Plinth, recessed 3 cm.
  add('plinth', [-W / 2 + b, 0, back + 0.02], [W / 2 - b, plinth, front - 0.03], 'x', 3);
  // Horizontal boards between the side panels.
  for (let r = 0; r <= rows; r++) {
    const y = plinth + r * (cellHeight + b);
    add(`board-${r}`, [-W / 2 + b, y, back], [W / 2 - b, y + b, front], 'x', 4 + r);
  }
  // Dividers between consecutive boards.
  for (let c = 1; c < cols; c++) {
    const x = -W / 2 + c * (cellWidth + b);
    for (let r = 0; r < rows; r++) {
      const y = plinth + b + r * (cellHeight + b);
      add(`divider-${c}-${r}`, [x, y, back], [x + b, y + cellHeight, front], 'y', 10 + c * 7 + r);
    }
  }
  return group('shelving', parts);
}
