# Job Clock for Claude Code

A small clock that sits above your message box in Claude Code and tracks how
long you spend on each job.

![The job clock in its starter colors, in green and gold, and in navy and coral. Each shows a running job with buttons to pause, finish, or switch jobs, add outside work, and open the time log and help.](images/preview.png)

*An illustration. The bottom two are examples of brand colors.*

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

You need an up-to-date Claude Code. Paste this into a chat in the desktop app's
Code tab:

> Install the job-clock plugin for me from the GitHub marketplace
> Dee-Finitive/job-clock, using the claude plugin install command in the terminal.

Then quit and reopen Claude. You can do this from any folder: the clock shows up
in every project on that computer.

If you use Claude Code in a terminal instead, start `claude` and paste this. Then
answer `y` to add the marketplace, and press Enter to install it for yourself.

```
/plugin install job-clock --marketplace Dee-Finitive/job-clock
```

Click **Start a job** on the bar and type a name. Leave private client details
out of job names, because they are saved in the log file. Click **Help** to see
what each button does.

## Make it match your brand

**No brand colors? You can skip this.** The clock comes with four starter colors,
and the colored dot switches between them.

**Want your own colors anyway?** Tell Claude the colors or mood you like, such as
"soft purples" or "earthy and calm", and ask it to choose a set that's easy to
read. Use those in the steps below.

**Start in the right folder.** Open the chat in the folder where your business
and brand files live, so Claude can find your colors. Then paste this:

> Make me my own version of the job-clock plugin in my brand colors.
>
> 1. Look through this folder for my brand colors. If I have more than one brand,
>    ask me which to use. If you can't find the color codes, tell me. Don't guess.
> 2. Clone https://github.com/Dee-Finitive/job-clock into a permanent folder
>    called my-job-clock in my home folder.
> 3. Edit only settings.ts. Use my main brand colors for the dot, and fill the bar
>    with my dark or background color. Pick text colors that are easy to read.
> 4. Run "claude plugin test" on that folder and fix any setting that fails.
> 5. Show me the colors and where you found them, and wait for my OK.
> 6. Then uninstall the original job-clock with --keep-data if it is installed,
>    remove its marketplace, add my folder as the marketplace, and install
>    job-clock from it.

Then quit and reopen Claude. Keep the my-job-clock folder, because your clock is
installed from it.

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

## Update

Paste this into a chat, then quit and reopen Claude. Your time log and your
colors stay.

> Update my job-clock plugin to the latest version. If I have my own copy in a
> my-job-clock folder, pull the latest changes from GitHub into it first and keep
> my colors in settings.ts. Then run "claude plugin marketplace update job-clock"
> and "claude plugin update job-clock@job-clock". Tell me which version I end up
> with.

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
