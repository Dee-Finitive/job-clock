import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import { SETTINGS } from '../settings'
import type { Book, Kind, Stretch } from '../types'
import {
  EMPTY_BOOK, addOutside, clockOf, countGap, csv, describe, finish, inChat, include, parseLength, pause, pauseOthers,
  removeEntry, settle, soundsLikeBreak, start, total, touch, viewOf, words,
} from './clock'
import type { Step } from './clock'

const KEY = 'clocks'
const PAGE = 4
const COLORS = SETTINGS.colors
const LOOKS = COLORS.chats
const PEOPLE = ['composer', 'bridge', 'sdk', 'unclassified']

const view = atom({ plugin: 'job-clock', key: 'view' } as const, null)
const isNaming = atom({ plugin: 'job-clock', key: 'isNaming' } as const, false)
const isHidden = atom({ plugin: 'job-clock', key: 'isHidden' } as const, false)
/** The person said this chat needs no clock; /clock brings it back. */
const isOff = atom({ plugin: 'job-clock', key: 'isOff' } as const, false)
const isHelping = atom({ plugin: 'job-clock', key: 'isHelping' } as const, false)
const isAskingBreak = atom({ plugin: 'job-clock', key: 'isAskingBreak' } as const, false)
const isAskingOverlap = atom({ plugin: 'job-clock', key: 'isAskingOverlap' } as const, false)
const outside = atom({ plugin: 'job-clock', key: 'outside' } as const, null)
const logView = atom({ plugin: 'job-clock', key: 'logView' } as const, null)

const logPath = async ($: EngineInterface) => {
  const path = SETTINGS.logFile
  if (path.startsWith('~/')) {
    const home = (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE'))
    if (home === undefined) throw new Error('No home folder found')

    return `${home}${path.slice(1)}`
  }

  return /^(\/|[A-Za-z]:)/.test(path) ? path : `${await $.session.root()}/${path}`
}

const writeLog = async ($: EngineInterface) => {
  // Read again, so a chat that writes late still writes the newest log.
  const book = (await $.store.get(KEY)) as Book | undefined
  await $.fs.write(await logPath($), csv(book?.log ?? []))
}

/** Changes the stored clocks; another chat's write in between is retried. */
const changeBook = async (
  $: EngineInterface,
  fn: (book: Book, id: string, now: number) => Book,
) => {
  const id = await $.session.id()
  for (let tries = 0; tries < 10; tries += 1) {
    const now = await $.clock.now()
    const held = await $.store.get(KEY, { isVersioned: true })
    const before = (held.value as Book | undefined) ?? EMPTY_BOOK
    const after = fn(before, id, now)
    if (after !== before) {
      const { isSet } = await $.store.set(KEY, after, { ifVersion: held.version })
      if (!isSet) continue
    }
    await update($, view, () => viewOf(after, id, now))
    if (after.log !== before.log) {
      await writeLog($).catch(() =>
        $.ui.toast('Job clock: time is saved, but the log file could not be written.'),
      )
    }

    return { before: clockOf(before, id), after: clockOf(after, id) }
  }
  $.ui.toast('Job clock: that did not save. Please try again.')

  return undefined
}

const change = ($: EngineInterface, fn: Step) =>
  changeBook($, (book, id, now) => inChat(book, id, now, fn))

const act = async ($: EngineInterface, fn: Step) => {
  await change($, fn)
  await update($, isNaming, () => false)
  await update($, isHidden, () => false)
  await update($, isOff, () => false)
  await update($, isAskingBreak, () => false)
  await update($, isAskingOverlap, () => false)
  await update($, outside, () => null)
  await update($, logView, () => null)
}

/** Starts at once, so no time is lost, then asks if another job is running too. */
const begin = async ($: EngineInterface, name: string) => {
  await act($, (c, at, others) => start(c, name, at, others))
  const now = await read($, view)
  await update($, isAskingOverlap, () => now?.isRunning === true && now.others.some(one => one !== now.job))
}

const dismiss = async ($: EngineInterface) => {
  await update($, isOff, () => true)
  $.ui.toast('Clock hidden in this chat. Type /clock to bring it back.')
}

const remove = async ($: EngineInterface, entry: Stretch, page: number) => {
  const done = await change($, (c, at) => removeEntry(c, entry, at))
  if (done === undefined) return
  const isLast = done.after.log.length === 0
  await update($, logView, () => (isLast ? null : { page, picked: null }))
  $.ui.toast(`Removed: ${describe(entry)}.`)
}

const submitLength = async ($: EngineInterface, job: string, kind: Kind, text: string) => {
  const ms = parseLength(text)
  if (ms === null) {
    await update($, outside, () => ({
      job, kind, error: 'Try 45m, 1h 30m, or 1:30 (12 hours at most).',
    }))

    return
  }
  await act($, (c, at) => addOutside(c, job, kind, ms, at))
  $.ui.toast(`Added ${words(ms)} of ${kind.toLowerCase()} to ${job}.`)
}

const check = async ($: EngineInterface, fn: Step = settle) => {
  const done = await change($, fn)
  if (done?.before.isRunning && !done.after.isRunning) {
    await update($, isHidden, () => false)
    await update($, isAskingBreak, () => false)
    $.ui.toast(`Clock paused: ${done.after.job}. No activity for ${SETTINGS.pauseAfterMinutes} minutes.`)
  }

  return done
}

export const register: Register = on => {
  const turns = new Set<string>()
  let isMine = false

  on('session.start', async ($, e, next) => {
    await update($, isHidden, () => false)
    await check($)
    $.clock.every(30_000, () => check($))
    await $.command.register({ name: 'clock', description: 'Bring the job clock back in this chat' })

    return next(e)
  })

  on('command.run', { command: 'clock' }, async $ => {
    await update($, isOff, () => false)

    return { text: 'The job clock is showing above your message box.' }
  })

  on('prompt.submit', async ($, e, next) => {
    if (e.isMeta || !PEOPLE.includes(e.origin.kind)) return next(e)
    isMine = true
    if (e.turnId !== undefined) turns.add(e.turnId)
    const done = await check($, touch)
    const isBreak = done?.after.isRunning === true && soundsLikeBreak(e.text)
    await update($, isAskingBreak, () => isBreak)

    return next(e)
  })

  on('turn.start', ($, e, next) => {
    if (isMine && e.agentId === undefined) {
      turns.add(e.turnId)
      isMine = false
    }

    return next(e)
  })

  // An answer to the person's own prompt is one they are likely waiting for.
  on('turn.complete', async ($, e, next) => {
    if (turns.delete(e.turnId)) await check($, touch)

    return next(e)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const now = await read($, view)
    if (e.props.hasSurvey || now === null) return next(e)
    if (!now.isRunning && (await read($, isOff))) return next(e)

    const ui = $.ui.resolve(e)
    const { Box, Button, Input, Text } = ui
    const naming = await read($, isNaming)
    const hidden = await read($, isHidden)
    const helping = await read($, isHelping)
    const asking = await read($, isAskingBreak)
    const overlapping = await read($, isAskingOverlap)
    const { job } = now
    const look = LOOKS[(now.color ?? 0) % LOOKS.length] ?? LOOKS[0]!
    const form = await read($, outside)
    const open = await read($, logView)
    const entries = now.entries ?? []
    const added = now.lastAdded
    const others = now.others ?? []
    const { bar, barText } = COLORS
    const plainText = bar === null ? {} : { color: barText }
    const quiet = bar === null ? ({ dimColor: true } as const) : { color: barText }
    const frame = {
      borderStyle: 'round', borderColor: look.outline, paddingX: 'sm', paddingY: 'xs', gap: 'sm',
      ...(bar === null ? {} : { backgroundColor: bar }),
    } as const
    /** The app draws a text field for its own background, so a panel with one stays unfilled. */
    const typing = { ...frame, backgroundColor: undefined } as const
    const row = { ...frame, flexWrap: 'wrap', alignItems: 'center' } as const
    /** A round border in the fill's own color rounds its corners; a terminal would draw it as lines. */
    const filled = (color: string) =>
      e.surface === 'terminal'
        ? { backgroundColor: color }
        : ({ backgroundColor: color, borderStyle: 'round', borderColor: color } as const)
    /** The app's own buttons can vanish on a filled bar, so there each draws its face as an outlined pill. */
    const chrome = bar === null ? {} : ({ plain: true } as const)
    const face = (text: string) =>
      bar === null ? (
        text
      ) : e.surface === 'terminal' ? (
        <Text color={barText} backgroundColor={bar}>[{text}]</Text>
      ) : (
        <Box backgroundColor={bar} borderStyle="round" borderColor={barText} paddingX="sm" paddingY={0}>
          <Text color={barText}>{text}</Text>
        </Box>
      )
    /** On a filled bar the words need no block of their own behind them. */
    const block = (words: any) =>
      bar === null ? <Box {...filled(COLORS.label)} paddingX="sm" paddingY="xs">{words}</Box> : words
    /** This chat's color while it runs or asks; plain words when off. */
    const label = (text: string, kind: 'asks' | 'tells' | 'runs' = 'tells') =>
      block(
        kind === 'tells' ? (
          <Text bold color={bar === null ? COLORS.labelText : barText}>{text}</Text>
        ) : (
          <Box {...filled(look.fill)} paddingX="sm" paddingY={0}>
            <Text bold color={look.text}>{kind === 'runs' ? `● ${text}` : text}</Text>
          </Box>
        ),
      )
    /** In a column a box stretches; this keeps the color to its text. */
    const heading = (text: string) => <Box alignSelf="flex-start">{label(text, 'asks')}</Box>
    const told: { name: string; text: string }[] = []
    /** Remembers what a button does, for the list that Help opens. */
    const tip = (name: string, text: string, button: any) => {
      told.push({ name, text })

      return button
    }
    const helpButton = () => {
      const name = helping ? 'Hide help' : 'Help'

      return <Button key="help" label={name} onPress={() => update($, isHelping, () => !helping)} {...chrome}>{face(name)}</Button>
    }
    /** What each button on the bar does, while Help is open. Call it after the buttons. */
    const tips = () =>
      helping && (
        <Box key="tips" width="100%" flexDirection="column" gap="xs">
          {told.map(({ name, text }) => (
            <Box gap="sm" flexWrap="wrap">
              <Text bold {...plainText}>{name}:</Text>
              <Text {...quiet}>{text}</Text>
            </Box>
          ))}
        </Box>
      )
    const named = others.length > 3 ? `${others.slice(0, 3).join(', ')} and ${others.length - 3} more` : others.join(', ')
    /** Clocks in other chats keep running until paused there, or from here. */
    const elsewhere = () =>
      others.length > 0 && (
        <Box gap="sm" flexWrap="wrap" alignItems="center">
          <Text {...quiet}>Also running in other chats: {named}</Text>
          {tip(others.length === 1 ? 'Pause that one' : 'Pause the others', "Stops the clocks in your other chats. Their time is saved.", <Button
            key="pause-others"
            label={others.length === 1 ? 'Pause that one' : 'Pause the others'}
            onPress={() => changeBook($, pauseOthers)} {...chrome}>{face(others.length === 1 ? 'Pause that one' : 'Pause the others')}</Button>)}
        </Box>
      )
    const colorButton = () => (
      tip("Colored dot", "Changes this clock's color to another one of your brand colors, or the starter colors it came with.", <Button
        key="color"
        label="Change this chat's color"
        plain
        onPress={() => change($, c => ({ ...c, color: ((c.color ?? 0) + 1) % LOOKS.length }))}
      >
        {e.surface === 'terminal' ? (
          <Text color={look.fill}>●</Text>
        ) : (
          <Box
            backgroundColor={bar ?? COLORS.label} borderStyle="round" borderColor={bar === null ? COLORS.label : barText}
            paddingX="sm" paddingY={0}
          >
            <Text color={look.fill}>●</Text>
          </Box>
        )}
      </Button>)
    )
    const finishButton = () => tip("Finish job", "Use this when you're done with the job. It saves your time and turns this chat's clock off.", <Button key="finish" label="Finish job" onPress={() => act($, finish)} {...chrome}>{face('Finish job')}</Button>)
    const logButton = () =>
      entries.length > 0 && (
        tip("Time log", "See every entry you've clocked and your total time. You can also remove a mistake.", <Button key="log" label="Time log" onPress={() => update($, logView, () => ({ page: 0, picked: null }))} {...chrome}>{face('Time log')}</Button>)
      )
    const addButton = (name = 'Add outside work') => (
      tip(name, 'Add time you spent away from Claude that you still want to track, such as a client call.', <Button
        key="outside"
        label={name}
        onPress={() => update($, outside, () => ({ job, kind: null, error: null }))} {...chrome}>{face(name)}</Button>)
    )

    if (open !== null && open.picked !== null) {
      const { page, picked } = open

      return (
        <Box flexDirection="column" {...frame}>
          {heading('Remove this entry for good?')}
          <Text {...plainText}>{describe(picked)}</Text>
          <Text {...quiet}>It leaves your totals and the time log file. This cannot be undone.</Text>
          <Box gap="sm" flexWrap="wrap">
            <Button key="keep-entry" label="Keep it" onPress={() => update($, logView, () => ({ page, picked: null }))} {...chrome}>{face('Keep it')}</Button>
            <Button key="remove-entry" label="Yes, remove it" onPress={() => remove($, picked, page)} {...chrome}>{face('Yes, remove it')}</Button>
          </Box>
        </Box>
      )
    }

    if (open !== null) {
      const page = Math.max(0, Math.min(open.page, Math.ceil(entries.length / PAGE) - 1))
      const turn = (to: number) => update($, logView, () => ({ page: to, picked: null }))

      return (
        <Box flexDirection="column" {...frame}>
          <Text bold {...plainText}>Time log, newest first</Text>
          {entries.slice(page * PAGE, (page + 1) * PAGE).map((one, i) => (
            <Box key={`entry:${i}`} gap="sm" alignItems="center" justifyContent="space-between">
              <Text {...plainText}>{describe(one)}</Text>
              <Button key={`pick:${i}`} label="Remove" onPress={() => update($, logView, () => ({ page, picked: one }))} {...chrome}>{face('Remove')}</Button>
            </Box>
          ))}
          <Text bold {...plainText}>Total: {total(entries)}</Text>
          <Box gap="sm" flexWrap="wrap">
            {page > 0 && <Button key="newer" label="Newer" onPress={() => turn(page - 1)} {...chrome}>{face('Newer')}</Button>}
            {(page + 1) * PAGE < entries.length && <Button key="older" label="Older" onPress={() => turn(page + 1)} {...chrome}>{face('Older')}</Button>}
            <Button key="close-log" label="Close" onPress={() => update($, logView, () => null)} {...chrome}>{face('Close')}</Button>
          </Box>
        </Box>
      )
    }

    if (form !== null) {
      const forJob = form.job
      const { kind } = form
      const setJob = (text: string) => {
        const name = text.trim().replace(/\s+/g, ' ').slice(0, 80)

        return name === '' ? undefined : update($, outside, () => ({ ...form, job: name }))
      }
      const cancel = <Button key="cancel" label="Cancel" onPress={() => update($, outside, () => null)} {...chrome}>{face('Cancel')}</Button>

      if (forJob === null) {
        return (
          <Box flexDirection="column" {...typing}>
            {heading('Which job was the outside work for?')}
            <Input
              key="outside-job"
              placeholder="Job name, no private client details"
              submitLabel="Next"
              autoFocus
              onSubmit={setJob}
            />
            <Box gap="sm" flexWrap="wrap">
              {[...(job === null ? [] : [job]), ...now.recent].map(name => (
                <Button key={`for:${name}`} label={name} onPress={() => setJob(name)} {...chrome}>{face(name)}</Button>
              ))}
              {cancel}
            </Box>
          </Box>
        )
      }

      if (kind === null) {
        return (
          <Box flexDirection="column" {...frame}>
            {heading(`What kind of outside work for ${forJob}?`)}
            <Box gap="sm" flexWrap="wrap">
              {SETTINGS.outsideWork.map(one => (
                <Button
                  key={`kind:${one}`}
                  label={one}
                  onPress={() => update($, outside, () => ({ ...form, kind: one }))} {...chrome}>{face(one)}</Button>
              ))}
              <Button key="other-job" label="Different job" onPress={() => update($, outside, () => ({ ...form, job: null }))} {...chrome}>{face('Different job')}</Button>
              {cancel}
            </Box>
            {added !== null && (
              <Box gap="sm" flexWrap="wrap">
                <Text {...quiet}>Last added: {describe(added)}</Text>
                <Button key="undo" label="Undo it" onPress={() => act($, (c, at) => removeEntry(c, added, at))} {...chrome}>{face('Undo it')}</Button>
              </Box>
            )}
          </Box>
        )
      }

      return (
        <Box flexDirection="column" {...typing}>
          {heading(`How long was the ${kind.toLowerCase()} for ${forJob}?`)}
          <Input
            key="length"
            placeholder="45m, 1h 30m, or 1:30"
            submitLabel="Add"
            autoFocus
            onSubmit={text => submitLength($, forJob, kind, text)}
          />
          {form.error !== null && <Text color="error">{form.error}</Text>}
          {now.isRunning && (
            <Text dimColor>The clock is on, so only add time it did not already count.</Text>
          )}
          <Box gap="sm">{cancel}</Box>
        </Box>
      )
    }

    if (naming) {
      return (
        <Box flexDirection="column" {...typing}>
          {heading('What are you working on?')}
          <Input
            key="name"
            placeholder="Job name, no private client details"
            submitLabel="Start"
            autoFocus
            onSubmit={text => begin($, text)}
          />
          <Box gap="sm" flexWrap="wrap">
            {now.recent.map(name => (
              <Button
                key={`job:${name}`}
                label={name}
                onPress={() => begin($, name)} {...chrome}>{face(name)}</Button>
            ))}
            <Button key="cancel" label="Cancel" onPress={() => update($, isNaming, () => false)} {...chrome}>{face('Cancel')}</Button>
          </Box>
        </Box>
      )
    }

    if (now.isRunning && asking) {
      return (
        <Box {...row}>
          {label(`Taking a break? Should we stop the clock on ${job}?`, 'asks')}
          {tip("Stop the clock", "Stops counting while you're away. You can restart it anytime.", <Button key="stop" label="Stop the clock" onPress={() => act($, pause)} {...chrome}>{face('Stop the clock')}</Button>)}
          {tip("Keep it running", "Keeps counting, because you're still working.", <Button key="keep" label="Keep it running" onPress={() => act($, touch)} {...chrome}>{face('Keep it running')}</Button>)}
          {helpButton()}
          {tips()}
        </Box>
      )
    }

    const rivals = others.filter(one => one !== job)
    if (now.isRunning && overlapping && rivals.length > 0) {
      const [first] = rivals

      return (
        <Box flexDirection="column" {...frame}>
          {heading(`${rivals.length === 1 ? `${first} is` : `${rivals.length} other jobs are`} also running. How should time on ${job} count?`)}
          <Box gap="sm" flexWrap="wrap">
            {tip("Count both separately", 'Each job gets its full time, even where they overlap.', <Button key="count-both" label="Count both separately" onPress={() => update($, isAskingOverlap, () => false)} {...chrome}>{face('Count both separately')}</Button>)}
            {rivals.slice(0, 3).map(name => (
              tip(`Include it in ${name}`, `Counts this time only once, under ${name}.`, <Button key={`include:${name}`} label={`Include it in ${name}`} onPress={() => act($, (c, at) => include(c, name, at))} {...chrome}>{face(`Include it in ${name}`)}</Button>)
            ))}
            {tip(rivals.length === 1 ? `Pause ${first}` : 'Pause the others', `Stops the other clock and keeps timing ${job}.`, <Button
              key="only-this"
              label={rivals.length === 1 ? `Pause ${first}` : 'Pause the others'}
              onPress={async () => {
                await changeBook($, pauseOthers)
                await update($, isAskingOverlap, () => false)
              }} {...chrome}>{face(rivals.length === 1 ? `Pause ${first}` : 'Pause the others')}</Button>)}
            {helpButton()}
          </Box>
          <Text {...quiet}>Each job gets its full time until you choose.</Text>
          {tips()}
        </Box>
      )
    }

    if (now.isRunning) {
      return (
        <Box {...row}>
          {label(`Clock on: ${job}, ${words(now.totalMs)}`, 'runs')}
          {colorButton()}
          {tip("Pause", 'Stops the clock for now. Your time is saved, and you can restart it anytime.', <Button key="pause" label="Pause" onPress={() => act($, pause)} {...chrome}>{face('Pause')}</Button>)}
          {finishButton()}
          {tip("Switch job", "Enter the next job or task to track. Your time on this one is saved.", <Button key="switch" label="Switch job" onPress={() => update($, isNaming, () => true)} {...chrome}>{face('Switch job')}</Button>)}
          {addButton()}
          {logButton()}
          {helpButton()}
          {elsewhere()}
          {tips()}
        </Box>
      )
    }

    if (job === null || hidden) {
      return (
        <Box {...row}>
          {label('Clock is off')}
          {colorButton()}
          {tip("Start a job", "Enter the name of the job or task you want to track. The clock starts right away.", <Button key="new" label="Start a job" onPress={() => update($, isNaming, () => true)} {...chrome}>{face('Start a job')}</Button>)}
          {job !== null && (
            tip(`Resume ${job}`, `Starts the clock again on ${job}. New time adds to the time you already have.`, <Button key="resume" label={`Resume ${job}`} onPress={() => begin($, job)} {...chrome}>{face(`Resume ${job}`)}</Button>)
          )}
          {addButton()}
          {logButton()}
          {tip("Not needed", 'Hides the clock in this chat. Type /clock to bring it back.', <Button key="off" label="Not needed" onPress={() => dismiss($)} {...chrome}>{face('Not needed')}</Button>)}
          {helpButton()}
          {elsewhere()}
          {tips()}
        </Box>
      )
    }

    return (
      <Box {...row}>
        {label(
          `Clock paused: ${job}, ${words(now.totalMs)}. Restart it, or add any outside work hours?`,
          'asks',
        )}
        {colorButton()}
        {tip("Restart clock", 'Starts the clock again on this job. New time adds to the time you already have.', <Button key="resume" label="Restart clock" onPress={() => begin($, job)} {...chrome}>{face('Restart clock')}</Button>)}
        {now.gapMs > 0 && (
          tip(`I was still working (+${words(now.gapMs)})`, 'Adds back the time since the clock paused, and keeps counting.', <Button key="count" label={`I was still working (+${words(now.gapMs)})`} onPress={() => act($, countGap)} {...chrome}>{face(`I was still working (+${words(now.gapMs)})`)}</Button>)
        )}
        {addButton()}
        {logButton()}
        {tip("Different job", "Enter another job or task to track. Your time on this one is already saved.", <Button key="switch" label="Different job" onPress={() => update($, isNaming, () => true)} {...chrome}>{face('Different job')}</Button>)}
        {finishButton()}
        {tip("Not now", 'Puts this question away. You can still resume the job later.', <Button key="later" label="Not now" onPress={() => update($, isHidden, () => true)} {...chrome}>{face('Not now')}</Button>)}
        {helpButton()}
        {elsewhere()}
        {tips()}
      </Box>
    )
  })
}
