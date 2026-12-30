import { totals, shift, summary } from './finance.js'
import { formatMoney } from './pilot.js'

const phrases = {
  uz: [
    'Kunlik hisobot',
    'Haftalik hisobot',
    'Oylik hisobot',
    'Balans',
    'Kunlik limit',
    'To‘lovlar',
    'Mablag‘ yetishmaydi',
    'Eng katta xarajat',
    'To‘lov muddati o‘tdi',
  ],
  ru: [
    'Отчёт за день',
    'Отчёт за неделю',
    'Отчёт за месяц',
    'Баланс',
    'Лимит в день',
    'Платежи',
    'Дефицит',
    'Главная статья расходов',
    'Срок прошёл',
  ],
  en: [
    'Daily report',
    'Weekly report',
    'Monthly report',
    'Balance',
    'Daily limit',
    'Payments',
    'Shortfall',
    'Largest expense',
    'Overdue',
  ],
}

export function describeDue(data, due) {
  return due
    .slice(0, 12)
    .map(
      (p) =>
        p.date +
        ' · ' +
        p.name +
        ' · ' +
        (p.kind === 'income' ? '+' : '−') +
        formatMoney(p.units),
    )
    .join('\n')
}

export function report(data, period, end) {
  const words = phrases[data.lang]
  const from =
    period === 'day'
      ? end
      : period === 'week'
        ? shift(end, -6)
        : end.slice(0, 7) + '-01'
  const stats = totals(data.rows, from, end)
  const top = stats.groups[0]
  const lines = [
    words[['day', 'week', 'month'].indexOf(period)],
    from + ' — ' + end,
    summary(data.lang, stats),
  ]
  if (top)
    lines.push(
      words[7] +
        ' · ' +
        data.categories.find((c) => c.id === top.id)?.name +
        ' · ' +
        formatMoney(top.value),
    )
  if (period === 'month' && top) {
    const optional = stats.groups.find((g) => ['c6', 'c7'].includes(g.id))
    const tip = {
      ru: [
        'Проверьте повторяющиеся расходы в категории «' +
          data.categories.find((c) => c.id === top.id)?.name +
          '».',
        'Если сократить траты на кафе и подписки на 10%, за месяц можно сэкономить около ',
      ],
      uz: [
        data.categories.find((c) => c.id === top.id)?.name +
          ' toifasidagi takroriy xarajatlarni tekshiring.',
        'Kafe va obuna xarajatlarini 10% ga kamaytirsangiz, bir oyda taxminan shuncha tejaysiz — ',
      ],
      en: [
        'Review recurring expenses in ' +
          data.categories.find((c) => c.id === top.id)?.name +
          '.',
        'Cutting dining and subscriptions by 10% could save about this much per month — ',
      ],
    }[data.lang]
    const savings =
      stats.groups.reduce(
        (s, g) => (['c6', 'c7'].includes(g.id) ? s + BigInt(g.value) : s),
        0n,
      ) / 10n
    lines.push(
      optional && savings ? tip[1] + formatMoney(String(savings)) : tip[0],
    )
  }
  lines.push(
    words[3] + ' · ' + formatMoney(data.total),
    words[4] + ' · ' + formatMoney(data.risk.safe),
  )
  if (data.risk.shortfall)
    lines.push('⚠️ ' + words[6] + ' · ' + data.risk.shortfall)
  if (data.due.length)
    lines.push(words[5], describeDue(data, data.due.slice(0, 3)))
  return lines.join('\n')
}

// Отправка за завершённые периоды в местный час пользователя.
export function notifications(data) {
  if (data.hour < data.sendHour) return []
  const messages = []
  const yesterday = shift(data.day, -1)
  for (const period of data.reports) {
    if (period === 'week' && new Date(data.day).getUTCDay() !== 1) continue
    if (period === 'month' && !data.day.endsWith('-01')) continue
    messages.push({
      key: period + yesterday,
      text: report(data, period, yesterday),
    })
  }
  if (data.reminders) {
    const words = phrases[data.lang]
    const upcoming = data.due.filter((p) =>
      [0, 1, 3, 7].some((n) => p.date === shift(data.day, n)),
    )
    const late = data.due.filter(
      (p) => p.date < data.day && p.kind !== 'income',
    )
    if (late.length || upcoming.length) {
      messages.push({
        key: 'due' + data.day,
        text: [
          upcoming.length ? words[5] + '\n' + describeDue(data, upcoming) : '',
          late.length ? words[8] + '\n' + describeDue(data, late) : '',
        ]
          .filter(Boolean)
          .join('\n\n'),
      })
    }
  }
  return messages
}
