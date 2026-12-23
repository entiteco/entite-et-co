// Remplace `elkjs/lib/elk.bundled.js` (alias dans astro.config.mjs), importé par Mermaid pour placer les entités.
// Même algorithme, mais le moteur (~1,5 Mo) est un vrai Web Worker : téléchargé à la demande,
// il n'est plus analysé ni exécuté sur le thread principal.
import ElkApi, { type ElkLayoutArguments, type ElkNode } from 'elkjs/lib/elk-api.js';
import workerUrl from 'elkjs/lib/elk-worker.min.js?worker&url';

type Data = Record<string, unknown>;

const isPlain = (value: unknown): value is Data =>
  typeof value === 'object' && value !== null && Object.getPrototypeOf(value) === Object.prototype;

/** Copie limitée aux données : Mermaid attache au graphe des fonctions et des nœuds DOM, non transférables à un worker. */
const toData = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(toData);
  if (isPlain(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, toData(item)]));
  return typeof value === 'function' || typeof value === 'object' ? undefined : value;
};

/** Reporte le résultat dans le graphe d'origine : hors worker, ELK le modifie sur place et Mermaid s'appuie dessus. */
const mergeInto = (target: Data | unknown[], result: Data | unknown[]): void => {
  const destination = target as Data;
  for (const [key, value] of Object.entries(result)) {
    if (value === undefined) continue;
    const current = destination[key];
    if ((Array.isArray(value) && Array.isArray(current)) || (isPlain(value) && isPlain(current))) {
      mergeInto(current, value);
    } else {
      destination[key] = value;
    }
  }
};

export default class ElkWebWorker extends ElkApi {
  readonly #failure: Promise<never>;

  constructor() {
    const worker = new Worker(workerUrl, { type: 'module' });
    super({ workerFactory: () => worker });
    // Sans cela, un worker introuvable laisserait le diagramme en chargement indéfiniment.
    this.#failure = new Promise((_, reject) => {
      worker.addEventListener('error', (event) => reject(new Error(event.message || 'ELK worker failed to load')));
    });
    this.#failure.catch(() => {});
  }

  /** Mermaid crée une instance par diagramme et n'appelle `layout` qu'une fois : le worker est libéré ensuite. */
  override async layout(graph: ElkNode, args?: ElkLayoutArguments): Promise<ElkNode> {
    try {
      const result = await Promise.race([super.layout(toData(graph) as ElkNode, args), this.#failure]);
      mergeInto(graph as unknown as Data, result as unknown as Data);
      return graph;
    } finally {
      this.terminateWorker();
    }
  }
}
