import React from 'react';
import talpadbIcon from '../../assets/images/talpadb.svg';

export const TALPADB_MODULE = {
  id: 'talpadb',
  name: 'TalpaDB',
  tagline: 'PostgreSQL, SQLite e Oracle',
  gradient: 'from-cyan-500 to-cyan-700',
  textGradient: 'from-cyan-500 to-cyan-700',
} as const;

const iconMaskStyle: React.CSSProperties = {
  maskSize: 'contain',
  maskRepeat: 'no-repeat',
  maskPosition: 'center',
  WebkitMaskSize: 'contain',
  WebkitMaskRepeat: 'no-repeat',
  WebkitMaskPosition: 'center',
  maskImage: `url(${talpadbIcon})`,
  WebkitMaskImage: `url(${talpadbIcon})`,
};

export const TalpadbModuleIcon: React.FC<{ className?: string }> = ({ className }) => (
  <span
    aria-hidden="true"
    style={iconMaskStyle}
    className={`inline-block shrink-0 bg-current ${className ?? ''}`}
  />
);
