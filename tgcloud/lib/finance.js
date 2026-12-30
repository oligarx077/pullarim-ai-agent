import { parseAmount, dailyLimit } from './money.js'
import { formatMoney } from './pilot.js'

const titles = {
  uz: [
    'Oziq-ovqat',
    'Yoqilg‘i',
    'Transport',
    'Oila',
    'Sog‘liq',
    'Aloqa',
    'Obunalar',
    'Kafe',
    'Boshqa',
    'Maosh',
    'Avans',
    'Boshqa daromad',
    'Qarz',
    'Komissiya',
  ],
  ru: [
    'Продукты',
    'Топливо',
    'Транспорт',
    'Семья',
    'Здоровье',
    'Связь',
    'Подписки',
    'Кафе',
    'Прочее',
    'Зарплата',
    'Аванс',
    'Другой доход',
    'Долг',
    'Комиссия',
  ],
  en: [
    'Groceries',
    'Fuel',
    'Transport',
    'Family',
    'Health',
    'Telecom',
    'Subscriptions',
    'Dining',
    'Other',
    'Salary',
    'Advance',
    'Other income',
    'Debt',
    'Fee',
  ],
}
export function defaults(lang) {
  return {
    accounts: [{ id: 'main', name: 'Pullarim' }],
    categories: titles[lang].map((name, i) => ({
      id: 'c' + i,
      name,
      kind: i >= 9 && i <= 11 ? 'income' : 'expense',
    })),
    plans: [],
    zone: 'Asia/Tashkent',
    budget: 0,
    reports: [],
    hour: 9,
    reminders: false,
  }
}

export function classify(kind, note) {
  if (kind === 'opening' || kind === 'transfer') return ''
  if (kind === 'income')
    return /аванс|avans|advance/i.test(note)
      ? 'c10'
      : /зарплат|maosh|salary|oylik/i.test(note)
        ? 'c9'
        : 'c11'
  const rules = [
    /продукт|корзинка|korzinka|food|oziq|grocer|ovqat|market/i,
    /бензин|заправ|yoqilg|benzin|fuel/i,
    /автобус|такси|taxi|taksi|metro|transport/i,
    /детск|подгуз|bolalar|family|pampers/i,
    /аптек|лекар|dorixona|pharma/i,
    /интернет|связь|internet|mobile/i,
    /подпис|chatgpt|claude|obuna/i,
    /кофе|обед|кафе|cafe|kafe|tushlik|coffee|lunch/i,
  ]
  const found = rules.findIndex((rule) => rule.test(note))
  return 'c' + (found < 0 ? 8 : found)
}

export function amount(value, allowZero = false) {
  const n = parseAmount(value)
  if (n < 0n || (!allowZero && n === 0n) || n > 99999999999999n)
    throw Error('amount')
  return Number(n)
}

// Все календарные операции выполняются над локальными датами без времени.
export function localClock(ms, zone) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(ms)
  const v = Object.fromEntries(parts.map((p) => [p.type, p.value]))
  return { day: v.year + '-' + v.month + '-' + v.day, hour: Number(v.hour) }
}
export function shift(day, count) {
  return new Date(Date.parse(day) + count * 86400000).toISOString().slice(0, 10)
}

export function dueDate(plan, i) {
  if (plan.repeat === 'weekly') return shift(plan.start, i * 7)
  if (plan.repeat === 'daily') return shift(plan.start, i)
  const [year, month, day] = plan.start.split('-').map(Number)
  const step = { monthly: 1, quarterly: 3, yearly: 12, once: 0 }[plan.repeat]
  const last = new Date(Date.UTC(year, month + i * step, 0))
  if (!plan.endMonth) last.setUTCDate(Math.min(day, last.getUTCDate()))
  // Для зарплаты перенос на предшествующий будний день включается отдельно.
  if (plan.weekdays) {
    while ([0, 6].includes(last.getUTCDay()))
      last.setUTCDate(last.getUTCDate() - 1)
  }
  return last.toISOString().slice(0, 10)
}

export function calendar(plans, posted, until) {
  const list = []
  for (const plan of plans) {
    if (plan.paused) continue
    for (let i = 0; i < plan.count; i++) {
      const date = dueDate(plan, i)
      if (date > until) break
      const key = plan.id + ':' + i
      if (posted.has(key)) continue
      const units = i === plan.count - 1 ? plan.last : plan.units
      list.push({ ...plan, key, date, units, number: i + 1 })
    }
  }
  return list.sort((a, b) => a.date.localeCompare(b.date))
}

// Перевод создаётся одной строкой. На общий результат влияет только комиссия.
export function totals(rows, from, until) {
  let income = 0n
  let expense = 0n
  let debt = 0n
  const groups = new Map()
  for (const row of rows) {
    if (row.date < from || row.date > until) continue
    const units = BigInt(row.units)
    if (row.kind === 'income') income += units
    if (row.kind === 'debt') debt -= units
    const cost = row.kind === 'expense' ? -units : BigInt(row.fee)
    if (cost) {
      const key = row.fee ? 'c13' : row.category
      groups.set(key, (groups.get(key) || 0n) + cost)
      expense += cost
    }
  }
  return {
    income: String(income),
    expense: String(expense),
    debt: String(debt),
    net: String(income - expense - debt),
    groups: Array.from(groups, ([id, n]) => ({ id, value: String(n) })).sort(
      (a, b) => Number(b.value) - Number(a.value),
    ),
  }
}

export function forecast(total, due, day, budget, spent) {
  const next = due.find((p) => p.kind === 'income' && p.date > day)
  const days = next ? (Date.parse(next.date) - Date.parse(day)) / 86400000 : 30
  const bills = Array(days).fill(0n)
  for (const p of due) {
    const index = Math.max(0, (Date.parse(p.date) - Date.parse(day)) / 86400000)
    if (index < days && p.kind !== 'income') bills[index] += BigInt(p.units)
  }
  const result = dailyLimit(BigInt(total), 0n, bills)
  let safe = result.limit
  if (budget) {
    // Ежемесячный лимит учитывает оставшиеся расходы до конца месяца.
    const month = day.slice(0, 7)
    const end = new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7), 0))
    const remaining = end.getUTCDate() - +day.slice(-2) + 1
    const reserved = due.reduce(
      (sum, p) =>
        p.kind === 'expense' && p.date.slice(0, 7) <= month
          ? sum + BigInt(p.units)
          : sum,
      0n,
    )
    const room = (BigInt(budget) - BigInt(spent) - reserved) / BigInt(remaining)
    if (room < safe) safe = room > 0n ? room : 0n
  }
  return {
    safe: String(safe),
    days,
    available: String(result.available),
    shortfall: result.firstShortfallDay
      ? shift(day, result.firstShortfallDay - 1)
      : '',
  }
}

export function summary(lang, stats) {
  const labels = {
    uz: ['Daromad', 'Xarajat', 'Qarz to‘lovi', 'Natija'],
    ru: ['Доход', 'Расход', 'Погашение долга', 'Итог'],
    en: ['Income', 'Expenses', 'Debt repayment', 'Net'],
  }[lang]
  return ['income', 'expense', 'debt', 'net']
    .map((k, i) => labels[i] + ' · ' + formatMoney(stats[k]))
    .join('\n')
}
