import { SETTINGS } from '../settings'
import type { Book, Clock, Kind, PausedBy, Seat, Stretch, View } from '../types'

export const MINUTE = 60_000
export const IDLE_MS = SETTINGS.pauseAfterMinutes * MINUTE
/** A longer gap is a night away, not a stretch of work to offer to count. */
export const MAX_GAP_MS = 4 * 60 * MINUTE

export const EMPTY: Clock = {
  job: null,
  isRunning: false,
  since: 0,
  lastActive: 0,
  pausedAt: 0,
  pausedBy: 'person',
  log: [],
}

const BREAK =
  /\b(brb|be right back|be back (soon|later|in)|(take|taking|need|on) (a |my )?(quick |short |little |lunch |coffee )*(break|lunch)|(step|stepping|walk|walking) away|(done|finished) for (now|today|the (day|night))|call(ing)? it a (day|night)|sign(ing)? off|good ?night|(stop|pause) the clock)\b/i

export const soundsLikeBreak = (text: string) => BREAK.test(text)

/**
 * Adds clocked time for a job, less any part another chat already clocked for
 * that same job, so two chats on one job never count a minute twice.
 */
const clockIn = (log: Stretch[], job: string, start: number, end: number): Stretch[] => {
  let free: [number, number][] = end > start ? [[start, end]] : []
  for (const one of log) {
    if (one.job !== job || one.kind !== undefined) continue
    free = free.flatMap(([from, to]): [number, number][] =>
      one.end <= from || one.start >= to
        ? [[from, to]]
        : ([[from, one.start], [one.end, to]] as [number, number][]).filter(([a, b]) => b > a),
    )
  }

  return free.length === 0 ? log : [...log, ...free.map(([from, to]) => ({ job, start: from, end: to }))]
}

const close = (c: Clock, end: number, by: PausedBy): Clock => ({
  ...c,
  isRunning: false,
  pausedAt: end,
  pausedBy: by,
  log: c.job === null ? c.log : clockIn(c.log, c.job, c.since, end),
})

/** Stops a clock left alone too long, back at the last sign of the person. */
export const settle = (c: Clock, now: number): Clock =>
  c.isRunning && now - c.lastActive >= IDLE_MS
    ? close(c, c.lastActive, 'idle')
    : c

export const touch = (c: Clock, now: number): Clock => {
  const s = settle(c, now)

  return s.isRunning ? { ...s, lastActive: now } : s
}

export const pause = (c: Clock, now: number): Clock => {
  const s = settle(c, now)

  return s.isRunning ? close(s, now, 'person') : s
}

/** Done with the job: its time stays in the log and this chat's clock is off. */
export const finish = (c: Clock, now: number): Clock => ({ ...pause(c, now), job: null })

export const start = (c: Clock, name: string, now: number, others: string[] = []): Clock => {
  const typed = name.trim().replace(/\s+/g, ' ').slice(0, 80)
  if (typed === '') return c
  const known = [...c.log.map(s => s.job), ...others]
  const job = known.find(one => one.toLowerCase() === typed.toLowerCase()) ?? typed
  const s = settle(c, now)
  if (s.isRunning && s.job === job) return { ...s, lastActive: now }

  return { ...pause(s, now), job, isRunning: true, since: now, lastActive: now }
}

/** The time since this chat's clock last started belongs to another job after all. */
export const include = (c: Clock, job: string, now: number): Clock => {
  const s = settle(c, now)

  return s.isRunning ? { ...s, job, lastActive: now } : s
}

export const gap = (c: Clock, now: number) => {
  const ms = now - c.pausedAt
  const isOffered =
    !c.isRunning && c.job !== null && c.pausedBy === 'idle' && ms <= MAX_GAP_MS

  return isOffered ? ms : 0
}

/** The person was working elsewhere: counts the gap and carries on. */
export const countGap = (c: Clock, now: number): Clock =>
  c.job === null || gap(c, now) === 0
    ? c
    : {
        ...c,
        isRunning: true,
        since: now,
        lastActive: now,
        log: clockIn(c.log, c.job, c.pausedAt, now),
      }

/** "45", "45m", "1h 30m", "1:30", "1.5 hours": milliseconds, or null. */
export const parseLength = (text: string): number | null => {
  const t = text.trim().toLowerCase()
  const colon = /^(\d{1,2}):([0-5]\d)$/.exec(t)
  const unit =
    /^(?:(\d+(?:\.\d+)?)\s*(?:h|hrs?|hours?))?\s*(?:and\s+)?(?:(\d+)\s*(?:m|mins?|minutes?)?)?$/.exec(t)
  const minutes = colon
    ? Number(colon[1]) * 60 + Number(colon[2])
    : unit
      ? Math.round(Number(unit[1] ?? 0) * 60) + Number(unit[2] ?? 0)
      : 0

  return minutes >= 1 && minutes <= 12 * 60 ? minutes * MINUTE : null
}

/** Adds time by hand. A paused gap is then answered, so it is not offered too. */
export const addOutside = (
  c: Clock, name: string, kind: Kind, ms: number, now: number,
): Clock => {
  const s = settle(c, now)
  const job = s.log.find(one => one.job.toLowerCase() === name.toLowerCase())?.job ?? name

  return {
    ...s,
    job: s.job ?? job,
    pausedAt: s.isRunning ? s.pausedAt : now,
    pausedBy: 'person',
    log: [...s.log, { job, start: now - ms, end: now, kind }],
  }
}

const isSame = (a: Stretch, b: Stretch) =>
  a.job === b.job && a.start === b.start && a.end === b.end && a.kind === b.kind

/** Takes one entry out. A stopped job with nothing left in the log is let go. */
export const removeEntry = (c: Clock, entry: Stretch, now: number): Clock => {
  const s = settle(c, now)
  const at = s.log.findIndex(one => isSame(one, entry))
  if (at === -1) return s
  const log = s.log.filter((_, i) => i !== at)
  const isDone = !s.isRunning && !log.some(one => one.job === s.job)

  return { ...s, log, job: isDone ? null : s.job }
}

export const EMPTY_BOOK: Book = { log: [], chats: {} }
/** A chat stopped this long ago is forgotten; its time stays in the log. */
const FORGET_MS = 30 * 24 * 60 * MINUTE

export const clockOf = (b: Book, id: string): Clock => ({ ...EMPTY, ...b.chats[id], log: b.log })

const put = (b: Book, id: string, { log, ...seat }: Clock): Book => ({
  log,
  chats: { ...b.chats, [id]: seat },
})

const isRunningElsewhere = (id: string) => ([one, seat]: [string, Seat]) => one !== id && seat.isRunning

export const othersOf = (b: Book, id: string): string[] => [
  ...new Set(Object.entries(b.chats).filter(isRunningElsewhere(id)).flatMap(([, s]) => s.job ?? [])),
]

/** Stops every chat's clock that was left alone, one in a closed chat too. */
const settleAll = (b: Book, now: number): Book => {
  let book = b
  for (const [id, seat] of Object.entries(b.chats)) {
    const clock = clockOf(book, id)
    const settled = settle(clock, now)
    if (settled !== clock) book = put(book, id, settled)
    else if (!seat.isRunning && now - seat.pausedAt > FORGET_MS) {
      const { [id]: _, ...chats } = book.chats
      book = { ...book, chats }
    }
  }

  return book
}

export type Step = (clock: Clock, now: number, others: string[]) => Clock

/** Changes one chat's clock. The same book comes back when nothing changed. */
export const inChat = (b: Book, id: string, now: number, fn: Step): Book => {
  // This chat's own clock settles inside `fn`, which can then tell that it did.
  const mine = b.chats[id]
  const { [id]: _, ...rest } = b.chats
  const settled = settleAll({ log: b.log, chats: rest }, now)
  const isSame = settled.log === b.log && Object.keys(settled.chats).length === Object.keys(rest).length
  const book = isSame ? b : { log: settled.log, chats: mine === undefined ? settled.chats : { ...settled.chats, [id]: mine } }
  const clock = clockOf(book, id)
  const after = fn(clock, now, othersOf(book, id))

  return after === clock ? book : put(book, id, after)
}

export const pauseOthers = (b: Book, id: string, now: number): Book =>
  Object.entries(b.chats)
    .filter(isRunningElsewhere(id))
    .reduce((book, [one]) => put(book, one, pause(clockOf(book, one), now)), b)

const newestFirst = (log: Stretch[]) => [...log].reverse().sort((a, b) => b.end - a.end)

export const viewOf = (b: Book, id: string, now: number): View => {
  const c = clockOf(b, id)
  const others = othersOf(b, id)
  const last = c.log.at(-1)
  const counted = Object.values(b.chats).reduce(
    (log, s) => (s.isRunning && s.job !== null && s.job === c.job ? clockIn(log, s.job, s.since, now) : log),
    c.log,
  )

  return {
    job: c.job,
    isRunning: c.isRunning,
    totalMs: counted.filter(s => s.job === c.job).reduce((sum, s) => sum + s.end - s.start, 0),
    gapMs: gap(c, now),
    recent: [...new Set([...newestFirst(c.log).map(s => s.job), ...others])]
      .filter(job => job !== c.job)
      .slice(0, 3),
    lastAdded: last?.kind === undefined ? null : last,
    entries: newestFirst(c.log),
    others,
    color: c.color ?? 0,
  }
}

export const words = (ms: number) => {
  const all = Math.floor(ms / MINUTE)
  const hours = Math.floor(all / 60)

  return hours > 0 ? `${hours}h ${all % 60}m` : `${all}m`
}

const two = (n: number) => String(n).padStart(2, '0')
const secondsOf = (s: Stretch) => Math.floor((s.end - s.start) / 1000)
const exact = (seconds: number) =>
  [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(two).join(':')

/** All the entries together as hh:mm:ss, adding up exactly as the entries read. */
export const total = (log: Stretch[]) => exact(log.reduce((sum, s) => sum + secondsOf(s), 0))
const day = (d: Date) =>
  `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`
const time = (d: Date) => `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const spokenDay = (d: Date) => `${MONTHS[d.getMonth()]} ${d.getDate()}`
const spokenTime = (d: Date) =>
  `${d.getHours() % 12 || 12}:${two(d.getMinutes())} ${d.getHours() < 12 ? 'AM' : 'PM'}`

/** "Website, 00:10:00, Dec 22, 6:50 PM to 7:00 PM"; by hand, its kind and day. */
export const describe = (s: Stretch) => {
  const from = new Date(s.start)
  const to = new Date(s.end)
  const length = exact(secondsOf(s))

  return s.kind === undefined
    ? `${s.job}, ${length}, ${spokenDay(from)}, ${spokenTime(from)} to ${spokenTime(to)}`
    : `${s.job}, ${length} ${s.kind.toLowerCase()}, added ${spokenDay(to)}`
}

/** Quoted, and never a formula when a spreadsheet opens it. */
const cell = (s: string) =>
  `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replaceAll('"', '""')}"`

export const csv = (log: Stretch[]) =>
  [
    'Job,Type,Start date,Start,End date,End,Time (hh:mm:ss),How recorded',
    ...newestFirst(log).reverse().map(s => {
      const from = new Date(s.start)
      const to = new Date(s.end)
      const length = exact(secondsOf(s))

      // Only the length of time added by hand is known, so no made-up hours.
      return (
        s.kind === undefined
          ? [cell(s.job), 'Clocked work', day(from), time(from), day(to), time(to), length, 'Clock']
          : [cell(s.job), cell(s.kind), day(to), '', '', '', length, 'Added by hand']
      ).join(',')
    }),
  ].join('\n') + '\n'
