<a id="top"></a>

<div align="center">

<h1><img src="docs/assets/rsc-city.png" width="360" alt="RSC City" /></h1>

<img width="100%" alt="The RSC City HQ seen from above: a roofless building with a coloured zone per project, agents at their desks with their names overhead, a café and a basketball court. The city is all around." src="docs/assets/hq.webp" />

<p><strong>English</strong> &bull; <a href="README.es.md">Español</a></p>

<p><strong>Watch your Claude Code, Codex and Antigravity agents work. And give them work without leaving the room.</strong></p>

<p>
<img src="https://img.shields.io/badge/Claude%20Code%20%2B%20Codex%20%2B%20Antigravity%20%2B%20Hermes-38E1FF?style=for-the-badge&labelColor=0B0F17" alt="Claude Code, Codex, Antigravity and Hermes">
<img src="https://img.shields.io/badge/three.js-3D%20in%20the%20browser-38E1FF?style=for-the-badge&labelColor=0B0F17" alt="three.js, 3D in the browser">
<img src="https://img.shields.io/badge/100%25-local-8B5CF6?style=for-the-badge&labelColor=0B0F17" alt="100% local">
<a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-8B5CF6?style=for-the-badge&labelColor=0B0F17" alt="MIT licence"></a>
</p>

<p>
<a href="https://ericrisco.github.io/rsc-city/"><strong>Website</strong></a> &bull;
<a href="#get-started"><strong>Get started</strong></a> &bull;
<a href="#the-tour"><strong>The tour</strong></a> &bull;
<a href="#keys"><strong>Keys</strong></a> &bull;
<a href="#settings"><strong>Settings</strong></a> &bull;
<a href="#security"><strong>Security</strong></a> &bull;
<a href="#if-something-goes-wrong"><strong>Troubleshooting</strong></a> &bull;
<a href="#development"><strong>Development</strong></a>
</p>

<br/>

<p>
You have six agents open in six terminals.<br/>
One finished twenty minutes ago. Another has been waiting an hour for you to say yes.<br/>
And you don't know, because you are looking at the third one.
</p>

<p><strong>RSC City sits them all in the same building.</strong></p>

<p><sub>Whoever is working, types. Whoever needs you raises a hand. Whoever has nothing to do goes off to play basketball.</sub></p>

</div>

## Why

| With terminals | With RSC City |
| :--- | :--- |
| You go from window to window to find out who has finished | A notification tells you, with what it says |
| An agent waits for your permission and nobody notices | It raises its hand, in red |
| Claude Code on one side, Codex on another, Antigravity or Hermes on another | All in the same HQ, each with its logo |
| You forget what each session was for | Each agent wears its tag: Frontend, Tests, Payments… |
| You have to wait for it to finish before giving it the next thing | You leave it in its queue and it starts when it is done |
| You don't know what the project wiki says | You go down to the brain and walk through it as a graph |

It installs nothing in your agents and changes none of their settings. It reads the logs Claude Code, Codex and Antigravity already write to your disk, and the Hermes database read-only: it never writes there.
You can also follow GitHub Copilot CLI sessions in read-only mode.

## Get started

You need [Node.js](https://nodejs.org) 18 or later and a browser with WebGL. For somebody to be in the HQ, you have to have used
Claude Code, Codex, Antigravity, Hermes or GitHub Copilot CLI in the last three days.

**Paste this to your agent:**

```text
Read https://ericrisco.github.io/rsc-city/llms.txt and start RSC City on my computer. When it is running, give me the address.
```

**Or run it yourself,** in any folder:

```bash
npx rsc-city
```

It opens by itself at **http://localhost:4317**. To close it, press `Ctrl+C` in the terminal.

**Just want a look?** Open http://localhost:4317/?demo. It is a made-up HQ that changes on its own and never reads or touches
your agents.

**In Spanish?** Press **ES** at the top left. It remembers your choice.

**To update:** when there is a new version, a card in the corner says what it brings. Press **Update**: the city downloads it,
waits for the agents you launched from it to finish, and opens again at the same address. If the new version does not start, the
one you had comes back. Press the version number, next to the name of the city, to see that card or to turn the notice off.
By hand: close the city and run `npx rsc-city@latest`. What each version brings is in the [changelog](CHANGELOG.md).

> If your agent started it, it may close when that session ends. To keep it open, ask your agent to stop it and run it in a terminal of your own.

### Your first five minutes

1. **Look for a hand raised in red.** Somebody is waiting for you. Click their name and answer.
2. **Click the floor of a zone.** The camera moves in and that project's panel opens.
3. **Press `T`.** The board comes up. Write a task and drag it onto somebody.
4. **Press `P`** and take out the projects you don't want to see.
5. **Press `G`.** Now you are inside.

<div align="right"><a href="#top">Back to top</a></div>

## The tour

### The HQ: one building, one zone per project

<p align="center"><img width="100%" alt="A project's zone up close, with its desks, bookcases and servers, and on the right the panel with the team and the buttons for the board and the brain." src="docs/assets/zone.webp" /></p>

The folder an agent works in decides its zone. If the folder is inside a git repo, the whole repo counts. Its
worktrees too, wherever they are: they go to the zone of the repo they come from. (Not those of a bare
repo, which has no main folder: each one is a project unless it is inside its `.worktrees/`.) If you delete a
worktree that was next to its repo, its sessions stay in that zone. The city knows it by the address of the repo, if the
session kept it, or by the name (`shop-fix` was of `shop`).

- **More code, more room.** A zone grows with the square root of its lines, so a huge project does not eat the building. Big
  ones also get server racks at the back.
- **Which lines count.** All the code in the folder, including what git ignores. Dependencies, build output and temporary files
  are skipped (`node_modules`, `.venv`, `dist`, `tmp`…), and so are nested repos and files over 512 KB.
- **The name is up to you.** A zone has the name of its folder. With the pencil next to it you give it another one (up to 40 characters), which is
  the one you see all over the city. The folder does not change, and if you leave it empty, its name comes back.
- **One desk per agent**, and always a free one for the next.
- **One group of desks per working copy.** If somebody works in a git worktree, their desks have a mat of its colour and a sign with
  the branch. What counts is the files they touch, not the folder where you opened them. If they change copy, they change desks.
- **Several Claude accounts.** If you use more than one on the same computer, each with its copy of Claude Desktop, every Claude agent
  carries the name and the colour of its account, and above the projects you choose to see one or all of them. The name comes from
  the folder of that copy: `Claude-Work` is "Work". What you send from the city always goes out with the account of the terminal, so
  it asks before writing to a session of another one, unless you have it open in a connected window.
- **A subagent is one more screen** on the desk of whoever launched it. The more it launches, the bigger its wall of monitors.

### The agents: what each colour means

Each session is a person, with a made-up name that never changes and the Claude or OpenAI logo.

| Colour | Status | What it does in the HQ | When |
| :--- | :--- | :--- | :--- |
| Blue | **Working** | Types at its desk | It is running, or one of its subagents is, or a long command |
| Red | **Needs help** | Raises its hand and stays put | It asked you something, wants your permission or your yes to its plan, or stopped halfway |
| Green | **Finished** | Raises its hand and, after 3 minutes, takes a break | Its turn is over |
| Grey | **Free** | Off to the café, the court or the skatepark | It has nothing running, or you interrupted it |
| Dark grey | **At home** | Leaves the building and walks home | Only if you send it |

In the café they order at the bar, sit down and chat. On the court, one alone shoots hoops; from two up there is a game, with
passes, rebounds and a scoreboard. Click the board by the entrance to see who has scored the most since you opened the page, with a crown for the first three. Whoever is first also wears it on their head, wherever they go. In the skatepark they go from ramp to ramp, with their tricks and their falls. As soon as you write to somebody, they run back to their desk.

- **Call** brings it back to its desk and opens its chat.
- **Go home** takes it out of the building. It comes back when it starts working or when you call it.
- **The bin**, in the list on the left when you point at an agent, deletes it. It asks in the same row, and the session goes to the
  trash. An Antigravity or Hermes one only leaves the city: its conversation stays in its program.
- **The tag** says what it works on (up to 28 characters). You set it when you create the agent and change it with the pencil. It
  survives clearing the context.

### What they tell you

When an agent finishes or needs you, a notification slides in at the top right, like the ones on a Mac: **the project, the message and
who says it**. If it asks something, you read the question. If it has finished, how its answer begins. Click it and its chat opens.

The ones that need you stay until you see to them. The ones that have finished leave after a few seconds, but not while the page is
hidden or the mouse is over them.

### The chat: talk to anyone

<p align="center"><img width="100%" alt="An agent's window: the conversation, the bar to choose model and mode, the box to write in and the list of its skills and MCPs." src="docs/assets/chat.webp" /></p>

Click the name, the person or "Talk". Your message carries on the same conversation, in the same folder.

- **It is the same conversation as in your window**, from the first message: scroll up and the earlier ones load. Each step opens, with
  the command, what it answered and the lines it changed in each file. In your window, the text also appears letter by letter, and
  permissions are answered there.
- **Model and mode** are chosen under the conversation. The city remembers the last ones you used with each program.
- **Attach files.** Press the clip, drop them on the window or paste a screenshot: up to 10 in each message, 50 MB each. The agent gets
  the pictures and the documents, and you see them in the conversation. The city keeps a copy on your computer for 30 days.
- **Dictate and listen.** The microphone writes what you say, in the language of the page, and needs Chrome or Edge. "Voice"
  reads the answers aloud.
- **Skills and MCPs.** On the right you see the ones it has. After the first message, also whether each MCP is connected.
- **Clear context** opens a new session in the same folder and hides the previous one.
- **Make it bigger.** The button next to the cross makes the window take almost the whole page. The city remembers it for the next chat.
- **Closing the window does not stop it.** The stop button does, and so does closing the whole city with `Ctrl+C`.
- **"New agent"**, in each zone's panel, opens a Claude Code, Codex or Antigravity session from scratch.

| Mode | Program | What it can do | What gets launched |
| :--- | :--- | :--- | :--- |
| Auto | Claude Code | Decides what needs permission | `--permission-mode auto` |
| Accept edits | Claude Code | Edits without asking | `--permission-mode acceptEdits` |
| Plan | Claude Code | Proposes, touches no files | `--permission-mode plan` |
| Don't ask | Claude Code | Whatever would need permission is denied | `--permission-mode dontAsk` |
| **Bypass** | Claude Code | **Everything, without asking** | `--permission-mode bypassPermissions` |
| Auto | Codex | Writes only in the project folder | `-s workspace-write` |
| Read only | Codex | Writes nothing | `-s read-only` |
| **Bypass** | Codex | **Everything, with no sandbox** | `--dangerously-bypass-approvals-and-sandbox` |
| Auto, Accept edits, Plan | Antigravity | What each mode of `agy` allows | `--mode auto`, `accept-edits`, `plan` |
| **Bypass** | Antigravity | **Everything, without asking** | `--dangerously-skip-permissions` |
| Watch only | Hermes | Nothing: the city reads its database and never writes to it | nothing is launched |

**If you have that agent open in a window,** in a terminal or in VS Code, your message goes to that window and it is that window that
moves. If it is busy, it reads it when it finishes; Claude Code, halfway through the turn. It goes with the model and the mode the window has. The chat of the city shows the
same conversation live, whether you write here or there.

- **Codex** needs nothing. It takes up to about 10 seconds.
- **Antigravity** has no way to hand a message to a window. The city launches its terminal program, `agy`, on the same conversation. If you
  do not have it, a notice tells you how to install it. If the app is open on that conversation, wait for it to finish first.
  What it may do without asking is up to your own Antigravity settings: with its permissions on Auto, it runs commands straight away.
- **Hermes** agents can only be watched for now. The city reads their database and never writes in it: you see what they do and their
  conversation, and to write to one you use Hermes itself.
- **Claude Code** needs a small plugin of the city. The chat offers it with a button, **Connect my windows**, and it goes into your
  Claude Code for all your projects. The windows you open afterwards already have it. In those that were open, type `/reload-plugins`.
  It needs Claude Code 2.1.287 or later. From 2.1.333, what you write in the chat goes into the turn that is running, as if you had
  pressed Enter in the window; before, it waits for the turn to end. A card from the board always waits. When the city brings a newer
  plugin than yours, the chat offers **Update**; then type `/reload-plugins` in the windows that were open. To remove it: `claude plugin uninstall city-inbox@rsc-city`.

> Without the plugin, the city launches another Claude Code on the same session, as it always has: your open window does not find out.
> If the agent is working at that moment, your message goes to a copy of the session.

### Team and board: hand out the work

<p align="center"><img width="100%" alt="A project's board: on the left the team and what each one is doing; on the right the columns To do, In progress, Needs you and Done." src="docs/assets/board.webp" /></p>

Open it with "Team and board", with `T` inside a zone or by clicking the board standing in it.

On the left is the team, with what each one is doing and since when. On the right, four columns. **What each agent does shows up by
itself**; you add what is missing.

**Assigning is for real.** Drag a card onto somebody, or press "Assign":

- **To someone free:** it starts right then.
- **To a new agent:** it is created and takes the card's tag.
- **To someone busy:** it waits in their queue. They start it about 8 seconds after finishing, in the same conversation.

It uses the model and mode you last chose in the chat. When the agent finishes, the card moves to Done by itself. If it fails, it
goes back to To do with the reason.

**The queue holds** when the agent asks you something, when you stop it and when a task fails. That way one error does not burn
through the rest. After a failure or a stop, carry on with "Start now".

Boards are saved in `~/.rsc-city/state.json`, not in your projects. The queue only moves while the city is running and, after a
restart, from the moment you open the page. Each project holds 200 cards and keeps the last 40 done.

### One request for the whole team

In the board, click **Set as coordinator** next to an available agent. In **Project conversation**, choose one to four
teammates and describe the outcome. For example, “Let visitors sign up for the event on mobile and see confirmation
without leaving the form.” If you need another session, create it from the board first.

The coordinator gives each teammate a goal, context and an acceptance check. They work in turn. Before a handoff the
coordinator can clarify a mismatch. Expand a step to see its report. The coordinator reviews the combined result and can
request up to two rounds of corrections. Answer questions in the same conversation to resume at that decision.
The final review shows the outcome, the checks the coordinator reports performing and any remaining issues.
Workers see the goals and status of the other assignments in their round, plus earlier reports, before they edit.
The conversation shows open questions and outstanding work from other requests in this project. You can answer an
older question when the team is free, or dismiss a notice: it stays in the history. Replies stay with their request. As you type a new goal, City can suggest a
related conversation based on matching words. Grouping is optional and only changes the history view. It does not
forward old messages to another team or reset the selected sessions.

City checks that reports and observations are present. The quality of the evidence depends on the coordinator.

- Use available Claude Code, Codex or Antigravity sessions in the same project. Close other windows using these sessions.
  The team shares the request and reports with the selected providers. Each turn can use quota and change files.
  City respects saved plan, read-only and `dontAsk` preferences and never requests a permission bypass for the team.
- One request can run per project. Closing the panel leaves it running. **Stop team** interrupts the run and leaves any
  changes already made in place. Each submission has a 15-minute limit.
- City keeps the last ten submissions and reports in `~/.rsc-city/state.json`. After a restart, interrupted work stays
  in the history and never runs again automatically.

### The brain: the project wiki as a hologram

<table>
<tr>
<td width="60%"><img alt="The brain room: a graph of linked notes floating in a purple hologram, with the list of the most connected notes." src="docs/assets/brain.webp" /></td>
<td width="40%"><img alt="A note: its text, its properties and the notes that link to it." src="docs/assets/note.webp" /></td>
</tr>
</table>

Projects that use the [rsc harness](https://github.com/ericrisco/rsc-harness) keep their knowledge in `02-DOCS/`. Their zone has a
hologram: click it, or press "Go down to the brain".

- Each dot is a note and each line is a link (`[[like this]]` or Markdown).
- Notes edited in the last 24 hours pulse in white.
- Hover to read one. Click to open it, with its properties and who links to it. From there it opens in Obsidian.
- On the left, the last notes created. On the right, the last ones modified. Point at one to see where it is in the graph, click to open
  it. What the agents write while you are there comes in by itself.
- The room grows with the notes. It draws 700 at most: if there are more, the ones touched last.

A project counts if it has `.rsc/` or `.rsc.json` next to `02-DOCS/`. The city only reads those files, and asks git when each note was added.

### All your projects

<p align="center"><img width="100%" alt="The projects window: a card per project with its lines, agents by status, sessions, commits and a switch to show it." src="docs/assets/projects.webp" /></p>

`P` or "Filter". Each card shows the lines inside and outside git, the agents by status, the notes in its brain and the commits of
the last 30 days. From there you go to its zone, open a new agent, or open the folder in VS Code or the Finder. The switch takes the
project out of the HQ, which is rebuilt with the ones left.

### Six styles

<table>
<tr>
<td width="50%"><img alt="Spaceport style, at night and full of neon." src="docs/assets/style-space.webp" /><br/><sub><strong>Spaceport</strong> (<code>space</code>, the one you get first). Shuttles and an orbital ring.</sub></td>
<td width="50%"><img alt="City style after dark." src="docs/assets/night.webp" /><br/><sub><strong>City</strong> (<code>urban</code>). Cars, buses, a beach and skyscrapers.</sub></td>
</tr>
<tr>
<td width="50%"><img alt="Medieval style, with half-timbered houses and walls." src="docs/assets/style-medieval.webp" /><br/><sub><strong>Medieval</strong> (<code>medieval</code>). A walled town, with riders instead of cars.</sub></td>
<td width="50%"><img alt="Mars style, with domes and a rocket." src="docs/assets/style-mars.webp" /><br/><sub><strong>Mars</strong> (<code>mars</code>). A colony among craters, with a rocket and rovers.</sub></td>
</tr>
</table>

And two more: **Neon grid** (`neon`), a black world drawn with light, and **Café & flats** (`cafe`), a brick block in the afternoon sun, with
yellow cabs and a coffee shop.

Change it at the top right; it is remembered. The light follows your clock and the windows light up at night, except in the
spaceport and the neon grid, where it is always night.

Want to make one? The contract is in [src/themes/README.md](src/themes/README.md).

### Whip and gun

- **Whip (`L`).** Click somebody idle: the whip cracks and **they get a real message**, "Go on with what you were doing until it is
  finished." Whoever is already working gets nothing. If somebody is asking you something, it reminds you to answer.
- **Gun (`K`).** Click an agent and it falls. A window shows its last task and asks whether to delete it. "No, bring it back" gets it
  up. "Yes" moves its session to the trash and stops what you sent it from the city. **If you also have it open in a terminal, it
  goes on there**: close it yourself.

### Go down to the street

<table>
<tr>
<td width="50%"><img alt="Your character fires an AK-47 at the police, with four stars." src="docs/assets/game-foot.webp" /></td>
<td width="50%"><img alt="A stolen patrol goes down the avenue with its lights on." src="docs/assets/game-car.webp" /></td>
</tr>
<tr>
<td width="50%"><img alt="The arcade match: you fly over the rim with the ball on fire, and the stands behind." src="docs/assets/game-court.webp" /></td>
<td width="50%"><img alt="You and three of your agents raise your cups at a table of the café." src="docs/assets/game-cafe.webp" /></td>
</tr>
<tr>
<td width="50%"><img alt="You grind a rail on the skatepark in front of the HQ, with your combo, the time left and your goals on the screen." src="docs/assets/game-skate.webp" /></td>
<td width="50%"><img alt="The Wasteland: a scrap fort in the desert at dusk." src="docs/assets/wasteland.webp" /></td>
</tr>
<tr>
<td width="50%"><img alt="The customizer, with the character in 3D and the list of models." src="docs/assets/character.webp" /></td>
<td width="50%"><img alt="You ride the red dragon of the medieval city over the houses while it breathes fire." src="docs/assets/game-dragon.webp" /></td>
</tr>
</table>

Press `G` and you appear at the door. Walk in, go round the zones and, next to an agent, `Enter` opens its chat.

- **Play basketball against your agents.** Step on the court, press `F` and choose. The agents who are resting come and play, in two
  teams, and the stands fill up. Hold the click and let go in the green to shoot. Win and the next match is harder.
  - **Arcade.** With turbo you take off from far away and dunk from above the rim. Three baskets in a row and you catch fire. Shoving
    is allowed. First to 21.
  - **Pro.** A camera like on television, four quarters of a minute and 24 seconds to shoot. `Q` does a crossover, a spin, a step back or a
    hesitation, depending on where you push. Your legs get tired, and after each shot you read your timing and the defence.
- **Skate in front of the HQ.** Walk up to the skatepark and press `F`. Hold `Space` and let go to jump; load it on a ramp to go
  higher. In the air, `J` turns the board, `K` grabs it and the arrows choose the trick and spin you. `L` next to a rail or a lip grinds it.
  `W` and `S` one after the other hold a manual, which links one jump with the next. `R` starts a two-minute run with seven goals. The
  agents who are resting skate too.
- **Fly from the helipad.** It is next to the HQ: `F` to get in, `Space` up, `C` down, `W` `A` `S` `D` to fly and turn, `⇧` to go faster. `F` again
  lands it and lets you out. The city has a helicopter, space a ship, Mars a tiltrotor, and the medieval city a dragon that breathes fire.
  They carry a machine gun and a cannon, and the police can shoot you down.
- **Sit with them in the café.** `F` next to a free chair. You drink (it gives you health), you toast, and they tell you what they are
  up to: their last task, their project, what is waiting on the board. It comes from what the city already knows. Sitting, playing and
  toasting send nothing to anybody and cost nothing. `Enter` opens the chat, and `B` takes the table to the court.
- **Weapons (`1` to `5`).** Fists, katana, pistol, AK-47 and bazooka, all from the first minute. You shoot where the mouse points.
  Hold the right button to aim over your shoulder. A shot to the head does three times the damage.
- **Vehicles.** `F` takes any vehicle and leaves its driver on the pavement. In the medieval town, it is a horse. They carry a machine
  gun and a cannon. The traffic brakes for you, honks, and moves to the kerb when it hears a siren.
- **Patrols can be stolen.** Also with `F`, with its two officers inside. They are the fastest thing on the street, and `H` turns on
  the siren. The police do not forget it.
- **Police.** Every misdeed adds stars, up to five. They don't arrest: they shoot to kill. They surround you, look for a
  clear shot, and from three stars up they carry rifles. From four, a helicopter comes, except in the medieval town. One rocket
  brings it down. Get out of their sight and the stars go out one by one.
- **The giants.** Keep the five stars for two minutes and the ground shakes. Brinehulk, a colossal crustacean, comes out of it, and
  Overtime, a building-site robot, comes down on a parachute. They fight until one falls. Your weapons hurt them: if the one you helped
  wins, 3,000 points. Don't stay under them. They never touch your agents.
- **What you find.** Ammunition, rockets, health and vests on the pavements. They come back after a while. The officers that fall
  sometimes leave ammunition or a vest.
- **Points.** Running over a pedestrian gives 100, and more the faster you go. Stealing a patrol, 500. The helicopter, 1,000. Long
  drifts count too. Chaining within 4 seconds multiplies by up to 8. If you fall, you lose 20%. There is no blood.
- **The Wasteland (`N`).** A desert apart where three gangs, Rust, Bone and Volt, kill each other. Provoke them and they come for
  you. There is loot: health, armour, turbo and ammunition. `N` takes you back to your city.
- **Your character (`C`).** Model, colour of the clothes, glasses and wheeled case.

> **Work comes first.** If an agent gets a message while it plays or sits with you, it leaves and runs to its desk.

> **The agents in the street are the real ones.** If one falls, the game stops and asks the same question as the gun. Without your
> "yes", nobody is deleted.

<div align="right"><a href="#top">Back to top</a></div>

## Keys

**In the HQ**

| Key | What it does |
| :--- | :--- |
| Click a name or a person | Opens its chat |
| Click the floor or a sign | Goes into the zone |
| Drag · wheel | Moves the camera · zooms |
| `Q` `E` | Turns the camera |
| `P` | Projects |
| `T` | Team and board (inside a zone) |
| `L` · `K` | Whip · gun |
| `G` | Play mode |
| `Esc` | Closes the window, comes up from the brain or leaves the zone |
| `Enter` · `Shift`+`Enter` | In the chat: send · new line |

**In play mode**

| Key | On foot | In a vehicle |
| :--- | :--- | :--- |
| `W` `A` `S` `D` or arrows | Walk | Drive |
| `Shift` | Run | Turbo |
| `Space` | Jump | Handbrake, to drift |
| `F` | Get in, or steal it. Sit down, or join the match | Get out |
| `1` to `5` · `Q` | Choose the weapon · the next one | |
| `R` | Reload | |
| Click | Shoot at the pointer, or hit | Machine gun (`J` too) |
| Right click | Aim over the shoulder. With fists or katana, turn the camera | Cannon (`K` too) |
| Mouse to the edge | Turn the camera, with a gun in your hands | Look to that side |
| Wheel | Bring the camera closer or further | The same |
| `E` | Hit | |
| `Enter` | Talk to the agent, or open the board | |
| `L` | Whip | |
| `H` | | Horn. In a patrol, siren |
| `C` | Customize | |
| `Tab` | Show or hide the keys | The same |
| `N` · `M` · `G` or `Esc` | Wasteland · sound · leave | Wasteland · sound · leave |

**On the court and at a table**

| Key | On the court | At a table |
| :--- | :--- | :--- |
| Click or `Space` | With the ball, hold and let go to shoot | |
| Click · `Space` | Without the ball, steal · jump to block | |
| `Shift` + click | Arcade: with the ball, take off for a dunk; without it, shove | |
| `Q` | Pro: dribble move, where you push | |
| `E` | Pass, or ask for the ball (right click too) | Drink |
| `Shift` | Run. Next to the rim, dunk | |
| `T` | Change game | |
| `R` · `B` | | Toast · take them to the court |
| `Enter` | | Talk to the agent |
| `F` or `Esc` | Leave the match | Stand up |

## Settings

**When starting.** For example, `npx rsc-city --port 5000 --no-open`.

| Option | What it does |
| :--- | :--- |
| `--port N` | Changes the port. 4317 by default |
| `--no-open` | Does not open the browser |
| `--no-updates` | Never asks npm whether there is a new version |
| `--office` | Office mode: the city without the game |
| `--version` | Says which version it is |
| `--help` | Shows the help |

**Environment variables**

| Variable | Default | What for |
| :--- | :--- | :--- |
| `RSC_CITY_PORT` | `4317` | The port |
| `RSC_CITY_CLAUDE_DIR` | `~/.claude/projects` | Where the Claude Code sessions are |
| `RSC_CITY_CODEX_DIR` | `~/.codex/sessions` | Where the Codex ones are |
| `RSC_CITY_COPILOT_DIR` | `~/.copilot/session-state` | Copilot CLI sessions. Uses `COPILOT_HOME` if set unless you specify a path here |
| `RSC_CITY_HOME_PROJECT` | Disabled | Name for the group of sessions started in your home directory |
| `RSC_CITY_ANTIGRAVITY_DIR` | `~/.gemini` | Where the Antigravity ones are: the app, the IDE and `agy` |
| `RSC_CITY_HERMES_DIR` | `~/.hermes` | Where the Hermes ones are: its database and the profiles' |
| `RSC_CITY_DESKTOP_DIRS` | Every `Claude*` folder where the system keeps the data of the apps | The folders of your copies of Claude Desktop, to tell the accounts apart. Separated by `:` (`;` on Windows). Empty: it does not look |
| `RSC_CITY_HOME` | `~/.rsc-city` | Where the city keeps its own things |
| `RSC_CITY_INTERVAL_MS` | `2000` | How often it reads the logs, in milliseconds |
| `RSC_CITY_OFFICE` | `0` | With `1`, the same as `--office` |
| `RSC_CITY_REGISTRY` | `https://registry.npmjs.org` | Where it looks for new versions, if you use a mirror of npm |

**Multiple folders and WSL.** To see Linux and Windows Codex sessions in one city, replace `Alex` with your Windows username. Separate folders with `:` on Linux, WSL and macOS, or `;` on Windows. This also works with `RSC_CITY_CLAUDE_DIR`.

```sh
RSC_CITY_CODEX_DIR="$HOME/.codex/sessions:/mnt/c/Users/Alex/.codex/sessions" RSC_CITY_HOME_PROJECT=Home npx rsc-city
```

Put the folder your local CLI uses first. If a session appears twice, the first folder containing it wins. Additional sources and Copilot CLI show activity and history. You cannot send messages, assign work or delete their conversations. City reads local Copilot events and falls back to workspace metadata for missing paths.

**Home** keeps sessions started in your home directory together even after they change folders. The group is read-only and City skips the code scan there. Leave the variable unset to keep the usual filter. Filesystem roots are always excluded.
**Several folders, one project.** Working copies kept far from their repository, or helpers that work outside it, show up as projects of their own. Say whose they are in `~/.rsc-city/folders.json`:

```json
{
  "~/tool/workspaces/my-app": "~/code/my-app",
  "~/tool/agents/reviewer": "~/code/my-app"
}
```

Each folder counts in that project with everything inside it, even after you delete it. The most precise folder wins. The project has to exist. You can edit the file with the city open.

**Office mode.** `npx rsc-city --office` starts the city for work: without play mode, the Wasteland, the whip or the gun, and without
their buttons and keys. The chat, the board, the brain, the projects and the bin are the same, and whoever is free still goes to the
café, the court or the skatepark. The city ends at the street around the HQ and the houses, with no districts beyond. It is chosen when starting, not in the page. It is not a lock: whoever starts the city can leave it out.

**In the address**, and you can combine them: `http://localhost:4317/?demo&style=mars&hour=22`

| Parameter | Values |
| :--- | :--- |
| `demo` | Sample HQ, with no real agents |
| `lang` | `en`, `es`. The language, only while it is in the address |
| `style` | `space`, `urban`, `medieval`, `mars` |
| `hour` | 0 to 23. Forces the time of day (the spaceport and the neon grid ignore it) |
| `life` | `few`, `medium`, `many`. How many people are in the street |

**The browser remembers** the language, the style, the neighbours, the hidden projects, who you sent home, the model and mode, your
character and your best score. To change what the whip says, paste this into the browser console:

```js
localStorage.setItem('rsc-whip-text', 'Keep going, you are almost there')
```

**Memory.** The panel under "Wasteland" shows what the city takes. If your computer is short of it, set **Neighbours: Few**. They
weigh the most. The city slows down when you stop interacting with it and stops drawing in hidden tabs.
**Light graphics** in the same panel reduces resolution, updates shadows less often and turns off glow. Your browser remembers it.

<div align="right"><a href="#top">Back to top</a></div>

## How it works inside

```
 ~/.claude/projects ─┐                                        ┌─▶ the HQ in 3D
                     ├─▶ local server ──every 2 seconds──▶ browser
 ~/.codex/sessions ──┘        ▲                               │
                              └──── your message or task ◀────┘
                                          │
                                          ▼
         the window you have it open in, or
         claude -p --resume … / codex exec resume …
```

**Reading.** The server looks at the end of each log and works out the status from the last thing that happened:

- If the last thing is a tool still running, it is working. The text overhead says which: "Editing auth.ts", "Terminal: npm test".
- If its last message ends in a question, or it asks you to approve a plan, it needs help.
- If it closed its turn, it has finished.
- If it has gone quiet halfway, the city asks `claude agents --json` whether it is waiting for your permission. Codex has nothing like
  that: when it wants to run something outside its sandbox, the city checks whether the command is already running.
- If it writes nothing for 20 minutes, it is taken as stopped. With a command or a subagent pending, it holds for 3 hours.

**Writing.** If the agent is open in a window of yours, your message goes there: with `codex queue`, or through a file that the plugin
of Claude Code reads. If it is not, the city launches the `claude` or `codex` you have installed, in the agent's folder and with your
login. **It spends your plan or your balance, same as in the terminal.** Claude Code says what the turn cost when it ends, and you
see it in the chat.

**What shows up in the HQ**

| | Limit |
| :--- | :--- |
| Projects | Up to 24, with activity in the last 30 days |
| Agents | Those that wrote something in the last 3 days |
| Conversation | Whole, loaded as you scroll up. Of each step, the first 100,000 characters and 2,000 changed lines |
| Ignored | Sessions opened in your home folder, in `/tmp` or in `~/.claude` and `~/.codex` |

### What it saves, and where

| Place | What is there |
| :--- | :--- |
| `~/.rsc-city/state.json` | Tags, names of projects, boards, project conversations, hidden agents and data from the last 300 sessions you talked to from the city |
| `~/.rsc-city/trash/` | The sessions of deleted agents. Those deleted with an earlier version are still in `~/.rsc-city/papelera/` |
| `~/.rsc-city/windows/` | The last message for each Claude Code window, and what became of it. What nobody has touched for 3 days is deleted |
| `~/.rsc-city/attachments/` | A copy of the files you attach in the chat, only for your user. Each one is deleted after 30 days, the next time the city starts |
| `~/.rsc-city/claude-plugin/` | The plugin for Claude Code, if you connected your windows |
| `~/.rsc-city/no-updates` | Only if you turned off the notice of new versions |
| Your browser | Your preferences |

It writes nothing in your projects. The agents do, when you send them something.

### Getting a deleted agent back

Deleting moves its session, it does not destroy it. There is no undo button yet:

1. Close the city.
2. Open `~/.rsc-city/state.json` and look for its session inside `hidden`. `file` says where it came from (`from`) and where it is (`to`).
3. Move the file from `to` to `from`.
4. Remove that entry from `hidden` and start again.

<div align="right"><a href="#top">Back to top</a></div>

## Security

From the city you give orders to agents that can touch your code. That is why it cannot be opened to the network.

- **It only listens on your computer** (`127.0.0.1`), and there is no option to change that. It also checks that each connection
  comes from it.
- **It turns down requests with another host name.** That way a malicious site cannot pass itself off as `localhost`.
- **Anything that opens a chat or runs something needs a key** that changes on every start and travels inside the page. Another site
  open in your browser cannot read it.
- **A file you attach stays on your computer** until an agent reads it. Then it goes to its maker, like the rest of the conversation.
  Claude Code and Antigravity get leave to read the files you attach in that conversation, and nothing else of the city's folder.
- **An agent is only launched inside a project the city already knows** from the logs, never in just any folder.
- **The text of agents and notes cannot run anything** in the page. There is a test with crafted texts.
- **It asks npm one thing: which is the latest version of `rsc-city`.** It does so each time you start it and
  then once a day, or every hour while npm does not answer. npm sees your address, and nothing about you, your projects or your
  agents. Turn it off in the page, or start with `--no-updates`.
- **It only updates when you press the button,** to the version npm says is the latest, and without running install scripts.
  It runs `npx` for you, so npm sees the same as when you type it: your address, your versions of npm, Node and system, and your npm
  account if you are logged in.

- **The plugin uses no network.** It reads only the messages for its own window, and hands them over as if you had sent them from there. A file
  mentioned with `@` goes as plain text, so with an attached file its window may ask you for permission to read it. It only installs when you press the button.

Worth knowing:

- **It does not protect you from another program on your computer.** Anything running there can ask for the page, take the key and
  give orders to your agents. Titles, board tasks, paths and the brain's graph do not even need the key.
- **Don't use it on a shared computer.** The other users of that machine can reach `localhost` too.
- **Bypass is bypass.** The agent runs and writes without asking. The window warns you.
- **Dictation uses the browser's speech recognition**, which may send the audio to its maker.

**Want to see it from another computer?** Use an SSH tunnel, from the other one:

```bash
ssh -L 4317:localhost:4317 user@your-computer
```

Then open http://localhost:4317 there.

## If something goes wrong

| What happens | What to do |
| :--- | :--- |
| `dist/ is missing. Run this first: npm run build` | You cloned the repo and it has not been built: `npm run build` |
| "RSC City is already open" | It is, and that one is shown. To start another version, close it first |
| "Port 4317 is taken by another program" | Choose another one: `npx rsc-city --port 5000` |
| The HQ is empty | Nobody has worked for 3 days, or your projects are hidden. Press `P` and "All" |
| An agent is missing | See whether it works in your home folder or in `/tmp`: those do not count |
| "Could not start claude" or "codex" | It is not in the `PATH` of the terminal you started from. Try `claude --version` right there |
| An agent waits for your permission and shows as working | It takes a few seconds to notice. Claude Code has to know `claude agents --json`. Codex only tells when it asks to leave its sandbox, and not on Windows |
| What you write from the city does not show in its window | In Claude Code, press **Connect my windows** in its chat and type `/reload-plugins` in that window. If you stopped it there with `Esc`, write something in it first |
| The card gives you a command instead of the button | You did not start this copy with `npx`: it may be a clone with changes of yours, so the city does not touch it |
| You updated and nothing changed | Close the old one, start it with `npx rsc-city@latest` and reload the page |
| It is slow or takes a lot of memory | Neighbours: Few, and hide projects |
| Dictation does not work | Use Chrome or Edge and allow the microphone |

**Where it has been tested.** It is developed and used on macOS. The server tests also pass on Linux. Nobody has tried it on
Windows.

<div align="right"><a href="#top">Back to top</a></div>

## Development

To work on it you need Node.js 20.19 or later (on the 22 line, 22.12 or later).

```bash
git clone https://github.com/ericrisco/rsc-city.git
cd rsc-city
npm install
npm run dev     # http://localhost:4318, reloads when you save
npm test        # builds, then runs the tests
npm run build   # leaves the final version in dist/
npm start       # serves that version
npm run site    # puts the demo in site/demo, for the website in site/
```

The tests start the real server with temporary folders and a fake `claude`. They don't touch your agents. They run by themselves
on every pull request.

The server has no dependencies. The page only uses [three.js](https://threejs.org) and [lucide](https://lucide.dev).

<details>
<summary><strong>Map of the code</strong></summary>

<br/>

| File | What it does |
| :--- | :--- |
| **`server/`** | |
| `index.mjs` | Starts up, serves the page and opens the browser |
| `api.mjs` | The API: state, events and actions that need the key |
| `collect.mjs` | Reads the logs and works out projects, agents and statuses |
| `accounts.mjs` | Which Claude account each session is from |
| `gist.mjs` | Shortens what an agent says for the notifications |
| `antigravity.mjs` | Where Antigravity keeps its conversations, what their lines say, and where `agy` is |
| `hermes.mjs` | Where Hermes keeps its conversations, read-only, and what their rows say |
| `agents.mjs` | Launches an agent, stops it, deletes it; its skills and MCPs |
| `history.mjs` | Its conversation, page by page, and what each step ran, answered and changed |
| `windows.mjs`, `inbox/` | Takes your message to the window you have open, and the plugin for Claude Code |
| `attach.mjs` | The files you attach: their copy, and how each program is told |
| `live.mjs` | Which sessions are open and which ones wait for your permission |
| `env.mjs` | A clean environment for what it launches |
| `tasks.mjs` | Boards, assignments and queues |
| `coordination.mjs`, `coordination-protocol.mjs`, `team-turn.mjs` | Team requests, handoffs and review |
| `code.mjs` | Counts the lines of code |
| `brain.mjs` | Reads the wiki and builds the graph |
| `office.mjs` | Whether the city starts without the game |
| `state.mjs` | The key of each start and `~/.rsc-city` |
| `update.mjs` | Asks npm for the latest version and changes to it |
| **`src/`** | |
| `main.js` | The scene, the camera and the step from statuses to animations |
| `hq/` | The HQ: plan, furniture, court, screens and colours |
| `copies.js` | The working copies: their colour and who sits where |
| `accounts.js` | The Claude accounts: their colour, the filter and the question before writing to another one |
| `crew.js` | Where each agent goes and its floating name |
| `ui.js`, `modals.js` | Panels, chat, projects and notes |
| `chatlog.js`, `attach.js` | The conversation in the chat, with its steps, and the files you attach |
| `i18n.js`, `i18n/es.js` | The language and the Spanish catalog |
| `markdown.js` | Draws the text of agents and notes so that it cannot run anything |
| `board.js`, `tasks.js`, `tags.js` | Board, tags and names of projects |
| `coordination.js`, `coordination.css` | Project conversation |
| `basement.js` | The brain room |
| `themes/` | The six styles and the Wasteland |
| `sky.js` | The sky of each style, hung from the world |
| `city.js`, `districts.js`, `life.js` | Streets, districts and neighbours |
| `person.js`, `people/` | Animated people |
| `skate/` | The skatepark: its shape, how a board moves, the tricks, how the agents skate and what you see |
| `giants/` | The two giants: when they come, how the fight goes, and their models |
| `fly/` | The helipad: how a craft moves in the air, and the helicopter, the ship, the tiltrotor and the dragon |
| `office.js` | Office mode, as the page sees it |
| `play.js`, `play/` | Play mode: weapons, driving, police, traffic and gangs |
| `world.js`, `world/` | Endless terrain. The Wasteland uses it |
| `whip.js`, `kill.js` | Whip and gun |
| `gpu.js`, `merge.js`, `mem.js` | Memory and performance |
| `demo.js` | The sample HQ |

With `npm run dev` there are two more pages: `/lineup.html?focus=urban`, a gallery of people and vehicles, and
`/world.html?theme=mars`, the terrain outside.

</details>

<details>
<summary><strong>The local API</strong></summary>

<br/>

It is internal and may change. Routes with a key need the `x-rsc-token` header.

| Route | Key | What it does |
| :--- | :---: | :--- |
| `GET /api/state` | | Projects, agents and boards |
| `GET /api/events` | | The same, live (SSE) |
| `GET /api/brain?project=` | | The graph of the wiki |
| `GET /api/note?project=&id=` | Yes | A whole note |
| `GET /api/agent?provider=&id=` | Yes | Conversation, skills and MCPs |
| `GET /api/agent/older?provider=&id=&before=` | Yes | The messages before a point |
| `GET /api/agent/step?provider=&id=&step=&at=` | Yes | What a step ran, answered and changed |
| `GET /api/project/caps?project=&provider=` | Yes | Skills and MCPs for a new agent |
| `POST /api/attach?name=` | Yes | Keeps a file for a message; the body is the file |
| `GET /api/attach?id=&name=` | Yes | That file |
| `POST /api/agent/send` | Yes | Sends a message; answers in JSON lines |
| `POST /api/inbox/install` | Yes | Installs the plugin in Claude Code |
| `POST /api/inbox/update` | Yes | Updates it to the one this city brings |
| `POST /api/agent/stop` | Yes | Stops an agent launched from the city |
| `POST /api/agent/tag` | Yes | Sets its tag |
| `POST /api/agent/delete` | Yes | Moves it to the trash |
| `POST /api/agent/restore` | Yes | Brings it back |
| `GET /api/trash` | Yes | Hidden or deleted agents |
| `POST /api/task` | Yes | Cards: `add`, `edit`, `move`, `delete`, `start` |
| `GET /api/coordination?project=`, `POST /api/coordination` | Yes | History and actions (`select`, `start`, `reply`, `cancel`) |
| `POST /api/project/name` | Yes | Sets the name of a project in the city |
| `POST /api/open` | Yes | Opens the folder in VS Code, the terminal or the Finder |
| `GET /api/mem` | Yes | Memory of the server and the computer |
| `GET /api/update` | Yes | This version, the latest one and what it brings |
| `POST /api/update` | Yes | `start`, `now`, `cancel`, `on`, `off` |

</details>

**If you are going to change something:**

- Code, comments and texts are written in English. Every text of the page goes through `say('…')` and has its translation in
  `src/i18n/es.js`. The tests tell you if one is missing, left over, or if there is Spanish outside the catalog.
- Agents are people, never robots.
- In the interface, icons are drawn with `icon()`, never emojis.
- Look at a visual change in all six styles.
- The queue's 8-second pause and its stop after a failure stay: they keep one error from spending through the rest.

**To release a version:** in the pull request, `npm version X.Y.Z --no-git-tag-version`, its section in
[CHANGELOG.md](CHANGELOG.md) and, in `package.json`, its `news` in English and Spanish: what the card of the city says. The tests check the numbers match. With the checks green, merge it and cut
a GitHub release with a `vX.Y.Z` tag on `main` and that section. The [release workflow](.github/workflows/release.yml) then publishes that
version on npm, with no key and signed with its origin, and the [website](https://ericrisco.github.io/rsc-city/) with its demo. For the website alone: `gh workflow run release`.

## The rsc family

| Project | What it is |
| :--- | :--- |
| **[rsc harness](https://github.com/ericrisco/rsc-harness)** | Gets your project ready to work with agents: skills, a method and the wiki in `02-DOCS/`. It is what you see when you go down to the brain |
| **[rsc-brain](https://github.com/ericrisco/rsc-brain)** | The memory several agents and people share, on your server. The city does not connect to it |
| **rsc-factory** | In private beta |
| **RSC City** | This repository. It works without the others |

## Credits

- People: *Ultimate Modular Men* and *Ultimate Modular Women*, by [Quaternius](https://quaternius.com), CC0.
- Glasses and case: *Mini Characters*, by [Kenney](https://kenney.nl), CC0.
- Icons: [lucide](https://lucide.dev).

Claude and Claude Code are trademarks of Anthropic; Codex and ChatGPT, of OpenAI; Antigravity and Gemini, of Google. This project is not affiliated with any of them.

## Licence

MIT. See [LICENSE](LICENSE).

<div align="center">
<br/>
<sub><strong>RSC City</strong>. Your agents, in plain sight.</sub>
<br/><br/>
<a href="#top">Back to top</a>
</div>
