/** Small DOM helpers. Text always goes through textContent, never innerHTML. */

export function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing element #${id}`);
  return element as T;
}

type Child = Node | string | null;

interface Props {
  class?: string;
  onclick?: () => void;
  attrs?: Record<string, string>;
}

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (props.class) element.className = props.class;
  if (props.onclick) element.addEventListener('click', props.onclick);
  for (const [name, value] of Object.entries(props.attrs ?? {})) element.setAttribute(name, value);
  element.append(...children.filter((child) => child !== null));
  return element;
}

export function onClick(id: string, handler: () => void): void {
  byId(id).addEventListener('click', handler);
}

const SVG = 'http://www.w3.org/2000/svg';

/** Square button showing a stroked 24 x 24 icon, named for screen readers. */
export function iconButton(name: string, path: string, onclick: () => void): HTMLButtonElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'size-6 fill-none stroke-current stroke-2');
  svg.setAttribute('aria-hidden', 'true');
  const shape = document.createElementNS(SVG, 'path');
  shape.setAttribute('d', path);
  shape.setAttribute('stroke-linecap', 'round');
  shape.setAttribute('stroke-linejoin', 'round');
  svg.append(shape);

  const element = h('button', { class: 'btn w-12 px-0', onclick, attrs: { type: 'button' } });
  element.setAttribute('aria-label', name);
  element.append(svg);
  return element;
}
