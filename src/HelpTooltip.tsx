import { useEffect, useId, useState, type ReactNode } from 'react';

export default function HelpTooltip({ description, children, align = 'start', pointerHovered }: {
  description: ReactNode;
  children: (descriptionId: string) => ReactNode;
  align?: 'start' | 'end';
  pointerHovered?: boolean;
}) {
  const id = useId();
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const visible = ((pointerHovered ?? hovered) || focused) && !dismissed;

  useEffect(() => {
    if (pointerHovered) setDismissed(false);
  }, [pointerHovered]);

  useEffect(() => {
    if (!visible) return;

    function dismissOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') setDismissed(true);
    }

    document.addEventListener('keydown', dismissOnEscape);
    return () => document.removeEventListener('keydown', dismissOnEscape);
  }, [visible]);

  return (
    <span
      className="help-anchor"
      onPointerEnter={() => {
        if (pointerHovered !== undefined) return;
        setHovered(true);
        setDismissed(false);
      }}
      onPointerLeave={() => setHovered(false)}
      onFocus={(event) => {
        setFocused(event.target.matches(':focus-visible'));
        setDismissed(false);
      }}
      onBlur={() => setFocused(false)}
    >
      {children(id)}
      <span className="help-tooltip" data-align={align} id={id} role="tooltip" hidden={!visible}>
        {description}
      </span>
    </span>
  );
}
