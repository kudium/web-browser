/* Optional Radix props retain their normal defaults. */
/* eslint-disable react/require-default-props, react/jsx-props-no-spreading */
import {
  cloneElement,
  forwardRef,
  isValidElement,
  useEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactElement,
} from 'react';
import { Tooltip as RadixTooltip, type TooltipProps } from '@radix-ui/themes';
import { useAssistantPanelDocument } from './AssistantPanelContext';
import {
  subscribeTooltipLifecycle,
  tooltipInteractionAllowed,
} from '../../utils/tooltipLifecycle';

/** Preserve the trigger DOM and close delayed/restored hints on window changes. */
export const Tooltip = forwardRef<HTMLDivElement, TooltipProps>(
  function Tooltip(
    { children, open: controlled, defaultOpen = false, onOpenChange, ...props },
    ref,
  ) {
    const target = useAssistantPanelDocument();
    const [open, setOpen] = useState(defaultOpen);
    const intent = useRef(false);
    const change = (next: boolean) => {
      const allowed =
        next && intent.current && tooltipInteractionAllowed(target);
      setOpen(allowed);
      onOpenChange?.(allowed);
    };
    const callback = useRef(onOpenChange);
    callback.current = onOpenChange;
    useEffect(
      () =>
        subscribeTooltipLifecycle(target, () => {
          intent.current = false;
          setOpen(false);
          callback.current?.(false);
        }),
      [target],
    );
    const trigger = isValidElement<HTMLAttributes<HTMLElement>>(children)
      ? cloneElement(children as ReactElement<HTMLAttributes<HTMLElement>>, {
          onPointerMoveCapture: (event) => {
            children.props.onPointerMoveCapture?.(event);
            intent.current = tooltipInteractionAllowed(target);
          },
          onFocusCapture: (event) => {
            children.props.onFocusCapture?.(event);
            intent.current =
              tooltipInteractionAllowed(target) &&
              target.documentElement.dataset.inputModality !== 'pointer';
          },
          onPointerLeave: (event) => {
            children.props.onPointerLeave?.(event);
            intent.current = false;
          },
          onBlur: (event) => {
            children.props.onBlur?.(event);
            intent.current = false;
          },
        })
      : children;
    return (
      <RadixTooltip
        {...props}
        ref={ref}
        open={(controlled ?? open) && tooltipInteractionAllowed(target)}
        onOpenChange={change}
      >
        {trigger}
      </RadixTooltip>
    );
  },
);
