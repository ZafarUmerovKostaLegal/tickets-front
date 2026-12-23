import './liquidGlass.css';

export const LIQUID_GLASS_FILTER_ID = 'kl-liquid-glass';

/**
 * Карта смещения: красный канал — сдвиг по X, синий — по Y, серый центр — без искажения.
 * Края преломляют фон сильнее, как у линзы.
 */
const DISPLACEMENT_MAP = 'data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%20100%20100%22%20preserveAspectRatio%3D%22none%22%3E%3Cdefs%3E%3ClinearGradient%20id%3D%22r%22%20x1%3D%221%22%20y1%3D%220%22%20x2%3D%220%22%20y2%3D%220%22%3E%3Cstop%20offset%3D%220%22%20stop-color%3D%22%23000%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%23f00%22%2F%3E%3C%2FlinearGradient%3E%3ClinearGradient%20id%3D%22b%22%20x1%3D%220%22%20y1%3D%220%22%20x2%3D%220%22%20y2%3D%221%22%3E%3Cstop%20offset%3D%220%22%20stop-color%3D%22%23000%22%2F%3E%3Cstop%20offset%3D%221%22%20stop-color%3D%22%2300f%22%2F%3E%3C%2FlinearGradient%3E%3Cfilter%20id%3D%22f%22%3E%3CfeGaussianBlur%20stdDeviation%3D%227%22%2F%3E%3C%2Ffilter%3E%3C%2Fdefs%3E%3Crect%20width%3D%22100%22%20height%3D%22100%22%20fill%3D%22%23000%22%2F%3E%3Crect%20width%3D%22100%22%20height%3D%22100%22%20fill%3D%22url(%23r)%22%2F%3E%3Crect%20width%3D%22100%22%20height%3D%22100%22%20fill%3D%22url(%23b)%22%20style%3D%22mix-blend-mode%3Ascreen%22%2F%3E%3Crect%20x%3D%2214%22%20y%3D%2214%22%20width%3D%2272%22%20height%3D%2272%22%20rx%3D%2216%22%20fill%3D%22%23808080%22%20filter%3D%22url(%23f)%22%2F%3E%3C%2Fsvg%3E';

/**
 * SVG-фильтр для класса .liquid-glass. Рендерить один раз на странице.
 * Искажение работает только в Chromium (WebView2, Android WebView, Chrome, Edge);
 * Safari и Firefox показывают обычное размытие.
 */
export function LiquidGlassDefs() {
    return (
        <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden focusable="false">
            <defs>
                <filter
                    id={LIQUID_GLASS_FILTER_ID}
                    x="0"
                    y="0"
                    width="1"
                    height="1"
                    primitiveUnits="objectBoundingBox"
                    colorInterpolationFilters="sRGB"
                >
                    <feImage x="0" y="0" width="1" height="1" preserveAspectRatio="none" result="map" href={DISPLACEMENT_MAP} />
                    <feDisplacementMap in="SourceGraphic" in2="map" scale="0.22" xChannelSelector="R" yChannelSelector="B" />
                </filter>
            </defs>
        </svg>
    );
}
