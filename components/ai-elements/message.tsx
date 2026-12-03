"use client";

import { Button } from "@/components/ui/button";
import { ButtonGroup, ButtonGroupText } from "@/components/ui/button-group";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { cjk } from "@streamdown/cjk";
import {
  createCodePlugin,
  type CodeHighlighterPlugin,
  type HighlightResult,
} from "@streamdown/code";
import type { UIMessage } from "ai";
import { ChevronLeftIcon, ChevronRightIcon, TriangleAlert } from "lucide-react";
import type { ComponentProps, HTMLAttributes, ReactElement } from "react";
import {
  createContext,
  memo,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import {
  bundledLanguages,
  bundledLanguagesInfo,
  createHighlighter,
  type BundledLanguage,
  type BundledTheme,
  type Highlighter,
} from "shiki";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import { defaultComponents, Streamdown, type Components, type ExtraProps } from "streamdown";

export type MessageProps = HTMLAttributes<HTMLDivElement> & {
  from: UIMessage["role"];
};

export const Message = ({ className, from, ...props }: MessageProps) => (
  <div
    className={cn(
      "group flex w-full max-w-[95%] flex-col gap-2",
      from === "user" ? "is-user ml-auto justify-end" : "is-assistant",
      className,
    )}
    {...props}
  />
);

export type MessageContentProps = HTMLAttributes<HTMLDivElement>;

export const MessageContent = ({ children, className, ...props }: MessageContentProps) => (
  <div
    className={cn(
      "is-user:dark flex w-fit min-w-0 max-w-full flex-col gap-2 overflow-hidden text-sm",
      "group-[.is-user]:ml-auto group-[.is-user]:rounded-2xl group-[.is-user]:bg-primary group-[.is-user]:px-4 group-[.is-user]:py-2.5 group-[.is-user]:text-primary-foreground",
      // Streamdown links default to text-primary, which matches the user bubble background.
      "group-[.is-user]:[&_[data-streamdown=link]]:text-current",
      "group-[.is-assistant]:w-full group-[.is-assistant]:text-foreground",
      "group-data-[optimistic=true]:opacity-70",
      className,
    )}
    {...props}
  >
    {children}
  </div>
);

export type MessageActionsProps = ComponentProps<"div">;

export const MessageActions = ({ className, children, ...props }: MessageActionsProps) => (
  <div className={cn("flex items-center gap-1", className)} {...props}>
    {children}
  </div>
);

export type MessageActionProps = ComponentProps<typeof Button> & {
  tooltip?: string;
  label?: string;
};

export const MessageAction = ({
  tooltip,
  children,
  label,
  variant = "ghost",
  size = "icon-sm",
  ...props
}: MessageActionProps) => {
  const button = (
    <Button size={size} type="button" variant={variant} {...props}>
      {children}
      <span className="sr-only">{label || tooltip}</span>
    </Button>
  );

  if (tooltip) {
    return (
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>{button}</TooltipTrigger>
          <TooltipContent>
            <p>{tooltip}</p>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }

  return button;
};

interface MessageBranchContextType {
  currentBranch: number;
  totalBranches: number;
  goToPrevious: () => void;
  goToNext: () => void;
  branches: ReactElement[];
  setBranches: (branches: ReactElement[]) => void;
}

const MessageBranchContext = createContext<MessageBranchContextType | null>(null);

const useMessageBranch = () => {
  const context = useContext(MessageBranchContext);

  if (!context) {
    throw new Error("MessageBranch components must be used within MessageBranch");
  }

  return context;
};

export type MessageBranchProps = HTMLAttributes<HTMLDivElement> & {
  defaultBranch?: number;
  onBranchChange?: (branchIndex: number) => void;
};

export const MessageBranch = ({
  defaultBranch = 0,
  onBranchChange,
  className,
  ...props
}: MessageBranchProps) => {
  const [currentBranch, setCurrentBranch] = useState(defaultBranch);
  const [branches, setBranches] = useState<ReactElement[]>([]);

  const handleBranchChange = useCallback(
    (newBranch: number) => {
      setCurrentBranch(newBranch);
      onBranchChange?.(newBranch);
    },
    [onBranchChange],
  );

  const goToPrevious = useCallback(() => {
    const newBranch = currentBranch > 0 ? currentBranch - 1 : branches.length - 1;
    handleBranchChange(newBranch);
  }, [currentBranch, branches.length, handleBranchChange]);

  const goToNext = useCallback(() => {
    const newBranch = currentBranch < branches.length - 1 ? currentBranch + 1 : 0;
    handleBranchChange(newBranch);
  }, [currentBranch, branches.length, handleBranchChange]);

  const contextValue = useMemo<MessageBranchContextType>(
    () => ({
      branches,
      currentBranch,
      goToNext,
      goToPrevious,
      setBranches,
      totalBranches: branches.length,
    }),
    [branches, currentBranch, goToNext, goToPrevious],
  );

  return (
    <MessageBranchContext.Provider value={contextValue}>
      <div className={cn("grid w-full gap-2 [&>div]:pb-0", className)} {...props} />
    </MessageBranchContext.Provider>
  );
};

export type MessageBranchContentProps = HTMLAttributes<HTMLDivElement>;

export const MessageBranchContent = ({ children, ...props }: MessageBranchContentProps) => {
  const { currentBranch, setBranches, branches } = useMessageBranch();
  const childrenArray = useMemo(
    () => (Array.isArray(children) ? children : [children]),
    [children],
  );

  // Use useEffect to update branches when they change
  useEffect(() => {
    if (branches.length !== childrenArray.length) {
      setBranches(childrenArray);
    }
  }, [childrenArray, branches, setBranches]);

  return childrenArray.map((branch, index) => (
    <div
      className={cn(
        "grid gap-2 overflow-hidden [&>div]:pb-0",
        index === currentBranch ? "block" : "hidden",
      )}
      key={branch.key}
      {...props}
    >
      {branch}
    </div>
  ));
};

export type MessageBranchSelectorProps = ComponentProps<typeof ButtonGroup>;

export const MessageBranchSelector = ({ className, ...props }: MessageBranchSelectorProps) => {
  const { totalBranches } = useMessageBranch();

  // Don't render if there's only one branch
  if (totalBranches <= 1) {
    return null;
  }

  return (
    <ButtonGroup
      className={cn(
        "[&>*:not(:first-child)]:rounded-l-md [&>*:not(:last-child)]:rounded-r-md",
        className,
      )}
      orientation="horizontal"
      {...props}
    />
  );
};

export type MessageBranchPreviousProps = ComponentProps<typeof Button>;

export const MessageBranchPrevious = ({ children, ...props }: MessageBranchPreviousProps) => {
  const { goToPrevious, totalBranches } = useMessageBranch();

  return (
    <Button
      aria-label="Previous branch"
      disabled={totalBranches <= 1}
      onClick={goToPrevious}
      size="icon-sm"
      type="button"
      variant="ghost"
      {...props}
    >
      {children ?? <ChevronLeftIcon size={14} />}
    </Button>
  );
};

export type MessageBranchNextProps = ComponentProps<typeof Button>;

export const MessageBranchNext = ({ children, ...props }: MessageBranchNextProps) => {
  const { goToNext, totalBranches } = useMessageBranch();

  return (
    <Button
      aria-label="Next branch"
      disabled={totalBranches <= 1}
      onClick={goToNext}
      size="icon-sm"
      type="button"
      variant="ghost"
      {...props}
    >
      {children ?? <ChevronRightIcon size={14} />}
    </Button>
  );
};

export type MessageBranchPageProps = HTMLAttributes<HTMLSpanElement>;

export const MessageBranchPage = ({ className, ...props }: MessageBranchPageProps) => {
  const { currentBranch, totalBranches } = useMessageBranch();

  return (
    <ButtonGroupText
      className={cn("border-none bg-transparent text-muted-foreground shadow-none", className)}
      {...props}
    >
      {currentBranch + 1} of {totalBranches}
    </ButtonGroupText>
  );
};

export type MessageResponseProps = ComponentProps<typeof Streamdown>;

type CodeFallback = {
  language: string;
  reason: "load-error" | "unsupported-language";
};

const streamdownCodePlugin = createCodePlugin();
const streamdownCodeThemes: [BundledTheme, BundledTheme] = ["github-light", "github-dark"];
const languageIds = new Map<string, string>();
for (const info of bundledLanguagesInfo) {
  languageIds.set(info.id, info.id);
  for (const alias of info.aliases ?? []) {
    languageIds.set(alias, info.id);
  }
}

const codeFallbacks = new Map<string, CodeFallback>();
const codeFallbackListeners = new Set<() => void>();
const languageGrammars = new Map<string, Promise<unknown>>();
const unloadableLanguages = new Set<string>();
const localHighlighters = new Map<string, Promise<Highlighter>>();

const stripTrailingNewlines = (code: string) => code.replace(/\n+$/, "");

// Streamdown trims trailing newlines before highlighting, so trim here too or
// the notice would never find its block.
const codeFallbackKey = (code: string, language: string) =>
  `${language}:${stripTrailingNewlines(code)}`;

const setCodeFallback = (key: string, fallback: CodeFallback | null) => {
  const current = codeFallbacks.get(key);
  if (!fallback) {
    if (!current) {
      return;
    }
    codeFallbacks.delete(key);
  } else {
    if (current?.reason === fallback.reason) {
      return;
    }
    codeFallbacks.set(key, fallback);
  }
  for (const listener of codeFallbackListeners) {
    listener();
  }
};

const subscribeToCodeFallbacks = (listener: () => void) => {
  codeFallbackListeners.add(listener);
  return () => {
    codeFallbackListeners.delete(listener);
  };
};

// Warm the same grammar module `@streamdown/code` loads, because the plugin
// only logs a failed load to the console and never calls its callback.
const warmLanguageGrammar = (languageId: string) => {
  const cached = languageGrammars.get(languageId);
  if (cached) {
    return cached;
  }
  const loader = (
    bundledLanguages as Record<string, (() => Promise<unknown>) | undefined>
  )[languageId];
  if (!loader) {
    return Promise.resolve();
  }
  const grammar = loader().catch((error: unknown) => {
    // Keep failures retryable instead of memoizing them forever.
    languageGrammars.delete(languageId);
    throw error;
  });
  languageGrammars.set(languageId, grammar);
  return grammar;
};

const getLocalHighlighter = (languageId: string) => {
  const cached = localHighlighters.get(languageId);
  if (cached) {
    return cached;
  }
  const highlighter = createHighlighter({
    engine: createJavaScriptRegexEngine({ forgiving: true }),
    langs: [languageId as BundledLanguage],
    themes: streamdownCodeThemes,
  }).catch((error: unknown) => {
    localHighlighters.delete(languageId);
    throw error;
  });
  localHighlighters.set(languageId, highlighter);
  return highlighter;
};

const chatCodePlugin: CodeHighlighterPlugin = {
  getSupportedLanguages: () => streamdownCodePlugin.getSupportedLanguages(),
  getThemes: () => streamdownCodePlugin.getThemes(),
  name: "shiki",
  supportsLanguage: (language) => streamdownCodePlugin.supportsLanguage(language),
  type: "code-highlighter",
  highlight({ code, language, themes }, callback) {
    const key = codeFallbackKey(code, language);

    if (!streamdownCodePlugin.supportsLanguage(language)) {
      // The plugin quietly highlights this as `text`; say so as well.
      setCodeFallback(key, { language, reason: "unsupported-language" });
      return streamdownCodePlugin.highlight({ code, language, themes }, callback);
    }

    const languageId = languageIds.get(language.trim().toLowerCase()) ?? language;
    let delivered = false;
    const deliver = (result: HighlightResult) => {
      delivered = true;
      setCodeFallback(key, null);
      callback?.(result);
    };

    if (unloadableLanguages.has(languageId)) {
      // The plugin cached its failed load for good, so Retry could never recover
      // through it: highlight here instead, where a failure resets the cache.
      getLocalHighlighter(languageId)
        .then((highlighter) => {
          const result = highlighter.codeToTokens(code, {
            lang: languageId as BundledLanguage,
            themes: { dark: streamdownCodeThemes[1], light: streamdownCodeThemes[0] },
          });
          // Same shape the plugin hands back; only the token types differ.
          deliver(result as unknown as HighlightResult);
        })
        .catch(() => {
          if (!delivered) {
            setCodeFallback(key, { language, reason: "load-error" });
          }
        });
      return null;
    }

    const cached = streamdownCodePlugin.highlight({ code, language, themes }, deliver);
    if (cached) {
      setCodeFallback(key, null);
      return cached;
    }

    warmLanguageGrammar(languageId).catch(() => {
      if (delivered) {
        return;
      }
      unloadableLanguages.add(languageId);
      setCodeFallback(key, { language, reason: "load-error" });
    });

    return null;
  },
};

const DefaultCode = defaultComponents.code;
const languagePattern = /language-([^\s]+)/;

interface CodeFallbackNoticeProps {
  code: string;
  language: string;
  onRetry: () => void;
}

const CodeFallbackNotice = ({ code, language, onRetry }: CodeFallbackNoticeProps) => {
  const key = codeFallbackKey(code, language);
  const fallback = useSyncExternalStore(
    subscribeToCodeFallbacks,
    () => codeFallbacks.get(key),
    () => undefined,
  );

  if (!fallback) {
    return null;
  }

  return (
    <div
      className="-mt-3 mb-4 flex items-center gap-2 rounded-md border bg-muted/60 px-3 py-1.5 text-[11px] text-muted-foreground"
      data-streamdown="code-fallback-notice"
      role="status"
    >
      <TriangleAlert aria-hidden className="size-3 shrink-0 text-amber-600 dark:text-amber-400" />
      <span className="flex-1">
        {fallback.reason === "unsupported-language"
          ? `No syntax highlighting for "${fallback.language}" — showing plain text.`
          : `Could not load syntax highlighting for "${fallback.language}" — showing plain text.`}
      </span>
      {fallback.reason === "load-error" ? (
        <Button
          className="h-6 shrink-0 px-2 text-[11px]"
          onClick={onRetry}
          size="sm"
          variant="ghost"
        >
          Retry
        </Button>
      ) : null}
    </div>
  );
};

// Compose over Streamdown's own code renderer so inline code, the toolbar and
// line numbers stay exactly as they were; only the notice is added.
const MarkdownCode = (props: ComponentProps<"code"> & ExtraProps) => {
  const [attempt, setAttempt] = useState(0);

  if (!("data-block" in props)) {
    return <DefaultCode {...props} />;
  }

  const code = typeof props.children === "string" ? props.children : "";
  const language = languagePattern.exec(props.className ?? "")?.[1] ?? "";

  return (
    <>
      {/* Remounting on Retry runs Streamdown's highlight effect again. */}
      <DefaultCode key={attempt} {...props} />
      <CodeFallbackNotice
        code={code}
        language={language}
        onRetry={() => {
          setAttempt((count) => count + 1);
        }}
      />
    </>
  );
};

const streamdownComponents: Components = { code: MarkdownCode };

// Mermaid and KaTeX are still left out (they added ~12 MB to every bundle), but
// chat fences now highlight through `@streamdown/code`, which pulls one Shiki
// grammar at a time instead of the whole pack up front.
const streamdownPlugins = { cjk, code: chatCodePlugin };

export const MessageResponse = memo(
  ({ className, ...props }: MessageResponseProps) => (
    <Streamdown
      className={cn("size-full [&>*:first-child]:mt-0 [&>*:last-child]:mb-0", className)}
      components={streamdownComponents}
      plugins={streamdownPlugins}
      {...props}
    />
  ),
  (prevProps, nextProps) =>
    prevProps.children === nextProps.children && nextProps.isAnimating === prevProps.isAnimating,
);

MessageResponse.displayName = "MessageResponse";

export type MessageToolbarProps = ComponentProps<"div">;

export const MessageToolbar = ({ className, children, ...props }: MessageToolbarProps) => (
  <div className={cn("mt-4 flex w-full items-center justify-between gap-4", className)} {...props}>
    {children}
  </div>
);
