/**
 * Import a neocore-online `RAIL` constant back into Railbird.
 *
 * Accepts what `toRailSnippet` writes, or what is in neocore's
 * `lib/splat-rail.ts`: either the whole declaration
 * (`const RAIL: { keys: Key[]; fov: number } = { … }`) or just the object
 * literal. The literal is read by a small parser for JavaScript object
 * literals — objects, arrays, numbers, quoted strings, true/false/null,
 * comments, trailing commas — and never evaluated: pasted text runs no code.
 */

import {
  DEFAULT_RAIL_FOV,
  type ControlPointData,
  type KeyAnchor,
  type RailData,
  type Vec3Tuple,
} from "@/systems/camera-rail";

export class RailImportError extends Error {}

// ---------------------------------------------------------------------------
// Object-literal parser
// ---------------------------------------------------------------------------

type Literal = number | string | boolean | null | Literal[] | { [key: string]: Literal };

/** Line and column of an offset, for error messages. */
function where(text: string, offset: number): string {
  const before = text.slice(0, offset).split("\n");
  return `line ${before.length}, column ${before[before.length - 1].length + 1}`;
}

function parseLiteral(text: string, start: number): Literal {
  let i = start;

  const fail = (message: string): never => {
    throw new RailImportError(`${message} (${where(text, i)})`);
  };

  function skipSpaceAndComments() {
    for (;;) {
      while (i < text.length && /\s/.test(text[i])) i++;
      if (text.startsWith("//", i)) {
        while (i < text.length && text[i] !== "\n") i++;
      } else if (text.startsWith("/*", i)) {
        const end = text.indexOf("*/", i + 2);
        if (end === -1) fail("Unclosed comment");
        i = end + 2;
      } else {
        return;
      }
    }
  }

  function parseString(): string {
    const quote = text[i++];
    let out = "";
    while (i < text.length && text[i] !== quote) {
      if (text[i] === "\n") fail("Unterminated string");
      if (text[i] === "\\") {
        const next = text[i + 1];
        const hex = next === "u" ? /^[0-9a-f]{4}/i.exec(text.slice(i + 2)) : null;
        if (hex) {
          out += String.fromCharCode(parseInt(hex[0], 16));
          i += 6;
          continue;
        }
        const escapes: Record<string, string> = { n: "\n", t: "\t", r: "\r", "0": "\0" };
        out += escapes[next] ?? next;
        i += 2;
      } else {
        out += text[i++];
      }
    }
    if (i >= text.length) fail("Unterminated string");
    i++;
    return out;
  }

  function parseNumber(): number {
    const match = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(text.slice(i));
    if (!match) fail("Expected a number");
    i += match![0].length;
    return Number(match![0]);
  }

  function parseKey(): string {
    if (text[i] === "'" || text[i] === '"') return parseString();
    const match = /^[A-Za-z_$][\w$]*/.exec(text.slice(i));
    if (!match) fail("Expected a property name");
    i += match![0].length;
    return match![0];
  }

  function parseValue(): Literal {
    skipSpaceAndComments();
    const c = text[i];
    if (c === "{") return parseObject();
    if (c === "[") return parseArray();
    if (c === "'" || c === '"') return parseString();
    if (c === "-" || c === "+" || c === "." || (c >= "0" && c <= "9")) return parseNumber();
    for (const [word, value] of [["true", true], ["false", false], ["null", null]] as const) {
      if (text.startsWith(word, i) && !/[\w$]/.test(text[i + word.length] ?? "")) {
        i += word.length;
        return value;
      }
    }
    return fail(
      c === undefined ? "Unexpected end of input" : `Unexpected "${c}": only plain values can be imported`
    );
  }

  function parseArray(): Literal[] {
    i++; // [
    const items: Literal[] = [];
    for (;;) {
      skipSpaceAndComments();
      if (text[i] === "]") {
        i++;
        return items;
      }
      items.push(parseValue());
      skipSpaceAndComments();
      if (text[i] === ",") i++;
      else if (text[i] !== "]") fail('Expected "," or "]"');
    }
  }

  function parseObject(): { [key: string]: Literal } {
    i++; // {
    const object: { [key: string]: Literal } = {};
    for (;;) {
      skipSpaceAndComments();
      if (text[i] === "}") {
        i++;
        return object;
      }
      const key = parseKey();
      skipSpaceAndComments();
      if (text[i] !== ":") fail(`Expected ":" after "${key}"`);
      i++;
      object[key] = parseValue();
      skipSpaceAndComments();
      if (text[i] === ",") i++;
      else if (text[i] !== "}") fail('Expected "," or "}"');
    }
  }

  return parseValue();
}

/**
 * Where the RAIL object literal starts: after `RAIL … =` when the paste is a
 * declaration (skipping its `{ keys: Key[]; fov: number }` type), else at the
 * first `{`.
 */
function findRailLiteral(text: string): number {
  const declaration = /\bRAIL\b[^=]*=/.exec(text);
  const from = declaration ? declaration.index + declaration[0].length : 0;
  const start = text.indexOf("{", from);
  if (start === -1) throw new RailImportError("No RAIL object found: expected `{ keys: [...], fov }`");
  return start;
}

// ---------------------------------------------------------------------------
// RAIL → RailData
// ---------------------------------------------------------------------------

function isRecord(value: Literal): value is { [key: string]: Literal } {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readVec3(value: Literal, label: string): Vec3Tuple {
  if (
    !Array.isArray(value) ||
    value.length !== 3 ||
    !value.every((n) => typeof n === "number" && Number.isFinite(n))
  ) {
    throw new RailImportError(`${label} must be an array of 3 numbers`);
  }
  return value as Vec3Tuple;
}

function readNumber(value: Literal, label: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new RailImportError(`${label} must be a number`);
  }
  return value;
}

let importCounter = 0;

function readKey(value: Literal, index: number): ControlPointData {
  const label = `keys[${index}]`;
  if (!isRecord(value)) throw new RailImportError(`${label} must be an object`);

  const key: ControlPointData = {
    id: `cp_import_${Date.now()}_${importCounter++}`,
    cam: readVec3(value.cam, `${label}.cam`),
    look: readVec3(value.look, `${label}.look`),
  };
  if (value.at !== undefined) {
    if (typeof value.at !== "string") throw new RailImportError(`${label}.at must be a string`);
    key.at = value.at;
  }
  if (value.anchor !== undefined) {
    if (value.anchor !== "start" && value.anchor !== "end") {
      throw new RailImportError(`${label}.anchor must be 'start' or 'end'`);
    }
    key.anchor = value.anchor as KeyAnchor;
  }
  if (value.opacity !== undefined) key.opacity = readNumber(value.opacity, `${label}.opacity`);
  if (value.scatter !== undefined) key.scatter = readNumber(value.scatter, `${label}.scatter`);
  if (value.frame !== undefined) key.frame = readNumber(value.frame, `${label}.frame`);
  if (value.mark !== undefined) key.mark = readVec3(value.mark, `${label}.mark`);
  return key;
}

/**
 * Parse a pasted neocore `RAIL` (declaration or object literal) into rail data.
 * Throws RailImportError with a readable message when the text isn't a RAIL.
 */
export function parseRailSnippet(text: string): RailData {
  const literal = parseLiteral(text, findRailLiteral(text));
  if (!isRecord(literal)) throw new RailImportError("RAIL must be an object");
  if (!Array.isArray(literal.keys)) throw new RailImportError("RAIL.keys must be an array");
  if (literal.keys.length === 0) throw new RailImportError("RAIL.keys is empty");

  return {
    fov: literal.fov === undefined ? DEFAULT_RAIL_FOV : readNumber(literal.fov, "RAIL.fov"),
    points: literal.keys.map(readKey),
  };
}
