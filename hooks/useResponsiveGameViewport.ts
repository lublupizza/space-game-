import { useState, useEffect, RefObject } from 'react';

export const useResponsiveGameViewport = (containerRef: RefObject<HTMLDivElement>) => {
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const updateDimensions = () => {
      if (containerRef.current) {
        const { clientWidth, clientHeight } = containerRef.current;
        // Maintain a rough aspect ratio or fill available space depending on design
        // For mobile-first vertical games, we usually want full height
        setDimensions({
          width: clientWidth,
          height: clientHeight,
        });
      }
    };

    window.addEventListener('resize', updateDimensions);
    updateDimensions();

    return () => window.removeEventListener('resize', updateDimensions);
  }, [containerRef]);

  return dimensions;
};