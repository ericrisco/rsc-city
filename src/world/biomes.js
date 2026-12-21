// Registro de estilos del mundo exterior (uno por estilo de la ciudad).
import { urbanBiome } from './biome-urban.js';
import { medievalBiome } from './biome-medieval.js';
import { marsBiome } from './biome-mars.js';
import { spaceBiome } from './biome-space.js';

const MAKERS = { urban: urbanBiome, medieval: medievalBiome, mars: marsBiome, space: spaceBiome };

export function getBiome(id, seed, bounds) {
  const make = MAKERS[id] || MAKERS.urban;
  return make(seed, bounds);
}
