// What the programs launched from here find in their environment.
import path from 'node:path';

// What the city launches carries this, so that its plugin does not take it for a window of yours (inbox/).
export const LAUNCHED = 'RSC_CITY_LAUNCHED';
delete process.env[LAUNCHED]; // an agent launched by one city may start another

// The city may have been started by an agent, or by npx: what those left in the environment is about them, and the agents
// launched from here would believe they are inside that session. Only what is known to be theirs is taken out, by name:
// anything else may be a setting or a protection of yours.
const OF_THE_SESSION = /^(CLAUDECODE|CLAUDE_(PID|EFFORT|JOB_DIR|AGENT_SDK_VERSION)|CLAUDE_CODE_(ENTRYPOINT|BRIDGE_SESSION_ID|EXECPATH|SSE_PORT|EMIT_STARTUP_TIMING|STARTUP_FAILURE_RESULTS|(SESSION|CHILD|MESSAGING|HOST|STARTER)_.*)|AI_AGENT|CODEX_(SANDBOX.*|THREAD_ID|INTERNAL_.*|MANAGED_.*))$/;
const OF_NPM = /^(npm_(lifecycle|package)_.*|npm_(command|execpath|node_execpath)|npm_config_(prefix|local_prefix|global_prefix|globalconfig|yes|init_module|node_gyp|noproxy|npm_version|user_agent)|INIT_CWD)$/;
const NPM_BIN = /(node_modules[\\/]\.bin|node-gyp-bin)[\\/]?$/; // folders it puts at the front of the PATH
export function cleanEnv(env = process.env) {
  const byNpm = 'npm_command' in env || 'npm_lifecycle_event' in env;
  const out = Object.fromEntries(Object.entries(env).filter(([k]) => !OF_THE_SESSION.test(k) && !(byNpm && OF_NPM.test(k))));
  const key = Object.keys(out).find((k) => k.toUpperCase() === 'PATH');
  if (byNpm && key) {
    const dirs = out[key].split(path.delimiter);
    while (dirs.length > 1 && NPM_BIN.test(dirs[0])) dirs.shift();
    out[key] = dirs.join(path.delimiter);
  }
  return out;
}
