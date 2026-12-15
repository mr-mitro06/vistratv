import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Channel } from '../types/tv';
import { ChannelCard } from './ChannelCard';

interface VirtualizedChannelGridProps {
  channels: Channel[];
  watchTimeMap?: Map<string, number>;
  onDuplicate?: (channel: Channel) => void;
}

const DEFAULT_ROW_HEIGHT = 204;
const GAP = 12;
const OVERSCAN_ROWS = 3;

function getColumnsForWidth(width: number): number {
  if (width >= 1900) return 6;
  if (width >= 1450) return 5;
  if (width >= 1060) return 4;
  if (width >= 720) return 3;
  if (width >= 480) return 2;
  return 1;
}

export function VirtualizedChannelGrid({
  channels,
  watchTimeMap,
  onDuplicate
}: VirtualizedChannelGridProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const sampleItemRef = useRef<HTMLDivElement>(null);
  const [rowHeight, setRowHeight] = useState(DEFAULT_ROW_HEIGHT);
  const [columns, setColumns] = useState(() =>
    typeof window !== 'undefined' ? getColumnsForWidth(window.innerWidth) : 4
  );
  const [scrollY, setScrollY] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(() =>
    typeof window !== 'undefined' ? window.innerHeight : 900
  );
  const [containerTop, setContainerTop] = useState(0);

  useEffect(() => {
    const updateMetrics = () => {
      const el = containerRef.current;
      if (el) {
        setColumns(getColumnsForWidth(el.clientWidth));
        const rect = el.getBoundingClientRect();
        setContainerTop(rect.top + window.scrollY);
      }
      if (sampleItemRef.current && sampleItemRef.current.offsetHeight > 80) {
        setRowHeight(sampleItemRef.current.offsetHeight);
      }
      setViewportHeight(window.innerHeight);
    };

    updateMetrics();
    const ro = new ResizeObserver(updateMetrics);
    if (containerRef.current) ro.observe(containerRef.current);
    if (sampleItemRef.current) ro.observe(sampleItemRef.current);

    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        setScrollY(window.scrollY);
        if (containerRef.current) {
          const rect = containerRef.current.getBoundingClientRect();
          setContainerTop(rect.top + window.scrollY);
        }
      });
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', updateMetrics);
    return () => {
      ro.disconnect();
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', updateMetrics);
    };
  }, [channels.length]);

  const totalRows = Math.ceil(channels.length / columns);
  const stride = rowHeight + GAP;

  const { startRow, endRow, topPadding, bottomPadding } = useMemo(() => {
    const relScroll = Math.max(0, scrollY - containerTop);
    const firstVisible = Math.floor(relScroll / stride);
    const visibleRows = Math.ceil(viewportHeight / stride) + 1;
    const start = Math.max(0, firstVisible - OVERSCAN_ROWS);
    const end = Math.min(totalRows, firstVisible + visibleRows + OVERSCAN_ROWS);
    return {
      startRow: start,
      endRow: end,
      topPadding: start * stride,
      bottomPadding: Math.max(0, (totalRows - end) * stride)
    };
  }, [scrollY, containerTop, viewportHeight, totalRows, stride]);

  const visibleChannels = useMemo(() => {
    const startIdx = startRow * columns;
    const endIdx = Math.min(channels.length, endRow * columns);
    return channels.slice(startIdx, endIdx).map((ch, offset) => ({
      channel: ch,
      index: startIdx + offset
    }));
  }, [channels, startRow, endRow, columns]);

  const handleGridKeyDown = useCallback(
    (e: React.KeyboardEvent, index: number) => {
      let targetIndex = -1;
      if (e.key === 'ArrowRight') targetIndex = index + 1;
      else if (e.key === 'ArrowLeft') targetIndex = index - 1;
      else if (e.key === 'ArrowDown') targetIndex = index + columns;
      else if (e.key === 'ArrowUp') targetIndex = index - columns;
      else return;

      if (targetIndex < 0 || targetIndex >= channels.length) return;
      e.preventDefault();

      const targetRow = Math.floor(targetIndex / columns);
      const targetTop = containerTop + targetRow * stride;
      if (
        targetTop < window.scrollY + 80 ||
        targetTop > window.scrollY + window.innerHeight - 160
      ) {
        window.scrollTo({
          top: Math.max(0, targetTop - window.innerHeight * 0.3),
          behavior: 'smooth'
        });
      }

      requestAnimationFrame(() => {
        const el = containerRef.current?.querySelector<HTMLElement>(
          `[data-grid-index="${targetIndex}"]`
        );
        el?.focus();
      });
    },
    [channels.length, columns, containerTop, stride]
  );

  return (
    <div ref={containerRef} className="w-full">
      {topPadding > 0 && <div style={{ height: topPadding }} aria-hidden="true" />}
      <div
        className="grid gap-3"
        style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
      >
        {visibleChannels.map(({ channel, index }, i) => (
          <div key={channel.id} ref={i === 0 ? sampleItemRef : undefined}>
            <ChannelCard
              channel={channel}
              playlist={channels}
              lastWatchedAt={watchTimeMap?.get(channel.id)}
              dataIndex={index}
              onGridKeyDown={handleGridKeyDown}
              onDuplicate={onDuplicate}
            />
          </div>
        ))}
      </div>
      {bottomPadding > 0 && <div style={{ height: bottomPadding }} aria-hidden="true" />}
    </div>
  );
}
