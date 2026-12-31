# Changelog

What each version of RSC City changes. Every version is a `vX.Y.Z` tag and a
[release](https://github.com/ericrisco/rsc-city/releases) with these same notes.

While it starts with 0, the middle number goes up with anything new or anything you have to change, and the last one with fixes.

## v0.32.0 (2026-12-31)

Two basketball games instead of one. You choose when you step on the court, and `T` changes game.

**New**

- Arcade: with turbo you take off from far away and dunk from above the rim, with somersaults and slow motion. Three baskets in a row and you catch fire, and a dunk on fire breaks the glass. Shoving is allowed, and a pass to a mate near the rim ends in a dunk. First to 21.
- Pro: a camera like on television, four quarters of a minute, 24 seconds to shoot and extra time. `Q` does a crossover, a spin, a step back or a hesitation. Your legs get tired, and a panel reads each shot.
- In both, stands full of people, boards of light, shirts for each team and the numbers of the match at the end.

**Changed**

- Your record before this version counts as the pro one.
- During a match only one message from your agents shows, small and away from the rim you attack.

## v0.31.0 (2026-12-31)

A crown for whoever leads the court. Thanks to @Sermodi.

**New**

- Whoever has scored the most wears a golden crown on their head: on the court, in the café or at their desk. When somebody overtakes them, the crown changes heads, and if two are level both wear it.
- If you play and you are first, you wear it.

## v0.30.0 (2026-12-31)

A ranking on the court. Thanks to @Sermodi.

**New**

- A board by the entrance of the court shows the three who have scored the most, with a gold, silver and copper crown.
- Click it to see everybody who has scored, with their baskets and points, and to open the chat of any of them. It counts since you opened the page.

## v0.29.0 (2026-12-30)

**New**

- Say which folders belong to a project in `~/.rsc-city/folders.json`. It works for working copies kept far from their repository, also after you delete them, and for helpers that work outside it. Idea by @alexcanDvlpr.

## v0.28.0 (2026-12-30)

Team conversations, grouped. Thanks to @lbosch-del.

**New**

- Requests and their replies are grouped by conversation in the history.
- Open questions and outstanding work from other requests are in sight. You can answer an older question when the team is free, or dismiss the notice.
- As you type a goal, City suggests a related conversation. Grouping them is up to you, and each session keeps its own context.
- Each teammate sees the goals and the status of the others in its round before it edits.

## v0.27.1 (2026-12-30)

**Fixed**

- Long conversations, mostly in Codex, showed as read-only and had no box to write in. It happened since v0.26.0 when the end of the log did not repeat the folder of the session.

## v0.27.0 (2026-12-29)

- Set a project coordinator in Team and board. Give one goal to a team of Claude Code, Codex and Antigravity sessions and follow each handoff.
- Answer questions in place, review corrections and see the reported checks and outstanding work in one conversation.

## v0.26.0 (2026-12-29)

- Follow GitHub Copilot CLI sessions and read their conversations in City.
- Combine Claude Code or Codex session folders, including Windows and WSL. Extra sources are read-only.
- Optionally group sessions started in your home directory under a name of your choice.

## v0.25.0 (2026-12-29)

Two new styles for the city. Thanks to @QuantumEdu.

**New**

- **Neon grid:** a black world drawn with light, with lanes of cyan and orange, light cycles and a force field at the edge. It is always night.
- **Café & flats:** a brick block in the afternoon sun, with fire escapes, yellow cabs and a coffee shop with an orange couch.
- Choose them at the top right, or with `?style=neon` and `?style=cafe`.

## v0.24.0 (2026-12-29)

The agents of Hermes live in the city too. For now, you can only watch them. Thanks to @nicolasramos.

**New**

- **You see what they do,** in the zone of their project: who is working, who is asking you something and who has finished. Their subagents are one more screen each.
- **You read their conversation** in the chat, with each step and what it answered.
- **All your profiles.** The city reads `~/.hermes/state.db` and the one of each profile. `RSC_CITY_HERMES_DIR` sets another folder.

**Good to know**

- The city never writes in the database of Hermes. To write to one of its agents, use Hermes itself.
- It needs Node.js 22.13 or later, or the `sqlite3` program.

## v0.23.0 (2026-12-29)

If you use several Claude accounts on the same computer, the city tells them apart. Thanks to @Sermodi.

**New**

- **Whose each agent is.** Each Claude agent carries the name and the colour of its account, and above the projects you choose to see one or all of them. The
  name comes from the folder of each copy of Claude Desktop: `Claude-Work` is "Work".
- **It asks before writing to another account.** What you send from the city goes out with the account of the terminal, so it asks once for each session.

**Good to know**

- With a single account, nothing changes.
- The city only takes the ids of the sessions from Claude Desktop, and the identifiers of your accounts do not reach the page.

## v0.22.0 (2026-12-29)

Office mode: the city without its game, to use it at work. Thanks to @Sermodi.

**New**

- **`npx rsc-city --office`,** or `RSC_CITY_OFFICE=1` to leave it set on a computer. Without play mode, the Wasteland, the whip or the gun, and without their
  buttons or their keys.
- **The rest is the same:** the chat, the board, the brain, the projects and the bin.
- **A smaller island.** The city ends at the street that goes round the headquarters and the houses, so there is much less to draw.

**Good to know**

- It is not a lock: whoever starts the city can leave the option out.

## v0.21.1 (2026-12-29)

- When you delete a git worktree that was next to its project, its sessions stay in the zone of that project instead of leaving an empty zone. The city knows it by
  the address of the repository, if the session kept it, or by the name: `shop-fix` was of `shop`. Thanks to @Sermodi.

## v0.21.0 (2026-12-29)

- A button next to the cross makes the chat window almost as big as the page, and the city remembers it for the next chat. On a phone, where the chat already
  takes the whole screen, it is not there. Thanks to @Sermodi.

## v0.20.0 (2026-12-29)

You can answer your agents from the phone. Thanks to @lbosch-del.

**New**

- **The chat takes the whole screen of the phone,** and the keyboard leaves the box and the Send button in view.
- **Return adds a line** on a touch screen. To send, tap the button.
- **A button opens the details of the agent:** its path, its actions, its skills and its MCPs.

**Good to know**

- The city still answers only on your computer. To reach it from the phone you need your own private way in, such as an SSH tunnel.

## v0.19.0 (2026-12-29)

- The chat shows the project next to the name of the agent, at the same size, so you see at a glance which one you are writing to. In a narrow window, the
  buttons go under the names. Thanks to @heydjbcn.

## v0.18.0 (2026-12-29)

You can give a project the name you want in the city. Thanks to @Sermodi.

**New**

- **The pencil next to the name,** in the panel of the zone. Write another one, up to 40 characters, and you see it all over the city: the sign, the lists,
  the board, the chat and the notifications.
- **The folder does not change.** Leave the name empty, or press "Use the name of the folder", and that one comes back.

## v0.17.0 (2026-12-29)

What you write in the chat goes into the turn that is running. Thanks to @heydjbcn.

**New**

- **It no longer waits for the turn to end.** If Claude Code is open in a window and busy, your message goes in at its next step, like pressing Enter
  in that window. It needs Claude Code 2.1.333 or later; an older one waits, as before.
- **Cards still wait.** A card from the board is another job, so it goes in when the turn ends.

**What you have to do**

- The plugin of the city goes from 1.0.0 to 1.1.0. If you have the old one, the chat offers **Update**. Then type `/reload-plugins` in the windows
  you already had open.

## v0.16.6 (2026-12-29)

- In the Projects window, the buttons of a card stay inside it, long names wrap, and the header fits in a narrow window. Thanks to @heydjbcn.

## v0.16.5 (2026-12-29)

- A long line in the chat (a command, a path or a table) no longer pushes the skills and MCPs out of the window. Thanks to @Sermodi.

## v0.16.4 (2026-12-29)

- On Windows, the city no longer hangs when an agent works in a folder with no repository above it. Thanks to @xavierguich.

## v0.16.3 (2026-12-29)

- When you call an agent back from home, you can see the walk from the front door to the desk.

## v0.16.2 (2026-12-29)

- Antigravity agents now ask for your attention when a pending approval appears in their local summary before the chat log catches up.

## v0.16.1 (2026-12-29)

- The city draws fewer frames at rest and pauses drawing in hidden tabs. Messages keep arriving.
- Turn on Light graphics in Memory to reduce the load on high-resolution screens.

## v0.16.0 (2026-12-26)

You can attach pictures and files in the chat. Somebody who uses it asked for this in a YouTube comment.

**New**

- **The clip.** It is next to the box where you write. You can also drop the files on the window, or paste a screenshot.
- **They reach the three programs.** Claude Code opens them with the message. Codex gets the pictures with it and reads the rest. For
  Antigravity, the message carries their path.
- **You see them in the conversation,** the pictures as pictures. Click one to save it.
- If something fails on the way, your text and your files go back to the box.

**Good to know**

- Up to 10 files in each message, 50 MB each. A folder cannot be attached: write its path.
- The city keeps a copy in `~/.rsc-city/attachments/`, only for your user, and deletes it after 30 days.
- If the agent is open in a window of yours, that window may ask you for permission to read the file.

**Fixed**

- In a Codex conversation, a message with a picture showed some odd labels in its text.

## v0.15.0 (2026-12-24)

Two giants fight in your city.

**New**

- **Brinehulk against Overtime.** Keep the five stars for two minutes and the ground starts to shake. Brinehulk, a crustacean as tall as a
  tower, comes out of the ground. Overtime, a robot from the building site, comes down on a parachute. They fight until one of them falls.
- **Each one fights its own way.** Brinehulk pinches, slams, charges and throws salt water. Overtime has a digger bucket, a wrecking ball
  on a chain, a stomp and hot steam.
- **You can take sides.** Your bullets and rockets hurt them. If the one you helped wins, you get 3,000 points.
- Their life is at the top of the screen and they are on the map.

**Good to know**

- Their steps and their blows hurt you, and wreck cars. Those explosions give you no points and no stars.
- They never touch your agents.
- They do not come to the Wasteland: there is no police there. If you lose a star before they arrive, the count waits.

## v0.14.0 (2026-12-24)

You see who works in which copy of the project.

**New**

- **The working copies (git worktrees) have their place.** In each zone, the agents of one copy sit together, on a mat of their colour and
  under a sign with the branch. The lists on both sides are grouped the same way, and the zone says how many copies there are.
- **It looks at what they touch**, not only at the folder they were opened in. An agent opened in the main folder that writes in
  `.worktrees/cart` sits with those of `cart`. If it changes copy, it gets up and goes to the other group.
- It works for Claude Code, Codex and Antigravity.

**Changed**

- **The button to change city is easy to see again**: with names, and also inside a project and while you play. If you change while
  playing, you go on playing in the new city. In narrow windows the counters no longer cover it.
- A working copy in a folder next to the project is no longer another project: its agents and its cards are in the zone of the project.
  The copies of a bare repository, which has no main folder, are still separate unless they are in its `.worktrees/`.

**Good to know**

- With more copies than free desks, some groups end up mixed. The colour still tells them apart.

## v0.13.1 (2026-12-24)

The city, tried with the real Antigravity (`agy` 1.6.4).

**Tried**

- A new conversation, going on with it, creating files, running commands, choosing the model, Plan mode, stopping halfway and going on
  afterwards. A conversation that no longer exists says so.

**Fixed**

- Stopping an Antigravity agent showed the error "interrupted". You had stopped it: it is not an error.
- The line under an agent's name showed the links of its answer raw. Now it shows only their text.

**Good to know**

- What Antigravity does without asking depends on its own settings. With its permissions on Auto, it runs commands straight away.

## v0.13.0 (2026-12-24)

The empty plot next to the HQ is now a helipad, and what stands on it can be flown.

**New**

- **One craft per style.** A helicopter in the city, a ship in space, a tiltrotor on Mars, and in the medieval city a dragon: it sleeps on
  its nest, next to its treasure, and you ride it.
- **You fly it** with `W` `A` `S` `D`, `Space` up, `C` down, `Q` and `E` sideways and `⇧` to go faster. Let go and it hovers. `F` lands it and lets you
  out, from any height.
- **It is armed**: machine gun and cannon, aimed with the mouse. The dragon breathes fire and spits fireballs, and roars with `H`.
- **It can be shot down.** The police shoot at you up there too, and walls hurt. Landing on its pad mends it. If you lose it,
  there is another one a few seconds later.
- **The Helipad button**, at the bottom right, takes you there; press `G` and you appear next to it.

**Changed**

- The Gun and Whip buttons are now on the bottom row, next to the camera ones, to make room for the new one.

**Good to know**

- You can land on the roofs, but you only get out on the ground.
- There is none in the Wasteland.

## v0.12.0 (2026-12-24)

The agents of Google Antigravity live in the city too.

**New**

- **You see them** with the others, in the zone of their project: the ones of the app, of its IDE and of its terminal program. What they are
  doing, whether they need your permission, their subagents, and the whole conversation with every step to open.
- **You talk to them** from the chat, give them cards on the board and start new ones. The city uses their terminal program, `agy`, and also
  finds it where the app leaves it, outside the PATH.
- **If `agy` is missing, a notice says so**, with the command to install it and a button to look again. What you had written is kept, and
  goes out when it is there.

**Changed**

- **You can go fast on the skatepark.** You push harder and up to some 55 km/h, loading the jump on a ramp gives twice as much, and with that you fly
  7 metres over the wall. The edge of the park and the sides of things no longer throw you: you slide along them or bounce.

**Good to know**

- A conversation without a folder belongs to no project, so it does not show.
- Deleting one takes it out of the city only: in Antigravity it stays.
- Talking to it is tested with a made-up `agy`, and that the real one finds the conversations of the app. A whole conversation with the real one is
  still to be tried: if something looks odd, open an issue.
- Nobody tells the city whether the app is open on a conversation. If it is working there, wait for it to finish before you write.

## v0.11.0 (2026-12-24)

A skatepark in front of the HQ, and you really skate in it.

**New**

- **The skatepark.** A big wall with a mural, a bowl, a spine, a box with a kinked rail, stairs with their handrail, ledges and a manual
  pad. Press `G`, walk up to it and press `F`.
- **It moves like a board.** You gain height by pumping the ramps, leave the lip straight up and fall back into the curve. Ollies, eight
  flips, eight grabs, eight grinds with balance, manuals, reverts and four special tricks.
- **Two-minute runs (`R`).** What you link adds up and is multiplied by the number of tricks. Repeating is worth less, and falling loses
  it. Seven goals: three scores, one big combo, the letters S-K-A-T-E, the golden disc and five gaps with a name. Your record stays in the
  browser. With a punk riff that the page plays by itself (`B` turns it off).
- **The agents who are resting also skate**, with the same physics as you. Sometimes they fall. When they get work, they run to their desk.
- A button and a sign take you to see who is skating.

**Changed**

- The grounds of the HQ grow one block towards the street to make room for it.

## v0.10.0 (2026-12-24)

The chat shows the same as the window of your agent.

**New**

- **Each step opens.** You see the command it ran, what it answered and the lines it changed in each file, in Claude Code and in
  Codex. The ones that failed say so before you open them, and an open step fills in by itself when it ends.
- **The whole conversation.** Scroll up and the earlier messages load, back to the first one. Before, only the last 40 showed.
- The pictures you sent, what the agent thought (when its program writes it down) and the points where a long conversation was summarised.

**Fixed**

- What you wrote in a Claude Code window while the agent was working did not show in the city.
- A step that you had open, or a text that you had selected, was lost every time the agent moved.
- The website still said that an open window does not get your messages. It does since v0.8.0.

**Better**

- The text of the chat is bigger.

Two things still belong to the window: the text there appears letter by letter, and permissions are answered there.

## v0.9.0 (2026-12-24)

The last notes of the brain at a glance, agents deleted in two clicks and a sky that stays where it is.

**New**

- **In the brain room, the last notes created are on the left and the last ones modified on the right.** Point at one to see where it is
  in the graph, click to open it. What the agents write while you are there comes in by itself.
- **Delete an agent from the list on the left**, with the bin that shows when you point at it. It asks in the same row, and its session
  goes to the trash.

**Better**

- **The clouds no longer move with the camera.** In the street, the sky is a dome: if you turn, the clouds, the stars and the sun stay in
  their place. From above, the clouds float around the city.
- The text of the agents in the list on the left is bigger.
- A brain with more than 700 notes shows the ones touched last, and not the first ones by name.

## v0.8.0 (2026-12-23)

What you write in the city reaches the window you have open.

**New**

- **Your message goes to its window.** If you have that agent open in a terminal or in VS Code, that window takes the message and
  answers there. Before, the city launched another one and yours did not move. Codex needs nothing. For Claude Code, press
  **Connect my windows** in the chat: it installs a small plugin.
- **The chat is live.** It shows what the agent does in its window, whoever moves it.
- **You see who waits for your permission.** The agent raises its hand and sends you a notification with what it wants to do. Before, it
  looked as if it were still working.

**Better**

- Long conversations open faster: only the end of the log is read.
- On a computer that is very busy, the city no longer reads the logs again before finishing the previous read.

## v0.7.0 (2026-12-23)

What your agents tell you, as notifications like the ones on a Mac.

**New**

- **Notifications at the top right**, with the project, the message and who says it. Before, a line in the middle only said "finished"
  or "needs help". Now you read the question, or how the answer begins. A click opens the chat.
- The ones that need you stay until you see to them. The rest leave by themselves, but not while the page is hidden.
- They keep clear of the buttons, of the panel of a zone and of the screen of the street game.

## v0.6.0 (2026-12-23)

You can spend time with your agents: a match on the court, a coffee at their table.

**New**

- **Play basketball against your agents.** In the street game, step on the court and press `F`. The ones who are resting come and
  play, first to 15: shots with a meter, threes, dunks, passes, steals and blocks. Your record is kept, and your rivals follow your level.
- **Sit with them in the café**, with `F` next to a free chair. Drink, toast, hear what they are up to, open their chat, or take the
  whole table to the court. If the table is empty, somebody comes over.
- Whoever gets work leaves the match or the table and runs to their desk.
- The agents in the café drink their coffee, also when you look from above. Now and then, on the court, somebody dunks.

**Fixed**

- On the court, the ball could stop in a corner where nobody could reach it.

## v0.5.0 (2026-12-23)

The street game, made again from the ground up: an AK-47, a bazooka, patrols you can steal and a police that knows what it is doing.

**New**

- **AK-47 and bazooka**, next to the fists, the katana and the pistol. Keys `1` to `5`. With magazines, recoil, reload (`R`), and three
  times the damage in the head.
- **Aim over your shoulder** with the right button. The mouse pointer is still where your shots go.
- **Patrols can be stolen** (`F`), with their officers inside. They are the fastest ones, and `H` turns on the siren.
- **A helicopter** from four stars up, except in the medieval town. One rocket brings it down.
- Vests, health, ammunition and rockets on the pavements. Fists and kicks. Points for long drifts.
- A new screen: weapons, ammunition, life and vest, where the shots come from, and a map that turns with you.

**Fixed**

- The cars of the traffic went through you. Now they brake, honk and go round you, and the ones that hit you hurt.
- Vehicles did not reach half of their top speed. Now they do, they weigh, they slide and they leave marks.
- The police saw and shot through walls, and stood one on top of another. Now they need to see you, and they keep their distance.
- You could get into a burning car. You cannot.
- After riding a horse you came back smaller.
- If an explosion catches several of your agents, you are asked about them one by one. It no longer reaches the ones behind a wall.
- In the question that deletes an agent, `Enter` meant yes even with "No" chosen. Now it presses the button you have chosen.

**If you are updating**

- In the game, `Q` changes to the next weapon and the numbers choose it. `Tab` shows all the keys.

## v0.4.0 (2026-12-23)

The city tells you when there is a new version, and updates itself with one button.

**If you are updating**

- This time by hand: close the city and run `npx rsc-city@latest`. From this version on, the button does it.

**New**

- When there is a new version, a card in the corner says what it brings. **Update** downloads it, waits for the agents you launched
  from the city to finish and opens it at the same address. If it does not start, the version you had comes back.
- The version number, next to the name of the city, opens that card: which version you have, whether it is the latest, and the
  checkbox that turns the notice off.
- `--no-updates` starts the city without that question.
- A copy you cloned is not touched: the card gives you the command.

**Good to know**

- To know it, the city now asks npm which version is the latest, when it starts and then once a day (every hour while npm does not answer). It sends nothing about you,
  your projects or your agents. Until now it connected to nothing.

**Fixed**

- Another website can no longer put the page of the city inside its own and take your clicks.

## v0.3.1 (2026-12-23)

**Fixed**

- To keep the city open when your agent started it, the README now says to stop that one first: it still has the port.

**New**

- GitHub publishes each version on npm by itself, with no key. The npm page shows from which commit it was built.

## v0.3.0 (2026-12-23)

It starts with one command, and an agent can start it for you.

**If you are updating**

- You no longer need the repo: close the city and run `npx rsc-city`. Your tags, boards and preferences are where they were.

**New**

- On npm: `npx rsc-city`, in any folder, with nothing else to install. Node.js 18 or later is enough.
- A [website](https://ericrisco.github.io/rsc-city/) with the demo inside, in English and Spanish, and
  [instructions for agents](https://ericrisco.github.io/rsc-city/llms.txt).

**Fixed**

- Starting it twice showed an error. Now it says the city is already open and shows it. If another program has the port, it says so.
- When an agent or npx started the city, the agents launched from it inherited the internals of that session. Now they get
  your own settings, not those.
- Closing the city stops the agents launched from it also when another program closes it, not only with `Ctrl+C`.

## v0.2.0 (2026-12-23)

The first numbered release. It speaks English, it does not fall over, and nobody outside your computer gets in.

**If you are updating**

- `--host` no longer exists: the city only listens on your computer. To see it from another one, open an SSH tunnel
  ([how](https://github.com/ericrisco/rsc-city/blob/main/README.md#security)).
- It starts in English. Press **ES** at the top left for Spanish; it remembers your choice.
- Deleted agents now go to `~/.rsc-city/trash`. The ones you deleted before can still be brought back, by hand
  ([how](https://github.com/ericrisco/rsc-city/blob/main/README.md#getting-a-deleted-agent-back)). Tags, boards and preferences stay as they were.

**New**

- English everywhere: page, server, code and README. The whole page is also in Spanish.
- The version you have open is next to the name of the city, and in `npm start -- --version`.
- A full README, also [in Spanish](https://github.com/ericrisco/rsc-city/blob/main/README.es.md), and the text of the MIT licence.

**Fixed**

- A malformed address, an agent that closes without reading its message or a state file that cannot be saved no longer bring the
  server down, and the task queue with it.
- The page and its key are only handed to your computer, also in development.
- A rigged link in the text of an agent or a note could run code in the page. It no longer can.
- The HQ was rebuilt every two seconds, which wasted processor and memory. Now only when its plan changes.
- The projects window opened invisible inside a zone, and `Esc` did not close it.
- A stray `%` in the address of a link in a note brought the server down, and an apostrophe broke the links between notes.
- `Cmd+P` and `Cmd+G` belong to the browser again.

## v0.1.0

Everything before the numbered releases: the HQ with a zone per project, the chat, the board and its queue, the brain, the four
styles and play mode. It has no tag.
