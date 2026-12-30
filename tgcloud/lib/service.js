import {
  amount,
  calendar,
  classify,
  defaults,
  forecast,
  localClock,
  shift,
  totals,
} from './finance.js'
import { ledger } from './ledger.js'

function check(ok) {
  if (!ok) throw Error('invalid')
}
function title(value) {
  check(
    typeof value === 'string' &&
      value.trim().length &&
      value.length <= 56 &&
      !/[\r\n]/.test(value),
  )
  return value.trim()
}
function select(list, id) {
  const item = list.find((v) => v.id === id)
  check(item)
  return item
}

export async function loadSettings(db, owner) {
  const lang = (await ledger(db, owner).language()) || 'uz'
  const row = await db.get(
    'SELECT data,version FROM settings WHERE owner=:owner',
    { ':owner': owner },
  )
  const config = row ? JSON.parse(row.data) : defaults(lang)
  // Встроенные названия переводятся при смене языка.
  const standard = defaults(lang).categories
  config.categories = config.categories.map(
    (c) => standard.find((v) => v.id === c.id) || c,
  )
  return { config, lang, version: row?.version || 0 }
}

export async function snapshot(db, owner, now = Date.now()) {
  const { config, lang, version } = await loadSettings(db, owner)
  const { day, hour } = localClock(now, config.zone)
  const params = { ':owner': owner }
  const posted = new Set()
  const balances = new Map(config.accounts.map((a) => [a.id, 0n]))
  const rows = []
  // Постраничное чтение с устойчивой верхней границей по rowid.
  let cursor = Number.MAX_SAFE_INTEGER
  const dates = new Map()
  for (;;) {
    const page = await db.all(
      `SELECT rowid AS seq,* FROM entries WHERE owner=:owner
      AND status='posted' AND rowid < :cursor ORDER BY rowid DESC LIMIT 200`,
      { ...params, ':cursor': cursor },
    )
    for (const row of page) {
      const value = BigInt(row.units)
      balances.set(
        row.account,
        balances.get(row.account) + value - BigInt(row.fee),
      )
      if (row.target) balances.set(row.target, balances.get(row.target) - value)
      if (row.source.startsWith(owner + '/plan/'))
        posted.add(row.source.split('/')[2])
      const minute = Math.floor(row.created / 60)
      if (!dates.has(minute))
        dates.set(minute, localClock(row.created * 1000, config.zone).day)
      rows.push({
        ...row,
        date: dates.get(minute),
        category: row.category || classify(row.kind, row.note),
      })
    }
    if (page.length < 200) break
    cursor = page[page.length - 1].seq
  }
  const total = String([...balances.values()].reduce((a, b) => a + b, 0n))
  const due = calendar(config.plans, posted, shift(day, 90))
  if (due.length) {
    const cancelled = await db.all(
      "SELECT source,revision FROM entries WHERE owner=:owner AND status='void' AND source LIKE '%/plan/%'",
      params,
    )
    const revisions = new Map(cancelled.map((r) => [r.source, r.revision]))
    for (const item of due)
      item.revision = revisions.get(owner + '/plan/' + item.key) || 0
  }
  const month = totals(rows, day.slice(0, 7) + '-01', day)
  const risk = forecast(total, due, day, config.budget, month.expense)
  // В статистику входят все страницы истории. Переводы не увеличивают расходы.
  const trend = Array.from({ length: 6 }, (_, i) => {
    const month = new Date(
      Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 6 + i, 1),
    )
      .toISOString()
      .slice(0, 7)
    const { income, expense, debt } = totals(rows, month + '-01', month + '-31')
    return { month, income, expense, debt }
  })
  const debts = config.plans
    .filter((p) => p.kind === 'debt')
    .map((p) => {
      let remaining = 0n,
        paid = 0
      for (let i = 0; i < p.count; i++) {
        if (posted.has(p.id + ':' + i)) paid++
        else remaining += BigInt(i === p.count - 1 ? p.last : p.units)
      }
      return {
        id: p.id,
        name: p.name,
        paid,
        count: p.count,
        remaining: String(remaining),
        paused: p.paused,
        grace: !!p.grace,
        start: p.start,
      }
    })
  return {
    ...config,
    trend,
    debts,
    lang,
    version,
    day,
    hour,
    sendHour: config.hour,
    total,
    due,
    rows,
    month,
    risk,
    accounts: config.accounts.map((a) => ({
      ...a,
      balance: String(balances.get(a.id)),
    })),
  }
}

function updateConfig(config, input) {
  const { accounts, categories, plans } = config
  const id = input.id
  if (input.action === 'importPlans') {
    check(
      Array.isArray(input.items) &&
        input.items.length > 0 &&
        input.items.length <= 50,
    )
    // Весь пакет проверяется до единственной записи настроек.
    for (const p of input.items) {
      check(typeof p.id === 'string' && /^[a-f0-9-]{32,36}$/.test(p.id))
      updateConfig(config, { ...p, action: 'plan', account: 'main' })
    }
    return
  }
  if (input.action === 'preferences') {
    check(
      Array.isArray(input.reports) &&
        input.reports.every((v) => ['day', 'week', 'month'].includes(v)),
    )
    check(Number.isInteger(input.hour) && input.hour >= 0 && input.hour <= 23)
    check(typeof input.zone === 'string' && input.zone.length <= 64)
    localClock(Date.now(), input.zone)
    Object.assign(config, {
      zone: input.zone,
      reports: [...new Set(input.reports)],
      hour: input.hour,
      reminders: !!input.reminders,
      budget: amount(input.budget, true),
    })
    return
  }
  if (input.action === 'pause') {
    const plan = select(plans, input.plan)
    plan.paused = !plan.paused
    return
  }
  const name = title(input.name)
  const kind = input.kind
  if (input.action === 'account' || input.action === 'category') {
    const list = input.action === 'account' ? accounts : categories
    check(
      list.length < 100 &&
        !list.some(
          (v) => v.name.toLowerCase() === name.toLowerCase() || v.id === id,
        ),
    )
    if (list === accounts) accounts.push({ id, name })
    else {
      check(['income', 'expense'].includes(kind))
      categories.push({ id, name, kind })
    }
    return
  }
  check(
    input.action === 'plan' &&
      plans.length < 100 &&
      !plans.some((v) => v.id === id),
  )
  const { start, repeat, account, category } = input
  check(
    ['once', 'daily', 'weekly', 'monthly', 'quarterly', 'yearly'].includes(
      repeat,
    ),
  )
  check(/^20\d\d-\d\d-\d\d$/.test(start) && shift(start, 0) === start)
  check(['expense', 'debt', 'income'].includes(kind))
  select(accounts, account)
  check(kind === 'debt' || select(categories, category).kind === kind)
  const count = repeat === 'once' ? 1 : input.count
  check(Number.isInteger(count) && count > 0 && count <= 360)
  const units = amount(input.amount)
  // Последний платёж может отличаться на одну сотую или на остаток долга.
  const last = input.last && count > 1 ? amount(input.last) : units
  plans.push({
    id,
    name,
    start,
    repeat,
    account,
    category: kind === 'debt' ? 'c12' : category,
    kind,
    count,
    units,
    last,
    endMonth: !!input.endMonth && repeat === 'monthly',
    weekdays: !!input.weekdays && kind === 'income',
    paused: false,
    grace: kind === 'debt' && repeat === 'once' && !!input.grace,
  })
}

export async function service(db, owner, input) {
  check(Number.isSafeInteger(owner) && owner > 0 && input)
  if (input.action === 'get') return snapshot(db, owner)
  if (input.action === 'language') {
    check(['ru', 'uz', 'en'].includes(input.lang))
    await ledger(db, owner).setLanguage(input.lang)
    return snapshot(db, owner)
  }
  check(typeof input.id === 'string' && /^[a-f0-9-]{32,36}$/.test(input.id))
  const { config, version } = await loadSettings(db, owner)
  if (input.action === 'edit' || input.action === 'void') {
    check(
      typeof input.source === 'string' && Number.isSafeInteger(input.revision),
    )
    const key = {
      ':owner': owner,
      ':source': input.source,
      ':rev': input.revision,
    }
    const where =
      "owner=:owner AND source=:source AND revision=:rev AND status='posted'"
    const row = await db.get('SELECT * FROM entries WHERE ' + where, key)
    if (!row) throw Error('stale')
    let fields = "status='void'"
    if (input.action === 'edit') {
      // Оплаченный взнос можно отменить и провести вновь только по графику.
      check(!row.source.startsWith(owner + '/plan/'))
      const value = amount(input.amount, row.kind === 'opening')
      const category = ['expense', 'income'].includes(row.kind)
        ? select(config.categories, input.category)
        : null
      if (category) check(category.kind === row.kind)
      const note = input.note || ''
      check(
        typeof note === 'string' && note.length <= 100 && !/[\r\n]/.test(note),
      )
      fields = 'units=:units,fee=:fee,note=:note,category=:cat'
      Object.assign(key, {
        ':units': ['income', 'opening'].includes(row.kind) ? value : -value,
        ':fee': row.kind === 'transfer' ? amount(input.fee || '0', true) : 0,
        ':note': note.trim(),
        ':cat': category?.id || row.category,
      })
    }
    const result = await db.run(
      'UPDATE entries SET ' + fields + ',revision=revision+1 WHERE ' + where,
      key,
    )
    if (!result.rowsAffected) throw Error('stale')
    return snapshot(db, owner)
  }
  if (input.action === 'entry' || input.action === 'pay') {
    const payment = input.action === 'pay'
    const item = payment
      ? (await snapshot(db, owner)).due.find((v) => v.key === input.key)
      : input
    if (!item) throw Error('stale')
    if (payment && item.revision !== (input.revision ?? 0)) throw Error('stale')
    const { kind, account } = item
    check(['income', 'expense', 'transfer', 'opening', 'debt'].includes(kind))
    select(config.accounts, account)
    const transfer = kind === 'transfer'
    const target = transfer ? select(config.accounts, item.target).id : ''
    check(target !== account)
    const fee = transfer ? amount(item.fee || '0', true) : 0
    const value = payment ? item.units : amount(item.amount, kind === 'opening')
    const category = ['income', 'expense'].includes(kind)
      ? select(config.categories, item.category)
      : null
    if (category) check(category.kind === kind)
    const source = owner + (payment ? '/plan/' + item.key : '/web/' + input.id)
    // Платёж привязан к номеру в расписании, даже если пользователь нажал дважды.
    const result = await db.run(
      `INSERT INTO entries(source,owner,created,kind,units,note,status,account,target,fee,category)
      SELECT :source,:owner,:created,:kind,:units,:note,'posted',:account,:target,:fee,:category
      WHERE (:kind <> 'opening' OR NOT EXISTS
        (SELECT 1 FROM entries WHERE owner=:owner AND status='posted' AND (account=:account OR target=:account)))
      AND COALESCE((SELECT version FROM settings WHERE owner=:owner),0)=:version
      ON CONFLICT(source) DO UPDATE SET status='posted',created=excluded.created,revision=entries.revision+1
      WHERE entries.status='void' AND entries.owner=:owner AND :payment=1 AND entries.revision=:rev`,
      {
        ':source': source,
        ':payment': payment ? 1 : 0,
        ':rev': payment ? input.revision || 0 : 0,
        ':owner': owner,
        ':created': Math.floor(Date.now() / 1000),
        ':kind': kind,
        ':units': ['income', 'opening'].includes(kind) ? value : -value,
        ':note': payment ? item.name : input.note ? title(input.note) : '',
        ':account': account,
        ':target': target,
        ':fee': fee,
        ':version': version,
        ':category': category?.id || (kind === 'debt' ? 'c12' : ''),
      },
    )
    if (
      !result.rowsAffected &&
      !(await db.get(
        "SELECT 1 AS ok FROM entries WHERE source=:source AND status='posted'",
        {
          ':source': source,
        },
      ))
    )
      throw Error('stale')
  } else {
    if (input.version !== version) throw Error('stale')
    updateConfig(config, input)
    const saved = await db.run(
      `INSERT INTO settings(owner,data,version,next_run) VALUES(:owner,:data,1,:next)
      ON CONFLICT(owner) DO UPDATE SET data=excluded.data,version=settings.version+1,next_run=excluded.next_run
      WHERE settings.version=:version`,
      {
        ':owner': owner,
        ':data': JSON.stringify(config),
        ':version': version,
        ':next': config.reminders || config.reports.length ? 1 : 0,
      },
    )
    if (!saved.rowsAffected) throw Error('stale')
  }
  return snapshot(db, owner)
}
