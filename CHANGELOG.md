# Changelog

What each version of RSC City changes. Every version is a `vX.Y.Z` tag and a
[release](https://github.com/ericrisco/rsc-city/releases) with these same notes.

While it starts with 0, the middle number goes up with anything new or anything you have to change, and the last one with fixes.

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
