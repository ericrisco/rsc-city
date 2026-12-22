# Estilos de RSC City

Un estilo es un fichero `src/themes/<id>.js` que exporta por defecto un objeto con estas piezas.
El trazado (rejilla, calles, tráfico, rutas a pie, la sede por dentro) es común: el estilo solo **dibuja**.
La referencia completa es `space.js` (puerto espacial). Se elige con `?style=<id>`.

Unidades: 1 = ~1 metro. Solar `LOT = 22`, calle `ROAD = 6`, paso `P = 28`. El suelo de los solares
está en `y = 0.26` (todo lo que se coloca en un solar parte de ahí). Las personas miden ~1,9 × 1,25.

| Clave | Qué es |
| --- | --- |
| `id`, `name`, `icon` | identificador, nombre en español y emoji del selector |
| `css` | fondo CSS del `body` (el lienzo es transparente: el cielo es esto + `backdrop`) |
| `lights` | `{ hemi: [cielo, suelo, int], rim: [color, int], sun: [color, int], exposure }` |
| `bloom` | `[fuerza, radio, umbral]` del UnrealBloomPass (umbral alto = solo brillan los neones) |
| `fog` | `null` o `[color, cerca, lejos]` |
| `backdrop()` | opcional: `{ group, update(dt, zoom, halfHeight) }`, va pegado a la cámara (ver `src/space.js`) |
| `vehicleY`, `hover`, `vehicleSpeed` | altura de los vehículos, si flotan (se mecen/inclinan) y velocidad base |
| `accents` | colores de acento por proyecto |
| `ground(ctx)` | la base de la ciudad (isla, plataforma, terreno) y cosas animadas de fondo |
| `roads(ctx)` | calles y marcas. Calles verticales en `roadX(k)`, k=0..n (ancho ROAD, largo D+ROAD); horizontales en `roadZ(k)`, k=0..m |
| `lot(ctx, x, z, residential)` | el suelo de un solar centrado en (x, z); `residential` = fila de casas |
| `lamps(ctx)` | farolas/antorchas en las esquinas; devuelve un array. Salta los cruces que se ha comido el campus: `ctx.skipNode(a, b)` |
| `house(r)` | casa de un agente: `{ group, winMat }`. Puerta mirando a **+z** a ~3,2 del centro, huella ≤ 6×6. `winMat.emissiveIntensity` se pone a 1.4 cuando hay alguien dentro |
| `vehicle(r)` | un vehículo (Object3D) que mira a **+z**, ~1,6 × 3,4, origen en el suelo del vehículo |
| `facility(lot, r, idx, animated)` | lo que ocupa un solar vacío (parque, plaza…); devuelve un Group colocado en (lot.x, 0.26, lot.z) |
| `boundary(ctx)` | opcional: el borde de la ciudad (malecón, muralla, campo de fuerza, valla). Lo que se pueda chocar va a `ctx.obstacles` (cajas `{minX,maxX,minZ,maxZ,h}` o círculos `{circle,x,z,r}` en coordenadas del mundo). El modo juego pone además paredes invisibles en el borde |
| `tree(r, scale)` | un árbol |
| `tower({ shell, W, floors, accent, r, FLOOR_H })` | las plantas de un edificio de los barrios (FLOOR_H = 2,6, base en y = 0.3, puerta en +z). Devuelve `{ facade, lit }` |
| `glass` | `{ color, opacity, emissive }` de los cristales de la sede |
| `officeWall(len, { OFFICE_H, WALL_T, accent, facade, glassMat })` | un tramo de la fachada de la sede (alto OFFICE_H = 4,3), centrada en x, grosor WALL_T |
| `roof(lid, { W, r, accent })` | el tejado de un edificio de los barrios. Debe cubrir W+0,3 |

`ctx` = `{ group, r, animated, n, m, W, D, sw, sd, margin, lotX, lotZ, roadX, roadZ, LOT, ROAD, P, obstacles, maxFloors, skipNode }`. `n`×`m` es la rejilla entera (el campus de la sede en el centro y anillos de barrios alrededor).
`animated.push((dt, t) => …)` para lo que se mueve. `r()` es aleatorio con semilla (usa siempre `r`, no `Math.random`).

Helpers en `src/kit.js`: `mat`, `box`, `cyl`, `at`, `neon`, `neonBox`, `neonFrame`, `pick`, `rng`, `deckMat`.
Rendimiento: usa `InstancedMesh` para lo repetido (adoquines, ventanas, baldosas), materiales compartidos (`mat()` ya cachea).
Nunca robots: las personas son personas.

Los colores de la sede (suelo, muebles, cancha) de cada estilo están en `src/hq/style.js`.
