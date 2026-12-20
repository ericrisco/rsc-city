# Agent City

Una ciudad 3D low poly donde ves trabajar en directo a tus agentes de **Claude Code** y **Codex** (ChatGPT) en tu ordenador.

- **Un edificio por proyecto.** La carpeta en la que trabaja el agente decide el edificio. Cuanto más trabajo haya habido en los últimos 30 días (sesiones, volumen y commits), más grande es el edificio.
- **Entra en el edificio.** Haz clic en él: la tapa se abre como la de una caja y ves la oficina con sus mesas, el café, el sofá y las plantas.
- **Cada agente es una persona** con el logo de Claude o de OpenAI:
  - 🔵 **Trabajando:** teclea en su mesa, y encima pone qué hace («Editando auth.ts»).
  - 🔴 **Necesita ayuda:** levanta la mano. Te ha hecho una pregunta, espera tu permiso o espera que apruebes su plan.
  - 🟢 **Ha terminado:** levanta la mano y se queda en su mesa.
  - 🏠 **8 h sin actividad:** sale del edificio y camina hasta su casa, en el barrio residencial.
- Los **subagentes** se sientan al lado mientras trabajan.
- Día y noche según tu hora, y coches por las calles.

## Arrancar

```bash
npm install
npm run build
npm start          # abre http://localhost:4317
```

En desarrollo: `npm run dev` (http://localhost:4318).

Modo demo, sin agentes reales: `http://localhost:4317/?demo`. Para forzar una hora: `?hour=22`.

## Cómo sabe lo que hace cada agente

Lee, **sin modificar nada**, los registros que ya escriben los dos programas:

| Programa | Dónde |
| --- | --- |
| Claude Code | `~/.claude/projects/<carpeta>/<sesión>.jsonl` (y `subagents/`) |
| Codex | `~/.codex/sessions/AAAA/MM/DD/*.jsonl` |

El servidor solo escucha en `127.0.0.1`: tus sesiones no salen de tu ordenador.

Variables opcionales: `AGENT_CITY_PORT`, `AGENT_CITY_CLAUDE_DIR`, `AGENT_CITY_CODEX_DIR`, `AGENT_CITY_INTERVAL_MS`.

## Estructura

```
server/collect.mjs   lee los registros → proyectos y agentes con estado
server/api.mjs       /api/state y /api/events (SSE cada 2 s)
server/index.mjs     servidor local (npx agent-city)
src/city.js          isla, calles, parques, casas, coches
src/building.js      edificio, oficina y tapa que se abre
src/person.js        personas low poly y sus posturas
src/main.js          escena, cámara, estados → animaciones
src/ui.js            paneles y avisos
src/demo.js          ciudad de ejemplo
```

Hecho con [three.js](https://threejs.org) y Vite.
