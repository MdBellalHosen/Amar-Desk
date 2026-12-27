import { type Block, type Inline, parseMarkdown, withoutLinks } from "@/lib/markdown";

type NoteBodyProps = {
  source: string;
  /** Left out: the boxes only show their state. */
  onToggle?: (line: number) => void;
  /** Off for text the Admin did not write: a link could carry private words to another site. */
  links?: boolean;
};

export function NoteBody({ source, onToggle, links = true }: NoteBodyProps) {
  return (
    <div className="space-y-3 break-words">
      {(links ? parseMarkdown(source) : parseMarkdown(source).map(withoutLinks)).map((block, index) => (
        <BlockView key={index} block={block} onToggle={onToggle} />
      ))}
    </div>
  );
}

function BlockView({ block, onToggle }: { block: Block; onToggle?: (line: number) => void }) {
  switch (block.type) {
    case "heading": {
      // The note's own title is the h1 of the page.
      const Tag = (["h2", "h3", "h4"] as const)[block.level - 1];
      return (
        <Tag className={["text-xl font-semibold", "text-lg font-semibold", "font-semibold"][block.level - 1]}>
          <Text parts={block.content} />
        </Tag>
      );
    }
    case "code":
      return <pre className="overflow-x-auto rounded-md bg-muted p-3 font-mono text-sm">{block.text}</pre>;
    case "rule":
      return <hr />;
    case "list": {
      const Tag = block.ordered ? "ol" : "ul";
      return (
        <Tag className={block.ordered ? "list-decimal space-y-1 pl-6" : "list-disc space-y-1 pl-6"}>
          {block.items.map((item, i) => (
            <li key={i}>
              <Text parts={item} />
            </li>
          ))}
        </Tag>
      );
    }
    case "checklist":
      return (
        <ul>
          {block.items.map((item) => (
            <li key={item.line}>
              <label className="flex min-h-11 items-center gap-3">
                <input
                  type="checkbox"
                  checked={item.checked}
                  disabled={!onToggle}
                  onChange={() => onToggle?.(item.line)}
                  className="size-6 shrink-0 accent-primary"
                />
                <span className={item.checked ? "text-muted-foreground line-through" : undefined}>
                  <Text parts={item.content} />
                </span>
              </label>
            </li>
          ))}
        </ul>
      );
    default: {
      const lines = block.lines.map((line, i) => (
        <span key={i} className="block">
          <Text parts={line} />
        </span>
      ));
      return block.type === "quote" ? (
        <blockquote className="border-l-2 border-margin-line pl-4 text-muted-foreground">{lines}</blockquote>
      ) : (
        <p>{lines}</p>
      );
    }
  }
}

function Text({ parts }: { parts: Inline[] }) {
  return parts.map((part, i) => {
    switch (part.type) {
      case "bold":
        return <strong key={i}>{part.text}</strong>;
      case "italic":
        return <em key={i}>{part.text}</em>;
      case "code":
        return (
          <code key={i} className="rounded-sm bg-muted px-1 font-mono text-[0.9em]">
            {part.text}
          </code>
        );
      case "link":
        return (
          <a key={i} href={part.href} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-4">
            {part.text}
          </a>
        );
      default:
        return part.text;
    }
  });
}
