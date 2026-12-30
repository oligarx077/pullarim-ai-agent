// Несколько разных итогов требуют ручной проверки. Номера карт и сдачу игнорируем.
export function receiptTotal(text) {
  const results = new Set()
  for (const line of text.split(/\r?\n/)) {
    const found =
      /^\s*(?:итого|к оплате|жами|jami|total|amount due|to['‘’ʻ]?lovga)\s*[:= -]*\s*(?:uzs\s*)?(\d{1,3}(?:[ \u00a0]\d{3})+|\d+)([.,]\d{1,2})?\s*(?:uzs|so['‘’ʻ]?m|сум)?\s*$/iu.exec(
        line,
      )
    if (!found) continue
    const value =
      found[1].replace(/\s/g, '') + (found[2] || '').replace(',', '.')
    if (Number(value) > 0 && Number(value) < 1e12) results.add(value)
  }
  return results.size === 1 ? [...results][0] : ''
}
