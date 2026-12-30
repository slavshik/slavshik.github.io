/*
 * Обои страницы: src/wallpaper.png, бесшовная плитка. Запуск — make wallpaper.
 *
 * Рисунок — решётка из двенадцатилучевых звёзд, как на стенах в «Олдбое»
 * Пак Чхан Ука. Сам орнамент старинный, «лист конопли»: треугольная сетка, и
 * в каждом треугольнике три луча из вершин сходятся в середине.
 *
 * Файл один на обе темы. Цвет у линий один и средний по светлоте, вся форма
 * — в прозрачности: на бумаге линия выходит чуть темнее фона, на тёмной теме
 * — чуть светлее, и на столько же. Отдельной тёмной копии не нужно, и смена
 * темы проходит плавно вместе с цветом фона.
 *
 * PNG пишется руками, палитрой в несколько ступеней прозрачности: больше при
 * такой бледной линии глаз не различает, а кодировщик в зависимости не нужен.
 * Файл меньше 4 KiB vite вклеивает прямо в CSS — обои приходят вместе с
 * первой отрисовкой, а не вспыхивают после неё.
 */

import { writeFileSync } from 'node:fs';
import { crc32, deflateSync } from 'node:zlib';

import { chromium } from '@playwright/test';

const OUT = 'src/wallpaper.png';
// Старое золото. Светлота подобрана так, чтобы на обеих темах линия отходила
// от фона на одни 0.75 L*: правишь ALPHA — проверь обе.
const COLOR = [0x83, 0x73, 0x30];
const ALPHA = 0.02; // непрозрачность линии: узор едва проступает, так и задумано
const LINE = 5.5; // толщина линии, px страницы
// Плитка — две звезды: в углу и в середине. H — сторона треугольника, W
// обязана быть H·√3, но плитке нужны целые пиксели; 82 и 142 врут на 0.02%.
const W = 142;
const H = 82;
const SCALE = 2; // под ретину
const STEPS = 6; // ступеней прозрачности; в 4 бита влезает до шестнадцати

/* ── Рисунок ───────────────────────────────────────────────────────────── */

// Из каждой звезды: три ребра сетки (остальные три придут от соседей) и
// шесть коротких лучей к серединам треугольников.
const RAYS = [
	[0, H],
	[W / 2, H / 2],
	[W / 2, -H / 2],
	...[-1, 1].flatMap((s) => [
		[(s * W) / 3, 0],
		[(s * W) / 6, H / 2],
		[(s * W) / 6, -H / 2],
	]),
];
const star = (x, y) => RAYS.map(([dx, dy]) => `M${x} ${y}l${dx} ${dy}`).join('');

let d = '';
// С запасом на соседние плитки: всё, что вылезло за край, входит с другого.
for (let y = -1; y <= 2; y++)
	for (let x = -1; x <= 2; x++) d += star(x * W, y * H) + star((x + 0.5) * W, (y + 0.5) * H);

/* ── Растр ─────────────────────────────────────────────────────────────── */

const browser = await chromium.launch();
const page = await browser.newPage({
	viewport: { width: W, height: H },
	deviceScaleFactor: SCALE,
});
await page.setContent(
	`<style>body{margin:0;background:#000}svg{display:block}</style>
	<svg width="${W}" height="${H}" stroke="#fff" stroke-width="${LINE}"
		stroke-linecap="round"><path d="${d}"/></svg>`,
);
// Белым по чёрному: яркость пикселя и есть покрытие линией.
const w = W * SCALE;
const h = H * SCALE;
const coverage = await page.evaluate(
	async ([src, w, h]) => {
		const img = new Image();
		img.src = src;
		await img.decode();
		const c = document.createElement('canvas');
		c.width = w;
		c.height = h;
		const ctx = c.getContext('2d');
		ctx.drawImage(img, 0, 0);
		const d = ctx.getImageData(0, 0, w, h).data;
		return Array.from({ length: w * h }, (_, i) => d[i * 4]);
	},
	[`data:image/png;base64,${(await page.screenshot()).toString('base64')}`, w, h],
);
await browser.close();

/* ── PNG: палитра, 4 бита ──────────────────────────────────────────────── */

const row = w / 2 + 1; // байт фильтра и по два пикселя в байте
const raw = Buffer.alloc(row * h);
coverage.forEach((v, i) => {
	const x = i % w;
	const step = Math.round((v / 255) * (STEPS - 1));
	raw[Math.floor(i / w) * row + 1 + (x >> 1)] |= x % 2 ? step : step << 4;
});

const chunk = (type, data) => {
	const body = Buffer.concat([Buffer.from(type), data]);
	const out = Buffer.alloc(body.length + 8);
	out.writeUInt32BE(data.length, 0);
	body.copy(out, 4);
	out.writeUInt32BE(crc32(body), body.length + 4);
	return out;
};
const head = Buffer.alloc(13);
head.writeUInt32BE(w, 0);
head.writeUInt32BE(h, 4);
head.set([4, 3], 8); // глубина 4, палитра
const steps = [...Array(STEPS).keys()];
const png = Buffer.concat([
	Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
	chunk('IHDR', head),
	chunk('PLTE', Buffer.from(steps.flatMap(() => COLOR))),
	chunk('tRNS', Buffer.from(steps.map((i) => Math.round((i / (STEPS - 1)) * ALPHA * 255)))),
	chunk('IDAT', deflateSync(raw, { level: 9 })),
	chunk('IEND', Buffer.alloc(0)),
]);
writeFileSync(OUT, png);
console.log(`${OUT}: ${w}×${h}, ${(png.length / 1024).toFixed(2)} KiB`);
