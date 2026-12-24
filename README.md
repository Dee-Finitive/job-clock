# Job Clock for Claude Code

A small clock that sits above your message box in Claude Code and tracks how
long you spend on each job.

- **Start, pause, switch, and finish jobs** with a click.
- **Explains itself.** Click **Help** to see what each button does.
- **Gives each chat its own clock.** Run as many as you like at once, and pause
  the others from wherever you are.
- **Colors each chat.** Click the small circle to change a chat's color, so you
  can tell your chats apart at a glance.
- **Asks about overlaps.** Start a second job and it asks whether to count both,
  include the time in the job already running, or pause the other one.
- **Pauses itself** after 30 minutes without activity, and does not count the
  time you were away. If you were working elsewhere, one click adds it back.
- **Notices breaks.** Say "taking a break" and it asks whether to stop the clock.
- **Stays out of the way.** Click **Not needed** to hide it in one chat, and type
  `/clock` to bring it back.
- **Counts outside work**, such as client calls, that you add by hand.
- **Shows exact time.** Open **Time log** to see each entry to the second, with a
  total at the end, and to remove mistakes.
- **Saves a spreadsheet file** at `~/job-clock/time-log.csv`.

Your time stays on your computer. The clock sends nothing anywhere.

## Install

You need an up-to-date Claude Code. In a terminal, start `claude`, then paste:

```
/plugin install job-clock --marketplace Dee-Finitive/job-clock
```

Answer `y` to add the marketplace, then press Enter to install it for yourself.

In the desktop app, click **+** next to the message box, then **Plugins**, then
**Add marketplace**. Enter `Dee-Finitive/job-clock`, then add the plugin.

Click **Start a job** on the bar and type a name. Leave private client details
out of job names, because they are saved in the log file.

## Make it match your brand

**No brand colors? You can skip this.** The clock comes with four starter colors,
and the colored dot switches between them.

**Want your own colors anyway?** Tell Claude the colors or mood you like, such as
"soft purples" or "earthy and calm", and ask it to choose a set that's easy to
read. Then follow the steps below with those colors.

1. **Fork this repository** on GitHub. A fork is your own copy, so later updates
   here never overwrite your branding.
2. **Clone your fork** and open that folder in Claude Code.
3. **Paste this to Claude**, with your details filled in:

   > Customize this job clock by editing settings.ts only. My brand colors are
   > [colors], one for each chat color. Fill the bar with [color, or "leave it
   > as it is"]. Save my time log at [file path]. My types of outside work are
   > [list]. Pause after [number] minutes. Then run
   > `claude plugin test .` and fix any setting that fails.

4. **Commit and push** the change to your fork.
5. **Install from your fork** with the command above, using your own GitHub name.
   If you already installed the original, uninstall it and remove its marketplace
   first, because both use the same name.

Prefer to do it by hand? Everything is in [settings.ts](settings.ts):

| Setting | What it changes |
| --- | --- |
| `colors.bar` | The whole bar's background, or `null` for the app's own |
| `colors.barText` | The words and button outlines on a filled bar |
| `colors.label` | The dark block behind the words, while `bar` is `null` |
| `colors.labelText` | The words on the dark block |
| `colors.chats` | The colors a chat can take: block, words, and outline |
| `logFile` | Where the time log is saved |
| `outsideWork` | The buttons for work away from Claude |
| `pauseAfterMinutes` | Minutes without activity before it pauses |

The tests check that your colors are easy to read in light and dark mode.

## Good to know

- Leaving a chat does not pause its clock. Pause it yourself, or it stops after
  30 minutes without activity in that chat.
- If you count two jobs separately, each gets the full time, so the same hour
  can appear under both. Two chats on the same job count each minute once.
- All chats share one time log.
- The clock keeps its own copy of your time and rewrites the log file. Remove
  entries with the **Time log** button, not by editing the file.
- Changing `logFile` starts using the new place the next time an entry is saved.
- It tracks time only. It does not work out prices or make invoices.

## License

MIT. Use it, change it, and share it.
