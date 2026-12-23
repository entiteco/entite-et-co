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

export function button(label: string, className: string, onclick: () => void): HTMLButtonElement {
  return h('button', { class: className, onclick, attrs: { type: 'button' } }, label);
}
