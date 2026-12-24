export type PausedBy = 'idle' | 'person'

/** One of the outside-work names in settings.ts. */
export type Kind = string

/**
 * One stretch of counted time, in milliseconds since the epoch. With `kind` the
 * person added it by hand: `end` is when they did, and only its length is known.
 */
export type Stretch = { job: string; start: number; end: number; kind?: Kind }

/** The outside-work form: open once not null, a step answered as each is set. */
export type Outside = { job: string | null; kind: Kind | null; error: string | null }

/** The open time log: `picked` is the entry waiting for a yes to remove it. */
export type LogView = { page: number; picked: Stretch | null }

/** One chat's clock, handed the log that every chat shares. */
export type Clock = {
  job: string | null
  isRunning: boolean
  since: number
  lastActive: number
  pausedAt: number
  pausedBy: PausedBy
  /** Which of the bar's colors this chat uses, counted from 0; absent, the first. */
  color?: number
  log: Stretch[]
}

/** A chat's clock as it is stored, without the shared log. */
export type Seat = Omit<Clock, 'log'>

/** Everything stored: one log, and a clock for each chat by its session id. */
export type Book = { log: Stretch[]; chats: Record<string, Seat> }

/** What the row above the prompt draws from. */
export type View = {
  job: string | null
  isRunning: boolean
  totalMs: number
  gapMs: number
  recent: string[]
  /** The last entry, while it is one added by hand and can be taken back. */
  lastAdded: Stretch | null
  /** Every finished entry, newest first. */
  entries: Stretch[]
  /** Jobs whose clocks are running in other chats. */
  others: string[]
  color: number
}

declare module 'claude-code' {
  interface PluginState {
    'job-clock': {
      view: View | null
      isNaming: boolean
      isHidden: boolean
      isOff: boolean
      isHelping: boolean
      isAskingBreak: boolean
      isAskingOverlap: boolean
      outside: Outside | null
      logView: LogView | null
    }
  }
}
