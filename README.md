# 7level — сайт

Astro (статическая сборка) + собственный 16-битный изометрический движок на canvas
(`src/scripts/pixel.ts`, сцены в `src/scripts/scenes.ts`). Отдаётся nginx в Docker.

- Локально: `npm i && npm run dev`
- Docker: `docker compose up -d --build` → http://<host>:8790
- Тексты и услуги: `src/data.ts`, страницы: `src/pages/*.astro`, стили бренда: `src/styles/global.css`

Анимации: сцены рисуются в низком разрешении и масштабируются целым множителем,
24 кадра/с, останавливаются вне экрана и в фоне, при `prefers-reduced-motion` — статичный кадр.
