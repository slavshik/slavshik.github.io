/*
 * Облик: форма корпуса, материалы и свет — числами, без three и без DOM.
 *
 * Единственный источник правды о том, как телевизор выглядит. Сцена
 * (cabinet.ts, lighting.ts) собирает объекты по этой спеке, стенд
 * /lab/look.html крутит её вживую, а результат тюнинга возвращается сюда
 * простой заменой чисел.
 *
 * Габариты корпуса сеются из constants.ts: физика, рейкаст-прокси и
 * раскладка меряют телевизор оттуда же, и два источника размеров разошлись
 * бы при первом же тюнинге. Если корпус меняет габариты — правится
 * constants.ts, а эта спека едет за ним.
 */

import { BODY_D, BODY_H, BODY_W, FOOT_H } from './constants.js';

/** Роли материалов корпуса — те же, которыми красит палитра. */
export type BodyRole = 'shell' | 'bezel' | 'knob' | 'steel' | 'metal' | 'cord' | 'plug';

export interface MaterialSpec {
	color: string;
	roughness: number;
	metalness: number;
	/** Лак поверх краски или полированного пластика. */
	clearcoat: number;
	clearcoatRoughness: number;
	/** Сила диэлектрического блика; на металлы почти не влияет. */
	specularIntensity: number;
}

export interface ShapeSpec {
	body: { w: number; h: number; d: number; round: number; roundSegs: number };
	/** Сужение к затылку: min — во сколько раз ужат зад; start/end — доли глубины. */
	taper: { min: number; start: number; end: number };
	/** Постоянный разворот на три четверти. */
	tilt: { x: number; y: number };
	bezel: {
		w: number;
		h: number;
		r: number;
		holeW: number;
		holeH: number;
		holeR: number;
		depth: number;
		bevel: number;
		/** Forward lift of the inner rim relative to the outer border. */
		innerLift: number;
		/** Subdivisions across the moulded profile. */
		segments: number;
		z: number;
	};
	screen: {
		w: number;
		h: number;
		bulge: number;
		power: number;
		z: number;
		/** Второй купол над люминофором: настоящее отражающее стекло. */
		glassOffset: number;
		glassIor: number;
		/** Чёрная кромка трубки: отступ от проёма рамки, мягкость края, спад к углам. */
		border: { inset: number; soft: number; corner: number };
		/**
		 * Окно комнаты, отражённое в стекле. x, y — куда смотрит отражённый луч
		 * (стереографическая проекция, ноль — в камеру), w, h — полуразмеры там же.
		 */
		window: {
			color: string;
			day: number;
			night: number;
			x: number;
			y: number;
			w: number;
			h: number;
			bar: number;
			soft: number;
		};
	};
	/** Вентиляционные щели на боку. */
	vents: { count: number; gap: number; w: number; h: number; y: number; z: number };
	/** Свет трубки внутри корпуса. */
	glow: { z: number; dist: number; decay: number };
	dish: { r: number; squash: number; z: number; sink: number };
	screw: { rTop: number; rBot: number; h: number; lift: number };
	antennas: {
		pivotX: number;
		pivotLift: number;
		segR: [number, number, number];
		segPart: [number, number, number];
		segTop: number;
		crimpK: number;
		crimpH: number;
		tipR: number;
		arms: { side: number; len: number; splay: number; back: number }[];
	};
	feet: { rTop: number; rBot: number; h: number; x: number; z: number; lift: number };
}

/**
 * Оплётка шнура: тканевый рукав, а не гладкая резина.
 *
 * Рисунок процедурный — квадратная плитка, которая размножается по длине и
 * по окружности трубки. Штрихи сидят по центрам клеток в шахматном порядке
 * и за края клетки не выходят, поэтому плитка стыкуется сама с собой без
 * шва, каким бы ни был repeat.
 *
 * Зачем вообще: чёрный шнур на тёмной теме сливался с фоном. Пунктир
 * поднимает среднюю светлоту нити до середины между бумагой и темнотой, и
 * шнур виден на обоих фонах, оставаясь при этом тёмным на просвет.
 */
export interface CordSpec {
	/** Цвет нити между штрихами. */
	base: string;
	/** Цвет пунктира. */
	fleck: string;
	/** Клеток по стороне плитки; шахматка выбирает половину из них. */
	cells: number;
	/** Длина штриха в долях клетки. Больше 1 — штрихи полезут за край и шов станет виден. */
	dash: number;
	/** Толщина штриха в долях стороны плитки. */
	width: number;
	/** Наклон штриха, радианы. */
	skew: number;
	/** Повторов плитки по окружности и по длине шнура. */
	repeat: [number, number];
}

/**
 * Потёртости формованного пластика: редкие царапины, посчитанные процедурно.
 *
 * Готовую картинку сюда класть нельзя: в репозитории нет ни одного файла с
 * текстурой, всё рисуется кодом, и скачанная карта на пару сотен килобайт
 * снесла бы бюджет чанка. Плитка замкнута по модулю и сходится без шва.
 */
export interface GrainSpec {
	/** Fine surface scuffs on moulded plastic. */
	wear: { strength: number; count: number; length: number; width: number; normalScale: number };
	/** Сторона плитки в текселях. */
	size: number;
	/** Крутизна склонов царапины в карте нормалей. */
	relief: number;
}

export interface LightSpec {
	/** Небо полусферы — цвет бумаги страницы, поэтому его здесь нет. */
	hemi: { ground: string; day: number; night: number };
	key: { color: string; day: number; night: number; pos: [number, number, number] };
	/** Цвет заливки — акцент времени суток, поэтому его здесь нет. */
	fill: { intensity: number; pos: [number, number, number] };
	/** Контровой. По умолчанию выключен: ноль интенсивности — ноль пикселей. */
	rim: { color: string; intensity: number; pos: [number, number, number] };
	/** Карта среды из вертикального градиента. 0 — среды нет. */
	env: { intensity: number; top: string; bottom: string };
	exposure: number;
	toneMapping: 'none' | 'aces' | 'agx' | 'neutral';
}

export interface ScreenEffectsSpec {
	exposure: number;
	saturation: number;
	/** Цвет свечения трубки: он же у света внутри корпуса и в шейдере экрана. */
	glowColor: string;
	glassEdgeIntensity: number;
	lightSpillIntensity: number;
	/** Свет передачи на рамке: цвет берётся из самой картинки, здесь только сила. */
	pictureSpill: { day: number; night: number };
}

export interface LookSpec {
	screenEffects: ScreenEffectsSpec;
	shape: ShapeSpec;
	lights: LightSpec;
	materials: Record<BodyRole, MaterialSpec>;
	cord: CordSpec;
	grain: GrainSpec;
}

export const LOOK: LookSpec = {
	screenEffects: {
		exposure: 1.08,
		saturation: 1.06,
		glowColor: '#79bfff',
		glassEdgeIntensity: 0.65,
		lightSpillIntensity: 0.22,
		pictureSpill: { day: 0.35, night: 0.7 },
	},
	shape: {
		// Углы скруглены крупно — главный приём игрушечного силуэта
		body: { w: BODY_W, h: BODY_H, d: BODY_D, round: 0.15, roundSegs: 8 },
		taper: { min: 0.93625, start: -0.5, end: 0.34 },
		tilt: { x: 0.17, y: -0.54 },
		bezel: {
			w: 0.98,
			h: 0.66,
			r: 0.13,
			holeW: 0.84,
			holeH: 0.52,
			holeR: 0.1,
			depth: 0.07,
			bevel: 0.012,
			innerLift: -0.04,
			segments: 12,
			z: 0.405,
		},
		screen: {
			w: 0.86,
			h: 0.54,
			bulge: 0.075,
			power: 0.8,
			z: 0.41,
			glassOffset: 0.006,
			glassIor: 1.52,
			border: { inset: 0.012, soft: 0.012, corner: 0.14 },
			window: {
				color: '#eaf1ff',
				day: 5,
				night: 2.2,
				x: -0.6,
				y: 0.27,
				w: 0.13,
				h: 0.1,
				bar: 0.008,
				soft: 0.012,
			},
		},
		vents: { count: 7, gap: 0.05, w: 0.02, h: 0.3, y: 0.02, z: -0.05 },
		glow: { z: 1, dist: 0.907, decay: 0.58 },
		dish: { r: 0.19, squash: 0.42, z: -0.03, sink: 0.012 },
		screw: { rTop: 0.019, rBot: 0.026, h: 0.05, lift: 0.012 },
		antennas: {
			pivotX: 0.0855,
			pivotLift: 0.031,
			segR: [0.018125, 0.0155, 0.0105],
			segPart: [0.28, 0.33, 0.39],
			segTop: 1,
			crimpK: 1.29625,
			crimpH: 0.014,
			tipR: 0.015125,
			// Длины чуть разные: идеально симметричная пара выглядит технично,
			// а разная — глупо, что нам и нужно.
			arms: [
				{ side: -1, len: 0.494, splay: 0.37, back: -0.09 },
				{ side: 1, len: 0.49, splay: 0.33125, back: -0.06 },
			],
		},
		feet: { rTop: 0.0387, rBot: 0.015775, h: FOOT_H, x: 0.4075, z: 0.26, lift: 0.0139 },
	},
	lights: {
		hemi: { ground: '#000000', day: 2.5, night: 3.1375 },
		key: { color: '#fff1df', day: 3, night: 1.8, pos: [-4, 0.42, 0.76] },
		fill: { intensity: 1.13, pos: [0.94, -0.28, 1.1] },
		rim: { color: '#fff1db', intensity: 0.48, pos: [0.7, 1.6, -2.4] },
		env: { intensity: 0.6, top: '#f3f6ff', bottom: '#29231e' },
		exposure: 1.075,
		toneMapping: 'neutral',
	},
	// Цвета материалов одинаковы в обеих темах: меняется свет, не пигмент.
	materials: {
		shell: {
			color: '#b92330',
			// Карта потёртостей домножает обе шероховатости примерно на 0.7. При
			// 0.46 и 0.34 заливка собиралась на переднем углу в резкую полосу,
			// похожую на царапину во всю высоту.
			roughness: 0.66,
			metalness: 0,
			clearcoat: 0.18,
			clearcoatRoughness: 0.5,
			specularIntensity: 1,
		}, // красный формованный пластик с мелкими следами использования
		bezel: {
			color: '#e8dbc0',
			roughness: 0.38,
			metalness: 0,
			clearcoat: 0.12,
			clearcoatRoughness: 0.3,
			specularIntensity: 1,
		}, // светлая сатиновая рамка
		knob: {
			color: '#222326',
			roughness: 0.42,
			metalness: 0,
			clearcoat: 0,
			clearcoatRoughness: 0.46,
			specularIntensity: 1,
		}, // почти чёрный пластик
		steel: {
			color: '#ffffff',
			roughness: 0.06,
			metalness: 1,
			clearcoat: 0,
			clearcoatRoughness: 0,
			specularIntensity: 1,
		}, // хром антенн
		metal: {
			color: '#c7cdd4',
			roughness: 0.18,
			metalness: 1,
			clearcoat: 0,
			clearcoatRoughness: 0,
			specularIntensity: 1,
		}, // серебристые металлические штыри вилки
		cord: {
			// Белый — не цвет шнура, а отсутствие подкраски: цвет несёт
			// текстура оплётки (LOOK.cord), а three домножает её на color.
			// Любой другой оттенок здесь перекрасил бы и нить, и пунктир разом.
			color: '#ffffff',
			roughness: 0.86,
			metalness: 0,
			clearcoat: 0,
			clearcoatRoughness: 0,
			specularIntensity: 0.22,
		}, // тканевая оплётка
		plug: {
			color: '#e7dfc6',
			roughness: 0.2,
			metalness: 0,
			clearcoat: 0.65,
			clearcoatRoughness: 0.16,
			specularIntensity: 0.9,
		}, // кремовый карболит
	},
	// Царапины видны в основном там, где по ним идёт блик: их задача — сбить
	// пластиковую гладкость, а не состарить корпус.
	grain: {
		wear: { strength: 0.55, count: 48, length: 0.12, width: 0.8, normalScale: 0.14 },
		size: 512,
		relief: 1.2,
	},
	// Оплётка: чёрная нить в жёлтую крапину, как у довоенного шнура.
	//
	// Числа подобраны под размер шнура на экране, а не под красоту плитки в
	// отрыве от него: он там ~85 px в длину и ~4 px в ширину. Пять повторов
	// по четыре клетки дают штрих 2.5×1.1 px — это видно; вдвое мельче
	// мипмап усредняет в ровную заливку, и плетение пропадает.
	//
	// Второе ограничение — яркость. Усреднение идёт в линейном свете, где
	// светлый пунктир весит непропорционально много: при 10% площади и
	// пунктире #d9c88c шнур вдали выцветает в хаки #524b3c. Поэтому пунктир
	// приглушён до #b09a5e — вдали шнур остаётся тёмным #443c31, а вблизи
	// штрихи всё равно читаются.
	cord: {
		base: '#232028',
		fleck: '#b09a5e',
		cells: 4,
		dash: 0.6,
		width: 0.062,
		skew: -0.85,
		repeat: [1, 5],
	},
};
