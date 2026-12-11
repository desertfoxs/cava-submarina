let monotonicSeq = 100;

/**
 * Genera identificadores cortos, legibles y monotónicos sin colisiones incluso dentro del mismo milisegundo.
 */
export function nextEntityId(prefix: string): string {
  monotonicSeq += 1;
  return `${prefix}-${monotonicSeq}`;
}
