import React, {
  cloneElement,
  createContext,
  useCallback,
  useContext,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactElement,
  type ReactNode,
} from "react";
import { createPortal, flushSync } from "react-dom";
import { Link } from "react-router";
import {
  signal,
  computed,
  effect,
  untracked,
  type Signal,
} from "@preact/signals-react";
import { useSignals } from "@preact/signals-react/runtime";

export const state = signal;
export const derived = computed;
export const untrack = untracked;
export type Snippet<Args extends unknown[] = []> = (...args: Args) => ReactNode;
export type ComponentHandle = Record<string, (...args: any[]) => unknown>;
type Cleanup = () => void;
type Mount = () => void | Cleanup | Promise<void | Cleanup>;
type Instance = { render: () => ReactNode; exposed: object };

/** A component's service subscriptions belong to its committed React lifecycle. */
class Scope {
  mounts: Mount[] = [];
  destroys: Cleanup[] = [];
  effects: (() => void | Cleanup)[] = [];
  private refs = new Map<
    number,
    {
      handlers: ((node: any) => void | Cleanup)[];
      callback: (node: any) => void;
    }
  >();

  ref(key: number, ...handlers: ((node: any) => void | Cleanup)[]) {
    let entry = this.refs.get(key);
    if (!entry) {
      let cleanups: Cleanup[] = [];
      entry = {
        handlers,
        callback: (node) => {
          cleanups.forEach((cleanup) => cleanup());
          cleanups = [];
          for (const handler of entry!.handlers) {
            const cleanup = handler(node);
            if (typeof cleanup === "function") cleanups.push(cleanup);
          }
        },
      };
      this.refs.set(key, entry);
    }
    entry.handlers = handlers;
    return entry.callback;
  }

  mount() {
    let active = true;
    const cleanups: Cleanup[] = [];
    const previous = initializingScope;
    initializingScope = this;
    try {
      for (const callback of this.mounts) {
        const result = untracked(callback);
        if (result instanceof Promise) {
          void result
            .then((cleanup) => {
              if (typeof cleanup === "function") {
                if (active) cleanups.push(cleanup);
                else cleanup();
              }
            })
            .catch((error) =>
              console.error("Component initialization failed:", error),
            );
        } else if (typeof result === "function") cleanups.push(result);
      }
      for (const callback of this.effects) cleanups.push(effect(callback));
    } finally {
      initializingScope = previous;
    }
    return () => {
      active = false;
      cleanups.reverse().forEach((cleanup) => cleanup());
      this.destroys.forEach((cleanup) => cleanup());
    };
  }
}
let initializingScope: Scope | null = null;

export function onMount(callback: Mount) {
  if (!initializingScope)
    throw new Error(
      "onMount must be registered during component initialization",
    );
  initializingScope.mounts.push(callback);
}
export function onDestroy(callback: Cleanup) {
  if (!initializingScope)
    throw new Error(
      "onDestroy must be registered during component initialization",
    );
  initializingScope.destroys.push(callback);
}
export function reactiveEffect(callback: () => void | Cleanup) {
  if (!initializingScope)
    throw new Error(
      "Effects must be registered during component initialization",
    );
  initializingScope.effects.push(callback);
}

/** Props remain current inside long-lived audio, pointer, and native callbacks. */
export function prop<T>(
  props: Signal<any>,
  key: string,
  fallback: T | undefined,
  bound = false,
): { value: T } {
  const local = signal(fallback);
  const value = computed(
    () =>
      (props.value[key] === undefined ? local.value : props.value[key]) as T,
  );
  return {
    get value() {
      return value.value;
    },
    set value(next: T) {
      if (Object.is(local.peek(), next)) return;
      local.value = next;
      if (bound)
        props.peek()[`on${key[0].toUpperCase()}${key.slice(1)}Change`]?.(next);
    },
  };
}

export function useComponent<P extends object>(
  incoming: P,
  initialize: (props: Signal<P>, scope: Scope) => Instance,
): ReactNode {
  const ref = useRef<{
    props: Signal<P>;
    scope: Scope;
    instance: Instance;
  } | null>(null);
  if (!ref.current) {
    const scope = new Scope();
    const props = signal(incoming);
    const previous = initializingScope;
    initializingScope = scope;
    try {
      ref.current = {
        props,
        scope,
        instance: untracked(() => initialize(props, scope)),
      };
    } finally {
      initializingScope = previous;
    }
  }
  const component = ref.current;
  const previous = component.props.peek();
  const keys = Object.keys(incoming) as (keyof P)[];
  useLayoutEffect(() => {
    if (
      keys.length !== Object.keys(previous).length ||
      keys.some((key) => !Object.is(previous[key], incoming[key]))
    ) {
      component.props.value = incoming;
    }
  });
  useLayoutEffect(() => component.scope.mount(), [component]);
  useImperativeHandle(
    (incoming as { ref?: React.Ref<object> }).ref,
    () => component.instance.exposed,
    [component],
  );
  const tracker = useSignals(1);
  try {
    return component.instance.render();
  } finally {
    tracker.f();
  }
}

export function tick(): Promise<void> {
  return new Promise((resolve) =>
    queueMicrotask(() => {
      flushSync(() => {});
      resolve();
    }),
  );
}

/** React events have the same target/currentTarget contract as the original handlers. */
export function eventHandler(handler: ((event: any) => unknown) | undefined) {
  return handler ? (event: any) => handler(event) : undefined;
}
export function textValue(value: unknown) {
  return value == null ? "" : String(value);
}
export function styleObject(
  style: string | CSSProperties | undefined,
): CSSProperties {
  if (!style) return {};
  if (typeof style === "object") return style;
  const result: Record<string, string> = {};
  for (const declaration of style.split(";")) {
    const colon = declaration.indexOf(":");
    if (colon === -1) continue;
    const key = declaration.slice(0, colon).trim();
    result[
      key.startsWith("--")
        ? key
        : key.replace(/-([a-z])/g, (_, c) => c.toUpperCase())
    ] = declaration.slice(colon + 1).trim();
  }
  return result;
}
export function elementRef(
  node: HTMLElement | null,
  dimension: "clientWidth" | "clientHeight" | "offsetWidth" | "offsetHeight",
  update: (value: number) => void,
) {
  if (!node) return;
  const sync = () => update(node[dimension]);
  sync();
  const observer = new ResizeObserver(sync);
  observer.observe(node);
  return () => observer.disconnect();
}
export function WindowBinding({
  innerWidthChange,
}: {
  innerWidthChange: (value: number) => void;
}) {
  useLayoutEffect(() => {
    const update = () => innerWidthChange(window.innerWidth);
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [innerWidthChange]);
  return null;
}
export function Portal({ children }: { children: ReactNode }) {
  return createPortal(children, document.body);
}
export function Anchor(props: React.AnchorHTMLAttributes<HTMLAnchorElement>) {
  const { href, ...rest } = props;
  if (
    href?.startsWith("/") &&
    !href.startsWith("//") &&
    !href.startsWith("/api/") &&
    !props.download &&
    !props.target
  )
    return <Link {...rest} to={href} />;
  return <a {...props} />;
}
const Exiting = createContext(false);
export function Presence({
  present,
  render,
}: {
  present: boolean;
  render: () => ReactNode;
}) {
  const [retained, setRetained] = useState(present);
  const last = useRef<ReactNode>(null);
  const tracker = useSignals(1);
  try {
    if (present) last.current = render();
  } finally {
    tracker.f();
  }
  useLayoutEffect(() => {
    if (present) {
      setRetained(true);
      return;
    }
    let duration = 0;
    function visit(node: ReactNode) {
      React.Children.forEach(node, (child) => {
        if (
          !React.isValidElement<{
            options?: { duration?: number };
            children?: ReactNode;
          }>(child)
        )
          return;
        if (child.type === Transition)
          duration = Math.max(duration, child.props.options?.duration ?? 400);
        visit(child.props.children);
      });
    }
    visit(last.current);
    const timer = setTimeout(() => setRetained(false), duration);
    return () => clearTimeout(timer);
  }, [present]);
  return present || retained ? (
    <Exiting.Provider value={!present}>{last.current}</Exiting.Provider>
  ) : null;
}

/** Match the original cubic-out scale and slide animations, including exits. */
export function Transition({
  children,
  kind,
  options,
}: {
  children: ReactElement<any>;
  kind: string;
  options: { duration?: number; start?: number };
}) {
  const node = useRef<HTMLElement | null>(null);
  const exiting = useContext(Exiting);
  const childRef = children.props.ref;
  const ref = useCallback(
    (element: HTMLElement | null) => {
      node.current = element;
      if (typeof childRef === "function") childRef(element);
      else if (childRef) childRef.current = element;
    },
    [childRef],
  );
  useLayoutEffect(() => {
    const element = node.current;
    if (!element) return;
    const style = getComputedStyle(element);
    const originalOverflow = element.style.overflow;
    const frames: Keyframe[] = [];
    const transform = style.transform === "none" ? "" : style.transform;
    for (let step = 0; step <= 40; step++) {
      const progress = step / 40;
      const t = 1 - (1 - progress) ** 3;
      if (kind === "scale")
        frames.push({
          offset: progress,
          opacity: t * Number(style.opacity),
          transform: `${transform} scale(${(options.start ?? 0) + (1 - (options.start ?? 0)) * t})`,
        });
      else {
        const frame: Record<string, string | number> = {
          offset: progress,
          opacity: Math.min(t * 20, 1) * Number(style.opacity),
          minHeight: "0px",
        };
        for (const property of [
          "height",
          "paddingTop",
          "paddingBottom",
          "marginTop",
          "marginBottom",
          "borderTopWidth",
          "borderBottomWidth",
        ] as const)
          frame[property] = `${t * (parseFloat(style[property]) || 0)}px`;
        frames.push(frame);
      }
    }
    if (kind === "slide") element.style.overflow = "hidden";
    const animation = element.animate(frames, {
      duration: options.duration ?? 400,
      direction: exiting ? "reverse" : "normal",
      fill: exiting ? "forwards" : "none",
    });
    animation.onfinish = () => {
      if (!exiting) element.style.overflow = originalOverflow;
    };
    return () => {
      animation.cancel();
      element.style.overflow = originalOverflow;
    };
  }, [exiting]);
  return cloneElement(children, { ref });
}

/** Keep native change-on-commit semantics while bound fields update on input. */
type InputProps = Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "onChange" | "ref"
> & {
  as?: "input" | "textarea";
  rows?: number;
  cols?: number;
  onChange?: (event: any) => unknown;
  onNativeChange?: (event: any) => unknown;
  ref?: React.Ref<any>;
};
export function Input({
  as = "input",
  value,
  onNativeChange,
  ref: forwarded,
  ...props
}: InputProps) {
  const node = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const ref = useCallback(
    (element: HTMLInputElement | HTMLTextAreaElement | null) => {
      node.current = element;
      if (typeof forwarded === "function") forwarded(element);
      else if (forwarded) forwarded.current = element;
    },
    [forwarded],
  );
  useLayoutEffect(() => {
    if (node.current && value !== undefined) node.current.value = String(value);
  }, [value]);
  useLayoutEffect(() => {
    const element = node.current;
    if (!element || !onNativeChange) return;
    const change = (event: Event) => {
      onNativeChange(event);
    };
    element.addEventListener("change", change);
    return () => element.removeEventListener("change", change);
  }, [onNativeChange]);
  return React.createElement(as, { ...props, ref });
}
