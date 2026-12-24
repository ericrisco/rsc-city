// The programs whose agents live in the city: how they are called and what logo they wear. Names are the same in every language.
export const PROVIDERS = {
  claude: { name: 'Claude Code', logo: 'logos/claude.png', color: 0xd97757 },
  codex: { name: 'Codex', logo: 'logos/openai.svg', color: 0x10a37f },
  antigravity: { name: 'Antigravity', logo: 'logos/antigravity.png', color: 0x6d5dfc },
};
export const providerOf = (p) => PROVIDERS[p] || PROVIDERS.claude;
export const logo = (p) => providerOf(p).logo;
