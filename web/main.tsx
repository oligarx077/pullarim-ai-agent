import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  House,
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  Wallet,
  Settings2,
  Eye,
  EyeOff,
  CalendarDays,
  History,
  Plus,
  Mic,
  ScanLine,
  FileUp,
  Pause,
  Play,
  ChevronRight,
  RefreshCw,
} from 'lucide-react'
import { formatMoney } from '../tgcloud/lib/pilot.js'
import './style.css'
import { Motion, Spark, SparkPanel } from './Spark'
import { locales } from '../tgcloud/lib/keyboard.js'
import { parseEntry } from '../tgcloud/lib/pilot.js'
import { classify } from '../tgcloud/lib/finance.js'
import { scan, dictate } from './capture'
import type { Point } from './Trend'
const Trend = React.lazy(() => import('./Trend'))

type Item = {
  id: string
  name: string
  kind: string
  balance: string
  paused: boolean
}
type Due = Item & {
  revision: number
  key: string
  date: string
  units: number
  number: number
  count: number
  account: string
}
type Entry = {
  revision: number
  source: string
  date: string
  kind: string
  units: number
  account: string
  category: string
  note: string
  target: string
  fee: number
}
type State = {
  trend: Point[]
  debts: {
    id: string
    name: string
    remaining: string
    paid: number
    count: number
    grace: boolean
    start: string
    paused: boolean
  }[]
  lang: 'ru' | 'uz' | 'en'
  day: string
  total: string
  version: number
  accounts: Item[]
  categories: Item[]
  rows: Entry[]
  count: number
  due: Due[]
  plans: Item[]
  zone: string
  budget: number
  reports: string[]
  sendHour: number
  reminders: boolean
  month: {
    income: string
    expense: string
    debt: string
    net: string
    groups: { id: string; value: string }[]
  }
  risk: { safe: string; available: string; days: number; shortfall: string }
}
type Request = Record<string, unknown>
type TelegramApp = {
  ready(): void
  expand(): void
  initData: string
  Serverless?: {
    call(
      method: string,
      input: Request,
      done: (error: { message: string } | null, value: State) => void,
    ): void
  }
}
const tg = (window as unknown as { Telegram?: { WebApp: TelegramApp } })
  .Telegram?.WebApp
tg?.ready()
tg?.expand()

function call(input: Request) {
  return new Promise<State>((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('timeout')), 18000)
    tg!.Serverless!.call('finance', input, (error, data) => {
      clearTimeout(timer)
      if (error) reject(Error(error.message))
      else resolve(data)
    })
  })
}
const decimal = (n: number) =>
  (BigInt(n) / 100n).toString() + '.' + String(n % 100).padStart(2, '0')
const dateLabel = (day: string) => day.split('-').reverse().join('.')
const standalone = !tg?.initData || !tg?.Serverless
const colors = ['#c0fa37', '#a395ff', '#ff9866', '#64e2d1', '#ffc65c']

function App() {
  const [panel, setPanel] = useState('')
  const [motion, setMotion] = useState(() => {
    try {
      return localStorage.getItem('sparkMotion') !== 'off'
    } catch {
      return true
    }
  })
  const [state, setState] = useState<State>()
  const [tab, page] = useState(0)
  const [modal, show] = useState('')
  const [kind, setKind] = useState('expense')
  const [repeat, setRepeat] = useState('monthly')
  const [payment, select] = useState<Due>()
  const [busy, setBusy] = useState(false)
  const [failure, fail] = useState('')
  const [hidden, hide] = useState(false)
  const [offset, setOffset] = useState(0)
  const [filter, setFilter] = useState('')
  const [row, setRow] = useState<Entry>()
  const [draft, prefill] = useState({ amount: '', note: '', category: '' })
  const [quick, write] = useState('')
  const [hint, say] = useState('')
  const [reading, read] = useState(false)
  const [items, preview] = useState<
    Array<{
      name: string
      start: string
      amount: string
      count: number
      last?: string
      repeat: string
      kind: string
      id: string
      endMonth?: boolean
      grace?: boolean
      category?: string
    }>
  >([])
  const requestId = useRef('')
  const lock = useRef(false)
  const lang = state?.lang || 'uz'
  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])
  const tr = (ru: string, uz: string, en: string) => ({ ru, uz, en })[lang]
  const money = (value: number | string) =>
    hidden
      ? '•••••'
      : formatMoney(value).replace(',00 UZS', '').replace(' UZS', '')
  const names: Record<string, string> = {
    edit: tr('Изменить операцию', 'Yozuvni tahrirlash', 'Edit entry'),
    void: tr('Отменить операцию', 'Yozuvni bekor qilish', 'Void entry'),
    importPlans: tr(
      'Импорт платежей',
      'To‘lovlarni yuklash',
      'Import payments',
    ),
    income: tr('Доход', 'Daromad', 'Income'),
    expense: tr('Расход', 'Xarajat', 'Expense'),
    transfer: tr('Перевод', 'O‘tkazma', 'Transfer'),
    opening: tr('Начальный остаток', 'Boshlang‘ich qoldiq', 'Opening balance'),
    debt: tr('Погашение долга', 'Qarz to‘lovi', 'Debt payment'),
    account: tr('Счёт', 'Hisob', 'Account'),
    category: tr('Категория', 'Toifa', 'Category'),
    plan: tr('Новый платёж', 'Yangi to‘lov', 'New payment'),
    pay: tr('Подтверждение', 'Tasdiqlash', 'Confirmation'),
    entry: tr('Операция', 'Amaliyot', 'Entry'),
  }
  const tabs = [
    tr('Главная', 'Asosiy', 'Home'),
    tr('История', 'Tarix', 'History'),
    tr('Календарь', 'Taqvim', 'Calendar'),
    tr('Счета', 'Hisoblar', 'Accounts'),
    tr('Настройки', 'Sozlamalar', 'Settings'),
  ]
  const icons = [House, History, CalendarDays, Wallet, Settings2]
  async function run(input: Request = { action: 'get' }, silent = false) {
    if (lock.current || standalone) return
    lock.current = true
    if (!silent) setBusy(true)
    try {
      const data = await call(input)
      setState(data)
      if (input.action === 'language') setPanel('')
      setOffset(Number(input.offset || 0))
      if (!silent) {
        show('')
        fail('')
      }
    } catch (error) {
      if (!silent) fail(error instanceof Error ? error.message : 'error')
    } finally {
      lock.current = false
      setBusy(false)
    }
  }
  useEffect(() => {
    if (!state) void run()
    const refresh = () => {
      if (!document.hidden && !modal && !panel && tab !== 4 && !offset)
        void run({ action: 'get' }, true)
    }
    document.addEventListener('visibilitychange', refresh)
    const timer = setInterval(refresh, 30000)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [modal, panel, tab, offset, !!state])
  function open(name: string, type = 'expense', due?: Due) {
    setRow(undefined)
    prefill({ amount: '', note: '', category: '' })
    say('')
    requestId.current = crypto.randomUUID()
    setKind(type)
    setRepeat('monthly')
    select(due)
    fail('')
    show(name)
  }
  function go(i: number) {
    if (offset) void run()
    setFilter('')
    fail('')
    page(i)
    window.scrollTo(0, 0)
  }
  const errorBox = failure && (
    <div role="alert">
      {failure === 'stale'
        ? tr(
            'Данные изменились или остаток уже задан. Обновите данные.',
            'Ma’lumot o‘zgardi. Yangilang.',
            'Data changed. Refresh first.',
          )
        : tr(
            'Проверьте ввод и соединение.',
            'Ma’lumot va ulanishni tekshiring.',
            'Check input and connection.',
          )}{' '}
      <button type="button" onClick={() => run()}>
        <RefreshCw size={17} />
      </button>
    </div>
  )
  if (standalone || !state)
    return (
      <main className="launch">
        <Motion.Provider value={motion}>
          <Spark name="app" size={104} />
        </Motion.Provider>
        <h1>Pullarim</h1>
        {standalone ? (
          <a href="https://t.me/pullarimagent">Telegram orqali ochish ↗</a>
        ) : (
          errorBox || <RefreshCw className="animate-spin" />
        )}
      </main>
    )
  const d = state
  const acc = (id: string) => d.accounts.find((a) => a.id === id)?.name
  const cat = (id: string) => d.categories.find((c) => c.id === id)?.name
  const unit = tr('сум', 'so‘m', 'UZS')
  const interpret = (text: string) => {
    const e = parseEntry(text.trim())
    if (!e) {
      say(
        tr(
          'Укажите одну сумму и назначение',
          'Bitta summa va maqsadni kiriting',
          'Enter one amount and purpose',
        ),
      )
      return
    }
    open('entry', e.kind)
    prefill({
      amount: decimal(Math.abs(e.units)),
      note: e.note,
      category: classify(e.kind, e.note),
    })
    write('')
  }
  async function capture(file?: File) {
    read(true)
    say(
      file
        ? tr('Читаю чек на устройстве…', 'Chek o‘qilmoqda…', 'Reading locally…')
        : tr('Слушаю…', 'Tinglayapman…', 'Listening…'),
    )
    try {
      if (!file) {
        const phrase = await dictate(lang)
        write(phrase)
        interpret(phrase)
        return
      }
      const value = await Promise.race([
        scan(file, lang),
        new Promise<string>((_, reject) =>
          setTimeout(() => reject(Error()), 60000),
        ),
      ])
      if (!value) throw Error()
      open('entry')
      prefill({
        amount: value,
        note: tr('Чек', 'Chek', 'Receipt'),
        category: 'c8',
      })
    } catch {
      say(
        file
          ? tr(
              'Не удалось определить итог. Введите сумму вручную.',
              'Jami topilmadi. Summani kiriting.',
              'Total unclear. Enter manually.',
            )
          : tr(
              'Локальная диктовка недоступна. Используйте микрофон клавиатуры.',
              'Klaviatura mikrofonidan foydalaning.',
              'Use the keyboard microphone instead.',
            ),
      )
    } finally {
      read(false)
    }
  }
  const actionButtons = (
    <div className="actions">
      {['income', 'expense', 'transfer'].map((type, i) => {
        return (
          <button key={type} onClick={() => open('entry', type)}>
            <Spark name={i === 2 ? 'balance' : type} size={36} />
            {names[type]}
          </button>
        )
      })}
    </div>
  )
  const history = (entries: Entry[]) =>
    entries.length ? (
      entries.map((row) => (
        <button
          type="button"
          className="line"
          key={row.source}
          onClick={() => {
            open(row.source.includes('/plan/') ? 'void' : 'edit', row.kind)
            setRow(row)
          }}
        >
          <i className={row.kind}>
            {row.kind === 'transfer' ? (
              <ArrowLeftRight />
            ) : row.units >= 0 ? (
              <ArrowDownLeft />
            ) : (
              <ArrowUpRight />
            )}
          </i>
          <div>
            <b>{row.note || cat(row.category) || names[row.kind]}</b>
            <small>
              {dateLabel(row.date)} · {acc(row.account)}{' '}
              {row.target
                ? '→ ' + acc(row.target)
                : row.note
                  ? ' · ' + (cat(row.category) || names[row.kind])
                  : ''}
            </small>
          </div>
          <strong className={row.units > 0 ? 'positive' : ''}>
            {row.units > 0 ? '+' : ''}
            {money(row.units)}
            {row.fee > 0 && (
              <small>
                −{money(row.fee)} · {cat('c13')}
              </small>
            )}
          </strong>
        </button>
      ))
    ) : (
      <p>
        {tr('Операций пока нет', 'Hozircha amaliyotlar yo‘q', 'No entries yet')}
      </p>
    )
  const bills = (list: Due[]) =>
    list.length ? (
      list.map((item) => (
        <button
          className="line"
          key={item.key}
          onClick={() => open('pay', item.kind, item)}
        >
          <i className={item.date < d.day ? 'late' : ''}>
            {item.date.slice(-2)}.{item.date.slice(5, 7)}
          </i>
          <div>
            <b>{item.name}</b>
            <small>
              {acc(item.account)} · {item.number}/{item.count}
            </small>
          </div>
          <strong>
            {item.kind === 'income' ? '+' : '−'}
            {money(item.units)}
          </strong>
          <ChevronRight size={16} />
        </button>
      ))
    ) : (
      <p>
        {tr(
          'На ближайшие 90 дней платежей нет',
          'Yaqin 90 kunda to‘lovlar yo‘q',
          'No payments in the next 90 days',
        )}
      </p>
    )
  const newButton = (type: string) => (
    <button className="new" onClick={() => open(type)}>
      <Plus size={18} />
      {names[type]}
    </button>
  )
  const options = (items: Item[]) =>
    items.map((a) => (
      <option key={a.id} value={a.id}>
        {a.name}
      </option>
    ))
  const field = (name: string, label: string, value = '', required = true) => (
    <label>
      {label}
      <input
        inputMode="decimal"
        required={required}
        name={name}
        defaultValue={value}
        placeholder="0,00"
        pattern="[0-9]+([.,][0-9]{1,2})?"
      />
    </label>
  )
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const action = modal || 'preferences'
    void run({
      ...Object.fromEntries(form),
      action,
      version: d.version,
      id: requestId.current || crypto.randomUUID(),
      kind,
      repeat,
      count: Number(form.get('count')),
      hour: Number(form.get('hour')),
      reports: form.getAll('reports'),
      key: payment?.key,
      source: row?.source,
      revision: row?.revision ?? payment?.revision,
      items: modal === 'importPlans' ? items : undefined,
    })
  }
  return (
    <Motion.Provider value={motion}>
      <main>
        <header>
          <b>
            <svg viewBox="0 0 36 36" width="31" height="31" aria-hidden="true">
              <path
                fill="currentColor"
                d="M2 33 10 3H26Q36 3 33 14Q31 23 21 23H15L17 16H22Q25 16 26 13Q27 10 23 10H16L10 33Z"
              />
              <path
                fill="white"
                d="M24 22Q25 27 31 28Q25 29 24 35Q23 29 17 28Q23 27 24 22Z"
              />
            </svg>
            Pullarim
          </b>
          <span className="grow" />
          <button
            className="lang-short"
            onClick={() => {
              fail('')
              setPanel('language')
            }}
            aria-label={tr('Язык', 'Til', 'Language')}
          >
            <Spark name="language" size={21} />
            {lang.toUpperCase()}
          </button>
          <button
            aria-label={
              hidden
                ? tr('Показать суммы', 'Summalarni ko‘rsatish', 'Show amounts')
                : tr('Скрыть суммы', 'Summalarni yashirish', 'Hide amounts')
            }
            onClick={() => hide(!hidden)}
          >
            {hidden ? <EyeOff /> : <Eye />}
          </button>
          <button
            onClick={() => run()}
            disabled={busy}
            aria-label={tr('Обновить', 'Yangilash', 'Refresh')}
          >
            <RefreshCw size={19} className={busy ? 'animate-spin' : ''} />
          </button>
        </header>
        {!modal && !panel && errorBox}
        {tab !== 0 && <h1>{tabs[tab]}</h1>}
        {tab === 0 && (
          <>
            <section className="hero">
              <svg
                className="circuit"
                viewBox="0 0 170 110"
                fill="none"
                aria-hidden="true"
              >
                <g stroke="currentColor" strokeWidth="1.5">
                  <path d="M170 14H100L77 37H31L14 54H0M170 22H105L82 45H35L17 63M170 95H114L95 76H48L38 86H18M170 104H110L91 85H62L48 99H30" />
                </g>
                <g fill="currentColor">
                  {[
                    [17, 63],
                    [18, 86],
                    [30, 99],
                    [31, 37],
                  ].map(([x, y]) => (
                    <circle key={x} cx={x} cy={y} r="3" />
                  ))}
                </g>
              </svg>
              <div className="wallet-art">
                <Spark name="app" size={96} />
              </div>
              <span>
                {tr('Общий баланс', 'Umumiy balans', 'Total balance')} ·{' '}
                {d.day.slice(5, 7)}/{d.day.slice(0, 4)}
              </span>
              <h1 className={money(d.total).length > 11 ? 'long' : ''}>
                {money(d.total)} <em>{unit}</em>
              </h1>
              <div className="cashflow">
                <div>
                  <ArrowDownLeft size={15} /> {names.income}
                  <b>+{money(d.month.income)}</b>
                </div>
                <div>
                  <ArrowUpRight size={15} /> {names.expense}
                  <b>−{money(d.month.expense)}</b>
                </div>
              </div>
            </section>
            {actionButtons}
            <section className="composer">
              <h2>
                <Spark name="commands" size={24} />
                {tr('Быстрая запись', 'Tezkor yozuv', 'Quick entry')}
                <button
                  aria-label={tr('Помощь', 'Yordam', 'Help')}
                  onClick={() => {
                    fail('')
                    setPanel('help')
                  }}
                >
                  <Spark name="help" size={24} />
                </button>
              </h2>
              <form
                className="quick"
                onSubmit={(e) => {
                  e.preventDefault()
                  interpret(quick)
                }}
              >
                <input
                  required
                  aria-label={tr(
                    'Текст операции',
                    'Amaliyot matni',
                    'Entry text',
                  )}
                  maxLength={120}
                  placeholder={tr(
                    'Бензин 150 тыс',
                    'Benzin 150 ming',
                    'Fuel 150000',
                  )}
                  value={quick}
                  onChange={(e) => write(e.target.value)}
                />
                <button disabled={reading} aria-label={names.entry}>
                  <ArrowUpRight />
                </button>
              </form>
              <div className="capture">
                <label>
                  <ScanLine size={17} />
                  {tr('Фото чека', 'Chek rasmi', 'Receipt photo')}
                  <input
                    type="file"
                    hidden
                    disabled={reading}
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      e.target.value = ''
                      if (file) void capture(file)
                    }}
                  />
                </label>
                <button disabled={reading} onClick={() => capture()}>
                  <Mic size={17} />
                  {tr('Диктовка', 'Ovoz', 'Dictate')}
                </button>
              </div>
              {hint && <small role="status">{hint}</small>}
            </section>
            <section className="stats">
              <div>
                <small>
                  {tr('Лимит в день', 'Kunlik limit', 'Daily allowance')}
                </small>
                <b>
                  {money(d.risk.safe)} {unit}
                </b>
              </div>
              <div>
                <small>
                  {tr('После платежей', 'To‘lovlardan so‘ng', 'After bills')} ·{' '}
                  {d.risk.days} {tr('дн.', 'kun', 'days')}
                </small>
                <b>
                  {money(d.risk.available)} {unit}
                </b>
              </div>
            </section>
            {d.risk.shortfall && (
              <p className="late">
                ⚠ {tr('Дефицит с', 'Mablag‘ yetishmasligi', 'Shortfall from')}{' '}
                {dateLabel(d.risk.shortfall)}
              </p>
            )}
            {d.count === 0 && (
              <button className="new" onClick={() => open('entry', 'opening')}>
                <Plus />
                {names.opening}
              </button>
            )}
            <section>
              <h2 onClick={() => go(2)}>
                {tr(
                  'Ближайшие платежи',
                  'Yaqin to‘lovlar',
                  'Upcoming payments',
                )}
                <ChevronRight />
              </h2>
              {bills(d.due.slice(0, 3))}
              {!d.due.length && newButton('plan')}
            </section>
            <section>
              <h2 onClick={() => go(1)}>
                <Spark name="history" size={24} />
                {tr(
                  'Последние операции',
                  'Oxirgi amaliyotlar',
                  'Recent activity',
                )}
                <ChevronRight />
              </h2>
              {history(d.rows.slice(0, 4))}
            </section>
          </>
        )}
        {tab === 1 && (
          <>
            {actionButtons}
            {!hidden && d.trend && (
              <React.Suspense fallback={<p>…</p>}>
                <Trend
                  data={d.trend}
                  labels={[
                    tr('За 6 месяцев', '6 oy', '6 months'),
                    names.income,
                    names.expense,
                    names.debt,
                  ]}
                  money={money}
                />
              </React.Suspense>
            )}
            <section>
              <h2>
                {tr('Расходы за месяц', 'Oylik xarajatlar', 'Monthly expenses')}
                <b>{money(d.month.expense)}</b>
              </h2>
              {d.budget > 0 && (
                <>
                  <progress value={Number(d.month.expense)} max={d.budget} />
                  <small>
                    {tr('Бюджет', 'Budjet', 'Budget')} · {money(d.budget)}{' '}
                    {unit} ·{' '}
                    {Math.floor((100 * Number(d.month.expense)) / d.budget)}%
                  </small>
                </>
              )}
              {d.month.groups.map((g, i) => (
                <div key={g.id} className="bar">
                  <div>
                    {cat(g.id)}
                    <strong>{money(g.value)}</strong>
                  </div>
                  <div
                    style={{
                      background: colors[i % 5],
                      width:
                        (Number(g.value) * 100) / Number(d.month.expense) + '%',
                    }}
                  />
                </div>
              ))}
              <p>
                {names.debt} · {money(d.month.debt)} {unit}
              </p>
            </section>
            <section>
              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                <option value="">
                  {tr('Все счета', 'Barcha hisoblar', 'All accounts')}
                </option>
                {options(d.accounts)}
              </select>
              {history(
                d.rows.filter(
                  (r) => !filter || [r.account, r.target].includes(filter),
                ),
              )}
              <div className="flex justify-between">
                {offset > 0 && (
                  <button
                    onClick={() => run({ action: 'get', offset: offset - 50 })}
                  >
                    ←
                  </button>
                )}
                {offset + 50 < d.count && (
                  <button
                    onClick={() => run({ action: 'get', offset: offset + 50 })}
                  >
                    →
                  </button>
                )}
              </div>
            </section>
          </>
        )}
        {tab === 2 && (
          <>
            {newButton('plan')}
            {d.debts?.map((p) => (
              <section key={p.id}>
                <h2>
                  {p.name}
                  {p.paused ? ' Ⅱ' : ''}
                  <b>
                    {p.paid}/{p.count}
                  </b>
                </h2>
                <progress value={p.paid} max={p.count} />
                <small>
                  {p.grace
                    ? tr(
                        'Для сохранения льготы до ',
                        'Imtiyoz uchun muddat ',
                        'Grace payment by ',
                      ) + dateLabel(p.start)
                    : tr(
                        'Осталось по графику',
                        'Jadval bo‘yicha qoldiq',
                        'Remaining scheduled',
                      )}{' '}
                  · {money(p.remaining)} {unit}
                </small>
              </section>
            ))}
            <section>{bills(d.due)}</section>
            {!!d.plans.length && (
              <section>
                <h2>{tr('Расписания', 'Jadvallar', 'Schedules')}</h2>
                {d.plans.map((p) => (
                  <button
                    key={p.id}
                    className="line"
                    disabled={busy}
                    onClick={() =>
                      run({
                        action: 'pause',
                        plan: p.id,
                        id: crypto.randomUUID(),
                        version: d.version,
                      })
                    }
                  >
                    <div>{p.name}</div>
                    {p.paused ? <Play /> : <Pause />}
                  </button>
                ))}
              </section>
            )}
          </>
        )}
        {tab === 3 && (
          <>
            <section>
              {d.accounts.map((a) => (
                <div className="line" key={a.id}>
                  <i>
                    <Spark name="balance" size={30} />
                  </i>
                  <div>{a.name}</div>
                  <strong>
                    {money(a.balance)} {unit}
                  </strong>
                </div>
              ))}
              {newButton('account')}
            </section>
            <button className="new" onClick={() => open('entry', 'opening')}>
              {names.opening}
            </button>
            <section>
              {newButton('category')}
              {['income', 'expense'].map((k) => (
                <div key={k}>
                  <h2>{names[k]}</h2>
                  <div className="flex flex-wrap gap-2">
                    {d.categories
                      .filter((c) => c.kind === k)
                      .map((c) => (
                        <span className="chip" key={c.id}>
                          {c.name}
                        </span>
                      ))}
                  </div>
                </div>
              ))}
            </section>
          </>
        )}
        {tab === 4 && (
          <form key={d.version} onSubmit={submit}>
            <button
              className="choice"
              type="button"
              onClick={() => {
                fail('')
                setPanel('language')
              }}
            >
              <Spark name="language" />
              {tr('Язык', 'Til', 'Language')}
              <small>{locales.find((l) => l[0] === lang)?.[2]}</small>
              <ChevronRight size={16} />
            </button>
            <label className="toggle motion">
              <input
                type="checkbox"
                checked={motion}
                onChange={(e) => {
                  setMotion(e.target.checked)
                  try {
                    localStorage.setItem(
                      'sparkMotion',
                      e.target.checked ? 'on' : 'off',
                    )
                  } catch {}
                }}
              />
              {tr(
                'Анимации Spark 3D',
                'Spark 3D animatsiyalari',
                'Spark 3D animations',
              )}
            </label>
            <label className="import-file">
              <FileUp size={18} />
              {names.importPlans} <small>JSON</small>
              <input
                type="file"
                accept=".json"
                onChange={async (e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (!file) return
                  try {
                    if (file.size > 50000) throw Error()
                    const list = JSON.parse(await file.text())
                    if (
                      !Array.isArray(list) ||
                      !list.length ||
                      list.length > 50 ||
                      list.some(
                        (p) =>
                          !p ||
                          typeof p.name !== 'string' ||
                          !/^20\d\d-\d\d-\d\d$/.test(p.start) ||
                          !/^\d+([.,]\d{1,2})?$/.test(p.amount) ||
                          !Number.isInteger(p.count) ||
                          !['once', 'monthly'].includes(p.repeat) ||
                          !['debt', 'expense'].includes(p.kind) ||
                          p.weekdays,
                      )
                    )
                      throw Error()
                    preview(list)
                    open('importPlans')
                  } catch {
                    fail('invalid')
                  }
                }}
              />
            </label>
            <label>
              {tr('Часовой пояс', 'Vaqt mintaqasi', 'Time zone')}
              <select name="zone" defaultValue={d.zone}>
                {[
                  ...new Set([
                    d.zone,
                    'Asia/Tashkent',
                    'UTC',
                    ...Intl.supportedValuesOf('timeZone'),
                  ]),
                ].map((z) => (
                  <option key={z}>{z}</option>
                ))}
              </select>
            </label>
            {field(
              'budget',
              tr(
                'Бюджет на месяц · 0 без лимита',
                'Oylik budjet · 0 cheklovsiz',
                'Monthly budget · 0 unlimited',
              ),
              decimal(d.budget),
            )}
            <label className="toggle">
              <input
                name="reminders"
                type="checkbox"
                defaultChecked={d.reminders}
              />
              {tr(
                'Напоминания за 7, 3, 1 день, в срок и при просрочке',
                '7, 3, 1 kun oldin, to‘lov kunida va kechikkanda eslatish',
                'Remind 7, 3, 1 days before, on due date and overdue',
              )}
            </label>
            <h2>
              {tr(
                'Отчёты в Telegram',
                'Telegram hisobotlari',
                'Telegram reports',
              )}
            </h2>
            {['day', 'week', 'month'].map((v, i) => (
              <label key={v} className="toggle">
                <input
                  type="checkbox"
                  name="reports"
                  value={v}
                  defaultChecked={d.reports.includes(v)}
                />
                {
                  [
                    tr('За вчера', 'Kecha', 'Yesterday'),
                    tr(
                      'За неделю по понедельникам',
                      'Har dushanba',
                      'Weekly on Mondays',
                    ),
                    tr(
                      'За месяц 1-го числа',
                      'Har oyning 1-kuni',
                      'Monthly on the 1st',
                    ),
                  ][i]
                }
              </label>
            ))}
            <label>
              {tr('Время отправки', 'Yuborish vaqti', 'Delivery time')}
              <select name="hour" defaultValue={d.sendHour}>
                {Array.from({ length: 24 }, (_, i) => (
                  <option value={i} key={i}>
                    {String(i).padStart(2, '0')}:00
                  </option>
                ))}
              </select>
            </label>
            <button className="primary" disabled={busy}>
              <Spark name="confirm" />
              {tr('Сохранить', 'Saqlash', 'Save')}
            </button>
          </form>
        )}
        <nav>
          {tabs.map((t, i) => {
            const Icon = icons[i]
            return (
              <button
                className={tab === i ? 'active' : ''}
                aria-current={tab === i ? 'page' : undefined}
                key={t}
                onClick={() => go(i)}
              >
                <Icon size={21} />
                {t}
              </button>
            )
          })}
        </nav>
        {panel && (
          <SparkPanel
            lang={lang}
            busy={busy}
            language={panel === 'language'}
            error={errorBox}
            choose={(code) => run({ action: 'language', lang: code })}
            close={() => {
              setPanel('')
              fail('')
            }}
          />
        )}
        {modal && (
          <div className="shade">
            <form className="sheet" onSubmit={submit}>
              <h2>
                {names[modal]}
                <button
                  type="button"
                  aria-label={tr('Закрыть', 'Yopish', 'Close')}
                  disabled={busy}
                  onClick={() => {
                    show('')
                    fail('')
                  }}
                >
                  <Spark name="cancel" />
                </button>
              </h2>
              {['account', 'category', 'plan'].includes(modal) && (
                <label>
                  {tr('Название', 'Nomi', 'Name')}
                  <input name="name" maxLength={56} required />
                </label>
              )}
              {['category', 'plan', 'entry'].includes(modal) && (
                <select value={kind} onChange={(e) => setKind(e.target.value)}>
                  {[
                    'expense',
                    'income',
                    ...(modal === 'category' ? [] : ['debt']),
                    ...(modal === 'entry' ? ['transfer', 'opening'] : []),
                  ].map((k) => (
                    <option key={k} value={k}>
                      {names[k]}
                    </option>
                  ))}
                </select>
              )}
              {modal === 'importPlans' && (
                <>
                  <p>Pullarim · {unit}</p>
                  {items.map((p, i) => (
                    <div className="line" key={i}>
                      <div>
                        {p.name}
                        <small>
                          {names[p.kind]} · {dateLabel(p.start)} ·{' '}
                          {p.repeat === 'once'
                            ? tr('Разово', 'Bir marta', 'Once')
                            : tr('Ежемесячно', 'Har oy', 'Monthly')}{' '}
                          {p.endMonth
                            ? ' · ' +
                              tr('Конец месяца', 'Oy oxiri', 'Month end')
                            : ''}
                        </small>
                      </div>
                      <b>
                        {p.count} × {p.amount}
                        {p.last && (
                          <small>
                            {tr('Последний', 'Oxirgi', 'Last')} · {p.last}
                          </small>
                        )}
                      </b>
                    </div>
                  ))}
                </>
              )}
              {modal === 'void' && row && (
                <p>
                  {row.note || names[row.kind]} · {dateLabel(row.date)} ·{' '}
                  {money(row.units)} {unit}
                  <br />
                  {row.source.includes('/plan/')
                    ? tr(
                        'Взнос вернётся в график.',
                        'To‘lov jadvalga qaytadi.',
                        'Payment will return to schedule.',
                      )
                    : tr(
                        'Запись будет исключена из баланса и отчётов.',
                        'Yozuv balans va hisobotlardan chiqariladi.',
                        'Exclude this entry from balance and reports.',
                      )}
                </p>
              )}
              {modal === 'edit' && row && (
                <p>
                  {names[row.kind]} · {acc(row.account)} · {dateLabel(row.date)}
                </p>
              )}
              {['entry', 'plan', 'edit'].includes(modal) && (
                <>
                  {field(
                    'amount',
                    tr('Сумма', 'Summa', 'Amount') + ' · ' + unit,
                    row ? decimal(Math.abs(row.units)) : draft.amount,
                  )}
                  {!row && (
                    <label>
                      {names.account}
                      <select name="account">{options(d.accounts)}</select>
                    </label>
                  )}
                  {['expense', 'income'].includes(kind) && (
                    <label>
                      {names.category}
                      <select
                        key={kind}
                        name="category"
                        defaultValue={row?.category || draft.category}
                      >
                        {options(d.categories.filter((c) => c.kind === kind))}
                      </select>
                    </label>
                  )}
                  {kind === 'transfer' && (
                    <>
                      {!row && (
                        <label>
                          {tr('Куда', 'Qayerga', 'Destination')}
                          <select
                            name="target"
                            defaultValue={d.accounts[1]?.id}
                          >
                            {options(d.accounts)}
                          </select>
                        </label>
                      )}
                      {field(
                        'fee',
                        cat('c13') || 'Fee',
                        row ? decimal(row.fee) : '0',
                      )}
                    </>
                  )}
                  {modal !== 'plan' && (
                    <label>
                      {tr('Комментарий', 'Izoh', 'Note')}
                      <input
                        name="note"
                        maxLength={row ? 100 : 56}
                        defaultValue={row?.note || draft.note}
                      />
                    </label>
                  )}
                </>
              )}
              {modal === 'plan' && (
                <>
                  {kind === 'debt' && repeat === 'once' && (
                    <label className="toggle">
                      <input name="grace" type="checkbox" />
                      {tr(
                        'Платёж для сохранения льготного периода',
                        'Imtiyozli davr uchun to‘lov',
                        'Grace period payment',
                      )}
                    </label>
                  )}
                  <label>
                    {tr('Первая дата', 'Birinchi sana', 'First date')}
                    <input
                      type="date"
                      name="start"
                      required
                      defaultValue={d.day}
                    />
                  </label>
                  <select
                    value={repeat}
                    onChange={(e) => setRepeat(e.target.value)}
                  >
                    {[
                      'once',
                      'daily',
                      'weekly',
                      'monthly',
                      'quarterly',
                      'yearly',
                    ].map((v, i) => (
                      <option key={v} value={v}>
                        {
                          tr(
                            'Разово|Ежедневно|Еженедельно|Ежемесячно|Ежеквартально|Ежегодно',
                            'Bir marta|Har kuni|Har hafta|Har oy|Har chorak|Har yili',
                            'Once|Daily|Weekly|Monthly|Quarterly|Yearly',
                          ).split('|')[i]
                        }
                      </option>
                    ))}
                  </select>
                  {repeat !== 'once' && (
                    <>
                      <label>
                        {tr(
                          'Количество платежей',
                          'To‘lovlar soni',
                          'Number of payments',
                        )}
                        <input
                          name="count"
                          required
                          type="number"
                          min="1"
                          max="360"
                          defaultValue="12"
                        />
                      </label>
                      {field(
                        'last',
                        tr(
                          'Последняя сумма, если отличается',
                          'Oxirgi summa farq qilsa',
                          'Final amount if different',
                        ),
                        '',
                        false,
                      )}
                    </>
                  )}
                  {repeat === 'monthly' && (
                    <label className="toggle">
                      <input type="checkbox" name="endMonth" />
                      {tr(
                        'Последний день месяца',
                        'Oyning oxirgi kuni',
                        'Last day of month',
                      )}
                    </label>
                  )}
                  {kind === 'income' && (
                    <label className="toggle">
                      <input type="checkbox" name="weekdays" />
                      {tr(
                        'С выходных на пятницу',
                        'Dam olish kunidan jumaga',
                        'Move weekends to Friday',
                      )}
                    </label>
                  )}
                </>
              )}
              {modal === 'pay' && payment && (
                <>
                  <h3>
                    {payment.name} · {dateLabel(payment.date)}
                  </h3>
                  <p>
                    {names[payment.kind]} · {acc(payment.account)}
                  </p>
                  <h1>
                    {money(payment.units)} {unit}
                  </h1>
                </>
              )}
              {errorBox}
              {modal === 'edit' && (
                <button
                  type="button"
                  disabled={busy}
                  className="new"
                  style={{ color: '#ff9888' }}
                  onClick={() => show('void')}
                >
                  {names.void}
                </button>
              )}
              {kind === 'transfer' && d.accounts.length < 2 ? (
                <p>
                  {tr(
                    'Сначала добавьте второй счёт',
                    'Avval ikkinchi hisobni qo‘shing',
                    'Add a second account first',
                  )}
                </p>
              ) : (
                <button disabled={busy} className="primary">
                  <Spark name="confirm" />
                  {tr('Подтвердить', 'Tasdiqlash', 'Confirm')}
                </button>
              )}
            </form>
          </div>
        )}
      </main>
    </Motion.Provider>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
