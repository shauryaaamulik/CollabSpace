/** A small spreadsheet formula evaluator. It parses the input itself and never uses eval. */

export const COLS = 26;
export const ROWS = 100;

export type Value = number | string;
type Cells = (ref: string) => string;

export const cellRef = (col: number, row: number) => String.fromCharCode(65 + col) + (row + 1);

class FormulaError extends Error {}
const err = (code: string): never => {
  throw new FormulaError(code);
};

const TOKEN = /\s*(?:(\d+(?:\.\d+)?)|("[^"]*")|([A-Za-z]+\d+)|([A-Za-z]+)|(<=|>=|<>|[-+*/^(),:=<>]))/y;
type Token = { t: "num" | "str" | "ref" | "name" | "op"; v: string };

function tokenize(src: string): Token[] {
  const out: Token[] = [];
  const kinds = ["num", "str", "ref", "name", "op"] as const;
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < src.length) {
    if (!src.slice(TOKEN.lastIndex).trim()) break;
    const m = TOKEN.exec(src) ?? err("#ERR");
    const i = m.slice(1).findIndex((g) => g !== undefined);
    out.push({ t: kinds[i], v: m[i + 1] });
  }
  return out;
}

function parseRef(ref: string): [number, number] {
  const m = /^([A-Z])(\d+)$/.exec(ref.toUpperCase()) ?? err("#REF");
  const col = m[1].charCodeAt(0) - 65;
  const row = Number(m[2]) - 1;
  if (row < 0 || row >= ROWS) err("#REF");
  return [col, row];
}

const num = (v: Value): number => {
  if (typeof v === "number") return v;
  if (v === "") return 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : err("#VALUE");
};

export function createEvaluator(raw: Cells) {
  const memo = new Map<string, Value>();
  const visiting = new Set<string>();

  /** The value of a cell, throwing FormulaError so errors propagate to dependents. */
  function cell(ref: string): Value {
    const cached = memo.get(ref);
    if (cached !== undefined) return cached;
    if (visiting.has(ref)) err("#CYCLE");
    visiting.add(ref);
    try {
      const text = raw(ref);
      let value: Value = text;
      if (text.startsWith("=")) value = formula(text.slice(1));
      else if (text.trim() !== "" && Number.isFinite(Number(text))) value = Number(text);
      memo.set(ref, value);
      return value;
    } finally {
      visiting.delete(ref);
    }
  }

  function formula(src: string): Value {
    if (src.length > 500) err("#ERR");
    const tokens = tokenize(src);
    let pos = 0;
    const peek = () => tokens[pos]?.v;
    const next = () => tokens[pos++] ?? err("#ERR");
    const expect = (v: string) => {
      if (next().v !== v) err("#ERR");
    };

    function comparison(): Value {
      const left = additive();
      const op = peek();
      if (!op || !["=", "<>", "<", ">", "<=", ">="].includes(op)) return left;
      pos++;
      const right = additive();
      const [a, b] = typeof left === "string" || typeof right === "string" ? [String(left), String(right)] : [left, right];
      const result = { "=": a === b, "<>": a !== b, "<": a < b, ">": a > b, "<=": a <= b, ">=": a >= b }[op];
      return result ? 1 : 0;
    }
    function additive(): Value {
      let v = term();
      while (peek() === "+" || peek() === "-") {
        const op = next().v;
        const r = num(term());
        v = op === "+" ? num(v) + r : num(v) - r;
      }
      return v;
    }
    function term(): Value {
      let v = power();
      while (peek() === "*" || peek() === "/") {
        const op = next().v;
        const r = num(power());
        if (op === "/" && r === 0) err("#DIV/0");
        v = op === "*" ? num(v) * r : num(v) / r;
      }
      return v;
    }
    function power(): Value {
      const v = unary();
      if (peek() !== "^") return v;
      pos++;
      return num(v) ** num(power());
    }
    function unary(): Value {
      if (peek() === "-") {
        pos++;
        return -num(unary());
      }
      return primary();
    }
    function primary(): Value {
      const tok = next();
      if (tok.t === "num") return Number(tok.v);
      if (tok.t === "str") return tok.v.slice(1, -1);
      if (tok.t === "ref") {
        const [c, r] = parseRef(tok.v);
        return cell(cellRef(c, r));
      }
      if (tok.t === "name") return call(tok.v.toUpperCase());
      if (tok.v === "(") {
        const v = comparison();
        expect(")");
        return v;
      }
      return err("#ERR");
    }
    /** One function argument: either a range (many values) or an expression. */
    function argument(): Value[] {
      if (tokens[pos]?.t === "ref" && tokens[pos + 1]?.v === ":") {
        const [c1, r1] = parseRef(next().v);
        pos++;
        const end = next();
        const [c2, r2] = parseRef(end.v);
        const out: Value[] = [];
        for (let r = Math.min(r1, r2); r <= Math.max(r1, r2); r++)
          for (let c = Math.min(c1, c2); c <= Math.max(c1, c2); c++) out.push(cell(cellRef(c, r)));
        return out;
      }
      return [comparison()];
    }
    function call(name: string): Value {
      expect("(");
      const args: Value[][] = [];
      if (peek() !== ")") {
        do args.push(argument());
        while (peek() === "," && ++pos);
      }
      expect(")");
      const all = args.flat();
      const numbers = all.filter((v): v is number => typeof v === "number");
      switch (name) {
        case "SUM":
          return numbers.reduce((a, b) => a + b, 0);
        case "AVERAGE":
          return numbers.length ? numbers.reduce((a, b) => a + b, 0) / numbers.length : err("#DIV/0");
        case "MIN":
          return numbers.length ? Math.min(...numbers) : 0;
        case "MAX":
          return numbers.length ? Math.max(...numbers) : 0;
        case "COUNT":
          return numbers.length;
        case "ROUND": {
          const factor = 10 ** num(all[1] ?? 0);
          return Math.round(num(all[0] ?? err("#ERR")) * factor) / factor;
        }
        case "IF":
          if (all.length !== 3) err("#ERR");
          return num(all[0]) ? all[1] : all[2];
        default:
          return err("#NAME");
      }
    }

    const result = comparison();
    if (pos !== tokens.length) err("#ERR");
    if (typeof result === "number" && !Number.isFinite(result)) err("#NUM");
    return result;
  }

  /** What to show in a cell. */
  return function display(ref: string): string {
    try {
      const v = cell(ref);
      return typeof v === "number" ? String(Math.round(v * 1e10) / 1e10) : v;
    } catch (e) {
      return e instanceof FormulaError ? e.message : "#ERR";
    }
  };
}
