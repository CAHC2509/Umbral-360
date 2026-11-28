import { Presence } from '@umbral/ui';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function Panel({ present, text = 'Panel' }: { present: boolean; text?: string }): React.ReactNode {
  return (
    <Presence present={present}>
      {present ? <div className="motion-rise">{text}</div> : null}
    </Presence>
  );
}

describe('Presence', () => {
  it('renders nothing while absent', () => {
    render(<Panel present={false} />);
    expect(screen.queryByText('Panel')).toBeNull();
  });

  it('marks the element open while present', () => {
    render(<Panel present />);
    expect(screen.getByText('Panel').dataset.state).toBe('open');
  });

  it('keeps the last content in a closed state until its exit animation ends', () => {
    const { rerender } = render(<Panel present text="Sofá Lino" />);
    rerender(<Panel present={false} />);
    const element = screen.getByText('Sofá Lino');
    expect(element.dataset.state).toBe('closed');
    for (const type of ['animationend', 'webkitAnimationEnd']) {
      fireEvent(element, new Event(type, { bubbles: true }));
    }
    expect(screen.queryByText('Sofá Lino')).toBeNull();
  });

  it('removes the element after a fallback delay when no animation runs', () => {
    vi.useFakeTimers();
    const { rerender } = render(<Panel present />);
    rerender(<Panel present={false} />);
    expect(screen.getByText('Panel')).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(screen.queryByText('Panel')).toBeNull();
  });

  it('reopens an element that is still leaving', () => {
    const { rerender } = render(<Panel present />);
    rerender(<Panel present={false} />);
    rerender(<Panel present />);
    expect(screen.getByText('Panel').dataset.state).toBe('open');
  });
});
