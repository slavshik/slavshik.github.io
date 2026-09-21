import { expect, test } from '@playwright/test';

import type { TvInstance } from '../../src/tv/index.js';

/* Стенд кладёт телевизор в window — только он, и только для консоли и вот
   таких проверок. В продакшене этого нет. */
declare global {
	interface Window {
		tv: TvInstance;
	}
}

/*
 * Стенд легко сломать незаметно: на него никто не смотрит, пока он не
 * понадобился, а он единственный, кто дёргает src/tv/lab.ts. Проверка
 * простая — открылся, собрал ползунки из параметров, нарисовал кадр и не
 * насыпал ошибок в консоль.
 */

test('стенд телевизора живой', async ({ page }) => {
	const errors: string[] = [];
	page.on('console', (m) => {
		if (m.type() === 'error') errors.push(m.text());
	});
	page.on('pageerror', (e) => errors.push(String(e)));

	await page.goto('/lab/tv.html');
	await page.waitForSelector('#tv-stage canvas');

	// Ползунки строятся из объекта параметров, а он один и тот же с продом:
	// если их нет, значит пульт не собрался.
	const sliders = page.locator('input[type="range"]');
	expect(await sliders.count()).toBeGreaterThan(10);

	// Стенд ловит собственные ошибки в этот блок — он обязан быть пустым.
	await expect(page.locator('#err')).toHaveText('');
	expect(errors).toEqual([]);
});

test('кнопки стенда дёргают телевизор, а не падают', async ({ page }) => {
	const errors: string[] = [];
	page.on('pageerror', (e) => errors.push(String(e)));

	await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
	await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
	await page.goto('/lab/tv.html');
	await page.waitForSelector('#tv-stage canvas');

	// Физика подъёма и возврата проверяется в plug.test.ts за сотни шагов
	// без рендера. Здесь проверяем проводку кнопок, включая отпускание вилки.
	for (const label of ['kick', 'wheelUp', 'wheelDown', 'swipeUp', 'swipeSide', 'reset']) {
		await page.locator(`[data-act="${label}"]`).click();
	}
	const before = await page.evaluate(() => window.tv.internals.state.y);
	await page.locator('[data-act="tug"]').click();
	expect(await page.evaluate(() => window.tv.internals.plugHold.active)).toBe(true);
	// Несколько кадров настоящего mount(): кнопка связана с шагом физики.
	// Долгое затухание после отпускания остаётся юнит-тесту.
	await page.clock.runFor(200);
	const lifted = await page.evaluate(() => {
		const { state } = window.tv.internals;
		return { y: state.y, grounded: state.grounded };
	});
	expect(lifted.y).toBeGreaterThan(before + 0.05);
	expect(lifted.grounded).toBe(false);
	await page.clock.fastForward(900);
	expect(await page.evaluate(() => window.tv.internals.plugHold.active)).toBe(false);

	expect(errors).toEqual([]);
});

test('экран декодирует видео как sRGB и сохраняет снег через сутки', async ({ page }) => {
	await page.goto('/lab/tv.html');
	await page.waitForSelector('#tv-stage canvas');
	const result = await page.evaluate(() => {
		const I = window.tv.internals;
		I.setPaused(true);
		I.parts.body.position.set(I.env.homeX, 0.5, 0);
		I.parts.body.rotation.z = 0;
		const u = I.parts.screenMat.uniforms;
		const original = u.uTex!.value as import('three').DataTexture;
		const Texture = original.constructor as typeof import('three').DataTexture;
		const pixels = new Uint8Array([128, 96, 64, 255]);
		const still = new Texture(pixels, 1, 1);
		still.colorSpace = 'srgb';
		still.needsUpdate = true;
		const video = new Texture(pixels, 1, 1);
		video.needsUpdate = true;
		const gl = I.renderer.getContext();
		const capture = (): Uint8Array => {
			I.render();
			const data = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
			gl.readPixels(
				0,
				0,
				gl.drawingBufferWidth,
				gl.drawingBufferHeight,
				gl.RGBA,
				gl.UNSIGNED_BYTE,
				data,
			);
			return data;
		};
		u.uIntensity!.value = 1;
		u.uRoll!.value = 0;
		u.uTexMix!.value = 1;
		u.uTex!.value = still;
		u.uVideo!.value = false;
		const a = capture();
		u.uTex!.value = video;
		u.uVideo!.value = true;
		const b = capture();
		let difference = 0;
		for (let i = 0; i < a.length; i++)
			difference = Math.max(difference, Math.abs(a[i]! - b[i]!));
		u.uTexMix!.value = 0;
		u.uTime!.value = 86400;
		const snow = capture();
		const repeated = capture();
		let frozenDifference = 0;
		for (let i = 0; i < snow.length; i++)
			frozenDifference = Math.max(frozenDifference, Math.abs(snow[i]! - repeated[i]!));
		u.uTime!.value = 86400 + 1 / 30;
		const next = capture();
		let changed = 0;
		for (let i = 0; i < snow.length; i += 4) if (Math.abs(snow[i]! - next[i]!) > 20) changed++;
		u.uTex!.value = original;
		u.uVideo!.value = false;
		still.dispose();
		video.dispose();
		return { difference, changed, frozenDifference };
	});
	expect(result.difference).toBeLessThanOrEqual(2);
	expect(result.changed).toBeGreaterThan(100);
	expect(result.frozenDifference).toBe(0);
});

/*
 * Здесь когда-то мерили ореол: что размытие не съедает полутона внутри
 * картинки, не светит из-за краёв экрана и не рисуется, когда трубка
 * отвёрнута от камеры. Ореола больше нет — ни в спеке, ни в коде, — и от той
 * проверки осталось то, что от него не зависело и больше нигде не
 * проверяется: шкала яркости через шейдер экрана (эталоны ловят на ней одну
 * точку, а не монотонность) и отражение среды в стекле — единственное, что
 * отличает стекло от куска пластика, и единственный потребитель карты среды.
 */
test('экран светлеет ступенями, а стекло отражает среду', async ({ page }) => {
	await page.goto('/lab/tv.html');
	await page.waitForSelector('#tv-stage canvas');
	const result = await page.evaluate(() => {
		const I = window.tv.internals;
		I.setPaused(true);
		I.parts.body.position.set(I.env.homeX, 0.5, 0);
		I.parts.body.rotation.z = 0;
		const u = I.parts.screenMat.uniforms;
		const original = u.uTex!.value as import('three').DataTexture;
		const Texture = original.constructor as typeof import('three').DataTexture;
		const pixels = new Uint8Array([0, 0, 0, 255]);
		const tex = new Texture(pixels, 1, 1);
		tex.colorSpace = 'srgb';
		u.uTex!.value = tex;
		u.uVideo!.value = false;
		u.uTexMix!.value = 1;
		u.uIntensity!.value = 1;
		u.uRoll!.value = 0;
		I.parts.screen.scale.y = 1;
		I.parts.screenGlass.scale.y = 1;
		const gl = I.renderer.getContext();
		const capture = (): Uint8Array => {
			I.render();
			const data = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
			gl.readPixels(
				0,
				0,
				gl.drawingBufferWidth,
				gl.drawingBufferHeight,
				gl.RGBA,
				gl.UNSIGNED_BYTE,
				data,
			);
			return data;
		};
		const difference = (a: Uint8Array, b: Uint8Array): number => {
			let sum = 0;
			for (let i = 0; i < a.length; i++) sum += Math.abs(a[i]! - b[i]!);
			return sum;
		};

		// Ступени яркости: серое поле от чёрного к белому обязано светлеть
		// монотонно. Ровно здесь жил муар развёртки, которого на снегу не видно.
		const steps: number[] = [];
		for (const value of [0, 32, 96, 160, 208, 232, 248, 255]) {
			pixels.fill(value, 0, 3);
			tex.needsUpdate = true;
			const data = capture();
			let sum = 0;
			for (let i = 0; i < data.length; i += 4) sum += data[i]! + data[i + 1]! + data[i + 2]!;
			steps.push(sum);
		}

		const glass = I.parts.screenGlass.material as import('three').MeshPhysicalMaterial;
		const reflectionStrength = glass.envMapIntensity;
		const reflected = capture();
		glass.envMapIntensity = 0;
		const reflectionDelta = difference(reflected, capture());
		glass.envMapIntensity = reflectionStrength;

		u.uTex!.value = original;
		tex.dispose();
		return { steps, reflectionDelta };
	});
	expect(result.reflectionDelta).toBeGreaterThan(100);
	for (let i = 1; i < result.steps.length; i++)
		expect(result.steps[i]!).toBeGreaterThan(result.steps[i - 1]!);
});
