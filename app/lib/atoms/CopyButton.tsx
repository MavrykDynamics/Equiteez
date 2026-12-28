import { FC, HTMLAttributes, ReactNode, useMemo } from 'react';
import classNames from 'clsx';

import useCopyToClipboard from '~/lib/ui/useCopyToClipboard';
import useTippy from '~/lib/ui/useTippy';

export type CopyButtonProps = HTMLAttributes<HTMLButtonElement> & {
  mode?: 'default' | 'reverse';
  rounded?: 'sm' | 'base';
  text: string;
  small?: boolean;
  type?: 'button' | 'link' | 'block';
  /** A tippy theme in place of the legacy ones, e.g. the redesign's white "operation-hash" */
  tooltipTheme?: string;
  /** Replaces the content for a moment after a copy, e.g. a check icon */
  copiedChildren?: ReactNode;
};

export const CopyButton: FC<CopyButtonProps> = ({
  children,
  text,
  mode = 'default',
  small = false,
  className,
  type = 'button',
  rounded = 'sm',
  tooltipTheme,
  copiedChildren,
  ...rest
}) => {
  const { fieldRef, copy, copied, setCopied } =
    useCopyToClipboard<HTMLTextAreaElement>();

  const tippyProps = useMemo(
    () => ({
      trigger: 'mouseenter',
      hideOnClick: false,
      content: copied ? 'Copied!' : 'Copy',
      animation: 'shift-away-subtle',
      theme:
        tooltipTheme ?? (mode === 'reverse' ? 'equiteez reverse' : 'equiteez'),
      onHidden() {
        setCopied(false);
      },
    }),
    [copied, mode, setCopied, tooltipTheme]
  );

  const buttonRef = useTippy<HTMLButtonElement>(tippyProps);

  const handleCopyPress = () => {
    return copy();
  };

  const classNameMemo = useMemo(
    () =>
      type === 'button'
        ? classNames(
            'font-tnum leading-none select-none text-links',
            'transition ease-in-out duration-300',
            rounded === 'base' ? 'rounded' : 'rounded-sm',
            small ? 'text-body-xs' : 'text-body',
            className
          )
        : type === 'block'
        ? classNames(className)
        : classNames('hover:underline', className),
    [type, className, rounded, small]
  );

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={classNameMemo}
        {...rest}
        onClick={handleCopyPress}
      >
        {copied && copiedChildren ? copiedChildren : children}
      </button>

      {/* A textarea, not an input: an input drops line breaks from `text` */}
      <textarea ref={fieldRef} value={text} readOnly className="sr-only" />
    </>
  );
};
