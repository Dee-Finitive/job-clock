import { expect, mock, test } from 'claude-code/testing'

import { EMPTY_BOOK, clockOf, inChat, parseLength, pause, pauseOthers, removeEntry, settle, start, total, viewOf, words } from './clock'
import { SETTINGS } from '../settings'

const BAND = {
  plugin: 'job-clock', component: 'AbovePrompt', requestId: 'band', surface: 'desktop',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 100, scroll: { offset: 0, bodyRows: 10 }, view: {} },
} as const
const MIN = 60_000
// Taken from settings.ts, so the tests still hold once you customize it.
const PAUSE = SETTINGS.pauseAfterMinutes
const HALF = Math.floor(PAUSE / 2)
const KIND = SETTINGS.outsideWork[0]!
const LAST_KIND = SETTINGS.outsideWork.at(-1)!
const LOG = SETTINGS.logFile.startsWith('~/')
  ? `/home/me${SETTINGS.logFile.slice(1)}`
  : /^(\/|[A-Za-z]:)/.test(SETTINGS.logFile) ? SETTINGS.logFile : `/os/${SETTINGS.logFile}`

const boot = async ($: any, on: any, entries = {}) => {
  const clock = mock.clock(on, { now: 1_800_000_000_000 })
  mock.store(on, entries)
  const files: Record<string, string> = {}
  const toasts: string[] = []
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('command.register', () => ({ value: { command: 'clock' } }))
  on('session.root', () => ({ value: '/os' }))
  on('session.id', () => ({ value: 'here' }))
  mock.env(on, { HOME: '/home/me' })
  on('fs.write', (_: any, e: any) => { files[e.path] = String(e.data ?? e.content ?? e.text); return { value: undefined } })
  on('ui.toast', (_: any, e: any) => { toasts.push(JSON.stringify(e)); return { value: undefined } })
  on('prompt.submit', (_: any, e: any) => ({ text: e.text }))
  await $.session.start({ cwd: '/os', surface: 'desktop', isInteractive: true })
  const ui = await $.ui.mount(BAND)
  const say = (text: string, kind = 'composer') => $.prompt.submit({ text, wait: false, origin: { kind } })
  const has = async (key: string) => (await ui.find({ key })) !== undefined
  const begin = async (name: string) => { await ui.press({ key: 'new' }); await ui.input({ key: 'name', text: name }) }
  return { clock, files, toasts, ui, say, has, begin }
}

test('walking away pauses it, back at the last activity', async ($, on) => {
  const t = await boot($, on)
  await t.begin('Website')
  expect(await t.has('pause')).toBe(true)
  await t.clock.advance(HALF * MIN)
  await t.say('next step please')
  await t.clock.advance((PAUSE - 1) * MIN)
  expect(await t.has('pause')).toBe(true)
  await t.clock.advance(2 * MIN)
  expect(await t.has('resume')).toBe(true)
  expect(await t.has('count')).toBe(true)
  expect(t.toasts.length).toBe(1)
  expect(t.files[LOG]).toMatch(new RegExp(`"Website",Clocked work,.*,00:${String(HALF).padStart(2, '0')}:00,Clock\n$`))
  await t.ui.press({ key: 'resume' })
  expect(await t.has('pause')).toBe(true)
  await t.ui.unmount()
})

test('time worked outside Claude can be counted', async ($, on) => {
  const t = await boot($, on)
  await t.begin('Canva post')
  await t.clock.advance((PAUSE + 15) * MIN)
  await t.ui.press({ key: 'count' })
  expect(await t.has('pause')).toBe(true)
  expect((await t.ui.find({ type: 'Text', text: /Canva/ }))?.text).toContain(words((PAUSE + 15) * MIN))
  await t.ui.unmount()
})

test('saying break asks first, and either answer works', async ($, on) => {
  const t = await boot($, on)
  await t.begin('Website')
  await t.clock.advance(5 * MIN)
  await t.say("I'm going to take a quick break")
  expect(await t.has('stop')).toBe(true)
  await t.ui.press({ key: 'keep' })
  expect(await t.has('pause')).toBe(true)
  await t.say('I am going to walk away for a bit')
  await t.ui.press({ key: 'stop' })
  expect(await t.has('resume')).toBe(true)
  expect(await t.has('count')).toBe(false)
  await t.ui.unmount()
})

test('ordinary words and background messages do not count', async ($, on) => {
  const t = await boot($, on)
  await t.begin('Website')
  await t.say('does this break the page?')
  expect(await t.has('stop')).toBe(false)
  await t.clock.advance((PAUSE - 5) * MIN)
  await t.say('a task finished', 'task-notification')
  await t.clock.advance(6 * MIN)
  expect(await t.has('resume')).toBe(true)
  await t.ui.unmount()
})

test('a new session the next day asks to resume, without a day-long gap', async ($, on) => {
  const at = 1_800_000_000_000 - 20 * 60 * MIN
  const t = await boot($, on, { 'clocks': { log: [], chats: { here: { job: 'Website', isRunning: true, since: at - 15 * MIN, lastActive: at, pausedAt: 0, pausedBy: 'person' } } } })
  expect(await t.has('resume')).toBe(true)
  expect(await t.has('count')).toBe(false)
  expect((await t.ui.find({ type: 'Text', text: /Website/ }))?.text).toMatch(/15m/)
  await t.ui.press({ key: 'later' })
  expect(await t.has('new')).toBe(true)
  await t.ui.unmount()
})

test('a call is added by hand, and the gap is not offered twice', async ($, on) => {
  const t = await boot($, on)
  await t.begin('Website')
  await t.clock.advance((PAUSE + 30) * MIN)
  expect(await t.has('count')).toBe(true)
  await t.ui.press({ key: 'outside' })
  await t.ui.press({ key: `kind:${KIND}` })
  await t.ui.input({ key: 'length', text: 'a while' })
  expect(await t.ui.find({ type: 'Text', text: /Try 45m/ })).toBeDefined()
  await t.ui.input({ key: 'length', text: '1h 15m' })
  expect(await t.has('count')).toBe(false)
  expect((await t.ui.find({ type: 'Text', text: /Website/ }))?.text).toMatch(/1h 15m/)
  expect(t.files[LOG]).toMatch(/"Website",".*",[\d-]+,,,,01:15:00,Added by hand\n$/)
  await t.ui.press({ key: 'outside' })
  await t.ui.press({ key: 'undo' })
  expect(t.files[LOG]).not.toMatch(/Added by hand/)
  await t.ui.unmount()
})

test('outside work can be added with no job yet, and while the clock runs', async ($, on) => {
  const t = await boot($, on)
  await t.ui.press({ key: 'outside' })
  await t.ui.input({ key: 'outside-job', text: 'Intro call' })
  await t.ui.press({ key: `kind:${KIND}` })
  await t.ui.input({ key: 'length', text: '30' })
  expect((await t.ui.find({ type: 'Text', text: /Intro call/ }))?.text).toMatch(/30m/)
  await t.ui.press({ key: 'resume' })
  await t.clock.advance(5 * MIN)
  await t.ui.press({ key: 'outside' })
  await t.ui.press({ key: `kind:${LAST_KIND}` })
  expect(await t.ui.find({ type: 'Text', text: /only add time/ })).toBeDefined()
  await t.ui.input({ key: 'length', text: '1:00' })
  expect(await t.has('pause')).toBe(true)
  expect((await t.ui.find({ type: 'Text', text: /Clock on/ }))?.text).toMatch(/1h 35m/)
  await t.ui.unmount()
})

test('lengths are read the way people write them', () => {
  const read = (s: string) => { const ms = parseLength(s); return ms === null ? null : ms / MIN }
  expect(['45', '45m', '1h', '1h 30m', '1h30', '1.5 hours', '1 hour and 15 minutes', '1:30'].map(read))
    .toEqual([45, 45, 60, 90, 90, 90, 75, 90])
  expect(['', '0', '45h', 'lunch', '-5'].map(read)).toEqual([null, null, null, null, null])
})

test('an entry leaves the log only after a yes, and the job goes with its last one', async ($, on) => {
  const t = await boot($, on)
  const file = () => t.files[LOG] ?? ''
  expect(await t.has('log')).toBe(false)
  await t.begin('Practice')
  await t.clock.advance(3 * MIN)
  await t.ui.press({ key: 'pause' })
  await t.ui.press({ key: 'resume' })
  await t.clock.advance(5 * MIN)
  await t.ui.press({ key: 'pause' })
  await t.ui.press({ key: 'log' })
  await t.ui.press({ key: 'pick:0' })
  expect(await t.ui.find({ type: 'Text', text: /Practice, 00:05:00/ })).toBeDefined()
  await t.ui.press({ key: 'keep-entry' })
  expect(file()).toMatch(/,00:05:00,Clock/)
  await t.ui.press({ key: 'pick:0' })
  await t.ui.press({ key: 'remove-entry' })
  expect(file()).not.toMatch(/,00:05:00,Clock/)
  expect(file()).toMatch(/,00:03:00,Clock/)
  await t.ui.press({ key: 'pick:0' })
  await t.ui.press({ key: 'remove-entry' })
  expect(file()).not.toMatch(/Practice/)
  expect(await t.has('new')).toBe(true)
  expect(await t.has('resume')).toBe(false)
  expect(await t.has('log')).toBe(false)
  await t.ui.unmount()
})

test('removing an old entry while the clock runs keeps it running, and pages turn', async ($, on) => {
  const now = 1_800_000_000_000
  const log = [1, 2, 3, 4, 5].map(n => ({ job: `Job ${n}`, start: now - (100 - n * 10) * MIN, end: now - (99 - n * 10) * MIN }))
  const t = await boot($, on, { 'clocks': { log, chats: { here: { job: 'Job 5', isRunning: true, since: now, lastActive: now, pausedAt: 0, pausedBy: 'person' } } } })
  await t.ui.press({ key: 'log' })
  await t.ui.press({ key: 'older' })
  await t.ui.press({ key: 'pick:0' })
  expect(await t.ui.find({ type: 'Text', text: /Job 1, 00:01:00/ })).toBeDefined()
  await t.ui.press({ key: 'remove-entry' })
  expect(await t.has('pick:3')).toBe(true)
  expect(await t.has('older')).toBe(false)
  await t.ui.press({ key: 'close-log' })
  expect(await t.has('pause')).toBe(true)
  expect(t.files[LOG]).not.toMatch(/Job 1/)
  await t.ui.unmount()
})

test('a removal that also ends an idle stretch keeps that stretch', async ($, on) => {
  const now = 1_800_000_000_000
  const old = { job: 'Old', start: now - 400 * MIN, end: now - 390 * MIN }
  const c = { job: 'Website', isRunning: true, since: now - (PAUSE + 30) * MIN, lastActive: now - (PAUSE + 10) * MIN, pausedAt: 0, pausedBy: 'person', log: [old] } as const
  const after = removeEntry({ ...c, log: [old] }, old, now)
  expect(after.isRunning).toBe(false)
  expect(after.job).toBe('Website')
  expect(after.log.map(s => s.job)).toEqual(['Website'])
})

const T0 = 1_800_000_000_000
const seat = (job: string, since: number, lastActive = since) =>
  ({ job, isRunning: true, since, lastActive, pausedAt: 0, pausedBy: 'person' }) as const

test('a clock in another chat is its own: this chat starts, and can pause it', async ($, on) => {
  const t = await boot($, on, { 'clocks': { log: [], chats: { other: seat('Coaching', T0) } } })
  expect(await t.has('new')).toBe(true)
  expect(await t.ui.find({ type: 'Text', text: /Also running in other chats: Coaching/ })).toBeDefined()
  await t.begin('Website')
  await t.ui.press({ key: 'count-both' })
  await t.clock.advance(10 * MIN)
  await t.ui.press({ key: 'pause' })
  expect(await t.has('pause-others')).toBe(true)
  await t.ui.press({ key: 'pause-others' })
  expect(await t.has('pause-others')).toBe(false)
  const file = t.files[LOG]
  expect(file).toMatch(/"Website",Clocked work,.*,00:10:00,Clock/)
  expect(file).toMatch(/"Coaching",Clocked work,.*,00:10:00,Clock/)
  await t.ui.unmount()
})

test('a message here does not keep a clock in another chat alive', async ($, on) => {
  const t = await boot($, on, { 'clocks': { log: [], chats: { other: seat('Coaching', T0 - 5 * MIN, T0) } } })
  await t.begin('Website')
  await t.clock.advance((PAUSE - 5) * MIN)
  await t.say('next step please')
  await t.clock.advance(6 * MIN)
  expect(await t.has('pause')).toBe(true)
  expect(await t.has('pause-others')).toBe(false)
  expect(t.files[LOG]).toMatch(/"Coaching",Clocked work,.*,00:05:00,Clock/)
  await t.ui.unmount()
})

test('fifty chats run at once, each with its own time', () => {
  let book = EMPTY_BOOK
  for (let i = 0; i < 50; i += 1) book = inChat(book, `chat ${i}`, T0 + i * 1000, (c, at, others) => start(c, `Job ${i}`, at, others))
  expect(viewOf(book, 'chat 0', T0 + 10 * MIN).others.length).toBe(49)
  book = pauseOthers(book, 'chat 0', T0 + 10 * MIN)
  expect(clockOf(book, 'chat 0').isRunning).toBe(true)
  expect(book.log.length).toBe(49)
  expect(viewOf(book, 'chat 49', T0 + 10 * MIN).totalMs).toBe(10 * MIN - 49_000)
})

test('two chats on one job count each minute once', () => {
  let book = inChat(EMPTY_BOOK, 'a', T0, (c, at) => start(c, 'Website', at))
  book = inChat(book, 'b', T0 + 5 * MIN, (c, at, others) => start(c, 'website', at, others))
  expect(viewOf(book, 'b', T0 + 10 * MIN).totalMs).toBe(10 * MIN)
  book = inChat(book, 'b', T0 + 10 * MIN, pause)
  book = inChat(book, 'a', T0 + 12 * MIN, pause)
  expect(book.log.reduce((sum, s) => sum + s.end - s.start, 0)).toBe(12 * MIN)
  expect(new Set(book.log.map(s => s.job)).size).toBe(1)
})

test('a check that changes nothing stores nothing', () => {
  const book = inChat(EMPTY_BOOK, 'a', T0, (c, at) => start(c, 'Website', at))
  expect(inChat(book, 'b', T0 + MIN, settle)).toBe(book)
  expect(inChat(book, 'a', T0 + MIN, settle)).toBe(book)
})

/** The color of the circle. */
const shadeOf = async (ui: any) => (await ui.find({ type: 'Text', text: /^●$/ }))?.props?.color
const coaching = () => ({ 'clocks': { log: [], chats: { other: seat('Coaching', T0) } } })

test('starting beside another job asks, and both can keep their full time', async ($, on) => {
  const t = await boot($, on, coaching())
  await t.begin('Website')
  expect(await t.has('count-both')).toBe(true)
  await t.clock.advance(5 * MIN)
  await t.ui.press({ key: 'count-both' })
  await t.clock.advance(5 * MIN)
  await t.ui.press({ key: 'pause-others' })
  await t.ui.press({ key: 'pause' })
  expect(t.files[LOG]).toMatch(/"Website",Clocked work,.*,00:10:00,Clock/)
  expect(t.files[LOG]).toMatch(/"Coaching",Clocked work,.*,00:10:00,Clock/)
  await t.ui.unmount()
})

test('time can be included in the job already running, counted once', async ($, on) => {
  const t = await boot($, on, coaching())
  await t.begin('Website')
  await t.clock.advance(5 * MIN)
  await t.ui.press({ key: 'include:Coaching' })
  expect(await t.has('count-both')).toBe(false)
  await t.clock.advance(5 * MIN)
  expect((await t.ui.find({ type: 'Text', text: /Clock on: Coaching/ }))?.text).toMatch(/10m/)
  await t.ui.press({ key: 'pause-others' })
  await t.ui.press({ key: 'pause' })
  expect(t.files[LOG]).not.toMatch(/Website/)
  expect(t.files[LOG]!.match(/"Coaching"/g)!.length).toBe(1)
  await t.ui.unmount()
})

test('the other job can be paused from the question, and joining it asks nothing', async ($, on) => {
  const t = await boot($, on, coaching())
  await t.begin('coaching')
  expect(await t.has('count-both')).toBe(false)
  await t.ui.press({ key: 'switch' })
  await t.ui.input({ key: 'name', text: 'Website' })
  await t.ui.press({ key: 'only-this' })
  expect(await t.has('pause')).toBe(true)
  expect(await t.has('pause-others')).toBe(false)
  await t.ui.unmount()
})

test('the circle turns through every color and the chat keeps its own', async ($, on) => {
  const t = await boot($, on, coaching())
  const looks = SETTINGS.colors.chats
  for (const one of looks) {
    expect(await shadeOf(t.ui)).toBe(one.fill)
    await t.ui.press({ key: 'color' })
  }
  await t.ui.press({ key: 'color' })
  await t.begin('Website')
  await t.ui.press({ key: 'count-both' })
  expect(await shadeOf(t.ui)).toBe(looks[1 % looks.length]!.fill)
  await t.ui.unmount()
})

test('finishing a job saves its time and turns this chat off, running or paused', async ($, on) => {
  const t = await boot($, on)
  await t.begin('Website')
  await t.ui.press({ key: 'color' })
  await t.clock.advance(5 * MIN)
  await t.ui.press({ key: 'finish' })
  expect(t.files[LOG]).toMatch(/"Website",Clocked work,.*,00:05:00,Clock/)
  expect(await t.has('new')).toBe(true)
  expect(await t.has('resume')).toBe(false)
  await t.ui.press({ key: 'new' })
  await t.ui.press({ key: 'job:Website' })
  await t.clock.advance(2 * MIN)
  await t.ui.press({ key: 'pause' })
  await t.ui.press({ key: 'finish' })
  expect(await t.has('resume')).toBe(false)
  expect(t.files[LOG]!.match(/"Website"/g)!.length).toBe(2)
  expect(await shadeOf(t.ui)).toBe(SETTINGS.colors.chats[1 % SETTINGS.colors.chats.length]!.fill)
  await t.ui.unmount()
})

/** How far apart two colors are to the eye, 1 to 21 (the WCAG contrast ratio). */
const contrast = (a: string, b: string) => {
  const light = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map(i => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255

      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
    })

    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
  }
  const [low, high] = [light(a), light(b)].sort((x, y) => x - y)

  return (high! + 0.05) / (low! + 0.05)
}

test('settings: the colors can be read in light and dark mode', () => {
  const { bar, barText, label, labelText, chats } = SETTINGS.colors
  expect(chats.length).toBeGreaterThan(0)
  for (const color of [...(bar === null ? [] : [bar]), barText, label, labelText, ...chats.flatMap(one => Object.values(one))]) {
    expect(color).toMatch(/^#[0-9a-f]{6}$/i)
  }
  expect(contrast(label, labelText)).toBeGreaterThan(4.5)
  if (bar !== null) {
    expect(contrast(bar, barText)).toBeGreaterThan(4.5)
    for (const { fill } of chats) expect(contrast(bar, fill)).toBeGreaterThan(2.5)
  }
  for (const { fill, text, outline } of chats) {
    expect(contrast(fill, text)).toBeGreaterThan(4.5)
    expect(contrast(outline, '#FFFFFF')).toBeGreaterThan(2)
    expect(contrast(outline, '#1A1A1A')).toBeGreaterThan(2)
  }
})

test('settings: the pause and the outside-work names make sense', () => {
  expect(PAUSE >= 15 && PAUSE <= 200).toBe(true)
  expect(SETTINGS.outsideWork.length).toBeGreaterThan(0)
  expect(new Set(SETTINGS.outsideWork).size).toBe(SETTINGS.outsideWork.length)
})

test('the log shows exact time and a total that adds up, on every page', async ($, on) => {
  const now = 1_800_000_000_000
  const log = [59_900, 61_000, 3_600_000, 1_000, 2_000].map((ms, i) => ({ job: `Job ${i}`, start: now - (i + 2) * 7_200_000, end: now - (i + 2) * 7_200_000 + ms }))
  expect(total(log)).toBe('01:02:03')
  const t = await boot($, on, { 'clocks': { log, chats: {} } })
  await t.ui.press({ key: 'log' })
  expect(await t.ui.find({ type: 'Text', text: /Job 0, 00:00:59/ })).toBeDefined()
  expect((await t.ui.find({ type: 'Text', text: /Total/ }))?.text).toMatch(/01:02:03/)
  await t.ui.press({ key: 'older' })
  expect((await t.ui.find({ type: 'Text', text: /Total/ }))?.text).toMatch(/01:02:03/)
  await t.ui.press({ key: 'close-log' })
  expect(await t.ui.find({ type: 'Text', text: /Total/ })).toBeUndefined()
  await t.ui.unmount()
})

test('a chat that needs no clock hides it, and /clock brings it back', async ($, on) => {
  const t = await boot($, on)
  await t.ui.press({ key: 'off' })
  expect(await t.has('new')).toBe(false)
  expect(t.toasts.join()).toMatch(/\/clock/)
  await t.say('an ordinary message')
  await t.clock.advance(31 * MIN)
  expect(await t.has('new')).toBe(false)
  await $.command.run({ command: 'clock', args: '', origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 100 } } as any)
  await t.begin('Website')
  expect(await t.has('off')).toBe(false)
  expect(await t.has('pause')).toBe(true)
  await t.ui.unmount()
})

test('Help explains every button on the bar, and hides again', async ($, on) => {
  const t = await boot($, on, coaching())
  const told = async (names: string[]) => {
    const text = (await t.ui.find({ key: 'tips' }))?.text ?? ''
    for (const name of names) expect(text).toContain(`${name}:`)
    expect(text.split(':').length - 1).toBe(names.length)
  }
  expect(await t.has('tips')).toBe(false)
  await t.ui.press({ key: 'help' })
  await told(['Colored dot', 'Start a job', 'Add outside work', 'Not needed', 'Pause that one'])
  await t.begin('Website')
  await told(['Count both separately', 'Include it in Coaching', 'Pause Coaching'])
  await t.ui.press({ key: 'count-both' })
  await told(['Colored dot', 'Pause', 'Finish job', 'Switch job', 'Add outside work', 'Pause that one'])
  await t.say('taking a break')
  await told(['Stop the clock', 'Keep it running'])
  await t.ui.press({ key: 'help' })
  expect(await t.has('tips')).toBe(false)
  await t.ui.unmount()
})
