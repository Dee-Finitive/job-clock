/**
 * Everything you are meant to customize is in this file.
 * Change the values on the right, then run the tests (see README.md).
 */
export const SETTINGS = {
  /** Your brand colors, each written as # and six characters. */
  colors: {
    /**
     * Fills the whole bar, such as '#101010'. Leave it null for the app's own
     * background. The app draws the screens you type in, so those stay unfilled.
     */
    bar: null as string | null,
    /** The words and button outlines on a filled bar. Unused while bar is null. */
    barText: '#F9FAFB',
    /** The dark block behind the clock's words, while bar is null. */
    label: '#1F2937',
    /** The words on the dark block, when the clock is off. */
    labelText: '#F9FAFB',
    /**
     * The colors a chat can take. New chats start with the first, and the small
     * circle on the bar moves to the next. Add or remove lines as you like.
     * fill: the block behind the words. text: the words on it.
     * outline: the line around the bar, which should show on white and on black.
     */
    chats: [
      { fill: '#93C5FD', text: '#1F2937', outline: '#3B82F6' },
      { fill: '#86EFAC', text: '#1F2937', outline: '#16A34A' },
      { fill: '#FCD34D', text: '#1F2937', outline: '#D97706' },
      { fill: '#F9A8D4', text: '#1F2937', outline: '#DB2777' },
    ],
  },

  /**
   * Where the time log is saved. "~/" means your home folder. A path that starts
   * with neither "~/" nor "/" goes inside whichever project folder is open.
   * The clock rewrites this whole file, so do not point it at one you already use.
   */
  logFile: '~/job-clock/time-log.csv',

  /** The buttons for work done away from Claude. Keep each one different. */
  outsideWork: ['Client call', 'Design work', 'Admin', 'Other work'],

  /** Minutes without activity before the clock pauses itself: 15 to 200. */
  pauseAfterMinutes: 30,
}
