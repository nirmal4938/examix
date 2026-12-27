import crypto from "node:crypto";

export function fallbackEmbedding(text: string, dimensions = 64): number[] {
  const embedding = new Array<number>(dimensions).fill(0);
  for (const token of text.toLowerCase().match(/\p{L}[\p{L}\p{N}]*/gu) ?? []) {
    const digest = crypto.createHash("sha256").update(token).digest();
    for (let i = 0; i < dimensions; i++) embedding[i] += digest[i % digest.length] / 255;
  }
  const norm = Math.sqrt(embedding.reduce((sum, value) => sum + value * value, 0)) || 1;
  return embedding.map((value) => value / norm);
}

export function cosineSimilarity(left: number[], right: number[]): number {
  const length = Math.min(left.length, right.length);
  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;
  for (let i = 0; i < length; i++) {
    dot += left[i] * right[i];
    leftNorm += left[i] * left[i];
    rightNorm += right[i] * right[i];
  }
  return dot / ((Math.sqrt(leftNorm) * Math.sqrt(rightNorm)) || 1);
}
