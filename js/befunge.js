// A built-in Befunge-93: a two-dimensional language where the program counter moves over a grid
// of characters. The grid is 80×25 as in the standard, and grows if the program is bigger.
// & reads a number and ~ a character from the terminal.

class BefungeError extends Error {}

export async function runBefunge({ files, entry, io }) {
  const lines = (files[entry] ?? "").replace(/\r/g, "").split("\n");
  const W = Math.max(80, ...lines.map((l) => l.length)), H = Math.max(25, lines.length);
  const grid = Array.from({ length: H }, (_, y) => { const row = new Int32Array(W).fill(32); const l = lines[y] || ""; for (let x = 0; x < l.length; x++) row[x] = l.charCodeAt(x); return row; });
  const stack = [];
  const pop = () => (stack.length ? stack.pop() : 0);
  let x = 0, y = 0, dx = 1, dy = 0, str = false, out = "";
  const flush = () => { if (out) { io.out(out); out = ""; } };
  let inBuf = "", eof = false;
  async function readChar() {
    while (!inBuf && !eof) { flush(); const l = await io.input(""); if (l == null) eof = true; else inBuf = l + "\n"; }
    if (!inBuf) return -1;
    const c = inBuf.codePointAt(0); inBuf = inBuf.slice(String.fromCodePoint(c).length); return c;
  }
  async function readNum() {
    for (;;) {
      while (!inBuf && !eof) { flush(); const l = await io.input(""); if (l == null) eof = true; else inBuf = l + "\n"; }
      if (!inBuf) return -1;
      const m = /^[^\d-]*(-?\d+)/.exec(inBuf);
      if (m) { inBuf = inBuf.slice(m[0].length); return Number(m[1]) | 0; }
      inBuf = "";
    }
  }
  let rng = Math.random;
  try {
    for (let steps = 0; ; steps++) {
      if ((steps & 0xfffff) === 0 && steps) { flush(); await new Promise((r) => setTimeout(r, 0)); }
      const c = grid[y][x];
      if (str) { if (c === 34) str = false; else stack.push(c); }
      else switch (c) {
        case 32: break;
        case 43: { const b = pop(), a = pop(); stack.push((a + b) | 0); break; }
        case 45: { const b = pop(), a = pop(); stack.push((a - b) | 0); break; }
        case 42: { const b = pop(), a = pop(); stack.push(Math.imul(a, b)); break; }
        case 47: { const b = pop(), a = pop(); stack.push(b === 0 ? 0 : Math.trunc(a / b)); break; }
        case 37: { const b = pop(), a = pop(); stack.push(b === 0 ? 0 : a % b); break; }
        case 33: stack.push(pop() === 0 ? 1 : 0); break; // !
        case 96: { const b = pop(), a = pop(); stack.push(a > b ? 1 : 0); break; } // `
        case 62: dx = 1; dy = 0; break; case 60: dx = -1; dy = 0; break; // > <
        case 94: dx = 0; dy = -1; break; case 118: dx = 0; dy = 1; break; // ^ v
        case 63: { const d = Math.floor(rng() * 4); [dx, dy] = [[1, 0], [-1, 0], [0, 1], [0, -1]][d]; break; } // ?
        case 95: if (pop() === 0) { dx = 1; dy = 0; } else { dx = -1; dy = 0; } break; // _
        case 124: if (pop() === 0) { dx = 0; dy = 1; } else { dx = 0; dy = -1; } break; // |
        case 34: str = true; break; // "
        case 58: { const v = pop(); stack.push(v, v); break; } // :
        case 92: { const b = pop(), a = pop(); stack.push(b, a); break; } // \
        case 36: pop(); break; // $
        case 46: out += pop() + " "; break; // .
        case 44: out += String.fromCodePoint(Math.max(0, pop()) % 0x110000); break; // ,
        case 35: x = (x + dx + W) % W; y = (y + dy + H) % H; break; // #
        case 103: { const gy = pop(), gx = pop(); stack.push(gx >= 0 && gy >= 0 && gx < W && gy < H ? grid[gy][gx] : 0); break; } // g
        case 112: { const py = pop(), px = pop(), v = pop(); if (px >= 0 && py >= 0 && px < W && py < H) grid[py][px] = v; break; } // p
        case 38: stack.push(await readNum()); break; // &
        case 126: stack.push(await readChar()); break; // ~
        case 64: flush(); return 0; // @
        default:
          if (c >= 48 && c <= 57) stack.push(c - 48);
          else throw new BefungeError(`Unknown instruction '${String.fromCharCode(c)}' at column ${x + 1}, line ${y + 1}`);
      }
      if (out.length > 4096) flush();
      x = (x + dx + W) % W; y = (y + dy + H) % H;
    }
  } catch (e) {
    flush();
    if (e instanceof BefungeError) { io.err(e.message + "\n"); return 1; }
    throw e;
  }
}
