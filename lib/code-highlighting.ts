/**
 * Syntax highlighting shared by chat replies and code blocks.
 *
 * Shiki's `shiki` entry point ships every grammar and theme it has: roughly 9 MB
 * of JavaScript in the server bundle and another 10 MB of per-language client
 * chunks. A hosted Workers deployment may total 32 MiB for worker code plus
 * asset files, and that pack alone broke the budget, so grammars are imported
 * one at a time and only the languages a code answer realistically fences are
 * offered. A fence in any other language keeps the existing "showing plain text"
 * notice instead of silently losing its colours.
 */
import { createHighlighterCore, type HighlighterCore } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import type { LanguageRegistration, ThemeRegistrationAny } from "shiki/types";
import type { BundledLanguage, CodeHighlighterPlugin, HighlightResult, ThemeInput } from "streamdown";

export type CodeThemeName = "github-light" | "github-dark";

export type CodeLanguageLoader = () => Promise<{ default: LanguageRegistration[] }>;

/** The light theme first, the dark theme second, as Streamdown expects. */
export const CODE_THEMES: [CodeThemeName, CodeThemeName] = ["github-light", "github-dark"];

export const codeLanguages: Record<string, CodeLanguageLoader> = {
  bash: () => import("shiki/langs/bash.mjs"),
  c: () => import("shiki/langs/c.mjs"),
  cpp: () => import("shiki/langs/cpp.mjs"),
  csharp: () => import("shiki/langs/csharp.mjs"),
  css: () => import("shiki/langs/css.mjs"),
  dart: () => import("shiki/langs/dart.mjs"),
  diff: () => import("shiki/langs/diff.mjs"),
  dockerfile: () => import("shiki/langs/dockerfile.mjs"),
  go: () => import("shiki/langs/go.mjs"),
  graphql: () => import("shiki/langs/graphql.mjs"),
  hcl: () => import("shiki/langs/hcl.mjs"),
  html: () => import("shiki/langs/html.mjs"),
  ini: () => import("shiki/langs/ini.mjs"),
  java: () => import("shiki/langs/java.mjs"),
  javascript: () => import("shiki/langs/javascript.mjs"),
  json: () => import("shiki/langs/json.mjs"),
  jsx: () => import("shiki/langs/jsx.mjs"),
  kotlin: () => import("shiki/langs/kotlin.mjs"),
  lua: () => import("shiki/langs/lua.mjs"),
  makefile: () => import("shiki/langs/makefile.mjs"),
  markdown: () => import("shiki/langs/markdown.mjs"),
  php: () => import("shiki/langs/php.mjs"),
  powershell: () => import("shiki/langs/powershell.mjs"),
  proto: () => import("shiki/langs/proto.mjs"),
  python: () => import("shiki/langs/python.mjs"),
  r: () => import("shiki/langs/r.mjs"),
  ruby: () => import("shiki/langs/ruby.mjs"),
  rust: () => import("shiki/langs/rust.mjs"),
  scala: () => import("shiki/langs/scala.mjs"),
  sql: () => import("shiki/langs/sql.mjs"),
  svelte: () => import("shiki/langs/svelte.mjs"),
  swift: () => import("shiki/langs/swift.mjs"),
  toml: () => import("shiki/langs/toml.mjs"),
  tsx: () => import("shiki/langs/tsx.mjs"),
  typescript: () => import("shiki/langs/typescript.mjs"),
  vue: () => import("shiki/langs/vue.mjs"),
  xml: () => import("shiki/langs/xml.mjs"),
  yaml: () => import("shiki/langs/yaml.mjs"),
};

// Fence aliases models commonly emit.
const languageAliases: Record<string, string> = {
  "c++": "cpp",
  "c#": "csharp",
  cs: "csharp",
  docker: "dockerfile",
  gql: "graphql",
  htm: "html",
  js: "javascript",
  kt: "kotlin",
  kts: "kotlin",
  make: "makefile",
  md: "markdown",
  mf: "makefile",
  pb: "proto",
  protobuf: "proto",
  ps1: "powershell",
  pwsh: "powershell",
  py: "python",
  rb: "ruby",
  rs: "rust",
  sh: "bash",
  shell: "bash",
  tf: "hcl",
  terraform: "hcl",
  ts: "typescript",
  yml: "yaml",
  zsh: "bash",
};

/** Canonical grammar id for a fence label, or undefined when it has none. */
export function resolveLanguage(language: string): string | undefined {
  const requested = language.trim().toLowerCase();
  const resolved = languageAliases[requested] ?? requested;
  return resolved in codeLanguages ? resolved : undefined;
}

const themeLoaders: Record<
  CodeThemeName,
  () => Promise<{ default: ThemeRegistrationAny }>
> = {
  "github-dark": () => import("shiki/themes/github-dark.mjs"),
  "github-light": () => import("shiki/themes/github-light.mjs"),
};

// One engine for every highlighter: it only compiles the regexes it is given.
const engine = createJavaScriptRegexEngine({ forgiving: true });

const highlighters = new Map<string, Promise<HighlighterCore>>();

/**
 * A highlighter holding the two shipped themes and, at most, one grammar.
 * `undefined` builds a grammar-less one for fences that ask for plain text.
 */
export function loadHighlighter(languageId?: string): Promise<HighlighterCore> {
  const key = languageId ?? "text";
  const cached = highlighters.get(key);
  if (cached) {
    return cached;
  }

  const pending = (async () => {
    const [grammar, light, dark] = await Promise.all([
      languageId ? codeLanguages[languageId]?.() : undefined,
      themeLoaders["github-light"](),
      themeLoaders["github-dark"](),
    ]);

    return createHighlighterCore({
      engine,
      langs: grammar ? [grammar.default] : [],
      themes: [light.default, dark.default],
    });
  })().catch((error: unknown) => {
    // Never memoize a rejected highlighter: a retry must be able to start over
    // instead of inheriting this failure forever.
    highlighters.delete(key);
    throw error;
  });

  highlighters.set(key, pending);
  return pending;
}

const SUPPORTED_LANGUAGES = Object.keys(codeLanguages) as BundledLanguage[];

const themeName = (theme: ThemeInput): CodeThemeName =>
  typeof theme === "string"
    ? theme === "github-dark"
      ? "github-dark"
      : "github-light"
    : theme.name === "github-dark"
      ? "github-dark"
      : "github-light";

const resultKey = (code: string, language: string, themes: [CodeThemeName, CodeThemeName]) =>
  `${language}:${themes[0]}:${themes[1]}:${code.length}:${code.slice(0, 100)}:${
    code.length > 100 ? code.slice(-100) : ""
  }`;

/**
 * The code-highlighter plugin for Streamdown, with the same synchronous-cache
 * and async-callback contract as `@streamdown/code`'s, minus its dependency on
 * the whole Shiki pack.
 */
export function createCodeHighlighter(): CodeHighlighterPlugin {
  const results = new Map<string, HighlightResult>();
  const waiting = new Map<string, Set<(result: HighlightResult) => void>>();

  return {
    getSupportedLanguages: () => SUPPORTED_LANGUAGES,
    getThemes: () => CODE_THEMES,
    name: "shiki",
    supportsLanguage: (language) => resolveLanguage(language) !== undefined,
    type: "code-highlighter",
    highlight({ code, language, themes }, callback) {
      const themes_: [CodeThemeName, CodeThemeName] = [
        themeName(themes[0]),
        themeName(themes[1]),
      ];
      const languageId = resolveLanguage(language);
      const key = resultKey(code, languageId ?? language.trim().toLowerCase(), themes_);

      const cached = results.get(key);
      if (cached) {
        return cached;
      }

      if (callback) {
        const listeners = waiting.get(key) ?? new Set<(result: HighlightResult) => void>();
        listeners.add(callback);
        waiting.set(key, listeners);
      }

      loadHighlighter(languageId)
        .then((highlighter) => {
          // A grammar that loaded but did not register is rendered as plain text,
          // which is what the caller already falls back to.
          const lang =
            languageId && highlighter.getLoadedLanguages().includes(languageId)
              ? languageId
              : "text";
          const result = highlighter.codeToTokens(code, {
            lang,
            themes: { dark: themes_[1], light: themes_[0] },
          }) as unknown as HighlightResult;

          results.set(key, result);
          const listeners = waiting.get(key);
          waiting.delete(key);
          for (const listener of listeners ?? []) {
            listener(result);
          }
        })
        .catch((error: unknown) => {
          console.error("[chat] Could not highlight code:", error);
          // The caller announces the failure through its own grammar warm-up.
          waiting.delete(key);
        });

      return null;
    },
  };
}
