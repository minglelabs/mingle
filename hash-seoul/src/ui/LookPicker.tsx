// Choosing an avatar: a live preview and four rows of choices (fur, jacket,
// skirt, hat). Used on the entry screen and in the settings.

import { useEffect, useRef, useState } from 'react';
import type { AvatarLook } from '../../shared/protocol.ts';
import { t, type CopyKey } from '../i18n/copy.ts';
import { randomLook } from '../session.ts';
import { AvatarPreview, BOTTOM_COLORS, FUR_COLORS, HAT_COUNT, TOP_COLORS } from '../world/avatar.ts';
import { DiceIcon } from './icons.tsx';

type Part = 'fur' | 'top' | 'bottom' | 'hat';
const PARTS: Array<{ part: Part; label: CopyKey }> = [
  { part: 'fur', label: 'entry.fur' },
  { part: 'top', label: 'entry.top' },
  { part: 'bottom', label: 'entry.bottom' },
  { part: 'hat', label: 'entry.hat' },
];
const HAT_GLYPH = ['—', '🎩', '👑', '🎀', '🤴', '🎅'];

export function LookPicker({ look, onChange }: { look: AvatarLook; onChange: (look: AvatarLook) => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previewRef = useRef<AvatarPreview | null>(null);
  const [part, setPart] = useState<Part>('fur');

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      previewRef.current = new AvatarPreview(canvas, look);
    } catch {
      previewRef.current = null; // no WebGL: the picker still works, just without the preview
    }
    return () => {
      previewRef.current?.dispose();
      previewRef.current = null;
    };
    // The preview is made once; later changes go through setLook below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    previewRef.current?.setLook(look);
  }, [look]);

  const colors = part === 'fur' ? FUR_COLORS : part === 'top' ? TOP_COLORS : part === 'bottom' ? BOTTOM_COLORS : null;

  return (
    <div className="look">
      <div className="look-preview">
        <canvas ref={canvasRef} width={220} height={220} />
        <button
          type="button"
          className="look-random"
          data-testid="look-random"
          onClick={() => {
            onChange(randomLook());
            previewRef.current?.wave();
          }}
        >
          <DiceIcon />
          {t('entry.random')}
        </button>
      </div>
      <div className="look-controls">
        <div className="look-tabs" role="tablist">
          {PARTS.map((entry) => (
            <button key={entry.part} type="button" role="tab" aria-selected={part === entry.part} className={part === entry.part ? 'on' : ''} onClick={() => setPart(entry.part)}>
              {t(entry.label)}
            </button>
          ))}
        </div>
        <div className="look-swatches">
          {colors
            ? colors.map((color, index) => (
                <button
                  key={color}
                  type="button"
                  aria-label={`${t(PARTS.find((entry) => entry.part === part)!.label)} ${index + 1}`}
                  aria-pressed={!(look.suit === 1 && part !== 'fur') && look[part] === index}
                  className={!(look.suit === 1 && part !== 'fur') && look[part] === index ? 'swatch on' : 'swatch'}
                  style={{ background: color }}
                  // A jacket or skirt color takes Santa's suit off.
                  onClick={() => onChange({ ...look, [part]: index, suit: part === 'fur' ? look.suit : 0 })}
                />
              )).concat(
                part === 'top' || part === 'bottom'
                  ? [
                      <button key="santa" type="button" aria-label={t('entry.santa')} aria-pressed={look.suit === 1} data-testid="look-santa" className={look.suit === 1 ? 'swatch hat on' : 'swatch hat'} onClick={() => onChange({ ...look, suit: look.suit === 1 ? 0 : 1 })}>
                        🎅
                      </button>,
                    ]
                  : [],
              )
            : Array.from({ length: HAT_COUNT }, (_, index) => (
                <button key={index} type="button" aria-pressed={look.hat === index} className={look.hat === index ? 'swatch hat on' : 'swatch hat'} onClick={() => onChange({ ...look, hat: index })}>
                  {HAT_GLYPH[index]}
                </button>
              ))}
        </div>
      </div>
    </div>
  );
}
