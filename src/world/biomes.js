// Registro de estilos del mundo exterior (uno por estilo de la ciudad).
import { urbanBiome } from './biome-urban.js';
import { medievalBiome } from './biome-medieval.js';
import { marsBiome } from './biome-mars.js';
import { spaceBiome } from './biome-space.js';
import { wastelandBiome } from './biome-wasteland.js'; // mundo aparte del modo juego (no es un estilo de la ciudad)

const MAKERS = { urban: urbanBiome, medieval: medievalBiome, mars: marsBiome, space: spaceBiome, wasteland: wastelandBiome };

export function getBiome(id, seed, bounds) {
  const make = MAKERS[id] || MAKERS.urban;
  return make(seed, bounds);
}
