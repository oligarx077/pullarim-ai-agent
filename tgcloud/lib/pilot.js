import { parseAmount } from './money.js'

// Разделители тысяч разрешены только в группах по три цифры.
// Сложный текст с несколькими суммами требует отдельного ввода.
export function parseEntry(input) {
  const match =
    /^(\/opening|\/income|\/expense|[+-])\s*(\d{1,3}(?: \d{3})+|\d+)([.,]\d{1,2})?(?:\s+([^\d\s.,+-].{0,99}))?$/u.exec(
      input,
    )
  if (!match) return naturalEntry(input)
  const [, prefix, whole, fraction = '', note = ''] = match
  if (/[+\-]\s*\d|\d{2}/.test(note)) return null
  const amount = parseAmount(whole.replace(/ /g, '') + fraction)
  const kind = { '+': 'income', '-': 'expense' }[prefix] || prefix.slice(1)
  if (amount > 99999999999999n || (amount === 0n && kind !== 'opening'))
    return null
  return { kind, units: Number(kind === 'expense' ? -amount : amount), note }
}

// Свободный ввод одной суммы. Не угадываем валюту, знак или вторую операцию.
function naturalEntry(input) {
  if (
    input.length > 120 ||
    /[+\-/$€₽?]|usd|eur|rub|доллар|рубл|не куп|не плат|didn't|did not|emas/i.test(
      input,
    )
  )
    return null
  const line = input.replace(/[\u00a0\u202f]/g, ' ').trim()
  const match =
    /(\d{1,3}(?: \d{3})+|\d+)([.,]\d{1,2})?\s*(тыс(?:яч[аи]?)?|млн|ming|million|mln|k(?=\s|$))?\s*(?:сум(?:ов)?|so['‘’ʻ`]?m|uzs)?/iu.exec(
      line,
    )
  if (!match || /[.,]\d{3}/.test(line)) return null
  const note = line.replace(match[0], ' ').replace(/\s+/g, ' ').trim()
  if (!note || note.length > 100 || /\d/.test(note)) return null
  const income =
    /зарплат|аванс|доход|получил|maosh|avans|oylik|daromad|salary|income|received/i.test(
      note,
    )
  const expense =
    /потрат|купил|оплат|расход|бензин|такси|обед|кофе|продукт|кафе|интернет|подгуз|аптек|заправ|benzin|yoqilg|internet|tushlik|taksi|xarajat|sarflad|ovqat|kafe|market|korzinka|coffee|fuel|lunch|taxi|spent|paid|groceries/i.test(
      note,
    )
  if (income === expense) return null
  const scale = !match[3]
    ? 1n
    : /млн|mln|million/i.test(match[3])
      ? 1000000n
      : 1000n
  const units =
    parseAmount(match[1].replace(/ /g, '') + (match[2] || '')) * scale
  if (units <= 0n || units > 99999999999999n) return null
  return {
    kind: income ? 'income' : 'expense',
    units: Number(income ? units : -units),
    note,
  }
}

export function formatMoney(units) {
  const amount = BigInt(units)
  const digits = (amount < 0n ? -amount : amount).toString().padStart(3, '0')
  const whole = digits.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
  return (amount < 0n ? '−' : '') + whole + ',' + digits.slice(-2) + ' UZS'
}

export const labels = {
  uz: {
    balance: 'Balans',
    history: 'Oxirgi 10 ta yozuv',
    help: 'Yordam',
    income: 'Daromad',
    expense: 'Xarajat',
    opening: 'Boshlang‘ich qoldiq',
    yes: 'Tasdiqlash',
    no: 'Bekor qilish',
    saved: 'Saqlandi',
    cancelled: 'Bekor qilindi',
    empty: 'Hozircha yozuvlar yo‘q.',
    conflict: 'Boshlang‘ich qoldiq faqat birinchi yozuv bo‘lishi mumkin.',
    guide:
      'Bitta xabarda bitta summani so‘mda kiriting. Yozuvni tasdiqlang. Misollar',
    language: 'Til',
    stale: 'Bu so‘rov allaqachon ko‘rib chiqilgan.',
  },
  ru: {
    balance: 'Баланс',
    history: 'Последние 10 записей',
    help: 'Помощь',
    income: 'Доход',
    expense: 'Расход',
    opening: 'Начальный остаток',
    yes: 'Подтвердить',
    no: 'Отменить',
    saved: 'Сохранено',
    cancelled: 'Отменено',
    empty: 'Записей пока нет.',
    conflict: 'Начальный остаток можно внести только первой записью.',
    guide: 'Отправьте одну сумму в сумах и подтвердите запись. Примеры',
    language: 'Язык',
    stale: 'Этот запрос уже обработан.',
  },
  en: {
    balance: 'Balance',
    history: 'Last 10 entries',
    help: 'Help',
    income: 'Income',
    expense: 'Expense',
    opening: 'Opening balance',
    yes: 'Confirm',
    no: 'Cancel',
    saved: 'Saved',
    cancelled: 'Cancelled',
    empty: 'No entries yet.',
    conflict: 'The opening balance must be the first entry.',
    guide: 'Send one amount in UZS per message and confirm it. Examples',
    language: 'Language',
    stale: 'This request was already processed.',
  },
}
