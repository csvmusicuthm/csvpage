import React from 'react';

interface Device3DProps {
  /** Nominal (unscaled) device width / height, used for the contact shadow. */
  width: number;
  height: number;
  rotateX?: number;
  rotateY?: number;
  rotateZ?: number;
  scale?: number;
  x?: number;
  y?: number;
  z?: number;
  perspective?: number;
  /** Contact-shadow colour (dark on cream, black on green). */
  shadowColor?: string;
  opacity?: number;
  children: React.ReactNode;
}

/**
 * Strong-perspective 3D stage for a device. The device rotates in preserve-3d space while a
 * deep contact shadow stays in the flat ground plane and shifts/stretches with the angle.
 */
export const Device3D: React.FC<Device3DProps> = ({
  width,
  height,
  rotateX = 0,
  rotateY = 0,
  rotateZ = 0,
  scale = 1,
  x = 0,
  y = 0,
  z = 0,
  perspective = 1400,
  shadowColor = 'rgba(0, 0, 0, 0.55)',
  opacity = 1,
  children,
}) => {
  const rad = (Math.abs(rotateY) * Math.PI) / 180;
  const shadowW = width * scale * (0.55 + 0.45 * Math.cos(rad));
  const shadowShift = -rotateY * 2.6 * scale + x;
  const shadowTop = height * (0.5 + 0.5 * scale) + y + 18 - rotateX * 1.2;
  const shadowOpacity = 0.75 - Math.min(0.3, Math.abs(rotateX) / 80);

  return (
    <div
      style={{
        position: 'relative',
        width,
        height,
        perspective,
        perspectiveOrigin: '50% 45%',
        opacity,
      }}
    >
      {/* Deep contact shadow in the ground plane */}
      <div
        style={{
          position: 'absolute',
          left: (width - shadowW) / 2 + shadowShift,
          top: shadowTop,
          width: shadowW,
          height: 70 * scale,
          borderRadius: '50%',
          background: shadowColor,
          opacity: shadowOpacity,
          filter: `blur(${26 + Math.abs(rotateY) * 0.5}px)`,
        }}
      />

      <div
        style={{
          position: 'relative',
          width,
          height,
          transformStyle: 'preserve-3d',
          transform: `translate3d(${x}px, ${y}px, ${z}px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) rotateZ(${rotateZ}deg) scale(${scale})`,
        }}
      >
        {children}
      </div>
    </div>
  );
};
