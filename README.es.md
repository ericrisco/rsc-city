<a id="arriba"></a>

<div align="center">

<h1><img src="docs/assets/rsc-city.png" width="360" alt="RSC City" /></h1>

<img width="100%" alt="La sede de RSC City vista desde arriba: un edificio sin techo con una zona de color por proyecto, agentes en sus mesas con su nombre encima, una cafetería y una cancha de baloncesto. Alrededor, la ciudad." src="docs/assets/hq.webp" />

<p><a href="README.md">English</a> &bull; <strong>Español</strong></p>

<p><strong>Mira trabajar a tus agentes de Claude Code, Codex y Antigravity. Y mándales trabajo sin salir de ahí.</strong></p>

<p>
<img src="https://img.shields.io/badge/Claude%20Code%20%2B%20Codex%20%2B%20Antigravity%20%2B%20Hermes-38E1FF?style=for-the-badge&labelColor=0B0F17" alt="Claude Code, Codex, Antigravity y Hermes">
<img src="https://img.shields.io/badge/three.js-3D%20en%20el%20navegador-38E1FF?style=for-the-badge&labelColor=0B0F17" alt="three.js, 3D en el navegador">
<img src="https://img.shields.io/badge/100%25-local-8B5CF6?style=for-the-badge&labelColor=0B0F17" alt="100 % local">
<a href="LICENSE"><img src="https://img.shields.io/badge/licencia-MIT-8B5CF6?style=for-the-badge&labelColor=0B0F17" alt="Licencia MIT"></a>
</p>

<p>
<a href="https://ericrisco.github.io/rsc-city/es/"><strong>Web</strong></a> &bull;
<a href="#arrancar"><strong>Arrancar</strong></a> &bull;
<a href="#recorrido"><strong>Recorrido</strong></a> &bull;
<a href="#teclas"><strong>Teclas</strong></a> &bull;
<a href="#ajustes"><strong>Ajustes</strong></a> &bull;
<a href="#seguridad"><strong>Seguridad</strong></a> &bull;
<a href="#si-algo-falla"><strong>Si algo falla</strong></a> &bull;
<a href="#desarrollo"><strong>Desarrollo</strong></a>
</p>

<br/>

<p>
Tienes seis agentes abiertos en seis terminales.<br/>
Uno terminó hace veinte minutos. Otro lleva una hora esperando que le digas que sí.<br/>
Y tú no lo sabes, porque estás mirando el tercero.
</p>

<p><strong>RSC City los sienta a todos en el mismo edificio.</strong></p>

<p><sub>El que trabaja, teclea. El que te necesita, levanta la mano. El que no tiene nada que hacer, se va a jugar al baloncesto.</sub></p>

</div>

## Por qué

| Con las terminales | Con RSC City |
| :--- | :--- |
| Vas de ventana en ventana para saber quién ha terminado | Te llega una notificación, con lo que dice |
| Un agente espera tu permiso y nadie se entera | Levanta la mano en rojo |
| Claude Code por un lado, Codex por otro, Antigravity o Hermes por otro | Todos en la misma sede, cada uno con su logo |
| No recuerdas a qué se dedicaba cada sesión | Cada agente lleva su etiqueta: Frontend, Tests, Pagos… |
| Tienes que esperar a que acabe para darle lo siguiente | Se lo dejas en cola y lo empieza al terminar |
| No sabes qué hay escrito en la wiki del proyecto | Bajas al cerebro y la recorres en un grafo |

No instala nada en tus agentes ni cambia su configuración. Lee los registros que Claude Code, Codex y Antigravity ya escriben en tu disco, y la base de datos de Hermes en solo lectura: nunca escribe ahí.
También puedes seguir las sesiones de GitHub Copilot CLI en modo de solo lectura.

## Arrancar

Necesitas [Node.js](https://nodejs.org) 18 o posterior y un navegador con WebGL. Para que haya alguien en la sede, haber usado
Claude Code, Codex, Antigravity, Hermes o GitHub Copilot CLI en los últimos tres días.

**Pégale esto a tu agente:**

```text
Lee https://ericrisco.github.io/rsc-city/llms.txt y arranca RSC City en mi ordenador. Cuando esté en marcha, dame la dirección.
```

**O arráncala tú,** en cualquier carpeta:

```bash
npx rsc-city
```

Se abre sola en **http://localhost:4317**. Para cerrarla, `Ctrl+C` en la terminal.

**¿En español?** La ciudad arranca en inglés. Pulsa **ES** arriba a la izquierda y se queda así. Las capturas de esta página están en inglés.

**¿Solo quieres verla?** Abre http://localhost:4317/?demo. Es una sede inventada que cambia sola, sin leer ni tocar tus
agentes.

**Para actualizar:** cuando hay una versión nueva, una tarjeta en la esquina dice qué trae. Pulsa **Actualizar**: la ciudad la
descarga, espera a que acaben los agentes que lanzaste desde ella y se abre otra vez en la misma dirección. Si la nueva no
arranca, vuelve la que tenías. Pulsa el número de versión, junto al nombre de la ciudad, para ver esa tarjeta o apagar el aviso.
A mano: cierra la ciudad y ejecuta `npx rsc-city@latest`. Lo que trae cada una está en el [registro de cambios](CHANGELOG.md), en inglés.

> Si la ha arrancado tu agente, puede cerrarse al acabar esa sesión. Para dejarla abierta, pídele que la pare y arráncala en una terminal tuya.

### Tus primeros cinco minutos

1. **Busca una mano levantada en rojo.** Es alguien que te espera. Haz clic en su nombre y contéstale.
2. **Haz clic en el suelo de una zona.** La cámara se acerca y se abre el panel de ese proyecto.
3. **Pulsa `T`.** Sale el tablón. Escribe una tarea y arrástrala encima de alguien.
4. **Pulsa `P`** y quita los proyectos que no quieras ver.
5. **Pulsa `G`.** Ahora estás tú dentro.

<div align="right"><a href="#arriba">Volver arriba</a></div>

## Recorrido

### La sede: un edificio, una zona por proyecto

<p align="center"><img width="100%" alt="La zona de un proyecto de cerca, con sus mesas, estanterías y servidores, y a la derecha el panel con el equipo y los botones de tablón y cerebro." src="docs/assets/zone.webp" /></p>

La carpeta en la que trabaja el agente decide su zona. Si la carpeta está dentro de un repo de git, cuenta el repo entero.
Sus worktrees también, estén donde estén: van a la zona del repo del que salen. (Los de un
repo «bare», que no tiene carpeta principal, no: cada uno es un proyecto, salvo que esté dentro de su `.worktrees/`.) Si borras un
worktree que estaba al lado de su repo, sus sesiones siguen en esa zona. La ciudad lo sabe por la dirección del repo, si la
sesión la guardó, o por el nombre (`tienda-fix` era de `tienda`).

- **Más código, más sitio.** La zona crece con la raíz cuadrada de las líneas, así que un proyecto enorme no se come el
  edificio. Las grandes tienen además armarios de servidores al fondo.
- **Qué líneas cuentan.** Todo el código de la carpeta, también el que git ignora. Se saltan dependencias, compilados y
  temporales (`node_modules`, `.venv`, `dist`, `tmp`…), los repos que haya dentro y los ficheros de más de 512 KB.
- **El nombre lo pones tú.** Una zona se llama como su carpeta. Con el lápiz que tiene al lado le pones otro (hasta 40 caracteres), que es el que
  ves en toda la ciudad. La carpeta no cambia y, si lo dejas vacío, vuelve a llamarse como ella.
- **Una mesa por agente**, y siempre alguna libre para el siguiente.
- **Un grupo de mesas por copia de trabajo.** Si alguien trabaja en un worktree de git, sus mesas tienen una alfombra de su color y
  un cartel con la rama. Cuentan los ficheros que toca, no la carpeta donde lo abriste. Si cambia de copia, cambia de mesa.
- **Varias cuentas de Claude.** Si usas más de una en el mismo ordenador, cada una con su copia de Claude Desktop, cada agente de
  Claude lleva el nombre y el color de su cuenta, y encima de los proyectos eliges ver una o todas. El nombre sale de la carpeta de
  esa copia: `Claude-Trabajo` es «Trabajo». Lo que envías desde la ciudad sale siempre con la cuenta de la terminal, así que pregunta
  antes de escribir a una sesión de otra, salvo que la tengas abierta en una ventana conectada.
- **Un subagente es una pantalla más** en la mesa de quien lo lanzó. Cuantos más lanza, más grande es su muro de monitores.

### Los agentes: qué significa cada color

Cada sesión es una persona, con un nombre inventado que siempre es el mismo y el logo de Claude o de OpenAI.

| Color | Estado | Qué hace en la sede | Cuándo |
| :--- | :--- | :--- | :--- |
| Azul | **Trabajando** | Teclea en su mesa | Está en marcha él, un subagente suyo o un comando largo |
| Rojo | **Necesita ayuda** | Levanta la mano y no se mueve | Te ha hecho una pregunta, espera tu permiso o que apruebes su plan, o se quedó a medias |
| Verde | **Ha terminado** | Levanta la mano y, a los 3 minutos, se va a descansar | Acabó su turno |
| Gris | **Libre** | Al café, a la cancha o al skatepark | No tiene nada en marcha, o lo has interrumpido |
| Gris oscuro | **En casa** | Sale del edificio y camina hasta su casa | Solo si lo mandas tú |

En el café piden en la barra, se sientan y charlan. En la cancha, uno solo tira a canasta; de dos en adelante hay partido, con
pases, rebotes y marcador. Pulsa el tablón de la entrada para ver quién ha metido más canastas desde que abriste la página, con corona para los tres primeros. Quien va primero la lleva también en la cabeza, vaya donde vaya. En el skatepark van de rampa en rampa, con sus trucos y sus caídas. En cuanto escribes a alguien, vuelve corriendo a su mesa.

- **Llamar** hace que vuelva a su mesa y te abre su chat.
- **A casa** lo saca del edificio. Vuelve cuando se pone a trabajar o cuando le llamas.
- **La papelera**, en la lista de la izquierda al señalar a un agente, lo borra. Pregunta en la misma fila, y su sesión va a la
  papelera. Uno de Antigravity o de Hermes solo sale de la ciudad: su conversación se queda en su programa.
- **La etiqueta** dice a qué se dedica (hasta 28 letras). Se pone al crearlo y se cambia con el lápiz. Le sigue aunque limpies
  su contexto.

### Lo que te cuentan

Cuando un agente termina o te necesita, entra una notificación arriba a la derecha, como las del Mac: **el proyecto, el mensaje y quién
lo dice**. Si pregunta algo, lees la pregunta. Si ha terminado, el principio de su respuesta. Haz clic y se abre su chat.

Las que te necesitan se quedan hasta que las atiendes. Las de «ha terminado» se van a los pocos segundos, pero no mientras la página
está oculta o tienes el ratón encima.

### El chat: habla con cualquiera

<p align="center"><img width="100%" alt="La ventana de un agente: la conversación, la barra para elegir modelo y modo, el cuadro para escribir y la lista de sus skills y MCPs." src="docs/assets/chat.webp" /></p>

Haz clic en su nombre, en la persona o en «Hablar». Escribes y el mensaje sigue su misma conversación, en su misma carpeta.

- **Es la misma conversación que en tu ventana**, desde el primer mensaje: sube y se cargan los anteriores. Cada paso se abre, con la
  orden, lo que respondió y las líneas que cambió en cada fichero. En tu ventana, además, el texto sale letra a letra y los permisos se
  contestan allí.
- **Modelo y modo** se eligen debajo de la conversación. La ciudad recuerda los últimos que usaste con cada programa.
- **Adjuntar archivos.** Pulsa el clip, suéltalos en la ventana o pega una captura: hasta 10 en cada mensaje, de 50 MB cada uno. Al agente
  le llegan las imágenes y los documentos, y tú los ves en la conversación. La ciudad guarda una copia en tu ordenador durante 30 días.
- **Dictar y escuchar.** El micrófono escribe lo que dices, en el idioma de la pantalla, y necesita Chrome o Edge. «Voz» lee en alto las respuestas.
- **Skills y MCPs.** A la derecha ves los que tiene. Tras el primer mensaje, también si cada MCP está conectado.
- **Limpiar contexto** abre una sesión nueva en la misma carpeta y esconde la anterior.
- **Agrándala.** El botón que hay junto a la cruz hace que la ventana ocupe casi toda la página. La ciudad lo recuerda para el siguiente chat.
- **Cerrar la ventana no lo para.** Lo paran el botón de parar y cerrar la ciudad entera con `Ctrl+C`.
- **«Nuevo agente»**, en el panel de cada zona, abre una sesión de Claude Code, de Codex o de Antigravity desde cero.

| Modo | Programa | Qué puede hacer | Lo que se lanza |
| :--- | :--- | :--- | :--- |
| Auto | Claude Code | Decide qué necesita permiso | `--permission-mode auto` |
| Aceptar ediciones | Claude Code | Edita sin preguntar | `--permission-mode acceptEdits` |
| Plan | Claude Code | Propone, no toca ficheros | `--permission-mode plan` |
| No preguntar | Claude Code | Lo que pediría permiso, se deniega | `--permission-mode dontAsk` |
| **Bypass** | Claude Code | **Todo, sin pedir permiso** | `--permission-mode bypassPermissions` |
| Auto | Codex | Escribe solo en la carpeta del proyecto | `-s workspace-write` |
| Solo lectura | Codex | No escribe | `-s read-only` |
| **Bypass** | Codex | **Todo, sin aislamiento** | `--dangerously-bypass-approvals-and-sandbox` |
| Auto, Aceptar cambios, Plan | Antigravity | Lo que permite cada modo de `agy` | `--mode auto`, `accept-edits`, `plan` |
| **Bypass** | Antigravity | **Todo, sin preguntar** | `--dangerously-skip-permissions` |
| Solo mirar | Hermes | Nada: la ciudad lee su base de datos y nunca escribe en ella | no se lanza nada |

**Si tienes ese agente abierto en una ventana,** en una terminal o en VS Code, tu mensaje va a esa ventana y es ella la que se mueve.
Si está ocupada, lo lee cuando acaba; Claude Code, a mitad del turno. Va con el modelo y el modo que tenga la ventana. El chat de la ciudad enseña la misma conversación
en directo, escribas aquí o allí.

- **Codex** no necesita nada. Tarda como mucho unos 10 segundos.
- **Antigravity** no tiene forma de pasar un mensaje a una ventana. La ciudad lanza su programa de terminal, `agy`, en la misma
  conversación. Si no lo tienes, un aviso te dice cómo instalarlo. Si la aplicación está abierta en esa conversación, espera a que acabe.
  Lo que puede hacer sin preguntar depende de los ajustes de tu Antigravity: con los permisos en Auto, ejecuta los comandos directamente.
- **Hermes:** a sus agentes, por ahora, solo los puedes mirar. La ciudad lee su base de datos y nunca escribe en ella: ves lo que hacen y
  su conversación, y para escribir a uno usas el propio Hermes.
- **Claude Code** necesita un complemento pequeño de la ciudad. El chat te lo ofrece con un botón, **Conectar mis ventanas**, y se pone
  en tu Claude Code para todos tus proyectos. Las ventanas que abras después ya lo llevan. En las que estaban abiertas, escribe
  `/reload-plugins`. Hace falta Claude Code 2.1.287 o posterior. Desde la 2.1.333, lo que escribes en el chat entra en el turno en
  marcha, como si pulsaras Intro en la ventana; antes, espera a que el turno acabe. Una tarjeta del tablón siempre espera. Cuando la
  ciudad trae un complemento más nuevo que el tuyo, el chat ofrece **Actualizar**; después escribe `/reload-plugins` en las ventanas que
  estaban abiertas. Para quitarlo: `claude plugin uninstall city-inbox@rsc-city`.

> Sin el complemento, la ciudad lanza otro Claude Code sobre la misma sesión, como siempre: tu ventana abierta no se entera. Si el agente
> está trabajando en ese momento, tu mensaje va a una copia de la sesión.

### Equipo y tablón: reparte el trabajo

<p align="center"><img width="100%" alt="El tablón de un proyecto: a la izquierda el equipo con lo que hace cada uno; a la derecha las columnas Por hacer, En marcha, Te necesita y Hecho." src="docs/assets/board.webp" /></p>

Se abre con «Equipo y tablón», con `T` dentro de una zona o con un clic en el tablón que hay en ella.

A la izquierda está el equipo, con lo que hace cada uno y desde cuándo. A la derecha, cuatro columnas. **Lo que hace cada agente
aparece solo**; tú añades lo que falta.

**Encargar es de verdad.** Arrastra una tarjeta encima de alguien, o pulsa «Encargar»:

- **A alguien libre:** empieza en ese momento.
- **A un agente nuevo:** se crea y hereda la etiqueta de la tarjeta.
- **A alguien ocupado:** queda en su cola. La empieza unos 8 segundos después de terminar, en la misma conversación.

Usa el modelo y el modo que elegiste la última vez en el chat. Al terminar, la tarjeta pasa sola a Hecho. Si falla, vuelve a Por
hacer con el motivo.

**La cola se frena** cuando el agente te pregunta algo, cuando lo paras y cuando una tarea falla. Así un error no gasta en cadena.
Después de un fallo o una parada, sigue con «Empezar ya».

Los tablones se guardan en `~/.rsc-city/state.json`, no en tus proyectos. La cola solo avanza con la ciudad en marcha, y tras
reiniciar, desde que abres la página. Caben 200 tarjetas por proyecto y se conservan las 40 últimas hechas.

### Un encargo para todo el equipo

En el tablón, pulsa **Nombrar coordinador** junto a un agente libre. En **Conversación del proyecto** elige de uno
a cuatro compañeros y explica qué quieres conseguir. Por ejemplo, «Que alguien pueda apuntarse al evento desde el móvil
y vea la confirmación sin salir del formulario». Si necesitas otra sesión, créala primero desde el tablón.

El coordinador reparte objetivos, contexto y criterios de aceptación. Trabajan por turnos. Antes de cada relevo puede
aclarar una discrepancia. Despliega un paso para consultar su informe. El coordinador revisa el conjunto y puede pedir
hasta dos rondas de correcciones. Si te pregunta algo, responde en la misma conversación para seguir desde ese punto.
La revisión final recoge el resultado, las pruebas que dice haber hecho el coordinador y lo que queda pendiente.
Antes de editar, cada compañero recibe los objetivos y el estado de los demás pasos de su ronda y los informes anteriores.
La conversación muestra las preguntas abiertas y el trabajo pendiente de otros encargos del proyecto. Puedes contestar
una pregunta anterior cuando el equipo esté libre, o descartar un aviso: sigue en el historial. Las respuestas se agrupan con su encargo. Al escribir un objetivo,
City puede sugerir otra conversación por las palabras que tienen en común. Si aceptas agruparlas, solo cambia el
historial. Cada sesión conserva su contexto y el otro equipo no recibe mensajes anteriores por agruparlas.

City comprueba que estén los informes y las observaciones. La validez de las pruebas depende del coordinador.

- Usa sesiones disponibles de Claude Code, Codex o Antigravity del mismo proyecto. Cierra otras ventanas que las estén usando.
  El equipo comparte el encargo y los informes con los proveedores elegidos. Cada turno puede consumir cuota y modificar archivos.
  Se respetan las preferencias guardadas de planificación, solo lectura y `dontAsk`. City no activa modos de omisión de permisos.
- Solo puede haber un encargo activo por proyecto. Cerrar el panel deja trabajar al equipo. **Detener el equipo** interrumpe
  la ejecución y conserva los cambios hechos. Cada envío tiene un límite de 15 minutos.
- City guarda los últimos diez envíos y sus informes en `~/.rsc-city/state.json`. Tras un reinicio, un encargo interrumpido
  queda en el historial y no se vuelve a ejecutar por sí solo.

### El cerebro: la wiki del proyecto en holograma

<table>
<tr>
<td width="60%"><img alt="La sala del cerebro: un grafo de notas enlazadas flotando en un holograma morado, con la lista de las notas más conectadas." src="docs/assets/brain.webp" /></td>
<td width="40%"><img alt="La ficha de una nota: su texto, sus propiedades y las notas que la enlazan." src="docs/assets/note.webp" /></td>
</tr>
</table>

Los proyectos que usan el [arnés rsc](https://github.com/ericrisco/rsc-harness) guardan su conocimiento en `02-DOCS/`. Su zona
tiene un holograma: haz clic en él, o en «Bajar al cerebro».

- Cada punto es una nota y cada línea, un enlace (`[[así]]` o Markdown).
- Laten en blanco las notas editadas en las últimas 24 horas.
- Pasa el ratón para leerla. Haz clic para abrir su ficha, con sus propiedades y quién la enlaza. Desde ahí se abre en Obsidian.
- A la izquierda, las últimas notas creadas. A la derecha, las últimas modificadas. Señala una para ver dónde está en el grafo y haz clic
  para abrirla. Lo que escriben los agentes mientras estás allí entra solo.
- La sala crece con las notas. Se dibujan 700 como mucho: si hay más, las últimas que se han tocado.

Se reconoce por tener `.rsc/` o `.rsc.json` junto a `02-DOCS/`. La ciudad solo lee esos ficheros, y le pregunta a git cuándo se añadió cada nota.

### Todos tus proyectos

<p align="center"><img width="100%" alt="La ventana de proyectos: una ficha por proyecto con sus líneas, agentes por estado, sesiones, commits e interruptor para mostrarlo." src="docs/assets/projects.webp" /></p>

`P` o «Filtrar». Cada ficha enseña las líneas dentro y fuera de git, los agentes por estado, las notas del cerebro y los
commits de los últimos 30 días. Desde ahí vas a su zona, abres un agente nuevo, o abres la carpeta en VS Code o en el Finder. El interruptor
quita el proyecto de la sede, que se rehace con los que queden.

### Seis estilos

<table>
<tr>
<td width="50%"><img alt="Estilo puerto espacial, de noche y con neones." src="docs/assets/style-space.webp" /><br/><sub><strong>Puerto espacial</strong> (<code>space</code>, el que sale la primera vez). Lanzaderas y un anillo orbital.</sub></td>
<td width="50%"><img alt="Estilo ciudad al anochecer." src="docs/assets/night.webp" /><br/><sub><strong>Ciudad</strong> (<code>urban</code>). Coches, buses, playa y rascacielos.</sub></td>
</tr>
<tr>
<td width="50%"><img alt="Estilo medieval, con casas de entramado y murallas." src="docs/assets/style-medieval.webp" /><br/><sub><strong>Medieval</strong> (<code>medieval</code>). Villa amurallada, con jinetes en vez de coches.</sub></td>
<td width="50%"><img alt="Estilo Marte, con cúpulas y un cohete." src="docs/assets/style-mars.webp" /><br/><sub><strong>Marte</strong> (<code>mars</code>). Colonia entre cráteres, con cohete y rovers.</sub></td>
</tr>
</table>

Y dos más: **Rejilla de neón** (`neon`), un mundo negro dibujado con luz, y **Café y pisos** (`cafe`), una manzana de ladrillo al sol de la
tarde, con taxis amarillos y una cafetería.

Se cambia arriba a la derecha y se recuerda. La luz sigue tu hora y de noche se encienden las ventanas, salvo en el puerto
espacial y en la rejilla de neón, donde siempre es de noche.

¿Quieres hacer uno? El contrato está en [src/themes/README.md](src/themes/README.md).

### Látigo y pistola

- **Látigo (`L`).** Clic en alguien parado: le cae un latigazo y **recibe un mensaje de verdad**, «Continúa con lo que estabas
  haciendo hasta terminarlo». A quien ya trabaja no se le manda nada. Si alguien te está preguntando, te recuerda que le contestes.
- **Pistola (`K`).** Clic en un agente y cae. Una ventana te enseña su último encargo y pregunta si lo eliminas. «No, que
  resucite» lo levanta. «Sí» mueve su sesión a la papelera y para lo que le mandaste desde la ciudad. **Si además lo tienes abierto
  en una terminal, allí sigue**: ciérralo tú.

### Baja a la calle

<table>
<tr>
<td width="50%"><img alt="Tu personaje dispara un AK-47 a la policía, con cuatro estrellas." src="docs/assets/game-foot.webp" /></td>
<td width="50%"><img alt="Una patrulla robada baja por la avenida con las luces encendidas." src="docs/assets/game-car.webp" /></td>
</tr>
<tr>
<td width="50%"><img alt="El partido en modo recreativa: vuelas por encima del aro con el balón en llamas y la grada detrás." src="docs/assets/game-court.webp" /></td>
<td width="50%"><img alt="Tú y tres de tus agentes levantáis la taza en una mesa del café." src="docs/assets/game-cafe.webp" /></td>
</tr>
<tr>
<td width="50%"><img alt="Vas por una barandilla en el skatepark de delante de la sede, con tu combo, el tiempo que queda y tus metas en pantalla." src="docs/assets/game-skate.webp" /></td>
<td width="50%"><img alt="El Páramo: una fortaleza de chatarra en el desierto al atardecer." src="docs/assets/wasteland.webp" /></td>
</tr>
<tr>
<td width="50%"><img alt="El personalizador, con el personaje en 3D y la lista de modelos." src="docs/assets/character.webp" /></td>
<td width="50%"><img alt="Vas montado en el dragón rojo de la ciudad medieval, sobre las casas, mientras escupe fuego." src="docs/assets/game-dragon.webp" /></td>
</tr>
</table>

Pulsa `G` y apareces en la puerta. Entras andando, recorres las zonas y, junto a un agente, `Intro` abre su chat.

- **Juega al baloncesto contra tus agentes.** Entra en la cancha, pulsa `F` y elige. Los que están descansando vienen a jugar, en dos
  equipos, y la grada se llena. Para tirar, mantén el clic y suelta en el verde. Si ganas, el siguiente partido es más difícil.
  - **Recreativa.** Con turbo despegas desde lejos y machacas desde encima del aro. Con tres canastas seguidas, ardes. Se puede empujar.
    Gana quien llega a 21.
  - **Profesional.** Cámara de televisión, cuatro cuartos de un minuto y 24 segundos para tirar. `Q` hace un cambio de mano, un giro, un paso
    atrás o un amago, según hacia dónde pulses. Las piernas se cansan, y tras cada tiro lees tu precisión y la defensa.
- **Patina delante de la sede.** Acércate al skatepark y pulsa `F`. Mantén `Espacio` y suelta para saltar; cárgalo en una rampa para subir
  más. En el aire, `J` gira la tabla, `K` la agarra, y las flechas eligen el truco y te hacen girar. `L` junto a una barandilla o un borde
  te engancha a ellos. `W` y `S` seguidas hacen un manual, que une un salto con el siguiente. `R` empieza una partida de dos minutos con
  siete metas. Los agentes que descansan también patinan.
- **Vuela desde el helipuerto.** Está junto a la sede: `F` para subir, `Espacio` sube, `C` baja, `W` `A` `S` `D` para volar y girar, `⇧` para ir
  más rápido. `F` otra vez aterriza y te deja salir. La ciudad tiene un helicóptero, el espacio una nave, Marte un convertiplano, y la ciudad
  medieval un dragón que escupe fuego. Llevan ametralladora y cañón, y la policía puede derribarte.
- **Siéntate con ellos en el café.** `F` junto a una silla libre. Bebes (te da vida), brindas, y te cuentan en qué andan: su último
  encargo, su proyecto, lo que espera en el tablón. Sale de lo que la ciudad ya sabe. Sentarse, jugar y brindar no manda nada a nadie y
  no cuesta nada. `Intro` abre el chat, y `B` se lleva la mesa a la cancha.
- **Armas (`1` a `5`).** Puños, katana, pistola, AK-47 y bazooka, todas desde el primer minuto. Disparas a donde apunta el ratón. Con
  el botón derecho pulsado apuntas por encima del hombro. Un tiro en la cabeza hace el triple de daño.
- **Vehículos.** `F` coge cualquier vehículo y deja a su conductor en la acera. En la villa medieval, es un caballo. Llevan
  ametralladora y cañón. El tráfico frena al verte, pita y se arrima a la acera si oye una sirena.
- **Las patrullas se roban.** También con `F`, con sus dos agentes dentro. Son lo más rápido de la calle, y `H` enciende la sirena. La
  policía no lo olvida.
- **Policía.** Cada fechoría suma estrellas, hasta cinco. No detiene: dispara a matar. Te rodean, buscan un tiro limpio y desde tres
  estrellas llevan fusil. Desde cuatro viene un helicóptero, menos en la villa medieval. Un cohete lo derriba. Sal de su vista y las
  estrellas se apagan una a una.
- **Los gigantes.** Aguanta dos minutos con las cinco estrellas y el suelo tiembla. De él sale Brinehulk, un crustáceo colosal, y
  Overtime, un robot de obra, baja en paracaídas. Pelean hasta que uno cae. Tus armas les hacen daño: si gana el que ayudaste, 3.000
  puntos. No te quedes debajo. A tus agentes nunca los tocan.
- **Lo que encuentras.** Munición, cohetes, vida y chalecos en las aceras. Al rato vuelven a salir. Los agentes que caen a veces dejan
  munición o un chaleco.
- **Puntos.** Atropellar a un peatón da 100 y más cuanto más rápido vas. Robar una patrulla, 500. El helicóptero, 1.000. Los derrapes
  largos también cuentan. Encadenar en menos de 4 segundos multiplica hasta por 8. Si caes, pierdes el 20 %. No hay sangre.
- **El Páramo (`N`).** Un desierto aparte donde tres bandas, Óxido, Hueso y Voltio, se matan entre ellas. Si las provocas, van a
  por ti. Hay botín de vida, chapa, turbo y munición. `N` te devuelve a tu ciudad.
- **Tu personaje (`C`).** Modelo, color de la ropa, gafas y maleta.

> **El trabajo va primero.** Si a un agente le llega un mensaje mientras juega o está sentado contigo, lo deja y corre a su mesa.

> **Los agentes de la calle son los de verdad.** Si uno cae, el juego se para y sale la misma pregunta que con la pistola. Sin tu
> «sí» no se elimina a nadie.

<div align="right"><a href="#arriba">Volver arriba</a></div>

## Teclas

**En la sede**

| Tecla | Qué hace |
| :--- | :--- |
| Clic en un nombre o una persona | Abre su chat |
| Clic en el suelo o en un cartel | Entra en la zona |
| Arrastrar · rueda | Mueve la cámara · acerca y aleja |
| `Q` `E` | Gira la cámara |
| `P` | Proyectos |
| `T` | Equipo y tablón (dentro de una zona) |
| `L` · `K` | Látigo · pistola |
| `G` | Modo juego |
| `Esc` | Cierra la ventana, sube del cerebro o sale de la zona |
| `Intro` · `Mayús`+`Intro` | En el chat: envía · salto de línea |

**En el modo juego**

| Tecla | A pie | En un vehículo |
| :--- | :--- | :--- |
| `W` `A` `S` `D` o flechas | Andar | Conducir |
| `Mayús` | Correr | Turbo |
| `Espacio` | Saltar | Freno de mano, para derrapar |
| `F` | Subir, o robarlo. Sentarte, o entrar en el partido | Bajar |
| `1` a `5` · `Q` | Elegir el arma · la siguiente | |
| `R` | Recargar | |
| Clic | Disparar al puntero, o golpear | Ametralladora (también `J`) |
| Clic derecho | Apuntar por encima del hombro. Con puños o katana, girar la cámara | Cañón (también `K`) |
| Ratón al borde | Girar la cámara, con un arma de fuego en la mano | Mirar hacia ese lado |
| Rueda | Acercar o alejar la cámara | Lo mismo |
| `E` | Golpear | |
| `Intro` | Hablar con el agente, o abrir el tablón | |
| `L` | Latigazo | |
| `H` | | Claxon. En una patrulla, sirena |
| `C` | Personalizar | |
| `Tab` | Enseñar o esconder las teclas | Lo mismo |
| `N` · `M` · `G` o `Esc` | Páramo · sonido · salir | Páramo · sonido · salir |

**En la cancha y en la mesa**

| Tecla | En la cancha | En la mesa |
| :--- | :--- | :--- |
| Clic o `Espacio` | Con el balón, mantén y suelta para tirar | |
| Clic · `Espacio` | Sin el balón, robar · saltar para taponar | |
| `Mayús` + clic | Recreativa: con el balón, despegar para un mate; sin él, empujar | |
| `Q` | Profesional: regate, hacia donde pulses | |
| `E` | Pasar, o pedir el balón (también clic derecho) | Beber |
| `Mayús` | Correr. Junto al aro, mate | |
| `T` | Cambiar de juego | |
| `R` · `B` | | Brindar · llevártelos a la cancha |
| `Intro` | | Hablar con el agente |
| `F` o `Esc` | Dejar el partido | Levantarte |

## Ajustes

**Al arrancar.** Por ejemplo, `npx rsc-city --port 5000 --no-open`.

| Opción | Qué hace |
| :--- | :--- |
| `--port N` | Cambia el puerto. Por defecto, 4317 |
| `--no-open` | No abre el navegador |
| `--no-updates` | Nunca pregunta a npm si hay una versión nueva |
| `--office` | Modo oficina: la ciudad sin el juego |
| `--version` | Dice qué versión es |
| `--help` | Muestra la ayuda |

**Variables de entorno**

| Variable | Por defecto | Para qué |
| :--- | :--- | :--- |
| `RSC_CITY_PORT` | `4317` | El puerto |
| `RSC_CITY_CLAUDE_DIR` | `~/.claude/projects` | Dónde están las sesiones de Claude Code |
| `RSC_CITY_CODEX_DIR` | `~/.codex/sessions` | Dónde están las de Codex |
| `RSC_CITY_COPILOT_DIR` | `~/.copilot/session-state` | Sesiones de Copilot CLI. Respeta `COPILOT_HOME` si no indicas otra ruta |
| `RSC_CITY_HOME_PROJECT` | Desactivado | Nombre del grupo de sesiones iniciadas en tu carpeta personal |
| `RSC_CITY_ANTIGRAVITY_DIR` | `~/.gemini` | Dónde están las de Antigravity: la aplicación, el IDE y `agy` |
| `RSC_CITY_HERMES_DIR` | `~/.hermes` | Dónde están las de Hermes: su base de datos y la de los perfiles |
| `RSC_CITY_DESKTOP_DIRS` | Toda carpeta `Claude*` donde el sistema guarda los datos de las aplicaciones | Las carpetas de tus copias de Claude Desktop, para distinguir las cuentas. Separadas por `:` (`;` en Windows). Vacía: no busca |
| `RSC_CITY_HOME` | `~/.rsc-city` | Dónde guarda la ciudad lo suyo |
| `RSC_CITY_INTERVAL_MS` | `2000` | Cada cuántos milisegundos lee los registros |
| `RSC_CITY_OFFICE` | `0` | Con `1`, lo mismo que `--office` |
| `RSC_CITY_REGISTRY` | `https://registry.npmjs.org` | Dónde busca versiones nuevas, si usas una copia de npm |

**Varias carpetas y WSL.** Para ver las sesiones de Codex de Linux y de Windows en la misma ciudad, sustituye `Alex` por tu usuario de Windows. Usa `:` en Linux, WSL y macOS, y `;` en Windows. Funciona también con `RSC_CITY_CLAUDE_DIR`.

```sh
RSC_CITY_CODEX_DIR="$HOME/.codex/sessions:/mnt/c/Users/Alex/.codex/sessions" RSC_CITY_HOME_PROJECT=Casa npx rsc-city
```

Pon primero la carpeta que usa tu programa local. Si se repite una sesión, gana la primera carpeta que la contiene. Las demás fuentes y Copilot CLI permiten consultar actividad e historial, sin enviar mensajes, asignar tareas ni borrar conversaciones. City lee los eventos locales de Copilot y usa los datos de su espacio de trabajo cuando falta la ruta.

**Casa** mantiene juntas las sesiones iniciadas en tu carpeta personal aunque luego cambien de directorio. Es de solo lectura y City no recorre esa carpeta para contar código. Si omites la variable se mantiene el filtro habitual. La raíz del sistema siempre queda fuera.
**Varias carpetas, un proyecto.** Las copias de trabajo que están lejos de su repositorio, y los agentes auxiliares que trabajan fuera de él, salen como proyectos aparte. Di de quién son en `~/.rsc-city/folders.json`:

```json
{
  "~/tool/workspaces/mi-app": "~/code/mi-app",
  "~/tool/agents/revisor": "~/code/mi-app"
}
```

Cada carpeta cuenta en ese proyecto con todo lo que tiene dentro, incluso después de borrarla. Gana la carpeta más concreta. El proyecto tiene que existir. Puedes editar el archivo con la ciudad abierta.

**Modo oficina.** `npx rsc-city --office` arranca la ciudad para trabajar: sin modo juego, Páramo, látigo ni pistola, y sin sus
botones ni sus teclas. El chat, el tablón, el cerebro, los proyectos y la papelera son los mismos, y quien está libre sigue yendo al
café, a la cancha o al skatepark. La ciudad acaba en la calle que rodea la sede y las casas, sin barrios alrededor. Se elige al arrancar, no en la página. No es un candado: quien arranca la ciudad puede no ponerlo.

**En la dirección**, y se pueden combinar: `http://localhost:4317/?demo&style=mars&hour=22`

| Parámetro | Valores |
| :--- | :--- |
| `demo` | Sede de ejemplo, sin agentes reales |
| `style` | `space`, `urban`, `medieval`, `mars` |
| `hour` | De 0 a 23. Fuerza la hora (no afecta al puerto espacial ni a la rejilla de neón) |
| `lang` | `en`, `es`. El idioma, solo mientras esté en la dirección |
| `life` | `few`, `medium`, `many`. Cuánta gente hay por la calle |

**En el navegador** se recuerdan el idioma, el estilo, los vecinos, los proyectos ocultos, a quién mandaste a casa, el modelo y el modo, tu
personaje y tu récord. Para cambiar la frase del látigo, pega esto en la consola del navegador:

```js
localStorage.setItem('rsc-whip-text', 'Sigue, que ya casi está')
```

**Memoria.** El panel de debajo de «Páramo» enseña lo que ocupa la ciudad. Si tu ordenador va justo, pon **Vecinos: Pocos**. Es lo
que más pesa. La ciudad baja el ritmo en reposo y deja de dibujarse en las pestañas ocultas.
**Gráficos ligeros** reduce la resolución, actualiza las sombras con menos frecuencia y desactiva el resplandor. El navegador recuerda tu elección.

<div align="right"><a href="#arriba">Volver arriba</a></div>

## Cómo funciona por dentro

```
 ~/.claude/projects ─┐                                        ┌─▶ la sede en 3D
                     ├─▶ servidor local ──cada 2 segundos──▶ navegador
 ~/.codex/sessions ──┘        ▲                               │
                              └──── tu mensaje o encargo ◀────┘
                                          │
                                          ▼
         la ventana donde lo tienes abierto, o
         claude -p --resume … / codex exec resume …
```

**Leer.** El servidor mira el final de cada registro y deduce el estado por lo último que pasó:

- Si lo último es una herramienta en marcha, trabaja. El texto de encima dice cuál: «Editando auth.ts», «Terminal: npm test». El servidor habla inglés y la página lo traduce.
- Si su último mensaje acaba en pregunta, o pide aprobar un plan, necesita ayuda.
- Si cerró su turno, ha terminado.
- Si se ha quedado callado a medias, la ciudad pregunta con `claude agents --json` si espera tu permiso. Codex no tiene nada parecido:
  cuando quiere ejecutar algo fuera de su zona segura, la ciudad mira si esa orden ya está en marcha.
- Si no escribe nada en 20 minutos, se da por parado. Con un comando o un subagente pendiente, aguanta 3 horas.

**Escribir.** Si el agente está abierto en una ventana tuya, el mensaje va allí: con `codex queue`, o por un fichero que lee el complemento
de Claude Code. Si no, la ciudad lanza el `claude` o el `codex` que tienes instalado, en la carpeta del agente y con tu sesión.
**Gasta de tu plan o de tu saldo, igual que en la terminal.** Claude Code dice al acabar cuánto ha costado el turno, y lo ves en
el chat.

**Qué sale en la sede**

| | Límite |
| :--- | :--- |
| Proyectos | Hasta 24, con actividad en los últimos 30 días |
| Agentes | Los que han escrito algo en los últimos 3 días |
| Conversación | Entera, se carga al subir. De cada paso, los primeros 100.000 caracteres y 2.000 líneas cambiadas |
| Se ignoran | Sesiones abiertas en tu carpeta personal, en `/tmp` o en `~/.claude` y `~/.codex` |

### Qué guarda, y dónde

| Sitio | Qué hay |
| :--- | :--- |
| `~/.rsc-city/state.json` | Etiquetas, nombres de proyectos, tablones, conversaciones de proyecto, agentes escondidos y datos de las últimas 300 sesiones con las que hablaste desde la ciudad |
| `~/.rsc-city/trash/` | Las sesiones de los agentes borrados. Las que borraste con una versión anterior siguen en `~/.rsc-city/papelera/` |
| `~/.rsc-city/windows/` | El último mensaje para cada ventana de Claude Code y qué fue de él. Lo que nadie toca en 3 días se borra |
| `~/.rsc-city/attachments/` | Una copia de los archivos que adjuntas en el chat, solo para tu usuario. Cada una se borra a los 30 días, la siguiente vez que arranca la ciudad |
| `~/.rsc-city/claude-plugin/` | El complemento de Claude Code, si conectaste tus ventanas |
| `~/.rsc-city/no-updates` | Solo si apagaste el aviso de versiones nuevas |
| Tu navegador | Tus preferencias |

En tus proyectos no escribe nada. Escriben los agentes, cuando tú les mandas algo.

### Recuperar un agente borrado

Borrar mueve su sesión, no la destruye. Todavía no hay botón para deshacerlo:

1. Cierra la ciudad.
2. Abre `~/.rsc-city/state.json` y busca su sesión dentro de `hidden`. En `file` pone de dónde salió (`from`) y dónde está (`to`).
3. Mueve el fichero de `to` a `from`.
4. Borra esa entrada de `hidden` y arranca otra vez.

<div align="right"><a href="#arriba">Volver arriba</a></div>

## Seguridad

Desde la ciudad se dan órdenes a agentes que pueden tocar tu código. Por eso no se puede abrir a la red.

- **Solo escucha en tu ordenador** (`127.0.0.1`), y no hay opción para cambiarlo. Además comprueba que cada conexión venga de él.
- **Rechaza peticiones con otro nombre de servidor.** Así una web maliciosa no puede hacerse pasar por `localhost`.
- **Todo lo que abre un chat o ejecuta algo pide una clave** que cambia en cada arranque y va dentro de la página. Otra web abierta en tu
  navegador no puede leerla.
- **Un archivo que adjuntas se queda en tu ordenador** hasta que un agente lo lee. Entonces va a su fabricante, como el resto de la conversación.
  Claude Code y Antigravity reciben permiso para leer los archivos que adjuntas en esa conversación, y nada más de la carpeta de la ciudad.
- **Un agente solo se lanza dentro de un proyecto que la ciudad ya conoce** por los registros, nunca en una carpeta cualquiera.
- **El texto de los agentes y de las notas no puede ejecutar nada** en la página. Hay una prueba con textos trucados.
- **A npm le pregunta una sola cosa: cuál es la última versión de `rsc-city`.** Lo hace cada vez que la arrancas y
  luego una vez al día, o cada hora mientras npm no conteste. npm ve tu dirección, y nada sobre ti, tus proyectos o tus agentes. Se
  apaga en la página, o arrancando con `--no-updates`.
- **Solo se actualiza cuando pulsas el botón,** a la versión que npm da como última, y sin ejecutar scripts de instalación.
  Ejecuta `npx` por ti, así que npm ve lo mismo que cuando lo escribes tú: tu dirección, tus versiones de npm, Node y sistema, y tu
  cuenta de npm si has iniciado sesión.

- **El complemento no usa la red.** Lee solo los mensajes de su propia ventana, y se los da como si los hubieras mandado desde ella. Un fichero
  mencionado con `@` va como texto normal, así que con un archivo adjunto su ventana puede pedirte permiso para leerlo. Solo se instala cuando pulsas el botón.

Lo que conviene saber:

- **No protege de otro programa de tu ordenador.** Cualquiera que corra en él puede pedir la página, sacar la clave y dar órdenes a tus
  agentes. Los títulos, las tareas del tablón, las rutas y el grafo del cerebro ni siquiera piden clave.
- **No la uses en un ordenador compartido.** Los demás usuarios de esa máquina también llegan a `localhost`.
- **Bypass es bypass.** El agente ejecuta y escribe sin preguntar. La ventana te avisa.
- **Dictar usa el reconocimiento de voz del navegador**, que puede mandar el audio a su fabricante.

**¿Verla desde otro ordenador?** Con un túnel SSH, desde el otro:

```bash
ssh -L 4317:localhost:4317 usuario@tu-ordenador
```

Y abre http://localhost:4317 allí.

## Si algo falla

| Qué pasa | Qué hacer |
| :--- | :--- |
| `dist/ is missing. Run this first: npm run build` | Has clonado el repo y falta compilar: `npm run build` |
| «RSC City is already open» | Ya lo está, y se muestra esa. Para arrancar otra versión, ciérrala antes |
| «Port 4317 is taken by another program» | Elige otro: `npx rsc-city --port 5000` |
| La sede está vacía | Nadie ha trabajado en 3 días, o tienes los proyectos ocultos. Pulsa `P` y «Todos» |
| No sale un agente | Mira si trabaja en tu carpeta personal o en `/tmp`: esas no cuentan |
| «No se pudo lanzar claude» o «codex» | No está en el `PATH` de la terminal desde la que arrancaste. Prueba `claude --version` ahí mismo |
| Un agente espera tu permiso y sale trabajando | Tarda unos segundos en notarlo. Claude Code tiene que conocer `claude agents --json`. De Codex solo se sabe cuando pide salir de su zona segura, y no en Windows |
| Lo que escribes desde la ciudad no sale en su ventana | En Claude Code, pulsa **Conectar mis ventanas** en su chat y escribe `/reload-plugins` en esa ventana. Si lo paraste allí con `Esc`, escribe algo en ella primero |
| La tarjeta te da un comando en vez del botón | Esta copia no la arrancaste con `npx`: puede ser un clon con cambios tuyos, así que la ciudad no la toca |
| Has actualizado y sigue igual | Cierra la antigua, arráncala con `npx rsc-city@latest` y recarga la página |
| Va lento o gasta mucha memoria | Vecinos: Pocos, y oculta proyectos |
| No deja dictar | Usa Chrome o Edge y dale permiso al micrófono |

**Dónde está probada.** Se desarrolla y se usa en macOS. Las pruebas del servidor pasan también en Linux. En Windows no se ha
probado.

<div align="right"><a href="#arriba">Volver arriba</a></div>

## Desarrollo

Para tocar el código hace falta Node.js 20.19 o posterior (de la rama 22, 22.12 o posterior).

```bash
git clone https://github.com/ericrisco/rsc-city.git
cd rsc-city
npm install
npm run dev     # http://localhost:4318, con recarga al guardar
npm test        # compila y pasa las pruebas
npm run build   # deja la versión final en dist/
npm start       # sirve esa versión
npm run site    # pone la demo en site/demo, para la web de site/
```

Las pruebas arrancan el servidor de verdad con carpetas temporales y un `claude` falso. No tocan tus agentes. Se pasan solas en
cada pull request.

El servidor no tiene dependencias. La página solo usa [three.js](https://threejs.org) y [lucide](https://lucide.dev).

<details>
<summary><strong>Mapa del código</strong></summary>

<br/>

| Fichero | Qué hace |
| :--- | :--- |
| **`server/`** | |
| `index.mjs` | Arranca, sirve la página y abre el navegador |
| `api.mjs` | La API: estado, eventos y acciones con clave |
| `collect.mjs` | Lee los registros y deduce proyectos, agentes y estados |
| `accounts.mjs` | De qué cuenta de Claude es cada sesión |
| `gist.mjs` | Resume lo que dice un agente para las notificaciones |
| `antigravity.mjs` | Dónde guarda Antigravity sus conversaciones, qué dicen sus líneas y dónde está `agy` |
| `hermes.mjs` | Dónde Hermes guarda sus conversaciones, en solo lectura, y qué dicen sus filas |
| `agents.mjs` | Lanza un agente, lo para, lo borra; sus skills y MCPs |
| `history.mjs` | Su conversación, por páginas, y qué ejecutó, respondió y cambió cada paso |
| `windows.mjs`, `inbox/` | Lleva tu mensaje a la ventana que tienes abierta, y el complemento de Claude Code |
| `attach.mjs` | Los archivos que adjuntas: su copia y cómo se le dice a cada programa |
| `live.mjs` | Qué sesiones están abiertas y cuáles esperan tu permiso |
| `env.mjs` | Un entorno limpio para lo que lanza |
| `tasks.mjs` | Tablones, encargos y colas |
| `coordination.mjs`, `coordination-protocol.mjs`, `team-turn.mjs` | Encargos del equipo, turnos y revisión |
| `code.mjs` | Cuenta las líneas de código |
| `brain.mjs` | Lee la wiki y monta el grafo |
| `office.mjs` | Si la ciudad arranca sin el juego |
| `state.mjs` | La clave de cada arranque y `~/.rsc-city` |
| `update.mjs` | Pregunta a npm por la última versión y cambia a ella |
| **`src/`** | |
| `main.js` | La escena, la cámara y el paso de estados a animaciones |
| `hq/` | La sede: plano, muebles, cancha, pantallas y colores |
| `copies.js` | Las copias de trabajo: su color y quién se sienta dónde |
| `accounts.js` | Las cuentas de Claude: su color, el filtro y la pregunta antes de escribir a otra |
| `crew.js` | Dónde va cada agente y su nombre flotante |
| `ui.js`, `modals.js` | Paneles, chat, proyectos y ficha de nota |
| `chatlog.js`, `attach.js` | La conversación del chat, con sus pasos, y los archivos que adjuntas |
| `i18n.js`, `i18n/es.js` | El idioma y el catálogo español |
| `markdown.js` | Pinta el texto de agentes y notas sin que pueda ejecutar nada |
| `board.js`, `tasks.js`, `tags.js` | Tablón, etiquetas y nombres de proyectos |
| `coordination.js`, `coordination.css` | Conversación del proyecto |
| `basement.js` | La sala del cerebro |
| `themes/` | Los seis estilos y el Páramo |
| `sky.js` | El cielo de cada estilo, fijo al mundo |
| `city.js`, `districts.js`, `life.js` | Calles, barrios y vecinos |
| `person.js`, `people/` | Personas animadas |
| `skate/` | El skatepark: su forma, cómo se mueve una tabla, los trucos, cómo patinan los agentes y lo que ves |
| `giants/` | Los dos gigantes: cuándo vienen, cómo va la pelea y sus modelos |
| `fly/` | El helipuerto: cómo se mueve un aparato en el aire, y el helicóptero, la nave, el convertiplano y el dragón |
| `office.js` | El modo oficina, visto desde la página |
| `play.js`, `play/` | Modo juego: armas, conducción, policía, tráfico y bandas |
| `world.js`, `world/` | Terreno sin fin. Lo usa el Páramo |
| `whip.js`, `kill.js` | Látigo y pistola |
| `gpu.js`, `merge.js`, `mem.js` | Memoria y rendimiento |
| `demo.js` | La sede de ejemplo |

Con `npm run dev` hay dos páginas más: `/lineup.html?focus=urban`, una galería de personas y vehículos, y `/world.html?theme=mars`,
el terreno exterior.

</details>

<details>
<summary><strong>La API local</strong></summary>

<br/>

Es interna y puede cambiar. Las rutas con clave piden la cabecera `x-rsc-token`.

| Ruta | Clave | Qué hace |
| :--- | :---: | :--- |
| `GET /api/state` | | Proyectos, agentes y tablones |
| `GET /api/events` | | Lo mismo en directo (SSE) |
| `GET /api/brain?project=` | | El grafo de la wiki |
| `GET /api/note?project=&id=` | Sí | Una nota entera |
| `GET /api/agent?provider=&id=` | Sí | Conversación, skills y MCPs |
| `GET /api/agent/older?provider=&id=&before=` | Sí | Los mensajes anteriores a un punto |
| `GET /api/agent/step?provider=&id=&step=&at=` | Sí | Qué ejecutó, respondió y cambió un paso |
| `GET /api/project/caps?project=&provider=` | Sí | Skills y MCPs para un agente nuevo |
| `POST /api/attach?name=` | Sí | Guarda un archivo para un mensaje; el cuerpo es el archivo |
| `GET /api/attach?id=&name=` | Sí | Ese archivo |
| `POST /api/agent/send` | Sí | Manda un mensaje; responde por líneas JSON |
| `POST /api/inbox/install` | Sí | Instala el complemento en Claude Code |
| `POST /api/inbox/update` | Sí | Lo actualiza al que trae esta ciudad |
| `POST /api/agent/stop` | Sí | Para a un agente lanzado desde la ciudad |
| `POST /api/agent/tag` | Sí | Pone su etiqueta |
| `POST /api/agent/delete` | Sí | Lo mueve a la papelera |
| `POST /api/agent/restore` | Sí | Lo recupera |
| `GET /api/trash` | Sí | Agentes escondidos o borrados |
| `POST /api/task` | Sí | Tarjetas: `add`, `edit`, `move`, `delete`, `start` |
| `GET /api/coordination?project=`, `POST /api/coordination` | Sí | Historial y acciones (`select`, `start`, `reply`, `cancel`) |
| `POST /api/project/name` | Sí | Pone el nombre de un proyecto en la ciudad |
| `POST /api/open` | Sí | Abre la carpeta en VS Code, la terminal o el Finder |
| `GET /api/mem` | Sí | Memoria del servidor y del ordenador |
| `GET /api/update` | Sí | Esta versión, la última y lo que trae |
| `POST /api/update` | Sí | `start`, `now`, `cancel`, `on`, `off` |

</details>

**Si vas a tocar algo:**

- El código, los comentarios y los textos se escriben en inglés. Cada texto de la página pasa por `say('…')` y lleva su traducción en
  `src/i18n/es.js`. Las pruebas avisan si falta una, si sobra o si queda español fuera del catálogo.
- Los agentes son personas, nunca robots.
- En la interfaz, iconos dibujados con `icon()`, nunca emojis.
- Un cambio visual se mira en los seis estilos.
- La pausa de 8 segundos de la cola y su freno tras un fallo se quedan: evitan gastar en cadena.

**Para publicar una versión:** en la pull request, `npm version X.Y.Z --no-git-tag-version`, su sección en
[CHANGELOG.md](CHANGELOG.md), en inglés, y sus `news` en `package.json`, en inglés y en español: lo que dice la tarjeta de la ciudad. Las pruebas comprueban que los números coinciden. Con las pruebas en verde, se fusiona y
se crea en GitHub una versión con etiqueta `vX.Y.Z` en `main` y esa sección. El [flujo de publicación](.github/workflows/release.yml) publica entonces
esa versión en npm, sin clave y firmada con su origen, y la [web](https://ericrisco.github.io/rsc-city/es/) con su demo. Para la web sola: `gh workflow run release`.

## La familia rsc

| Proyecto | Qué es |
| :--- | :--- |
| **[rsc harness](https://github.com/ericrisco/rsc-harness)** | Prepara tu proyecto para trabajar con agentes: skills, método y la wiki en `02-DOCS/`. Es lo que ves al bajar al cerebro |
| **[rsc-brain](https://github.com/ericrisco/rsc-brain)** | La memoria que comparten varios agentes y personas, en tu servidor. La ciudad no se conecta a él |
| **rsc-factory** | En beta privada |
| **RSC City** | Este repositorio. Funciona sin los demás |

## Créditos

- Personas: *Ultimate Modular Men* y *Ultimate Modular Women*, de [Quaternius](https://quaternius.com), CC0.
- Gafas y maleta: *Mini Characters*, de [Kenney](https://kenney.nl), CC0.
- Iconos: [lucide](https://lucide.dev).

Claude y Claude Code son marcas de Anthropic; Codex y ChatGPT, de OpenAI; Antigravity y Gemini, de Google. Este proyecto no está afiliado a ninguna de ellas.

## Licencia

MIT. Mira [LICENSE](LICENSE).

<div align="center">
<br/>
<sub><strong>RSC City</strong>. Tus agentes, a la vista.</sub>
<br/><br/>
<a href="#arriba">Volver arriba</a>
</div>
