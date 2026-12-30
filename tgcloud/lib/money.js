// Граница ввода для валют с двумя десятичными знаками, включая UZS.
// Строка исключает округление, которое возможно при преобразовании через Number.
export function parseAmount(value) {
  if (typeof value !== 'string' || !/^-?\d+(?:[.,]\d{1,2})?$/.test(value)) {
    throw new TypeError('Ожидается сумма без разделителей тысяч с точностью до сотых')
  }
  const [whole, fraction = ''] = value.replace(/^-/, '').split(/[.,]/)
  const units = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'))
  return value.startsWith('-') ? -units : units
}

// Входные значения в минимальных единицах одной валюты.
// Каждый элемент — сумма ещё не зарезервированных обязательств за один день.
// Первый день — сегодня, последний — день перед поступлением дохода.
export function dailyLimit(balance, reserve, obligations) {
  if (typeof balance !== 'bigint' || typeof reserve !== 'bigint' || reserve < 0n ||
      !Array.isArray(obligations) || obligations.length === 0) {
    throw new TypeError('Проверьте баланс, резерв и период прогноза')
  }
  let available = balance - reserve
  let limit = available
  let firstShortfallDay = null
  for (const [index, amount] of obligations.entries()) {
    if (typeof amount !== 'bigint' || amount < 0n) {
      throw new TypeError('Сумма обязательств должна быть неотрицательной')
    }
    available -= amount
    const day = index + 1
    if (available < 0n && firstShortfallDay === null) firstShortfallDay = day
    // Проверяем каждый день, чтобы округление не скрыло нехватку даже одной сотой.
    const candidate = available / BigInt(day)
    if (candidate < limit) limit = candidate
  }
  return { limit: limit > 0n ? limit : 0n, firstShortfallDay, available }
}
