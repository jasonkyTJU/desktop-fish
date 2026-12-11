export interface SpeciesArt {
  body: string;
  belly: string;
  fin: string;
  accent: string;
  pattern: 'plain' | 'horizontal' | 'vertical' | 'tail' | 'nose' | 'gradient';
  shape: 'round' | 'slender' | 'deep' | 'flowing';
}

export const SPECIES_ART: Record<string, SpeciesArt> = {
  goldfish: { body: '#f2a128', belly: '#ffe1a0', fin: '#ed8c32', accent: '#f7be48', pattern: 'gradient', shape: 'flowing' },
  guppy: { body: '#92b9b6', belly: '#d5ded0', fin: '#ef7454', accent: '#2e8d8d', pattern: 'tail', shape: 'flowing' },
  neonTetra: { body: '#dce7dc', belly: '#ef6959', fin: '#c7d8ce', accent: '#2ddbd0', pattern: 'horizontal', shape: 'slender' },
  cardinalTetra: { body: '#c5dfd7', belly: '#ee5351', fin: '#d4e3d8', accent: '#25bac5', pattern: 'horizontal', shape: 'slender' },
  redNoseTetra: { body: '#d3d7c9', belly: '#e9e6ce', fin: '#ddd9c6', accent: '#e45849', pattern: 'nose', shape: 'slender' },
  zebraDanio: { body: '#d9d9ba', belly: '#efebd4', fin: '#d4ccaa', accent: '#526887', pattern: 'horizontal', shape: 'slender' },
  tigerBarb: { body: '#e6ad4d', belly: '#efcf8a', fin: '#de7447', accent: '#384441', pattern: 'vertical', shape: 'deep' },
  blackSkirtTetra: { body: '#a5aaa2', belly: '#d4d5c6', fin: '#454e4c', accent: '#667875', pattern: 'gradient', shape: 'deep' },
  molly: { body: '#586c6b', belly: '#99a49a', fin: '#758c84', accent: '#d0d8c5', pattern: 'plain', shape: 'round' },
  platy: { body: '#ee8851', belly: '#f5b06d', fin: '#e76842', accent: '#f8d49b', pattern: 'tail', shape: 'round' },
  swordtail: { body: '#e86d43', belly: '#f4b276', fin: '#e16c3b', accent: '#8eb69b', pattern: 'gradient', shape: 'slender' },
  betta: { body: '#357f9e', belly: '#4f91a7', fin: '#b44861', accent: '#65c3be', pattern: 'gradient', shape: 'flowing' },
};
