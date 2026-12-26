// Runs inside each Claude Code window. RSC City leaves your message in a file for this window, <session>.<window>.in, and this
// hands it over as if you had sent it from there. In <session>.<window>.out it says that it is listening and what became of
// each message. It uses no network and reads nothing else.
const BOX = '__BOX__' // the city writes its folder here when it installs this
const BEAT = 5000

export function register(on) {
  const took = new Set() // what this window has already taken, whichever session it was in
  const me = Math.random().toString(36).slice(2, 10) // the same session can be open in two windows: each one has its own files
  on('session.start', async ($, e, next) => {
    if (await $.env.get('RSC_CITY_LAUNCHED')) return next(e) // this one is not a window: the city launched it
    let id = '', states = {}, beat = 0, busy = false
    const tell = async (sid, what) => { beat = Date.now(); await $.fs.write(`${BOX}/${sid}.${me}.out`, JSON.stringify({ at: beat, states: what })) }
    $.clock.every(1000, async () => {
      if (busy) return
      busy = true
      try {
        const now = await $.session.id()
        if (now !== id) { id = now; states = {}; beat = 0 } // /clear: another session in the same window
        if (Date.now() - beat > BEAT) await tell(id, states)
        const file = `${BOX}/${id}.${me}.in`
        if (!(await $.fs.exists(file))) return
        const m = JSON.parse(await $.fs.read(file)), sid = id, mine = states
        if (!m?.id || !m.text || took.has(m.id) || Date.now() - m.at > 60_000) return // an old one is not for now
        took.add(m.id)
        mine[m.id] = 'taken'
        for (const old of Object.keys(mine).slice(0, -20)) delete mine[old]
        await tell(sid, mine)
        // `now` goes into the turn that is running, like Enter in the window (Claude Code 2.1.333; an older one ignores it and
        // waits, as without it). Either way it can take long, so it is not awaited here
        const done = (state) => { mine[m.id] = state; return tell(sid, mine) }
        $.prompt.submit({ text: m.text, asUser: true, ...(m.now ? { wait: false } : {}) }).then((r) => done(r?.drop ? `refused: ${r.drop}` : 'read'), (err) => done(`refused: ${err?.message || err}`)).catch(() => {})
      } catch { /* the city's folder is not there: nothing to do */ } finally { busy = false }
    })
    return next(e)
  })
}
