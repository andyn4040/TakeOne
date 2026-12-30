/**
 * Reads a batch of scripts from a plain-text (Markdown) file:
 *
 *   Series list: First Texas Deal; It Broke
 *
 *   ## Script title
 *   Series: It Broke
 *   > A note for the person filming (not imported)
 *
 *   What to say...
 *
 * Each "## " heading starts a script. A "Series:" line right under it sets the
 * series. Lines starting with ">" are notes and are left out. Anything before
 * the first heading, other than the series list, is ignored.
 */
export interface ImportedScript {
  title: string;
  series?: string;
  body: string;
}

export interface ScriptImport {
  /** Series names for the editor's dropdown, from "Series list:" and from the scripts. */
  series: string[];
  scripts: ImportedScript[];
}

export function parseScripts(text: string): ScriptImport {
  const listed: string[] = [];
  const scripts: ImportedScript[] = [];
  let current: { title: string; series?: string; lines: string[] } | null = null;

  const flush = () => {
    if (!current) return;
    const body = current.lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    if (current.title && body) scripts.push({ title: current.title, series: current.series, body });
    current = null;
  };

  for (const raw of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.trimEnd();
    const heading = /^##\s+(.+)$/.exec(line);
    if (heading) {
      flush();
      current = { title: heading[1].trim(), lines: [] };
      continue;
    }
    if (/^\s*>/.test(line)) continue; // a note for the person filming
    if (!current) {
      const list = /^series list:\s*(.*)$/i.exec(line.trim());
      if (list) listed.push(...splitList(list[1]));
      continue;
    }
    const series = /^series:\s*(.*)$/i.exec(line.trim());
    if (series && !current.lines.some((l) => l.trim())) {
      current.series = series[1].trim() || undefined;
      continue;
    }
    current.lines.push(line);
  }
  flush();

  const seriesNames = [...listed];
  for (const s of scripts) {
    if (s.series && !seriesNames.some((n) => n.toLowerCase() === s.series!.toLowerCase())) seriesNames.push(s.series);
  }
  return { series: seriesNames, scripts };
}

function splitList(s: string): string[] {
  return s.split(/[;,]/).map((x) => x.trim()).filter(Boolean);
}
