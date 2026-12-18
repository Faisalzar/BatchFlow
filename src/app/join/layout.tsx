import React from 'react';
import { rubyFontVariables } from '../ruby-fonts';

export default function JoinLayout({ children }: { children: React.ReactNode }) {
  return <div className={rubyFontVariables}>{children}</div>;
}
