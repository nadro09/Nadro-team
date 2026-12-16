import type { ReactNode } from "react";

function inline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\((https?:\/\/[^)\s]+)\))/g;
  let last = 0;
  let match: RegExpExecArray | null;
  let i = 0;
  while ((match = pattern.exec(text))) {
    if (match.index > last) nodes.push(text.slice(last, match.index));
    const token = match[0];
    if (token.startsWith("**")) {
      nodes.push(
        <strong key={`${keyPrefix}-b-${i}`}>{token.slice(2, -2)}</strong>,
      );
    } else if (token.startsWith("`")) {
      nodes.push(<code key={`${keyPrefix}-c-${i}`}>{token.slice(1, -1)}</code>);
    } else {
      const label = token.slice(1, token.indexOf("]"));
      const href = match[2];
      nodes.push(
        <a key={`${keyPrefix}-a-${i}`} href={href} target="_blank" rel="noreferrer noopener">
          {label}
        </a>,
      );
    }
    last = match.index + token.length;
    i++;
  }
  if (last < text.length) nodes.push(text.slice(last));
  return nodes;
}

/** Small markdown subset renderer (headings, lists, tables, code, bold, links). */
export function Markdown({ text }: { text: string }) {
  const lines = text.replace(/\r/g, "").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;
  let key = 0;

  const pushParagraph = (buffer: string[]) => {
    if (!buffer.length) return;
    blocks.push(<p key={`p-${key++}`}>{inline(buffer.join(" "), `p${key}`)}</p>);
    buffer.length = 0;
  };

  const paragraph: string[] = [];

  while (i < lines.length) {
    const line = lines[i];

    if (/^```/.test(line.trim())) {
      pushParagraph(paragraph);
      const code: string[] = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i].trim())) {
        code.push(lines[i]);
        i++;
      }
      i++;
      blocks.push(
        <pre
          key={`pre-${key++}`}
          className="my-3 overflow-x-auto rounded-xl bg-ink/95 p-3 text-[12px] leading-5 text-white/90"
        >
          <code>{code.join("\n")}</code>
        </pre>,
      );
      continue;
    }

    if (/^\s*\|/.test(line)) {
      pushParagraph(paragraph);
      const rows: string[][] = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) {
        const cells = lines[i]
          .trim()
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((c) => c.trim());
        if (!cells.every((c) => /^:?-{2,}:?$/.test(c))) rows.push(cells);
        i++;
      }
      const [head, ...body] = rows;
      blocks.push(
        <div key={`tbl-${key++}`} className="my-3 overflow-x-auto">
          <table>
            {head ? (
              <thead>
                <tr>
                  {head.map((h, hi) => (
                    <th key={hi}>{inline(h, `th${hi}`)}</th>
                  ))}
                </tr>
              </thead>
            ) : null}
            <tbody>
              {body.map((row, ri) => (
                <tr key={ri}>
                  {row.map((cell, ci) => (
                    <td key={ci}>{inline(cell, `td${ri}-${ci}`)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    const heading = line.match(/^(#{1,3})\s+(.*)$/);
    if (heading) {
      pushParagraph(paragraph);
      const level = heading[1].length;
      const content = inline(heading[2], `h${key}`);
      blocks.push(
        level === 1 ? (
          <h3 key={`h-${key++}`}>{content}</h3>
        ) : level === 2 ? (
          <h4 key={`h-${key++}`} className="font-semibold">
            {content}
          </h4>
        ) : (
          <h5 key={`h-${key++}`} className="font-semibold">
            {content}
          </h5>
        ),
      );
      i++;
      continue;
    }

    if (/^\s*[-*]\s+/.test(line)) {
      pushParagraph(paragraph);
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*]\s+/, ""));
        i++;
      }
      blocks.push(
        <ul key={`ul-${key++}`}>
          {items.map((item, ii) => (
            <li key={ii}>{inline(item, `li${ii}`)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    if (/^\s*\d+\.\s+/.test(line)) {
      pushParagraph(paragraph);
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+\.\s+/, ""));
        i++;
      }
      blocks.push(
        <ol key={`ol-${key++}`}>
          {items.map((item, ii) => (
            <li key={ii}>{inline(item, `oli${ii}`)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    if (!line.trim()) {
      pushParagraph(paragraph);
      i++;
      continue;
    }

    paragraph.push(line);
    i++;
  }
  pushParagraph(paragraph);

  return <div className="prose-chat">{blocks}</div>;
}
