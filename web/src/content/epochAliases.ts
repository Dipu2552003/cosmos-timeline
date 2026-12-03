/** Extra search terms for epochs (abbreviations and common names). */
export const EPOCH_ALIASES: Readonly<Record<string, readonly string[]>> = {
  inflation: ['big bang', 'inflationary epoch'],
  electroweak: ['electroweak epoch', 'higgs'],
  'quark-hadron': ['qcd transition', 'quark epoch', 'hadron epoch'],
  'neutrino-decoupling': ['neutrino background'],
  nucleosynthesis: ['bbn', 'primordial nucleosynthesis', 'helium formation'],
  equality: ['matter radiation equality'],
  recombination: ['cmb', 'cosmic microwave background', 'last scattering', 'decoupling'],
  'dark-ages': ['cosmic dark ages'],
  'first-stars': ['population iii', 'pop iii', 'cosmic dawn'],
  reionization: ['epoch of reionization', 'eor'],
  'cosmic-noon': ['peak star formation', 'star formation peak'],
  'solar-system': ['sun forms', 'birth of the sun', 'earth forms'],
  today: ['now', 'present'],
};
