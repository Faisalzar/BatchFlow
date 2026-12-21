'use client';

import React from 'react';
import { Check, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import HoldButton, { type HoldButtonSize } from '@/components/HoldButton';

export interface DeleteHoldButtonProps {
  label?: string;
  doneLabel?: string;
  onConfirmDelete: () => void | Promise<void>;
  size?: HoldButtonSize;
  solid?: boolean;
  disabled?: boolean;
  holdTime?: number;
  stopPropagation?: boolean;
  title?: string;
  ariaLabel?: string;
  className?: string;
}

/**
 * Standard destructive delete action built on ReactBits HoldButton.
 * Single tap shows a quick hold-to-confirm hint; holding fills crimson and runs deletion.
 */
export function DeleteHoldButton({
  label = 'Hold to Delete',
  doneLabel = 'Deleted',
  onConfirmDelete,
  size = 'sm',
  solid = false,
  disabled = false,
  holdTime = 950,
  stopPropagation = false,
  title = 'Press and hold to delete',
  ariaLabel,
  className = '',
}: DeleteHoldButtonProps) {
  return (
    <HoldButton
      size={size}
      radius={size === 'xs' ? 8 : 10}
      holdTime={holdTime}
      stopPropagation={stopPropagation}
      disabled={disabled}
      title={title}
      ariaLabel={ariaLabel || label || title}
      icon={<Trash2 className="h-3.5 w-3.5" />}
      doneIcon={<Check className="h-3.5 w-3.5" />}
      doneLabel={doneLabel}
      backgroundColor={solid ? '#BE123C' : undefined}
      fillColor={solid ? '#881337' : '#BE123C'}
      textColor={solid ? '#FFFFFF' : undefined}
      fillTextColor="#FFFFFF"
      className={
        solid
          ? className
          : `[--hb-bg:#FFF1F2] dark:[--hb-bg:rgba(190,18,60,0.16)] [--hb-text:#BE123C] dark:[--hb-text:#FDA4AF] ${className}`
      }
      onTap={() => toast.info('Press & hold to confirm delete')}
      onHold={() => {
        void onConfirmDelete();
      }}
    >
      {label}
    </HoldButton>
  );
}
