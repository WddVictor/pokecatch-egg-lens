const README_ANCHOR_RE = /游戏客户端适配至\s*`v?(\d+(?:\.\d+)+)`/;
const DEV_README_ANCHOR_RE = /当前生成数据的输入是官方\s*`v?(\d+(?:\.\d+)+)`/;
const ENTRY_VERSION_RE = /v(\d+(?:\.\d+)+)/;

function normalizeVersion(value) {
  if (typeof value !== "string") return null;
  const match = /^v?(\d+(?:\.\d+)+)$/.exec(value.trim());
  return match ? match[1] : null;
}

function anchorFromReadme(text) {
  if (typeof text !== "string") return null;
  return README_ANCHOR_RE.exec(text)?.[1] ?? null;
}

function anchorFromDevReadme(text) {
  if (typeof text !== "string") return null;
  return DEV_README_ANCHOR_RE.exec(text)?.[1] ?? null;
}

function chooseAnchor({
  headReadme,
  headDevReadme,
  workingReadme,
  workingDevReadme,
  commit,
} = {}) {
  const headVersion = anchorFromReadme(headReadme);
  const headDevVersion = anchorFromDevReadme(headDevReadme);
  if (headVersion) {
    return {
      version: headVersion,
      source: "HEAD:README.md",
      commit: commit ?? null,
      warning: headDevVersion && headDevVersion !== headVersion
        ? `HEAD:dev/README.md 记录 v${headDevVersion}，与 HEAD:README.md 的 v${headVersion} 不一致`
        : null,
    };
  }
  if (headDevVersion) {
    return {
      version: headDevVersion,
      source: "HEAD:dev/README.md",
      commit: commit ?? null,
      warning: null,
    };
  }
  const workingVersion = anchorFromReadme(workingReadme) ?? anchorFromDevReadme(workingDevReadme);
  if (workingVersion) {
    return {
      version: workingVersion,
      source: "working-tree",
      commit: commit ?? null,
      warning: "无法读取 HEAD 中的锚点版本，已回退到工作区 README",
    };
  }
  return {
    version: null,
    source: null,
    commit: commit ?? null,
    warning: "无法从 HEAD 或工作区 README 读取锚点版本",
  };
}

function skipWhitespace(source, state) {
  while (state.index < source.length) {
    const char = source[state.index];
    if (char === " " || char === "\n" || char === "\r" || char === "\t" || char === "\f" || char === "\v" || char === "\uFEFF") {
      state.index++;
      continue;
    }
    if (char === "/" && source[state.index + 1] === "/") {
      state.index += 2;
      while (state.index < source.length && source[state.index] !== "\n") state.index++;
      continue;
    }
    if (char === "/" && source[state.index + 1] === "*") {
      state.index += 2;
      while (state.index < source.length && !(source[state.index] === "*" && source[state.index + 1] === "/")) {
        state.index++;
      }
      if (state.index >= source.length) throw new Error("Unterminated block comment");
      state.index += 2;
      continue;
    }
    break;
  }
}

function parseEscape(source, state) {
  if (state.index >= source.length) throw new Error("Unterminated escape sequence");
  const char = source[state.index++];
  switch (char) {
    case "n": return "\n";
    case "r": return "\r";
    case "t": return "\t";
    case "b": return "\b";
    case "f": return "\f";
    case "v": return "\v";
    case "0": return "\0";
    case "x": {
      const hex = source.slice(state.index, state.index + 2);
      if (!/^[0-9a-fA-F]{2}$/.test(hex)) throw new Error("Invalid \\x escape");
      state.index += 2;
      return String.fromCharCode(parseInt(hex, 16));
    }
    case "u": {
      if (source[state.index] === "{") {
        const close = source.indexOf("}", state.index + 1);
        if (close < 0) throw new Error("Invalid \\u{...} escape");
        const hex = source.slice(state.index + 1, close);
        if (!/^[0-9a-fA-F]+$/.test(hex)) throw new Error("Invalid \\u{...} escape");
        state.index = close + 1;
        return String.fromCodePoint(parseInt(hex, 16));
      }
      const hex = source.slice(state.index, state.index + 4);
      if (!/^[0-9a-fA-F]{4}$/.test(hex)) throw new Error("Invalid \\u escape");
      state.index += 4;
      return String.fromCharCode(parseInt(hex, 16));
    }
    case "\r":
      if (source[state.index] === "\n") state.index++;
      return "";
    case "\n":
      return "";
    default:
      return char;
  }
}

function parseString(source, state) {
  const quote = source[state.index++];
  let value = "";
  while (state.index < source.length) {
    const char = source[state.index++];
    if (char === quote) return value;
    if (char === "\\") {
      value += parseEscape(source, state);
      continue;
    }
    if (quote === "`" && char === "$" && source[state.index] === "{") {
      throw new Error("CHANGELOG contains a template expression");
    }
    value += char;
  }
  throw new Error("Unterminated string literal");
}

function parseIdentifier(source, state) {
  const match = /^[A-Za-z_$][A-Za-z0-9_$]*/.exec(source.slice(state.index, state.index + 128));
  if (!match) throw new Error("Expected identifier");
  state.index += match[0].length;
  return match[0];
}

function parseNumber(source, state) {
  const match = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(source.slice(state.index, state.index + 64));
  if (!match) throw new Error("Expected number");
  state.index += match[0].length;
  return Number(match[0]);
}

function parseArray(source, state) {
  state.index++;
  const array = [];
  skipWhitespace(source, state);
  if (source[state.index] === "]") {
    state.index++;
    return array;
  }
  while (state.index < source.length) {
    array.push(parseValue(source, state));
    skipWhitespace(source, state);
    const separator = source[state.index];
    if (separator === "]") {
      state.index++;
      return array;
    }
    if (separator !== ",") throw new Error("Expected ',' or ']' in array literal");
    state.index++;
    skipWhitespace(source, state);
    if (source[state.index] === "]") {
      state.index++;
      return array;
    }
  }
  throw new Error("Unterminated array literal");
}

function parseObject(source, state) {
  state.index++;
  const object = {};
  skipWhitespace(source, state);
  if (source[state.index] === "}") {
    state.index++;
    return object;
  }
  while (state.index < source.length) {
    skipWhitespace(source, state);
    const char = source[state.index];
    const key = char === "\"" || char === "'" || char === "`"
      ? parseString(source, state)
      : parseIdentifier(source, state);
    skipWhitespace(source, state);
    if (source[state.index] !== ":") throw new Error("Expected ':' in object literal");
    state.index++;
    object[key] = parseValue(source, state);
    skipWhitespace(source, state);
    const separator = source[state.index];
    if (separator === "}") {
      state.index++;
      return object;
    }
    if (separator !== ",") throw new Error("Expected ',' or '}' in object literal");
    state.index++;
    skipWhitespace(source, state);
    if (source[state.index] === "}") {
      state.index++;
      return object;
    }
  }
  throw new Error("Unterminated object literal");
}

function parseValue(source, state) {
  skipWhitespace(source, state);
  const char = source[state.index];
  if (char === "[") return parseArray(source, state);
  if (char === "{") return parseObject(source, state);
  if (char === "\"" || char === "'" || char === "`") return parseString(source, state);
  if (char === "-" || (char >= "0" && char <= "9")) return parseNumber(source, state);
  const identifier = parseIdentifier(source, state);
  if (identifier === "true") return true;
  if (identifier === "false") return false;
  if (identifier === "null") return null;
  throw new Error(`Unsupported literal identifier: ${identifier}`);
}

function looksLikeChangelog(value) {
  return Array.isArray(value)
    && value.length > 0
    && value.every((entry) => entry && typeof entry === "object" && !Array.isArray(entry) && ("title" in entry || "date" in entry));
}

function parseChangelog(source) {
  if (typeof source !== "string") throw new Error("Client source must be a string");
  const marker = /CHANGELOG\s*=\s*\[/g;
  let match;
  let lastError = null;
  while ((match = marker.exec(source))) {
    const bracketIndex = match.index + match[0].lastIndexOf("[");
    try {
      const value = parseValue(source, { index: bracketIndex });
      if (looksLikeChangelog(value)) return value;
    } catch (error) {
      lastError = error;
    }
  }
  if (lastError) throw new Error(`Failed to parse CHANGELOG: ${lastError.message}`);
  throw new Error("CHANGELOG array not found in client bundle");
}

function entryVersions(entry) {
  const versions = new Set();
  for (const title of [entry?.en?.title, entry?.title]) {
    const version = ENTRY_VERSION_RE.exec(title || "")?.[1];
    if (version) versions.add(version);
  }
  return versions;
}

function entryVersion(entry) {
  return entryVersions(entry).values().next().value ?? null;
}

function localizedNotes(english, chinese = []) {
  const keyOf = (entry) => `${entry.date}|${entryVersion(entry)}`;
  const byVersion = new Map(chinese.filter(entryVersion).map(entry => [keyOf(entry), entry]));
  const aligned = chinese.length === english.length
    && english.every((entry, index) => entry.date === chinese[index]?.date);
  return english.map((entry, index) => ({
    ...entry,
    "zh-Hans": (entryVersion(entry) && byVersion.get(keyOf(entry)))
      || (aligned && !entryVersion(chinese[index]) ? chinese[index] : undefined),
  }));
}

function changelogEntriesSince(changelog, anchorVersion) {
  if (!Array.isArray(changelog)) throw new Error("CHANGELOG must be an array");
  const anchor = normalizeVersion(anchorVersion);
  if (!anchor) return { matched: false, entries: [] };
  const anchorIndex = changelog.findIndex((entry) => entryVersions(entry).has(anchor));
  if (anchorIndex < 0) return { matched: false, entries: [] };
  const entries = changelog.slice(0, anchorIndex).map((entry) => {
    const zhHans = entry["zh-Hans"] ?? null;
    return {
      date: entry.date ?? null,
      version: entryVersion(entry),
      titleEn: entry.en?.title ?? entry.title ?? "",
      bodyEn: entry.en?.md ?? entry.md ?? "",
      titleZhHans: zhHans?.title ?? null,
      bodyZhHans: zhHans?.md ?? null,
    };
  });
  return { matched: true, entries };
}

module.exports = {
  anchorFromReadme,
  anchorFromDevReadme,
  chooseAnchor,
  normalizeVersion,
  parseChangelog,
  entryVersion,
  localizedNotes,
  changelogEntriesSince,
};
