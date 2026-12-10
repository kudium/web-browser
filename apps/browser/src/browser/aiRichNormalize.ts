import { createParser } from '@openuidev/lang-core';
import {
  aiRichCatalog,
  aiRichComponents,
  aiRichStaticSource,
  aiRichValidTree,
  AI_RICH_SOURCE_LIMIT,
} from './aiRichCatalog';

class Component {
  constructor(
    public name: keyof typeof aiRichComponents,
    public props: Record<string, unknown>,
  ) {}
}

/** A bounded data reader, never an evaluator. Only catalog calls and literal
 * properties can become canonical OpenUI. References and active language are
 * left to the existing strict gate, never interpreted by this adapter.
 */
class StaticReader {
  private offset = 0;
  private values = 0;
  constructor(private source: string) {}
  private space() {
    while (
      /\s/.test(this.source[this.offset] || '') &&
      this.offset < this.source.length
    )
      this.offset++;
  }
  private take(value: string) {
    this.space();
    if (!this.source.startsWith(value, this.offset)) return false;
    this.offset += value.length;
    return true;
  }
  private expect(value: string) {
    if (!this.take(value)) throw new Error('Invalid static syntax');
  }
  private identifier() {
    this.space();
    const match = /^[A-Za-z][A-Za-z0-9_]*/.exec(this.source.slice(this.offset));
    if (!match || ['constructor', 'prototype', '__proto__'].includes(match[0]))
      throw new Error('Invalid identifier');
    this.offset += match[0].length;
    return match[0];
  }
  private value(depth: number): unknown {
    if (++this.values > 6000 || depth > 8) throw new Error('Static data limit');
    this.space();
    if (this.source[this.offset] === '"') {
      const start = this.offset++;
      while (this.offset < this.source.length) {
        const char = this.source[this.offset++];
        if (char === '\\') this.offset++;
        else if (char === '"')
          return JSON.parse(this.source.slice(start, this.offset));
      }
      throw new Error('Incomplete string');
    }
    if (this.take('[')) {
      const values: unknown[] = [];
      if (!this.take(']'))
        do {
          if (values.length >= 64) throw new Error('Array limit');
          values.push(this.value(depth + 1));
          if (this.take(']')) return values;
          this.expect(',');
        } while (!this.take(']'));
      return values;
    }
    if (this.take('{')) {
      const props: Record<string, unknown> = Object.create(null);
      if (!this.take('}'))
        do {
          const key = this.value(depth + 1);
          if (
            typeof key !== 'string' ||
            ['constructor', 'prototype', '__proto__'].includes(key) ||
            Object.hasOwn(props, key)
          )
            throw new Error('Invalid property');
          this.expect(':');
          props[key] = this.value(depth + 1);
          if (this.take('}')) return props;
          this.expect(',');
        } while (!this.take('}'));
      return props;
    }
    const number = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(
      this.source.slice(this.offset),
    );
    if (number) {
      this.offset += number[0].length;
      const value = Number(number[0]);
      if (!Number.isFinite(value)) throw new Error('Invalid number');
      return value;
    }
    const name = this.identifier();
    if (name === 'null') return null;
    if (name === 'true' || name === 'false') return name === 'true';
    if (!Object.hasOwn(aiRichComponents, name))
      throw new Error('Unknown component');
    const component = aiRichComponents[name as keyof typeof aiRichComponents];
    const keys = Object.keys(component.props.shape);
    const props: Record<string, unknown> = Object.create(null);
    let positional = 0;
    this.expect('(');
    if (!this.take(')'))
      do {
        const start = this.offset;
        let key: string | undefined;
        try {
          const candidate = this.identifier();
          if (this.take('=') || this.take(':')) key = candidate;
        } catch {
          /* Positional literals have no identifier. */
        }
        if (!key) this.offset = start;
        const value = this.value(depth + 1);
        if (
          !key &&
          positional === 0 &&
          value &&
          typeof value === 'object' &&
          !Array.isArray(value) &&
          !(value instanceof Component)
        ) {
          for (const [property, item] of Object.entries(value)) {
            if (Object.hasOwn(props, property))
              throw new Error('Duplicate property');
            props[property] = item;
          }
          positional = keys.length;
        } else {
          key ??= keys[positional++];
          if (!key || Object.hasOwn(props, key))
            throw new Error('Invalid argument');
          props[key] = value;
        }
        if (this.take(')'))
          return new Component(name as keyof typeof aiRichComponents, props);
        this.expect(',');
      } while (!this.take(')'));
    return new Component(name as keyof typeof aiRichComponents, props);
  }
  read() {
    this.space();
    if (/^root\s*=/.test(this.source.slice(this.offset))) {
      this.identifier();
      this.expect('=');
    }
    const root = this.value(0);
    if (!(root instanceof Component)) throw new Error('Invalid root');
    let title: string | undefined;
    if (this.take(',')) {
      if (this.identifier() !== 'title')
        throw new Error('Invalid trailing property');
      this.expect('=');
      const value = this.value(0);
      if (typeof value !== 'string') throw new Error('Invalid title');
      title = value;
    }
    this.take('}'); // One stray closer, never an executable/object expression.
    this.take(';');
    this.space();
    if (this.offset !== this.source.length)
      throw new Error('Unsupported expression');
    return { root, title };
  }
}

export function normalizeAIRichSource(
  source: string,
): { source: string; partial: boolean } | undefined {
  if (!source.trim() || source.length > AI_RICH_SOURCE_LIMIT) return undefined;
  try {
    const { root, title } = new StaticReader(source).read();
    const children: Component[] = [];
    let count = 0;
    let partial = false;
    const flatten = (node: Component) => {
      if (++count > 32) throw new Error('Component limit');
      if (node.name !== 'Stack') {
        children.push(node);
        return;
      }
      if (!Array.isArray(node.props.children)) throw new Error('Invalid stack');
      if (Object.keys(node.props).some((key) => key !== 'children'))
        partial = true;
      for (const child of node.props.children) {
        if (typeof child === 'string') {
          flatten(new Component('Text', { text: child }));
          continue;
        }
        if (!(child instanceof Component)) {
          partial = true;
          continue;
        }
        flatten(child);
      }
    };
    flatten(root);
    if (!children.length || children.length > 12) return undefined;
    if (title !== undefined) {
      const tables = children.filter((child) => child.name === 'Table');
      if (
        tables.length !== 1 ||
        (tables[0].props.title !== undefined && tables[0].props.title !== title)
      )
        return undefined;
      tables[0].props.title = title;
    }
    const calls = children.flatMap((child) => {
      const component = aiRichComponents[child.name];
      const props = { ...child.props };
      if (
        Object.keys(props).some(
          (key) => !Object.hasOwn(component.props.shape, key),
        )
      ) {
        partial = true;
        return [];
      }
      if (child.name === 'Table' && Array.isArray(props.rows)) {
        props.rows = props.rows.map((row) =>
          Array.isArray(row)
            ? row.map((cell) =>
                typeof cell === 'number' || typeof cell === 'boolean'
                  ? String(cell)
                  : cell,
              )
            : row,
        );
      }
      const parsed = component.props.safeParse(props);
      if (
        !parsed.success ||
        (child.name === 'Table' &&
          (props.rows as unknown[][]).some(
            (row) => row.length !== (props.columns as string[]).length,
          ))
      ) {
        partial = true;
        return [];
      }
      const args = Object.keys(component.props.shape).map(
        (key) => (parsed.data as Record<string, unknown>)[key],
      );
      while (args.length && args[args.length - 1] === undefined) args.pop();
      return [
        `${child.name}(${args.map((value) => JSON.stringify(value)).join(', ')})`,
      ];
    });
    if (!calls.length) return undefined;
    const canonical = `root = Stack([${calls.join(', ')}])`;
    if (
      !aiRichStaticSource(canonical) ||
      !aiRichValidTree(
        createParser(aiRichCatalog.toJSONSchema(), 'Stack').parse(canonical),
        false,
      )
    )
      return undefined;
    return { source: canonical, partial };
  } catch {
    return undefined;
  }
}
