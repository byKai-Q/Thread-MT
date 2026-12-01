export interface AlignedParagraph {
  index: number;
  original: string;
  translated: string;
  /** Visual length ratio (>1 means original is visually longer; <1 means translation is longer) */
  origVisualWidth: number;
  transVisualWidth: number;
  shorterSide: "translated" | "original" | "balanced";
  stretchFactor: number;
}

const CJK_REGEX = /[\u2E80-\u9FFF\uF900-\uFAFF\u3040-\u30FF\uAC00-\uD7AF]/g;

/**
 * Estimate visual horizontal density of a paragraph across scripts.
 * CJK ideographs occupy roughly ~1.9x the width of average Latin characters.
 */
export function estimateVisualWidth(text: string): number {
  const clean = text.trim();
  if (!clean) return 0;
  const cjkMatches = clean.match(CJK_REGEX);
  const cjkCount = cjkMatches ? cjkMatches.length : 0;
  const otherCount = clean.length - cjkCount;
  return cjkCount * 1.9 + otherCount;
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
 * Align original and translated texts paragraph-by-paragraph and compute
 * adaptive typography stretch metrics so the shorter language side expands
 * gracefully to match the visual rhythm of the longer side.
 */
export function alignParagraphPairs(original: string, translated: string): AlignedParagraph[] {
  let origParas = splitParagraphs(original);
  let transParas = splitParagraphs(translated);

  if (origParas.length === 0 && transParas.length === 0) return [];
  if (origParas.length === 0) origParas = [""];
  if (transParas.length === 0) transParas = [""];

  // If counts differ, try single-newline split on the shorter-count side first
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

  const count = Math.max(origParas.length, transParas.length);
  const pairs: AlignedParagraph[] = [];

  for (let i = 0; i < count; i++) {
    const orig = origParas[i] ?? "";
    const trans = transParas[i] ?? "";
    const origW = Math.max(1, estimateVisualWidth(orig));
    const transW = Math.max(1, estimateVisualWidth(trans));
    const ratio = origW / transW;

    let shorterSide: "translated" | "original" | "balanced" = "balanced";
    let stretchFactor = 1;

    if (ratio > 1.18) {
      shorterSide = "translated";
      stretchFactor = Math.min(1.65, ratio);
    } else if (ratio < 0.85) {
      shorterSide = "original";
      stretchFactor = Math.min(1.65, 1 / ratio);
    }

    pairs.push({
      index: i + 1,
      original: orig,
      translated: trans,
      origVisualWidth: origW,
      transVisualWidth: transW,
      shorterSide,
      stretchFactor,
    });
  }

  return pairs;
}

/**
 * Compute gentle, editorial CSS spacing adjustments for the shorter side of a
 * bilingual paragraph row so both languages read with balanced visual density.
 */
export function computeStretchStyle(
  side: "translated" | "original",
  pair: AlignedParagraph,
): Record<string, string> {
  if (pair.shorterSide !== side || pair.stretchFactor <= 1.12) {
    return {};
  }
  const t = Math.min(1, (pair.stretchFactor - 1.12) / 0.55); // 0..1
  const text = side === "translated" ? pair.translated : pair.original;
  const isCjkHeavy = (text.match(CJK_REGEX)?.length ?? 0) > text.length * 0.25;

  const lineHeight = (1.68 + t * 0.26).toFixed(2);
  if (isCjkHeavy) {
    const letterSpacing = (t * 0.055).toFixed(3);
    return {
      lineHeight,
      letterSpacing: `${letterSpacing}em`,
      textAlign: "justify",
      textJustify: "inter-ideograph",
    };
  }
  const wordSpacing = (t * 0.14).toFixed(3);
  const letterSpacing = (t * 0.015).toFixed(3);
  return {
    lineHeight,
    wordSpacing: `${wordSpacing}em`,
    letterSpacing: `${letterSpacing}em`,
    textAlign: "justify",
  };
}
