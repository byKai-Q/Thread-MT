export interface AlignedUnit {
  index: number;
  paragraphIndex: number;
  original: string;
  translated: string;
}

const CJK_REGEX = /[\u2E80-\u9FFF\uF900-\uFAFF\u3040-\u30FF\uAC00-\uD7AF]/g;

export function estimateVisualWidth(text: string): number {
  const clean = text.trim();
  if (!clean) return 0;
  const cjkMatches = clean.match(CJK_REGEX);
  const cjkCount = cjkMatches ? cjkMatches.length : 0;
  return cjkCount * 1.9 + (clean.length - cjkCount);
}

function splitParagraphs(text: string): string[] {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];
  const doubleSplit = normalized
    .split(/\n{2,}/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (doubleSplit.length > 1) return doubleSplit;

  const singleSplit = normalized
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return singleSplit.length > 0 ? singleSplit : [normalized];
}

function groupByProportion(longList: string[], targetCount: number): string[] {
  if (targetCount <= 1) return [longList.join("\n\n")];
  if (longList.length <= targetCount) return longList;

  const weights = longList.map((s) => Math.max(1, estimateVisualWidth(s)));
  const total = weights.reduce((a, b) => a + b, 0);
  const bucketTarget = total / targetCount;

  const groups: string[] = [];
  let current: string[] = [];
  let acc = 0;

  for (let i = 0; i < longList.length; i++) {
    current.push(longList[i]);
    acc += weights[i];
    const remainingItems = longList.length - 1 - i;
    const remainingSlots = targetCount - 1 - groups.length;

    if (remainingSlots > 0 && (acc >= bucketTarget * 0.85 || remainingItems === remainingSlots)) {
      groups.push(current.join("\n\n"));
      current = [];
      acc = 0;
    }
  }
  if (current.length > 0) {
    if (groups.length < targetCount) {
      groups.push(current.join("\n\n"));
    } else {
      groups[groups.length - 1] = `${groups[groups.length - 1]}\n\n${current.join("\n\n")}`;
    }
  }
  return groups;
}

/**
 * Split a single paragraph into natural sentences while avoiding false splits
 * inside version numbers (v1.3.1), filenames (app.asar), or abbreviations (e.g.).
 */
function splitSentences(para: string): string[] {
  const clean = para.trim();
  if (!clean) return [];

  const result: string[] = [];
  let start = 0;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = i + 1 < clean.length ? clean[i + 1] : "";
    const prev = i > 0 ? clean[i - 1] : "";

    let isEnd = false;
    // CJK sentence-ending punctuation
    if (ch === "。" || ch === "！" || ch === "？") {
      if (next !== "”" && next !== "」" && next !== "）" && next !== ")") {
        isEnd = true;
      }
    } else if ((ch === "”" || ch === "」") && (prev === "。" || prev === "！" || prev === "？")) {
      isEnd = true;
    } else if (ch === "." || ch === "!" || ch === "?") {
      // Latin sentence end: must be followed by whitespace/end, and NOT a decimal/version/file ext
      const followedBySpaceOrEnd = next === "" || next === " " || next === "\n" || next === "\t";
      const prevIsDigit = prev >= "0" && prev <= "9";
      const snippetBefore = clean.slice(Math.max(0, i - 4), i + 1).toLowerCase();
      const isAbbrev =
        snippetBefore.endsWith("e.g.") ||
        snippetBefore.endsWith("i.e.") ||
        snippetBefore.endsWith("etc.") ||
        snippetBefore.endsWith("vs.") ||
        snippetBefore.endsWith("mr.") ||
        snippetBefore.endsWith("dr.");
      if (followedBySpaceOrEnd && !(ch === "." && (prevIsDigit || isAbbrev))) {
        isEnd = true;
      }
    }

    if (isEnd) {
      const seg = clean.slice(start, i + 1).trim();
      if (seg.length > 0) result.push(seg);
      start = i + 1;
    }
  }

  if (start < clean.length) {
    const tail = clean.slice(start).trim();
    if (tail.length > 0) result.push(tail);
  }

  return result.length > 0 ? result : [clean];
}

/**
 * Align original and translated texts into interleaved sentence/paragraph pairs:
 * - First aligns paragraph-by-paragraph.
 * - Inside each paragraph, if original and translated have matching sentence counts,
 *   splits into crisp 1-to-1 sentence pairs (Translated line -> Original line).
 * - Otherwise keeps that paragraph paired as a whole unit so alignment never drifts.
 */
export function alignParagraphPairs(original: string, translated: string): AlignedUnit[] {
  let origParas = splitParagraphs(original);
  let transParas = splitParagraphs(translated);

  if (origParas.length === 0 && transParas.length === 0) return [];
  if (origParas.length === 0) origParas = [""];
  if (transParas.length === 0) transParas = [""];

  if (origParas.length !== transParas.length) {
    const origSingle = original.replace(/\r\n/g, "\n").split(/\n+/).map((s) => s.trim()).filter(Boolean);
    const transSingle = translated.replace(/\r\n/g, "\n").split(/\n+/).map((s) => s.trim()).filter(Boolean);
    if (origSingle.length === transSingle.length && origSingle.length > 1) {
      origParas = origSingle;
      transParas = transSingle;
    } else if (origParas.length > transParas.length) {
      origParas = groupByProportion(origParas, transParas.length);
    } else {
      transParas = groupByProportion(transParas, origParas.length);
    }
  }

  const units: AlignedUnit[] = [];
  let idx = 1;
  const count = Math.max(origParas.length, transParas.length);

  for (let p = 0; p < count; p++) {
    const oPara = origParas[p] ?? "";
    const tPara = transParas[p] ?? "";
    const oSents = splitSentences(oPara);
    const tSents = splitSentences(tPara);

    if (oSents.length > 1 && oSents.length === tSents.length) {
      for (let s = 0; s < oSents.length; s++) {
        units.push({
          index: idx++,
          paragraphIndex: p + 1,
          original: oSents[s],
          translated: tSents[s],
        });
      }
    } else {
      units.push({
        index: idx++,
        paragraphIndex: p + 1,
        original: oPara,
        translated: tPara,
      });
    }
  }

  return units;
}
