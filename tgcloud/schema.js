import { table, text, integer, index } from 'sdk/db'

export const profiles = table('profiles', {
  owner: integer('owner').primaryKey(),
  lang: text('lang').notNull(),
})

// Без файла, текста и ключа. Стоимость учитывается в миллионных долях USD.
export const recognition = table(
  'recognition',
  {
    job: text('job').primaryKey(),
    owner: integer('owner').notNull(),
    period: text('period').notNull(),
    state: text('state').notNull(),
    expires: integer('expires').notNull(),
    cost: integer('cost').notNull(),
  },
  (t) => ({ queue: index('recognition_queue').on(t.owner, t.period, t.state) }),
)

// В личном чате пара «владелец + номер сообщения» однозначно определяет ввод.
// Подтверждение меняет только статус. Баланс вычисляется по проведённым записям.
export const entries = table(
  'entries',
  {
    source: text('source').primaryKey(),
    owner: integer('owner').notNull(),
    created: integer('created').notNull(),
    kind: text('kind').notNull(),
    units: integer('units').notNull(),
    note: text('note').notNull(),
    account: text('account').notNull().default('main'),
    target: text('target').notNull().default(''),
    fee: integer('fee').notNull().default(0),
    category: text('category').notNull().default(''),
    revision: integer('revision').notNull().default(0),
    status: text('status').notNull(),
  },
  (t) => ({
    history: index('entries_history').on(t.owner, t.status, t.created),
  }),
)

// Версия защищает изменения справочников из двух одновременно открытых окон.
export const settings = table(
  'settings',
  {
    owner: integer('owner').primaryKey(),
    version: integer('version').notNull(),
    data: text('data').notNull(),
    nextRun: integer('next_run').notNull().default(0),
  },
  (t) => ({ due: index('settings_due').on(t.nextRun) }),
)

export const notices = table('notices', {
  token: text('token').primaryKey(),
  owner: integer('owner').notNull(),
  sent: integer('sent').notNull(),
})
