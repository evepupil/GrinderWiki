import type { SVGProps } from "react";

const TEETH = [0, 45, 90, 135, 180, 225, 270, 315];

/** 站标：俯视的平刀磨盘——外圈、中孔和一圈刀齿。 */
export function BurrMark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeLinecap="round" aria-hidden="true" {...props}>
      <circle cx="16" cy="16" r="12.5" strokeWidth="2.6" />
      <circle cx="16" cy="16" r="3.4" strokeWidth="2.4" />
      {TEETH.map((deg) => (
        <line key={deg} x1="16" y1="6.7" x2="16" y2="9.7" strokeWidth="2.1" transform={`rotate(${deg} 16 16)`} />
      ))}
    </svg>
  );
}

/** 卡片标题右侧磨盘尺寸前的小图标，位置相当于评分前的星星。 */
export function BurrDot(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" {...props}>
      <circle cx="8" cy="8" r="5.6" stroke="currentColor" strokeWidth="2" />
      <circle cx="8" cy="8" r="1.9" fill="currentColor" />
    </svg>
  );
}
