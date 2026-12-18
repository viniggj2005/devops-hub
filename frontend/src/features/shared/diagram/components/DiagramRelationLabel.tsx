import React from 'react';
import { measureText } from '../functions/DiagramLayout';
import type { NoteColors } from '../constants/DiagramPalette';
import type { DiagramPoint } from '../../../../interfaces/DiagramInterfaces';

const LABEL_FONT = '11px ui-sans-serif, system-ui, sans-serif';
const LABEL_HEIGHT = 20;
const LABEL_PADDING_X = 8;
const ROTATE_HANDLE_OFFSET = 18;
const ROTATE_HANDLE_RADIUS = 4.5;

interface DiagramRelationLabelProps {
  text: string;
  hint: string;
  scale: number;
  active: boolean;
  selected: boolean;
  dimmed: boolean;
  accent: string;
  rotation?: number;
  rotateHint: string;
  colors: NoteColors;
  position: DiagramPoint;
  onDoubleClick: () => void;
  onMouseDown: (event: React.MouseEvent) => void;
  onRotateMouseDown: (event: React.MouseEvent) => void;
  onContextMenu: (event: React.MouseEvent) => void;
}

const DiagramRelationLabel: React.FC<DiagramRelationLabelProps> = ({
  text,
  hint,
  scale,
  active,
  selected,
  dimmed,
  accent,
  colors,
  position,
  rotation = 0,
  rotateHint,
  onMouseDown,
  onContextMenu,
  onDoubleClick,
  onRotateMouseDown,
}) => {
  const width = measureText(text, LABEL_FONT) + LABEL_PADDING_X * 2;
  const topEdge = -LABEL_HEIGHT / 2;
  const rotateY = topEdge - ROTATE_HANDLE_OFFSET / scale;

  return (
    <g
      data-relation-label
      opacity={dimmed ? 0.15 : 1}
      transform={`translate(${position.x} ${position.y})${rotation ? ` rotate(${rotation})` : ''}`}
      style={{ cursor: 'move' }}
      onMouseDown={onMouseDown}
      onContextMenu={onContextMenu}
      onDoubleClick={(event) => {
        event.stopPropagation();
        onDoubleClick();
      }}
    >
      <title>{hint}</title>
      <rect
        x={-width / 2}
        y={-LABEL_HEIGHT / 2}
        width={width}
        height={LABEL_HEIGHT}
        rx={3}
        fill={colors.fill}
        stroke={active ? accent : colors.border}
        strokeWidth={active ? 1.5 : 1}
      />
      <text
        textAnchor="middle"
        dominantBaseline="central"
        fill={colors.text}
        style={{ font: LABEL_FONT }}
      >
        {text}
      </text>
      {selected && (
        <g data-export-ignore>
          <line
            x1={0}
            y1={topEdge}
            x2={0}
            y2={rotateY}
            stroke={accent}
            strokeWidth={1.5 / scale}
            pointerEvents="none"
          />
          <circle
            cx={0}
            cy={rotateY}
            r={ROTATE_HANDLE_RADIUS / scale}
            fill={accent}
            stroke="#ffffff"
            strokeWidth={1.5 / scale}
            style={{ cursor: 'grab' }}
            onMouseDown={(event) => {
              event.stopPropagation();
              onRotateMouseDown(event);
            }}
          >
            <title>{rotateHint}</title>
          </circle>
          {rotation !== 0 && (
            <text
              x={0}
              y={rotateY - 9 / scale}
              textAnchor="middle"
              fill={accent}
              fontSize={10 / scale}
              fontWeight={600}
              pointerEvents="none"
            >
              {`${Math.round(rotation)}°`}
            </text>
          )}
        </g>
      )}
    </g>
  );
};

export default DiagramRelationLabel;
