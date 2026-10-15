/**
 * Maze generator with a solver. A maze is a perfect maze (a spanning tree of the cell grid),
 * so there is exactly one route between any two cells. Start is a gap in the top wall above the
 * first cell, finish a gap in the bottom wall below the last cell. `verifyMaze` proves it.
 */
import { seededRng, verification, type Verification } from "./rng";

export type Maze = {
  cols: number;
  rows: number;
  /** right[r][c]: wall on the right side of cell (r,c). */
  right: boolean[][];
  /** down[r][c]: wall on the bottom side of cell (r,c). */
  down: boolean[][];
};

export function generateMaze(seed: string, cols: number, rows: number): Maze {
  const rng = seededRng(seed);
  const right = Array.from({ length: rows }, () => Array<boolean>(cols).fill(true));
  const down = Array.from({ length: rows }, () => Array<boolean>(cols).fill(true));
  const seen = Array.from({ length: rows }, () => Array<boolean>(cols).fill(false));
  const stack: [number, number][] = [[0, 0]];
  seen[0][0] = true;
  while (stack.length) {
    const [r, c] = stack[stack.length - 1];
    const opts: [number, number, "r" | "l" | "d" | "u"][] = [];
    if (c + 1 < cols && !seen[r][c + 1]) opts.push([r, c + 1, "r"]);
    if (c > 0 && !seen[r][c - 1]) opts.push([r, c - 1, "l"]);
    if (r + 1 < rows && !seen[r + 1][c]) opts.push([r + 1, c, "d"]);
    if (r > 0 && !seen[r - 1][c]) opts.push([r - 1, c, "u"]);
    if (!opts.length) {
      stack.pop();
      continue;
    }
    const [nr, nc, dir] = opts[Math.floor(rng() * opts.length)];
    if (dir === "r") right[r][c] = false;
    if (dir === "l") right[nr][nc] = false;
    if (dir === "d") down[r][c] = false;
    if (dir === "u") down[nr][nc] = false;
    seen[nr][nc] = true;
    stack.push([nr, nc]);
  }
  return { cols, rows, right, down };
}

function open(m: Maze, r: number, c: number): [number, number][] {
  const out: [number, number][] = [];
  if (c + 1 < m.cols && !m.right[r][c]) out.push([r, c + 1]);
  if (c > 0 && !m.right[r][c - 1]) out.push([r, c - 1]);
  if (r + 1 < m.rows && !m.down[r][c]) out.push([r + 1, c]);
  if (r > 0 && !m.down[r - 1][c]) out.push([r - 1, c]);
  return out;
}

/** Shortest route from the first cell (top-left) to the last cell (bottom-right), or null. */
export function solveMaze(m: Maze): [number, number][] | null {
  const key = (r: number, c: number) => r * m.cols + c;
  const prev = new Map<number, number>();
  const queue: [number, number][] = [[0, 0]];
  prev.set(key(0, 0), -1);
  while (queue.length) {
    const [r, c] = queue.shift()!;
    if (r === m.rows - 1 && c === m.cols - 1) {
      const path: [number, number][] = [];
      let k = key(r, c);
      while (k !== -1) {
        path.push([Math.floor(k / m.cols), k % m.cols]);
        k = prev.get(k)!;
      }
      return path.reverse();
    }
    for (const [nr, nc] of open(m, r, c)) {
      if (prev.has(key(nr, nc))) continue;
      prev.set(key(nr, nc), key(r, c));
      queue.push([nr, nc]);
    }
  }
  return null;
}

/** Counts simple routes start->finish, stopping at 2. A perfect maze has exactly 1. */
export function countRoutes(m: Maze, limit = 2): number {
  let found = 0;
  const visited = new Set<number>();
  const walk = (r: number, c: number) => {
    if (found >= limit) return;
    if (r === m.rows - 1 && c === m.cols - 1) {
      found++;
      return;
    }
    visited.add(r * m.cols + c);
    for (const [nr, nc] of open(m, r, c)) {
      if (!visited.has(nr * m.cols + nc)) walk(nr, nc);
    }
    visited.delete(r * m.cols + c);
  };
  walk(0, 0);
  return found;
}

export function verifyMaze(m: Maze): Verification {
  const path = solveMaze(m);
  const routes = countRoutes(m);
  let passages = 0;
  for (let r = 0; r < m.rows; r++)
    for (let c = 0; c < m.cols; c++) {
      if (c + 1 < m.cols && !m.right[r][c]) passages++;
      if (r + 1 < m.rows && !m.down[r][c]) passages++;
    }
  const checks = [
    { id: "maze_solvable", pass: path !== null, detail: path ? `route of ${path.length} cells` : "no route from start to finish" },
    { id: "maze_one_solution", pass: routes === 1, detail: `routes=${routes}` },
    { id: "maze_no_closed_loops", pass: passages === m.cols * m.rows - 1, detail: `passages=${passages} cells=${m.cols * m.rows}` },
  ];
  return verification(checks);
}

export type { Verification };

export type MazeLayout = { ox: number; oy: number; cell: number; wall?: number };

/** Thin-wall maze as SVG shapes. Gap in the top wall over cell (0,0) and the bottom wall under the last cell. */
export function mazeShapes(m: Maze, lay: MazeLayout, opts: { solution?: boolean; labels?: boolean } = {}): string[] {
  const { ox, oy, cell } = lay;
  const w = lay.wall ?? 2.5;
  const line = (x1: number, y1: number, x2: number, y2: number) =>
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#111" stroke-width="${w}"/>`;
  const out: string[] = [];
  out.push(line(ox + cell, oy, ox + m.cols * cell, oy));
  out.push(line(ox, oy + m.rows * cell, ox + (m.cols - 1) * cell, oy + m.rows * cell));
  out.push(line(ox, oy, ox, oy + m.rows * cell));
  out.push(line(ox + m.cols * cell, oy, ox + m.cols * cell, oy + m.rows * cell));
  for (let r = 0; r < m.rows; r++)
    for (let c = 0; c < m.cols; c++) {
      if (m.right[r][c] && c < m.cols - 1) out.push(line(ox + (c + 1) * cell, oy + r * cell, ox + (c + 1) * cell, oy + (r + 1) * cell));
      if (m.down[r][c] && r < m.rows - 1) out.push(line(ox + c * cell, oy + (r + 1) * cell, ox + (c + 1) * cell, oy + (r + 1) * cell));
    }
  if (opts.solution) {
    const path = solveMaze(m) ?? [];
    const pts: [number, number][] = [[ox + cell / 2, oy - cell / 2], ...path.map(([r, c]) => [ox + c * cell + cell / 2, oy + r * cell + cell / 2] as [number, number]), [ox + (m.cols - 1) * cell + cell / 2, oy + m.rows * cell + cell / 2]];
    for (let i = 1; i < pts.length; i++) {
      out.push(`<line x1="${pts[i - 1][0]}" y1="${pts[i - 1][1]}" x2="${pts[i][0]}" y2="${pts[i][1]}" stroke="#c00" stroke-width="${Math.max(1.5, Math.min(3, cell / 8))}"/>`);
    }
  }
  if (opts.labels === false) return out;
  // Start and finish markers: an arrow-like triangle plus a label, outside the walls.
  const sx = ox + cell / 2;
  const fx = ox + (m.cols - 1) * cell + cell / 2;
  out.push(
    `<path d="M ${sx - 8} ${oy - 22} L ${sx + 8} ${oy - 22} L ${sx} ${oy - 8} Z" fill="#111" stroke="#111" stroke-width="1"/>`,
    `<text x="${sx + 14}" y="${oy - 10}" font-family="Helvetica,sans-serif" font-size="14" fill="#111">START</text>`,
    `<path d="M ${fx - 8} ${oy + m.rows * cell + 8} L ${fx + 8} ${oy + m.rows * cell + 8} L ${fx} ${oy + m.rows * cell + 22} Z" fill="#111" stroke="#111" stroke-width="1"/>`,
    `<text x="${fx - 14}" y="${oy + m.rows * cell + 36}" text-anchor="end" font-family="Helvetica,sans-serif" font-size="14" fill="#111">FINISH</text>`,
  );
  return out;
}
