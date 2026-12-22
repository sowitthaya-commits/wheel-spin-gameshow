import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { render } from '@testing-library/react';
import { WheelCanvas } from '../src/components/wheel/WheelCanvas';
import { WinnerModal } from '../src/components/wheel/WinnerModal';
import { SliceItem, SpinData } from '../src/types/game';

describe('WheelCanvas & WinnerModal Components', () => {
  const sampleSlices: SliceItem[] = [
    { id: 's1', label: 'iPhone 16 Pro', color: '#FF2E63', percentage: 20, stock: 1, wonCount: 0 },
    { id: 's2', label: 'Voucher 1000', color: '#08D9D6', percentage: 30, stock: 5, wonCount: 0 },
    { id: 's3', label: 'Keyring', color: '#F08A5D', percentage: 50, stock: 10, wonCount: 0 },
  ];

  it('renders canvas element without throwing', () => {
    const { container } = render(
      <WheelCanvas
        slices={sampleSlices}
        spinData={null}
        onSpinComplete={vi.fn()}
      />
    );
    const canvas = container.querySelector('canvas');
    expect(canvas).not.toBeNull();
  });

  it('renders WinnerModal when winner is present', () => {
    const { getByText } = render(
      <WinnerModal
        isOpen={true}
        playerName="คุณสมชาย"
        prizeLabel="iPhone 16 Pro"
        onClose={vi.fn()}
      />
    );
    expect(getByText(/ยินดีด้วย/i)).toBeDefined();
    expect(getByText('คุณสมชาย')).toBeDefined();
    expect(getByText('iPhone 16 Pro')).toBeDefined();
  });

  it('renders 50 dense slices cleanly with hidePercentages and custom emptyMessage', () => {
    const fillTextMock = vi.fn();
    const mockCtx = {
      save: vi.fn(),
      restore: vi.fn(),
      scale: vi.fn(),
      clearRect: vi.fn(),
      createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
      createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
      fillRect: vi.fn(),
      beginPath: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      translate: vi.fn(),
      rotate: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      closePath: vi.fn(),
      clip: vi.fn(),
      drawImage: vi.fn(),
      fillText: fillTextMock,
    };
    const origGetContext = HTMLCanvasElement.prototype.getContext;
    // @ts-expect-error mock canvas 2d context
    HTMLCanvasElement.prototype.getContext = vi.fn(() => mockCtx);

    try {
      const denseSlices: SliceItem[] = Array.from({ length: 50 }, (_, i) => ({
        id: `d${i}`,
        label: `ผู้โชคดีคนที่ ${i + 1}`,
        color: i % 2 === 0 ? '#B91C1C' : '#D97706',
        percentage: 2,
        stock: -1,
        wonCount: 0,
      }));

      const { rerender } = render(
        <WheelCanvas
          slices={denseSlices}
          spinData={null}
          hidePercentages={true}
          emptyMessage="ยังไม่มีรายชื่อผู้มีสิทธิ์"
        />
      );

      // Should not draw percentage subtext
      const drawnStrings = fillTextMock.mock.calls.map(c => String(c[0]));
      expect(drawnStrings.some(t => t.includes('%'))).toBe(false);
      expect(drawnStrings.some(t => t.includes('ผู้โชคดี'))).toBe(true);

      // Empty slices should draw custom emptyMessage
      fillTextMock.mockClear();
      rerender(
        <WheelCanvas
          slices={[]}
          spinData={null}
          hidePercentages={true}
          emptyMessage="ยังไม่มีรายชื่อผู้มีสิทธิ์"
        />
      );
      const emptyDrawn = fillTextMock.mock.calls.map(c => String(c[0]));
      expect(emptyDrawn).toContain('ยังไม่มีรายชื่อผู้มีสิทธิ์');
    } finally {
      HTMLCanvasElement.prototype.getContext = origGetContext;
    }
  });
});
