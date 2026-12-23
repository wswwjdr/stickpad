/**
 * StickPad 极简几何双层便贴徽标。
 *
 * @returns 内联 SVG 图标元素
 */
export function BrandMark() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <rect
        x="2.25"
        y="2.25"
        width="9.5"
        height="9.5"
        rx="2.6"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <path
        d="M5.5 13.75h6a2.25 2.25 0 0 0 2.25-2.25v-6"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M5 6h4M5 8.5h2.6"
        stroke="currentColor"
        strokeWidth="1.45"
        strokeLinecap="round"
      />
    </svg>
  );
}
