# RSC City

Una ciudad 3D low poly donde ves trabajar en directo a tus agentes de **Claude Code** y **Codex** (ChatGPT) en tu ordenador. Elige el estilo: puerto espacial, ciudad, villa medieval o colonia en Marte. Y baja a la calle a jugar.

- **Un edificio por proyecto.** La carpeta en la que trabaja el agente decide el edificio.
  - **Altura = cantidad de código.** Cuenta todas las líneas de código de la carpeta, también las que git ignora. Solo salta dependencias, compilados y temporales (`node_modules`, `.venv`, `dist`, `build`, `target`, `tmp`…). Una planta por cada 10k líneas: 25k líneas son 2 plantas, 250k son 25 y un millón son 100. Cada 10 plantas lleva una franja del color del proyecto, para contarlas de un vistazo.
  - **Una mesa por agente.** El ancho de la oficina sale del número de agentes del proyecto. Cuando un agente está en casa, su mesa le espera vacía.
- **Una ciudad grande y viva.** Alrededor de las torres de los proyectos crecen barrios: centro con rascacielos, plazas con fuente o monumento, mercados, un estadio con partido y público, parques y casas. Por la calle hay gente paseando, haciendo footing, sacando al perro, sentada en bancos y terrazas o charlando en corrillos; vendedores, bicis, un autobús con sus paradas, un tren elevado, repartidores, semáforos y pájaros (drones en el espacio y en Marte). De noche se encienden las ventanas (`?hour=22`). El panel «Memoria» decide cuánta gente hay (Pocos · Medio · Muchos).
- **Un cartel en cada torre.** A pie de calle, junto a la entrada, un cartel con el nombre del proyecto y su color: sabes qué es cada edificio sin abrir nada.
- **Entra en el edificio.** Haz clic en él: la tapa se abre como la de una caja y ves la oficina con sus mesas, el café, el sofá y las plantas.
- **Cada agente es una persona** con el logo de Claude o de OpenAI:
  - 🔵 **Trabajando:** teclea en su mesa, y encima pone qué hace («Editando auth.ts»).
  - 🔴 **Necesita ayuda:** levanta la mano. Te ha hecho una pregunta, espera tu permiso o espera que apruebes su plan.
  - 🟢 **Ha terminado:** levanta la mano y se queda en su mesa.
  - **A casa solo lo mandas tú:** el botón «A casa» (en el panel o en su ventana, si está libre o ha terminado) lo saca del edificio y camina hasta una casa cerca de su torre. Vuelve solo cuando se pone a trabajar (le has escrito) o cuando le llamas; si se pone a trabajar a medio camino, da media vuelta. Nadie se va a casa por inactividad.
- Cada **subagente** es una pantalla más en la mesa de su agente: cuantos más lanza, más grande es su muro de monitores. Mientras un subagente trabaja, su agente cuenta como trabajando aunque él solo espere («Su subagente: …»). Lo mismo con un comando largo en marcha: nunca sale como libre.
- **🧠 El cerebro en el sótano.** Si el proyecto usa [RSC](https://github.com/ericrisco) (tiene `.rsc/` y un vault de Obsidian en `02-DOCS/`), el edificio tiene sótano. Pulsa «Bajar al cerebro» y verás la wiki como un grafo de Obsidian en holograma:
  - la sala crece con el cerebro: cuantas más notas, más grande y más alta, para que el grafo se vea entero;
  - las notas y sus enlaces (`[[enlaces]]` y enlaces Markdown);
  - las más conectadas;
  - en blanco y latiendo, las que se han editado hoy;
  - al pasar el ratón por una nota, la lees;
  - al hacer clic, se abre su **ficha**: la nota entera, sus propiedades, a qué notas enlaza y qué notas la enlazan, y un botón para abrirla en Obsidian.
- **💬 Habla con cada agente.** Haz clic en una persona, en su etiqueta o en «Hablar». Se abre una ventana como la de Claude Code:
  - su conversación;
  - escribes, o **dictas por voz** (🎙, en Chrome o Edge), y si quieres te lee las respuestas en voz alta (🔊);
  - eliges **modelo** y **modo**: Claude Code (auto, aceptar ediciones, plan, bypass…) o Codex (auto, solo lectura, bypass);
  - **🧹 Limpiar contexto** abre una sesión nueva en la misma carpeta y esconde la anterior;
  - ves las **skills** y los **MCP** que tiene (y, tras el primer mensaje, si cada MCP está conectado).

  Por debajo lanza `claude -p --resume <sesión>` o `codex exec resume <sesión>` en la carpeta del agente. Si el agente está trabajando en otra terminal, Claude Code recibe tu mensaje en una copia de la sesión (`--fork-session`) para no pisarle.
- **📣 Llama a los que descansan.** «Llamar» hace que un agente que está en casa vuelva corriendo a su mesa y te abre su ventana.
- **🗑 Borra agentes.** La sesión se mueve a `~/.rsc-city/papelera/` (recuperable) y desaparece de la ciudad.
- **▦ Proyectos.** «Ver todos» (o la tecla `P`) enseña todas las torres en fichas: líneas (en git y fuera de git), plantas, agentes por estado, notas del cerebro y última actividad. Desde ahí vas a la torre, abres un agente nuevo o abres la carpeta en VS Code o en el Finder.
- **🎨 Cuatro estilos** (arriba a la derecha, se guarda en el navegador o con `?style=`):
  - 🪐 `space`, **Puerto espacial**: plataforma flotante, lanzaderas y anillo orbital.
  - 🏙️ `urban`, **Ciudad**: isla con playa, pasos de cebra, semáforos, coches, taxis, autobuses, cancha y aparcamiento.
  - 🏰 `medieval`, **Medieval**: villa amurallada con foso, torres del homenaje, jinetes a caballo, mercado, molinos y antorchas.
  - 🔴 `mars`, **Marte**: colonia entre cráteres, remolinos de polvo, rovers, invernaderos y un cohete que despega.
  Para crear un estilo, mira `src/themes/README.md`.
- **👁 Filtra la ciudad.** En «Proyectos», cada ficha tiene un interruptor. También hay «Todos», «Solo activos» y «Ninguno», y la ✕ de cada fila del panel. La ciudad se rehace solo con los proyectos que quieres ver.
- **🕹️ Juega (tecla `G`).** Bajas a la calle como una persona más:
  - `WASD` para andar, `Shift` para correr y `Espacio` para saltar.
  - `F` para subirte al vehículo más cercano; luego `Espacio` es el freno de mano para derrapar.
  - Atropellar peatones da puntos con combo (hasta ×8); chocar con otro coche da +50.
  - Tienes velocímetro, minimapa y récord. `Intro` en la puerta de una torre te mete en la oficina, `M` quita el sonido y `Esc` te devuelve a la vista de la ciudad.
  - **La ciudad tiene borde:** no se sale. Cada estilo lo cierra a su manera: malecón con barandilla, muelles, faro y ferry; muralla con torres de vigía y barcas en el foso; campo de fuerza con lanzaderas en los muelles; valla con balizas y una cresta de rocas en Marte. Coches y peatones se quedan dentro.
  - **Armas en el vehículo:** la torreta apunta al puntero del ratón. Ametralladora con `J` o el clic; cañón con `K` o el clic derecho. Las explosiones lanzan coches, patrullas y peatones por los aires.
  - **Se apunta con el ratón:** un punto de mira sigue al puntero y todo dispara hacia él. `Q` cambia entre katana, pistola y nada; el clic corta o dispara hacia el puntero (con la pistola caminas sin dejar de apuntar). Arrastrar con el clic derecho gira la cámara. La gente huye al ver un arma.
  - **Estrellas de búsqueda:** cada fechoría suma. Con estrellas llegan patrullas; a pie, los agentes bajan y te persiguen pistola en mano. La policía no detiene: dispara a matar desde la primera estrella (desde 2, también desde las patrullas). Si les das esquinazo, las estrellas bajan.
  - **Vida** tuya y del vehículo; si revienta, sales despedido. `⇧` en un vehículo es el turbo y `H` el claxon.
  - **En el medieval vas a caballo** y te ves montado.
  - **El Páramo, un mundo aparte:** con `N` (o el botón «Páramo» junto a «Jugar») viajas a un desierto sin fin con una fortaleza de chatarra, campamentos, campos de petróleo y tormentas de arena. Tres bandas (Óxido, Hueso y Voltio) se persiguen y se matan entre ellas y, si las provocas, van a por ti. Botín de vida, chapa y turbo. `N` te devuelve a tu ciudad tal como estaba.
  - **Tu muñeco:** `C` abre el personalizador (20 personajes, color de la ropa, gafas y maleta), con vista previa animada en 3D. Se guarda en el navegador.

## Modo látigo

Dentro de una empresa, el botón **Látigo** (o `L`) cambia el cursor. Un clic en un agente parado o que ha terminado le da un latigazo y le escribe en su sesión «Continúa con lo que estabas haciendo hasta terminarlo» (se cambia guardando otro texto en `localStorage` con la clave `rsc-whip-text`). A uno que ya trabaja no se le manda nada, y a uno que pide ayuda te avisa de que espera tu respuesta.

También con tu muñeco, en el modo juego: `Enter` en la puerta de una torre te sube en ascensor a su planta de oficina, arriba de todo. La tapa se abre y caminas entre las mesas (con las mesas y las paredes de verdad). Clic o `E` cerca de un agente: latigazo, con el mismo mensaje. `Enter` en el ascensor te baja a la calle: al acercarte, un aviso encima del ascensor te lo recuerda.

## Memoria

Debajo del botón Páramo, el panel **Memoria** enseña lo que ocupa la ciudad: JavaScript, la tarjeta gráfica (vértices y texturas), el servidor, los vecinos y la memoria disponible en el ordenador. El selector **Vecinos** (Pocos · Medio · Muchos) decide cuánta gente, buses y perros hay por la calle; cambiarlo rehace la ciudad y se recuerda. Por defecto, Medio. `?life=pocos|medio|muchos` lo fuerza desde la dirección.

Para gastar poco: las piezas fijas ya fusionadas sueltan su copia de la RAM en cuanto suben a la gráfica, y lo que se quita (torres que cambian, la ciudad al rehacerse, el Páramo al volver) se libera de la gráfica.

## Matar a un agente

Dentro de una empresa, el botón **Pistola** (o `K`) cambia el cursor por un punto de mira. Un clic en un agente lo tumba y sale una ventana: «Has matado al agente «X»», el último prompt que le escribiste y la pregunta «Si confirmamos su muerte lo eliminaremos. ¿Estás seguro?». «No, que resucite» (o `Esc`) lo levanta y vuelve a su mesa. «Sí, eliminarlo» (o `Enter`) para lo que esté haciendo y mueve su sesión a `~/.rsc-city/papelera`; no se borra nada del disco.

En el modo juego, cada agente baja a la acera de su torre, con su nombre encima. Se le puede matar con la pistola, la katana, la ametralladora, el cañón, una explosión o atropellándolo. El juego se pausa y sale la misma ventana. Los subagentes se quedan dentro.

## Arrancar

```bash
npm install
npm run build
npm start          # abre http://localhost:4317
```

En desarrollo: `npm run dev` (http://localhost:4318).

Modo demo, sin agentes reales: `http://localhost:4317/?demo`. Para forzar una hora: `?hour=22`.

## Cómo sabe lo que hace cada agente

Lee los registros que ya escriben los dos programas:

| Programa | Dónde |
| --- | --- |
| Claude Code | `~/.claude/projects/<carpeta>/<sesión>.jsonl` (y `subagents/`) |
| Codex | `~/.codex/sessions/AAAA/MM/DD/*.jsonl` |

Entiende el formato nuevo de Codex (herramientas dentro de `exec`, subagentes con `parent_thread_id`): muestra «Editando x», «Terminal: npm test» y cuelga los subagentes de Codex de su agente.

Solo escribe cuando tú lo pides: al mandar un mensaje (lo hace el propio `claude` o `codex`) y al borrar un agente (lo mueve a la papelera). Su estado propio vive en `~/.rsc-city/`.

### Seguridad

- El servidor solo escucha en `127.0.0.1` y rechaza peticiones con otro `Host` (protege del *DNS rebinding*).
- Todo lo que lee conversaciones o ejecuta algo exige un **token aleatorio** que el servidor genera en cada arranque y pone en la página. Otra web abierta en tu navegador no puede usarlo.
- La carpeta de un agente sale siempre de sus registros, nunca del navegador. El cerebro, las notas y «abrir en VS Code» solo funcionan con proyectos que la ciudad ya conoce.
- Cuidado con el modo **bypass**: el agente ejecuta y escribe sin pedir permiso.

Variables opcionales: `RSC_CITY_PORT`, `RSC_CITY_CLAUDE_DIR`, `RSC_CITY_CODEX_DIR`, `RSC_CITY_INTERVAL_MS`.

## Estructura

```
server/collect.mjs   lee los registros → proyectos y agentes con estado
server/code.mjs      cuenta las líneas de código (altura del edificio)
server/brain.mjs     lee el vault de Obsidian de un proyecto RSC → grafo
server/agents.mjs    hablar con un agente, sus skills y MCPs, borrar a la papelera
server/state.mjs     token por arranque y estado propio (~/.rsc-city)
server/api.mjs       /api/state, /api/events (SSE cada 2 s) y acciones con token
server/index.mjs     servidor local (npx rsc-city)
src/city.js          trazado común: solares, calles, barrio, tráfico, rutas a pie
src/theme.js         elige el estilo activo
src/themes/*.js      estilos: space, urban, medieval, mars (contrato en themes/README.md)
src/play.js          modo juego: andar, conducir, puntos, minimapa, sonido
src/play/police.js   estrellas de búsqueda, patrullas y agentes
src/play/weapons.js  torreta del vehículo: ametralladora, cañón y explosiones
src/play/katana.js   katana, estela del tajo y corte en dos
src/play/agents.js   los agentes en la acera de su torre (modo juego) y su muerte
src/kill.js          modo pistola de la oficina y la ventana de «¿seguro?»
src/whip.js          modo látigo de la oficina
src/mem.js           panel «Memoria» y selector de vecinos
src/gpu.js           liberar memoria: recursos de la gráfica y copia en RAM de lo fusionado
src/districts.js     barrios de alrededor: centro, plazas, mercados, estadio, parques, casas
src/life.js          vida de la calle: peatones, perros, bancos, corrillos, bicis, autobús, tren, pájaros
src/merge.js         junta piezas fijas por material (pocas draw calls aunque haya torres de 100 plantas)
src/world.js         mundo procedural (ya no se usa en el modo juego; se prueba en world.html)
src/customizer.js    personalizador de tu muñeco
src/building.js      edificio, oficina y tapa que se abre
src/person.js        personas animadas (esqueleto + mezclador de animaciones) y sus posturas
src/people/          familias de modelos y cargador
src/basement.js      sótano con el cerebro en grafo holográfico
src/main.js          escena, cámara, estados → animaciones
src/ui.js            paneles y avisos
src/modals.js        ventanas: hablar con un agente, proyectos, ficha de nota
src/icons.js         iconos SVG (lucide), sin emojis en la interfaz
src/demo.js          ciudad de ejemplo
world.html           prueba del mundo exterior (?theme=urban|medieval|mars|space)
lineup.html          galería para desarrollo: personas y vehículos de cada estilo
                     (/lineup.html?focus=space|urban|medieval|mars)
```

Hecho con [three.js](https://threejs.org) y Vite.

## Créditos

- Personas: *Ultimate Modular Men* y *Ultimate Modular Women* de [Quaternius](https://quaternius.com), CC0 (`public/models/humans/LICENSE-quaternius.txt`).
- Gafas y maleta: *Mini Characters* de [Kenney](https://kenney.nl), CC0 (`public/models/props/`).
