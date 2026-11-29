import React from 'react';

export const LYNXMODELER_MODULE = {
  id: 'lynxmodeler',
  name: 'LynxModeler',
  tagline: 'PostgreSQL e Oracle',
  gradient: 'from-indigo-500 to-indigo-700',
  textGradient: 'from-indigo-500 to-indigo-700',
} as const;

const lynxMaskStyle: React.CSSProperties = {
  maskSize: 'contain',
  maskPosition: 'center',
  maskRepeat: 'no-repeat',
  WebkitMaskSize: 'contain',
  maskImage: 'url(/lynx.png)',
  WebkitMaskPosition: 'center',
  WebkitMaskRepeat: 'no-repeat',
  WebkitMaskImage: 'url(/lynx.png)',
};

export const LynxModelerModuleIcon: React.FC<{ className?: string }> = ({ className = '' }) => (
  <span
    aria-hidden="true"
    style={lynxMaskStyle}
    className={`inline-block shrink-0 bg-current ${className}`}
  />
);
