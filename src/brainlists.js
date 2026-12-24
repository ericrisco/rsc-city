// The last notes of the brain: the ones just created and the ones just modified.
const JUST_BORN = 60_000; // a note that has only been written once is new, not modified

export const lastCreated = (notes, n = 10) => [...notes].sort((a, b) => b.created - a.created).slice(0, n);
export const lastModified = (notes, n = 10) => notes.filter((x) => x.mtime - x.created > JUST_BORN).sort((a, b) => b.mtime - a.mtime).slice(0, n);
