import { memo, useLayoutEffect, useRef, useState } from 'react';
import type { ScriptModel } from '../lib/scriptModel';
import type { Settings } from '../lib/storage';

interface Props {
  model: ScriptModel;
  /** Display word the reader is on (the next word to say). */
  currentWord: number;
  settings: Settings;
  onTapWord: (word: number) => void;
}

/**
 * The script overlay. The current word's line is held on the reading line
 * (settings.guideOffset % from the top, i.e. just under the front camera);
 * the text moves, the eyes don't.
 */
export default function Prompter({ model, currentWord, settings, onTapWord }: Props) {
  const columnRef = useRef<HTMLDivElement>(null);
  const [offset, setOffset] = useState(0);
  const phrase = currentWord < model.words.length ? model.words[currentWord].phrase : -1;

  useLayoutEffect(() => {
    const col = columnRef.current;
    if (!col) return;
    const target = Math.min(currentWord, model.words.length - 1);
    const el = col.querySelector<HTMLElement>(`[data-w="${target}"]`);
    if (!el) { setOffset(0); return; }
    const guide = (window.innerHeight * settings.guideOffset) / 100;
    setOffset(guide - el.offsetTop);
  }, [currentWord, model, settings.guideOffset, settings.fontSize, settings.textWidth]);

  // The text window: from just above the reading line (one read line stays
  // faintly visible) down to windowHeight, with soft edges.
  const vh = window.innerHeight;
  const guidePx = (vh * settings.guideOffset) / 100;
  const linePx = settings.fontSize * 1.32;
  const topClear = Math.max(0, guidePx - linePx * 1.6);
  const topSolid = Math.max(0, guidePx - linePx * 0.15);
  const bottomPx = (vh * settings.windowHeight) / 100;
  const bottomSolid = Math.max(topSolid, bottomPx - Math.min(80, vh * 0.08));
  const mask = `linear-gradient(to bottom, transparent ${topClear}px, #000 ${topSolid}px, #000 ${bottomSolid}px, transparent ${bottomPx}px)`;
  const shade = `rgba(0,0,0,${settings.overlayOpacity})`;
  const backdrop = `linear-gradient(to bottom, ${shade} 0, ${shade} ${bottomSolid}px, rgba(0,0,0,0) ${bottomPx + 40}px)`;

  const onClick = (e: React.MouseEvent) => {
    const w = (e.target as HTMLElement).closest<HTMLElement>('[data-w]')?.dataset.w;
    if (w !== undefined) onTapWord(+w);
  };

  return (
    <div className="prompter">
      <div className="prompter-backdrop" style={{ background: backdrop }} />
      <div className="prompter-window" style={{ WebkitMaskImage: mask, maskImage: mask }}>
      <div
        ref={columnRef}
        className={'prompter-col' + (settings.highlight ? ' hl' : '')}
        style={{
          width: `${settings.textWidth}%`,
          fontSize: `${settings.fontSize}px`,
          color: settings.textColor,
          transform: `translate3d(${settings.textShift}vw, ${offset}px, 0)`,
        }}
        onClick={onClick}
      >
        {model.lines.map((line, i) => (
          <Line
            key={i}
            words={model.words}
            start={line.start}
            end={line.end}
            // Only lines touched by the position or the current phrase get changing props.
            readUpTo={Math.max(line.start, Math.min(currentWord, line.end))}
            phrase={line.start < line.end && model.words[line.start].phrase <= phrase && model.words[line.end - 1].phrase >= phrase ? phrase : -1}
          />
        ))}
        <div className="prompter-end">— end —</div>
      </div>
      </div>
      <div className="guide" style={{ top: `${settings.guideOffset}%` }} aria-hidden />
    </div>
  );
}

interface LineProps {
  words: ScriptModel['words'];
  start: number;
  end: number;
  readUpTo: number;
  phrase: number;
}

const Line = memo(function Line({ words, start, end, readUpTo, phrase }: LineProps) {
  if (start === end) return <div className="pline blank" />;
  const spans = [];
  for (let w = start; w < end; w++) {
    const cls = w < readUpTo ? 'read' : words[w].phrase === phrase ? 'cur' : undefined;
    spans.push(<span key={w} data-w={w} className={cls}>{words[w].text} </span>);
  }
  return <div className="pline">{spans}</div>;
});
