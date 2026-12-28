import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { PWAUpdatePrompt } from './PWAUpdatePrompt';

describe('PWAUpdatePrompt component', () => {
  it('renders nothing when isVisible is false', () => {
    const { container } = render(
      <PWAUpdatePrompt
        isVisible={false}
        onUpdate={vi.fn()}
        onDismiss={vi.fn()}
      />
    );
    expect(container.firstChild).toBeNull();
  });

  it('renders app update banner when isVisible is true and handles update click', () => {
    const handleUpdate = vi.fn();
    render(
      <PWAUpdatePrompt
        isVisible={true}
        onUpdate={handleUpdate}
        onDismiss={vi.fn()}
      />
    );

    expect(screen.getByText('App Update Available')).toBeInTheDocument();
    expect(
      screen.getByText(/A new build of Palmedex is ready/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Update App Now/i }));
    expect(handleUpdate).toHaveBeenCalledTimes(1);
  });

  it('handles dismissal via Later button and dismiss icon', () => {
    const handleDismiss = vi.fn();
    render(
      <PWAUpdatePrompt
        isVisible={true}
        onUpdate={vi.fn()}
        onDismiss={handleDismiss}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Later/i }));
    fireEvent.click(screen.getByRole('button', { name: /Dismiss app update prompt/i }));
    expect(handleDismiss).toHaveBeenCalledTimes(2);
  });
});
