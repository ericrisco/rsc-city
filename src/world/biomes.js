// Registry of outside-world styles (one per city style).
import { urbanBiome } from './biome-urban.js';
import { medievalBiome } from './biome-medieval.js';
import { marsBiome } from './biome-mars.js';
import { spaceBiome } from './biome-space.js';
import { wastelandBiome } from './biome-wasteland.js'; // play mode's world apart (not a style of the city)

const MAKERS = { urban: urbanBiome, medieval: medievalBiome, mars: marsBiome, space: spaceBiome, wasteland: wastelandBiome };

export function getBiome(id, seed, bounds) {
  const make = MAKERS[id] || MAKERS.urban;
  return make(seed, bounds);
}
