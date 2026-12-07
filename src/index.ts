export type RegexGetter<T = string> = (s: T) => RegExp;

export const wmf = 'wiktionary|wiki(?:pedia|books|news|quote|source|versity|voyage)';

export const Destroyed = /* #__PURE__ */ Object.freeze({
	destroy() {
		//
	},
});

/**
 * PHP的`rawurldecode`函数的JavaScript实现
 * @param str 要解码的字符串
 */
export const rawurldecode = (str: string): string =>
	decodeURIComponent(str.replace(/%(?![\da-f]{2})/giu, '%25'));

/**
 * 将0~255之间的整数转换为十六进制
 * @param d 0~255之间的整数
 * @param len 十六进制数的最小长度，默认为2
 */
export const intToHex = (d: number, len = 2): string =>
	Math.round(d).toString(16).padStart(len, '0');

/**
 * 将0~1之间的数字转换为十六进制
 * @param d 0~1之间的数字
 */
export const numToHex = (d: number): string => intToHex(d * 255);

const regex = /* #__PURE__ */ (() => {
	const wordChar = String.raw`\p{L}\p{N}_`,
		wordBoundary = `(?![${wordChar}])`,
		hex = String.raw`[\da-f]`,
		hexColor = `#(?:${hex}{3,4}|(?:${hex}{2}){3,4})${wordBoundary}`,
		num = String.raw`[+-]?(?:\d*\.)?\d+`,
		per = `${num}%`,
		rgbValue = `${per}?`,
		space = String.raw`\s+`,
		space0 = String.raw`\s*`,
		comma = `${space0},${space0}`,
		lpar = String.raw`\(${space0}`,
		rpar = String.raw`${space0}\)`,
		deg = `${num}(?:deg|g?rad|turn)?`,
		lparAndRgb = lpar + rgbValue,
		lparAndDeg = lpar + deg,
		legacyRgb = `(?:${comma + rgbValue})`,
		modernAlpha = String.raw`(?:${space0}\/${space0}${rgbValue})?`,
		modernRgb = `(?:${space + rgbValue}){2}${modernAlpha}`,
		rgbColor = `rgba?${lparAndRgb}(?:${modernRgb}|${legacyRgb}{2,3})`,
		hslColor = `hsla?${lparAndDeg}(?:${modernRgb}|(?:${comma + per}){2}${legacyRgb}?)`,
		hwbColor = `hwb${lparAndDeg}(?:${space + per}){2}${modernAlpha}`,
		labColor = `(?:ok)?lab${lparAndRgb + modernRgb}`,
		lchColor = `(?:ok)?lch${lpar}(?:${rgbValue + space}){2}${deg + modernAlpha}`,
		source = `(^|[^${wordChar}])(${hexColor}|(?:${rgbColor}|${hslColor}|${hwbColor})${rpar}`;
	return {
		full: new RegExp(`${source})`, 'giu'),
		names: `${source}|(?:transparent|$1)${wordBoundary})`,
		lab: new RegExp(`${source}|(?:${labColor}|${lchColor})${rpar})`, 'giu'),
	};
})();

/**
 * 包含颜色时断开字符串
 * @param str 字符串
 * @param names 颜色名称列表，如果提供则也会匹配这些名称，否则只匹配十六进制代码和函数
 */
export const splitColors = (str: string, names?: string[] | boolean): [string, number, number, boolean][] => {
	const pieces: [string, number, number, boolean][] = [],
		re = Array.isArray(names) && names.length > 0
			? new RegExp(regex.names.replace('$1', () => names.join('|')), 'giu')
			: regex[names ? 'lab' : 'full'];
	re.lastIndex = 0;
	let mt = re.exec(str),
		lastIndex = 0;
	while (mt) {
		const index = mt.index + mt[1]!.length;
		if (index > lastIndex) {
			pieces.push([str.slice(lastIndex, index), lastIndex, index, false]);
		}
		({lastIndex} = re);
		pieces.push([mt[2]!, index, lastIndex, str[index - 1] !== '&' || !/^#\d+$/u.test(mt[2]!)]);
		mt = re.exec(str);
	}
	if (str.length > lastIndex) {
		pieces.push([str.slice(lastIndex), lastIndex, str.length, false]);
	}
	return pieces;
};

/**
 * 清理内联样式中的`{`和`}`
 * @param style 内联样式
 */
export const sanitizeInlineStyle = (style: string): string =>
	style.replace(/[{}]/gu, p => p === '{' ? '｛' : '｝')
		.replace(/^[\s;]+/u, p => p.replace(/;/gu, ' '));

/**
 * 缓存生成的正则表达式
 * @param f 生成正则表达式的函数
 */
export function getRegex(f: RegexGetter): RegexGetter;
export function getRegex<T extends object>(f: RegexGetter<T>): RegexGetter<T>;
export function getRegex<T extends string | object = string>(f: RegexGetter<T>): RegexGetter<T> {
	const map = new Map<T, RegExp>(),
		weakMap = new WeakMap<T & object, RegExp>();
	return s => {
		const regexp = typeof s === 'string' ? map : weakMap;
		if (regexp.has(s as T & object)) {
			const re = regexp.get(s as T & object)!;
			re.lastIndex = 0;
			return re;
		}
		const re = f(s);
		regexp.set(s as T & object, re);
		return re;
	};
}

/**
 * 获取字符串开头的空白字符数量
 * @param str 字符串
 * @param re 其他正则表达式，默认为匹配非空白字符的正则表达式
 */
export const numLeadingSpaces = (str: string, re = /\S|$/u): number => str.search(re);
