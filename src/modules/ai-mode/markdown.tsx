import { Fragment, type ReactNode } from "react";

/** Small Markdown subset rendered as React nodes (no HTML injection). */
export function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  const lines = text.replace(/\r/g, "").split("\n");
  let index = 0;
  const isTableRow = (line: string) => /^\s*\|.*\|\s*$/.test(line);
  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index++;
      continue;
    }
    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      blocks.push(
        <p key={index} className="ai-md-heading">
          {inline(heading[2])}
        </p>,
      );
      index++;
      continue;
    }
    if (/^\s*([-*•]|\d+[.)])\s+/.test(line)) {
      const ordered = /^\s*\d+[.)]/.test(line);
      const items: string[] = [];
      while (
        index < lines.length &&
        /^\s*([-*•]|\d+[.)])\s+/.test(lines[index])
      )
        items.push(lines[index++].replace(/^\s*([-*•]|\d+[.)])\s+/, ""));
      const List = ordered ? "ol" : "ul";
      blocks.push(
        <List key={index}>
          {items.map((item, i) => (
            <li key={i}>{inline(item)}</li>
          ))}
        </List>,
      );
      continue;
    }
    if (isTableRow(line)) {
      const rows: string[][] = [];
      while (index < lines.length && isTableRow(lines[index])) {
        const cells = lines[index++]
          .trim()
          .slice(1, -1)
          .split("|")
          .map((cell) => cell.trim());
        if (!cells.every((cell) => /^:?-{2,}:?$/.test(cell))) rows.push(cells);
      }
      const [head, ...body] = rows;
      blocks.push(
        <div key={index} className="ai-table-wrap">
          <table className="ai-table">
            <thead>
              <tr>
                {head.map((cell, i) => (
                  <th key={i}>{inline(cell)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {body.map((row, r) => (
                <tr key={r}>
                  {row.map((cell, i) => (
                    <td key={i}>{inline(cell)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    const paragraph: string[] = [];
    while (
      index < lines.length &&
      lines[index].trim() &&
      !/^(#{1,4}\s|\s*([-*•]|\d+[.)])\s)/.test(lines[index]) &&
      !isTableRow(lines[index])
    )
      paragraph.push(lines[index++]);
    blocks.push(
      <p key={index}>
        {paragraph.map((part, i) => (
          <Fragment key={i}>
            {i > 0 && <br />}
            {inline(part)}
          </Fragment>
        ))}
      </p>,
    );
  }
  return <div className="ai-markdown">{blocks}</div>;
}

function inline(text: string): ReactNode[] {
  const parts = text.split(
    /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*|_[^_\s][^_]*_)/g,
  );
  return parts.map((part, i) => {
    if (/^\*\*.+\*\*$/.test(part))
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (/^`.+`$/.test(part)) return <code key={i}>{part.slice(1, -1)}</code>;
    if (/^(\*.+\*|_.+_)$/.test(part))
      return <em key={i}>{part.slice(1, -1)}</em>;
    return part;
  });
}
