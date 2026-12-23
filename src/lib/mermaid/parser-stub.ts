// Remplace `@mermaid-js/parser` (alias dans astro.config.mjs) : ~630 ko utilisés uniquement par les diagrammes
// pie, gitGraph, architecture, packet, radar, treemap, railroad, wardley… Le site n'affiche que des `erDiagram`,
// qui ont leur propre parseur. Pour utiliser l'un de ces types, supprimer l'alias.
const unavailable = (): never => {
  throw new Error('Type de diagramme Mermaid désactivé : retirer l’alias `@mermaid-js/parser` dans astro.config.mjs.');
};

export class MermaidParseError extends Error {}
export const parse = unavailable;
export const isEmResetFrame = unavailable;
export const createRailroadServices = unavailable;
export const createRailroadAbnfServices = unavailable;
export const createRailroadEbnfServices = unavailable;
export const createRailroadPegServices = unavailable;
