export interface SpeciesArt {
  body: string;
  belly: string;
  fin: string;
  accent: string;
  pattern: 'plain' | 'horizontal' | 'vertical' | 'tail' | 'nose' | 'gradient';
  shape: 'round' | 'slender' | 'deep' | 'flowing';
}

export const SPECIES_ART: Record<string, SpeciesArt> = {
  goldfish: { body: '#f48c25', belly: '#fff2cf', fin: '#ffaf4a', accent: '#e4521b', pattern: 'gradient', shape: 'flowing' },
  guppy: { body: '#7ba7ab', belly: '#e4ece6', fin: '#f76e52', accent: '#2cbec2', pattern: 'tail', shape: 'flowing' },
  neonTetra: { body: '#cfdce3', belly: '#f05248', fin: '#dbe8e4', accent: '#1ee6e0', pattern: 'horizontal', shape: 'slender' },
  cardinalTetra: { body: '#bfd6d8', belly: '#ea3f44', fin: '#e2ece8', accent: '#19c5d8', pattern: 'horizontal', shape: 'slender' },
  redNoseTetra: { body: '#d8ddd3', belly: '#f3f1e2', fin: '#e8e4d3', accent: '#e84338', pattern: 'nose', shape: 'slender' },
  zebraDanio: { body: '#dfd8ba', belly: '#f7f4e2', fin: '#e2dac0', accent: '#334d73', pattern: 'horizontal', shape: 'slender' },
  tigerBarb: { body: '#eba744', belly: '#fae0a2', fin: '#e65b35', accent: '#25302d', pattern: 'vertical', shape: 'deep' },
  blackSkirtTetra: { body: '#9fa7a4', belly: '#d9ded6', fin: '#363f40', accent: '#536264', pattern: 'gradient', shape: 'deep' },
  molly: { body: '#374147', belly: '#899694', fin: '#5b6d6c', accent: '#cdd8cd', pattern: 'plain', shape: 'round' },
  platy: { body: '#f27842', belly: '#fbd09c', fin: '#ec5834', accent: '#ffdfa8', pattern: 'tail', shape: 'round' },
  swordtail: { body: '#ea5d38', belly: '#fac189', fin: '#eb6534', accent: '#7bc49d', pattern: 'gradient', shape: 'slender' },
  betta: { body: '#246691', belly: '#3f83a8', fin: '#c43e61', accent: '#48d1d4', pattern: 'gradient', shape: 'flowing' },
};
