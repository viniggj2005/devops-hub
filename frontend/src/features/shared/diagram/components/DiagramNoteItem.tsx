import React, { useRef } from 'react';
import { noteColors } from '../constants/DiagramPalette';
import type { DiagramNote } from '../../../../interfaces/DiagramInterfaces';

const NOTE_FONT = '12px ui-sans-serif, system-ui, sans-serif';
const HANDLE_SIZE = 10;
const ROTATE_HANDLE_OFFSET = 22;
const ROTATE_HANDLE_RADIUS = 5;

export type NoteDragAction = 'move' | 'resize' | 'rotate';

interface DiagramNoteItemProps {
  note: DiagramNote;
  scale: number;
  accent: string;
  hint: string;
  editing: boolean;
  selected: boolean;
  resizeHint: string;
  rotateHint: string;
  placeholder: string;
  onCancelEdit: () => void;
  onOpen: (note: DiagramNote) => void;
  onCommit: (note: DiagramNote, text: string) => void;
  onContextMenu: (event: React.MouseEvent, note: DiagramNote) => void;
  onDragStart: (event: React.MouseEvent, note: DiagramNote, action: NoteDragAction) => void;
}

const DiagramNoteItem: React.FC<DiagramNoteItemProps> = ({
  note,
  scale,
  accent,
  hint,
  editing,
  selected,
  resizeHint,
  rotateHint,
  placeholder,
  onOpen,
  onCommit,
  onDragStart,
  onCancelEdit,
  onContextMenu,
}) => {
  const cancelledRef = useRef(false);
  const colors = noteColors[note.color] ?? noteColors.yellow;
  const handleSize = HANDLE_SIZE / scale;
  const rotation = note.rotation ?? 0;
  const centerX = note.x + note.width / 2;
  const centerY = note.y + note.height / 2;
  const rotateY = note.y - ROTATE_HANDLE_OFFSET / scale;

  return (
    <g data-note transform={rotation ? `rotate(${rotation} ${centerX} ${centerY})` : undefined}>
      <foreignObject
        x={note.x}
        y={note.y}
        width={note.width}
        height={note.height}
        style={{ cursor: editing ? 'text' : 'move' }}
        onMouseDown={(event) => !editing && onDragStart(event, note, 'move')}
        onContextMenu={(event) => onContextMenu(event, note)}
        onDoubleClick={(event) => {
          event.stopPropagation();
          onOpen(note);
        }}
      >
        <div
          {...{ xmlns: 'http://www.w3.org/1999/xhtml' }}
          title={editing ? undefined : hint}
          style={{
            width: '100%',
            height: '100%',
            font: NOTE_FONT,
            overflow: 'hidden',
            borderRadius: 4,
            color: colors.text,
            padding: '6px 8px',
            boxSizing: 'border-box',
            whiteSpace: 'pre-wrap',
            overflowWrap: 'anywhere',
            background: colors.fill,
            border: `1px solid ${colors.border}`,
            boxShadow: '0 2px 6px rgba(0, 0, 0, 0.18)',
          }}
        >
          {editing ? (
            <textarea
              autoFocus
              spellCheck={false}
              defaultValue={note.text}
              placeholder={placeholder}
              onMouseDown={(event) => event.stopPropagation()}
              onDoubleClick={(event) => event.stopPropagation()}
              onFocus={(event) => {
                cancelledRef.current = false;
                event.currentTarget.select();
              }}
              onBlur={(event) => {
                if (!cancelledRef.current) onCommit(note, event.currentTarget.value);
              }}
              onKeyDown={(event) => {
                event.stopPropagation();
                if (event.key === 'Escape') {
                  cancelledRef.current = true;
                  onCancelEdit();
                }
                if (event.key === 'Enter' && (event.ctrlKey || event.metaKey))
                  event.currentTarget.blur();
              }}
              style={{
                width: '100%',
                height: '100%',
                font: 'inherit',
                color: 'inherit',
                border: 'none',
                resize: 'none',
                outline: 'none',
                padding: 0,
                background: 'transparent',
              }}
            />
          ) : (
            note.text || <span style={{ opacity: 0.55 }}>{placeholder}</span>
          )}
        </div>
      </foreignObject>
      {selected && !editing && (
        <g data-export-ignore>
          <rect
            x={note.x - 3 / scale}
            y={note.y - 3 / scale}
            width={note.width + 6 / scale}
            height={note.height + 6 / scale}
            rx={6 / scale}
            fill="none"
            stroke={accent}
            strokeWidth={1.5 / scale}
            pointerEvents="none"
          />
          <line
            x1={centerX}
            y1={note.y - 3 / scale}
            x2={centerX}
            y2={rotateY}
            stroke={accent}
            strokeWidth={1.5 / scale}
            pointerEvents="none"
          />
          <circle
            cx={centerX}
            cy={rotateY}
            r={ROTATE_HANDLE_RADIUS / scale}
            fill={accent}
            stroke="#ffffff"
            strokeWidth={1.5 / scale}
            style={{ cursor: 'grab' }}
            onMouseDown={(event) => onDragStart(event, note, 'rotate')}
          >
            <title>{rotateHint}</title>
          </circle>
          {rotation !== 0 && (
            <text
              x={centerX}
              y={rotateY - 10 / scale}
              textAnchor="middle"
              fill={accent}
              fontSize={10 / scale}
              fontWeight={600}
              pointerEvents="none"
            >
              {`${Math.round(rotation)}°`}
            </text>
          )}
          <rect
            x={note.x + note.width - handleSize / 2}
            y={note.y + note.height - handleSize / 2}
            width={handleSize}
            height={handleSize}
            rx={2 / scale}
            fill={accent}
            style={{ cursor: 'nwse-resize' }}
            onMouseDown={(event) => onDragStart(event, note, 'resize')}
          >
            <title>{resizeHint}</title>
          </rect>
        </g>
      )}
    </g>
  );
};

export default DiagramNoteItem;
