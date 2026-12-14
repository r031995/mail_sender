# 7level — сайт, версия 2

Astro (статическая сборка) + собственный векторный движок сцен на canvas
(`src/scripts/engine.ts`, сцены в `src/scripts/scenes.ts`). Отдаётся nginx в Docker.
Из брендбука используется только логотип (`public/brand`).

- Локально: `npm i && npm run dev`
- Docker: `docker compose up -d --build` → http://<host>:8791
- Тексты и услуги: `src/data.ts`, страницы: `src/pages/*.astro`, стили: `src/styles/global.css`

Анимации: чёткая линейная графика в разрешении экрана (до 2×), один общий цикл
requestAnimationFrame, сцены вне экрана и в фоновой вкладке не рисуются,
при `prefers-reduced-motion` показывается один статичный кадр.
