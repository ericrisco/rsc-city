// How much the police want you: misdeeds add heat, heat is stars, and out of their sight the stars go out one by one.
export const STAR_HEAT = [0, 30, 120, 260, 450, 700]; // the least heat for each star
const LOSE_AFTER = 8, DROP_EVERY = 5; // seconds without being seen before the first one goes, and between one and the next

export function createWanted() {
  let heat = 0, stars = 0, unseen = 0, drop = 0;
  return {
    get stars() { return stars; },
    get unseen() { return unseen; },
    add(n) { // returns true if there is a new star
      heat = Math.min(STAR_HEAT[5] + 200, heat + n);
      let s = 0;
      for (let i = 1; i < STAR_HEAT.length; i++) if (heat >= STAR_HEAT[i]) s = i;
      const more = s > stars;
      if (more) { stars = s; unseen = 0; drop = 0; }
      return more;
    },
    step(dt, seen) { // returns true if a star has gone out
      if (!stars) { heat = Math.max(0, heat - dt * 1.5); return false; } // small things are forgotten
      if (seen) { unseen = 0; drop = 0; return false; }
      unseen += dt;
      if (unseen < LOSE_AFTER || (drop += dt) < DROP_EVERY) return false;
      drop = 0; stars--;
      heat = STAR_HEAT[stars] + (stars ? 10 : 0);
      return true;
    },
    clear() { heat = 0; stars = 0; unseen = 0; drop = 0; },
  };
}
