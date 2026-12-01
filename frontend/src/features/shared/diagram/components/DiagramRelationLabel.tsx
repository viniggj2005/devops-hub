import React from 'react';
import { measureText } from '../functions/DiagramLayout';
import type { NoteColors } from '../constants/DiagramPalette';
import type { DiagramPoint } from '../../../../interfaces/DiagramInterfaces';

const LABEL_FONT = '11px ui-sans-serif, system-ui, sans-serif';
const LABEL_HEIGHT = 20;
const LABEL_PADDING_X = 8;

interface DiagramRelationLabelProps {
  text: string;
  hint: string;
  active: boolean;
  dimmed: boolean;
  accent: string;
  colors: NoteColors;
  position: DiagramPoint;
  onDoubleClick: () => void;
  onMouseDown: (event: React.MouseEvent) => void;
  onContextMenu: (event: React.MouseEvent) => void;
}

const DiagramRelationLabel: React.FC<DiagramRelationLabelProps> = ({
  text,
  hint,
  active,
  dimmed,
  accent,
  colors,
  position,
  onMouseDown,
  onContextMenu,
  onDoubleClick,
}) => {
  const width = measureText(text, LABEL_FONT) + LABEL_PADDING_X * 2;

  return (
    <g
      data-relation-label
      opacity={dimmed ? 0.15 : 1}
      transform={`translate(${position.x} ${position.y})`}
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
    </g>
  );
};

export default DiagramRelationLabel;
