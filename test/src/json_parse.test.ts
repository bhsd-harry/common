import fs from 'fs';
import path from 'path';
import assert from 'assert';
import {describe, it} from '@bhsd/test-util/mocha';
import {lintJSON, lintJSONNative, lintJSONC} from '../../dist/index.js';
import type {QuickFix, JsonError} from '../../dist/index.js';

const offsetMsg = new Set(['Bad escaped character', 'Bad control character']);

const isValid = (data: string, jsonc = false, emptyKey?: boolean): void => {
	assert.strictEqual(typeof jsonc, 'boolean');
	let result = (jsonc ? lintJSONC : lintJSON)(data);
	if (emptyKey) {
		result = result.filter(({message}) => message !== 'Empty key');
	}
	assert.strictEqual(result.length, 0, data);
};

const match = (data: string, from: number, line: number, column: number): void => {
	const lines = data.slice(0, from).split('\n');
	assert.strictEqual(lines.length, line);
	assert.strictEqual(lines.at(-1)!.length + 1, column);
};

const isInvalid = (data: string, s = 'error', jsonc = false, n = 1): void => {
	assert.strictEqual(typeof s, 'string');
	assert.strictEqual(typeof jsonc, 'boolean');
	assert.strictEqual(typeof n, 'number');
	let m;
	if (s === 'error') {
		throw new RangeError('Missing error message');
	} else if (s !== 'warning') {
		m = s;
		s = 'error'; // oxlint-disable-line no-param-reassign
	}
	const result = (jsonc ? lintJSONC : lintJSON)(data);
	assert.strictEqual(result.length, n, data);
	let i = result.findIndex(({severity}) => severity === 'error');
	if (i === -1) {
		i = 0;
	}
	const {severity, message, line, column, from, to = from, endLine = line, endColumn = column} = result[i]!;
	assert.strictEqual(severity, s, data);
	if (!jsonc && s === 'error') {
		const [e] = lintJSONNative(data);
		assert.ok(e, data);
		assert.notStrictEqual(e.message, message, data);
		if (e.from) {
			if (message.startsWith('Trailing comma in ')) {
				assert.ok(e.from >= to, data);
				assert.strictEqual(data.slice(to, e.from).trim(), '', data);
			} else {
				const offset = offsetMsg.has(message) ? 1 : 0,
					newline = data[e.from] === '\n' ? offset : 0;
				assert.strictEqual(e.from + offset, to, data);
				assert.strictEqual(e.line + newline, endLine, data);
				assert.strictEqual(newline ? 1 : e.column + offset, endColumn, data);
			}
		}
	}
	if (m) {
		assert.strictEqual(message, m, data);
	} else {
		assert.strictEqual(typeof message, 'string');
		assert.ok(message.length > 0);
	}
	assert.ok(to > 0 || message === 'Unexpected "/"', data);
	match(data, from, line, column);
	match(data, to, endLine, endColumn);
};

const hasSuggestions = (
	data: string,
	suggestion: QuickFix | QuickFix[],
	s: JsonError['severity'] = 'error',
	jsonc?: boolean,
): void => {
	const result = (jsonc ? lintJSONC : lintJSON)(data),
		{severity, suggestions, message, from, to, line, column, endLine, endColumn} = result[0]!;
	assert.strictEqual(result.length, 1, data);
	assert.strictEqual(severity, s, data);
	assert.deepStrictEqual(suggestions, Array.isArray(suggestion) ? suggestion : [suggestion], data);
	if (!jsonc && s === 'error') {
		const [e] = lintJSONNative(data);
		assert.ok(e, data);
		if (e.from === 0 && e.to === undefined) {
			return;
		}
		let offset = 0;
		switch (message) {
			case 'Bad escaped character':
				offset = 1;
				// fall through
			case 'Trailing comma in object':
			case 'Bad unicode escape':
				assert.strictEqual(e.from + offset, to, data);
				assert.strictEqual(e.line, endLine, data);
				assert.strictEqual(e.column + offset, endColumn, data);
				break;
			default:
				assert.strictEqual(e.from, from, data);
				assert.strictEqual(e.line, line, data);
				assert.strictEqual(e.column, column, data);
				if (e.to !== undefined) {
					assert.strictEqual(e.to, to, data);
					assert.strictEqual(e.endLine, endLine, data);
					assert.strictEqual(e.endColumn, endColumn, data);
				}
		}
	}
};

describe('JSON Lint', () => {
	for (const file of fs.globSync('test/passes/*.json')) {
		it(path.basename(file), () => {
			const data = fs.readFileSync(file, 'utf8');
			isValid(data, false, true);
		});
	}

	it('JSON parsing failures', () => {
		isInvalid('["Unclosed array"', 'Expected "," or "]" instead of end of input');
		isInvalid('{unquoted_key: "keys must be quoted"}', `Expected '"' instead of "u"`);
		isInvalid('["extra comma",]', 'Trailing comma in array');
		isInvalid('["double extra comma",,]', 'Unexpected ","');
		isInvalid('[   , "<-- missing value"]', 'Unexpected ","');
		isInvalid('["Comma after the close"],', 'Syntax error');
		isInvalid('["Extra close"]]', 'Syntax error');
		isInvalid('{"Extra comma": true,}', 'Trailing comma in object');
		isInvalid('{"Extra value after close": true} "misplaced quoted value"', 'Syntax error');
		isInvalid('{"Illegal expression": 1 + 2}', 'Expected "," or "}" instead of "+"');
		isInvalid('{"Illegal invocation": alert()}', 'Unexpected "a"');
		isInvalid('{"Numbers cannot have leading zeroes": 013}', 'Bad number');
		isInvalid('{"Numbers cannot be hex": 0x14}', 'Hexadecimal number');
		isInvalid(String.raw`["Illegal backslash escape: \x15"]`, 'Bad escaped character');
		isInvalid(String.raw`[\naked]`, String.raw`Unexpected "\\"`);
		isInvalid(String.raw`["Illegal backslash escape: \017"]`, 'Bad escaped character');
		isInvalid('{"Missing colon" null}', 'Expected ":" instead of "n"');
		isInvalid('{"Double colon":: null}', 'Unexpected ":"');
		isInvalid('{"Comma instead of colon", null}', 'Expected ":" instead of ","');
		isInvalid('["Colon instead of comma": false]', 'Expected "," or "]" instead of ":"');
		isInvalid('["Bad value", truth]', 'Expected "e" instead of "t"');
		isInvalid("['single quote']", `Unexpected "'"`);
		// eslint-disable-next-line @stylistic/no-tabs
		isInvalid('["	tab	character	in	string	"]', 'Bad control character');
		isInvalid(String.raw`["tab\   character\   in\  string\  "]`, 'Bad escaped character');
		isInvalid('["line\nbreak"]', 'Bad control character');
		isInvalid(
			String.raw`["line\
break"]`,
			'Bad escaped character',
		);
		isInvalid('[0e]', 'Bad number');
		isInvalid('[0e+]', 'Bad number');
		isInvalid('[0e+-1]', 'Bad number');
		isInvalid('{"Comma instead if closing brace": true,', 'Unterminated object');
		isInvalid('["mismatch"}', 'Expected "," or "]" instead of "}"');
		isInvalid('{"extra brace": 1}}', 'Syntax error');
	});
});

describe('vscode-json-languageservice for JSON', () => {
	it('Invalid body', () => {
		isInvalid(' *', 'Unexpected "*"');
		isInvalid('{}[]', 'Syntax error');
	});

	it('Trailing Whitespace', () => {
		isValid('{}\n\n');
	});

	it('No content', () => {
		isValid('');
		isValid(' '.repeat(3));
		isValid('\n\n');
		isInvalid('/*hello*/  ', 'Unexpected "/"');
	});

	it('Objects', () => {
		isValid('{}');
		isValid('{"key": "value"}');
		isValid('{"key1": true, "key2": 3, "key3": [null], "key4": { "nested": {}}}');
		isValid('{"constructor": true }');
		isInvalid('{', 'Unterminated object');
		isInvalid('{3:3}', `Expected '"' instead of "3"`);
		isInvalid("{'key': 3}", `Expected '"' instead of "'"`);
		isInvalid('{"key" 3}', 'Expected ":" instead of "3"');
		isInvalid('{"key":3 "key2": 4}', `Expected "," or "}" instead of '"'`);
		isInvalid('{"key":42, }', 'Trailing comma in object');
		isInvalid('{"key:42', 'Unterminated string');
	});

	it('Arrays', () => {
		isValid('[]');
		isValid('[1, 2]');
		isValid('[1, "string", false, {}, [null]]');
		isInvalid('[', 'Unterminated array');
		isInvalid('[,]', 'Unexpected ","');
		isInvalid('[1 2]', 'Expected "," or "]" instead of "2"');
		isInvalid('[true false]', 'Expected "," or "]" instead of "f"');
		isInvalid('[1, ]', 'Trailing comma in array');
		isInvalid('[[]', 'Expected "," or "]" instead of end of input');
		isInvalid('["something"', 'Expected "," or "]" instead of end of input');
		isInvalid('[magic]', 'Unexpected "m"');
	});

	it('Strings', () => {
		isValid('["string"]');
		isValid(String.raw`["\"\\\/\b\f\n\r\t\u1234\u12AB"]`);
		isValid(String.raw`["\\"]`);
		isInvalid('["', 'Unterminated string');
		isInvalid('["]', 'Unterminated string');
		isInvalid(String.raw`["\z"]`, 'Bad escaped character');
		isInvalid(String.raw`["\u"]`, 'Bad unicode escape');
		isInvalid(String.raw`["\u123"]`, 'Bad unicode escape');
		isInvalid(String.raw`["\u123Z"]`, 'Bad unicode escape');
		isInvalid("['string']", `Unexpected "'"`);
		isInvalid('"\tabc"', 'Bad control character');
	});

	it('Numbers', () => {
		isValid('[0, -1, 186.1, 0.123, -1.583e+4, 1.583E-4, 5e8]');
		isInvalid('[+1]', 'Unexpected "+"');
		isInvalid('[01]', 'Bad number');
		isInvalid('[1.]', 'Unterminated fractional number');
		isInvalid('[1.1+3]', 'Expected "," or "]" instead of "+"');
		isInvalid('[1.4e]', 'Bad number');
		isInvalid('[-A]', 'No number after minus sign');
	});

	it('Comments', () => {
		isInvalid('/*d*/ { } /*e*/', 'Unexpected "/"');
		isInvalid('/*d { }', 'Unexpected "/"');
		isInvalid('{ "//": "comment1", "//": "comment2" }', 'warning', false, 2);
		isInvalid('{ "regularKey": "value1", "regularKey": "value2" }', 'warning', false, 2);
	});

	it('Simple AST', () => {
		isValid('{}');
		isValid('[null]');
		isValid('{"a":true}');
	});

	it('Nested AST', () => {
		isValid('{\n\t"key" : {\n\t"key2": 42\n\t}\n}');
	});

	it('Nested AST in Array', () => {
		isValid('{"key":[{"key2":42}]}');
	});

	it('Multiline', () => {
		isValid('{\n\t\n}');
		isValid('{\n"first":true\n\n}');
	});

	it('Expand errors to entire tokens', () => {
		isInvalid('{\n"key":32,\nerror\n}', `Expected '"' instead of "e"`);
	});

	it('Errors at the end of the file', () => {
		isInvalid('{\n"key":32\n ', 'Expected "," or "}" instead of end of input');
	});

	it('Getting keys out of an object', () => {
		isValid('{\n"key":32,\n\n"key2":45}');
	});

	it('Missing colon', () => {
		isInvalid('{\n"key":32,\n"key2"\n"key3": 4 }', `Expected ":" instead of '"'`);
	});

	it('Missing comma', () => {
		isInvalid('{\n"key":32,\n"key2": 1 \n"key3": 4 }', `Expected "," or "}" instead of '"'`);
	});

	it('Duplicate keys', () => {
		isInvalid('{"a": 1, "a": 2}', 'warning', false, 2);
		isInvalid('{"a": { "a": 2, "a": 3}}', 'warning', false, 2);
		isInvalid('[{ "a": 2, "a": 3, "a": 7}]', 'warning', false, 3);
	});

	it('Strings with spaces', () => {
		isValid('{"key1":"first string", "key2":["second string"]}');
	});

	it('parse with comments', () => {
		isInvalid('// comment\n{\n"far": "boo"\n}', 'Unexpected "/"');
		isInvalid('/* comm\nent\nent */\n{\n"far": "boo"\n}', 'Unexpected "/"');
		isValid('{\n"far": "boo"\n}');
	});

	it('parse with comments collected', () => {
		isInvalid('// comment\n{\n"far": "boo"\n}', 'Unexpected "/"');
		isInvalid('/* comm\nent\nent */\n{\n"far": "boo"\n}', 'Unexpected "/"');
		isValid('{\n"far": "boo"\n}');
	});

	it('validate DocumentLanguageSettings: trailingCommas', () => {
		isInvalid('{ "pages": [  "pages/index", "pages/log", ] }', 'Trailing comma in array');
	});

	it('validate DocumentLanguageSettings: comments', () => {
		isInvalid('{ "count": 1 /* change */ }', 'Expected "," or "}" instead of "/"');
	});
});

describe('vscode-json-languageservice for JSONC', () => {
	it('Invalid body', () => {
		isInvalid(' *', 'Unexpected "*"', true);
		isInvalid('{}[]', 'Syntax error', true);
	});

	it('No content', () => {
		isValid('/*hello*/  ', true);
	});

	it('Objects', () => {
		isInvalid('{', 'Unterminated object', true);
		isInvalid('{3:3}', `Expected '"' instead of "3"`, true);
		isInvalid("{'key': 3}", `Expected '"' instead of "'"`, true);
		isInvalid('{"key" 3}', 'Expected ":" instead of "3"', true);
		isInvalid('{"key":3 "key2": 4}', `Expected "," or "}" instead of '"'`, true);
		isValid('{"key":42, }', true);
		isInvalid('{"key:42', 'Unterminated string', true);
	});

	it('Arrays', () => {
		isInvalid('[', 'Unterminated array', true);
		isInvalid('[,]', 'warning', true);
		isInvalid('[1 2]', 'Expected "," or "]" instead of "2"', true);
		isInvalid('[true false]', 'Expected "," or "]" instead of "f"', true);
		isValid('[1, ]', true);
		isInvalid('[[]', 'Expected "," or "]" instead of end of input', true);
		isInvalid('["something"', 'Expected "," or "]" instead of end of input', true);
		isInvalid('[magic]', 'Unexpected "m"', true);
	});

	it('Strings', () => {
		isInvalid('["', 'Unterminated string', true);
		isInvalid('["]', 'Unterminated string', true);
		isInvalid(String.raw`["\z"]`, 'Bad escaped character', true);
		isInvalid(String.raw`["\u"]`, 'Bad unicode escape', true);
		isInvalid(String.raw`["\u123"]`, 'Bad unicode escape', true);
		isInvalid(String.raw`["\u123Z"]`, 'Bad unicode escape', true);
		isInvalid("['string']", `Unexpected "'"`, true);
		isInvalid('"\tabc"', 'Bad control character', true);
	});

	it('Numbers', () => {
		isInvalid('[+1]', 'Unexpected "+"', true);
		isInvalid('[01]', 'Bad number', true);
		isInvalid('[1.]', 'Unterminated fractional number', true);
		isInvalid('[1.1+3]', 'Expected "," or "]" instead of "+"', true);
		isInvalid('[1.4e]', 'Bad number', true);
		isInvalid('[-A]', 'No number after minus sign', true);
	});

	it('Comments', () => {
		isValid('/*d*/ { } /*e*/', true);
		isInvalid('/*d { }', 'Unterminated block comment', true);
		isInvalid('{ "//": "comment1", "//": "comment2" }', 'warning', false, 2);
		isInvalid('{ "regularKey": "value1", "regularKey": "value2" }', 'warning', true, 2);
	});

	it('Expand errors to entire tokens', () => {
		isInvalid('{\n"key":32,\nerror\n}', `Expected '"' instead of "e"`, true);
	});

	it('Errors at the end of the file', () => {
		isInvalid('{\n"key":32\n ', 'Expected "," or "}" instead of end of input', true);
	});

	it('Missing colon', () => {
		isInvalid('{\n"key":32,\n"key2"\n"key3": 4 }', `Expected ":" instead of '"'`, true);
	});

	it('Missing comma', () => {
		isInvalid('{\n"key":32,\n"key2": 1 \n"key3": 4 }', `Expected "," or "}" instead of '"'`, true);
	});

	it('Duplicate keys', () => {
		isInvalid('{"a": 1, "a": 2}', 'warning', true, 2);
		isInvalid('{"a": { "a": 2, "a": 3}}', 'warning', true, 2);
		isInvalid('[{ "a": 2, "a": 3, "a": 7}]', 'warning', true, 3);
	});

	it('parse with comments', () => {
		isValid('// comment\n{\n"far": "boo"\n}', true);
		isValid('/* comm\nent\nent */\n{\n"far": "boo"\n}', true);
	});

	it('parse with comments collected', () => {
		isValid('// comment\n{\n"far": "boo"\n}', true);
		isValid('/* comm\nent\nent */\n{\n"far": "boo"\n}', true);
	});

	it('validate DocumentLanguageSettings: trailingCommas', () => {
		isValid('{ "pages": [  "pages/index", "pages/log", ] }', true);
	});

	it('validate DocumentLanguageSettings: comments', () => {
		isValid('{ "count": 1 /* change */ }', true);
	});
});

describe('jsonc-parser', () => {
	it('parse: literals', () => {
		isValid('true', true);
		isValid('false', true);
		isValid('null', true);
		isValid('"foo"', true);
		isValid(String.raw`"\"-\\-\/-\b-\f-\n-\r-\t"`, true);
		isValid(String.raw`"\u00DC"`, true);
		isValid('9', true);
		isValid('-9', true);
		isValid('0.129', true);
		isValid('23e3', true);
		isValid('1.2E+3', true);
		isValid('1.2E-3', true);
		isValid('1.2E-3 // comment', true);
	});

	it('parse: objects', () => {
		isValid('{}', true);
		isValid('{ "foo": true }', true);
		isValid('{ "bar": 8, "xoo": "foo" }', true);
		isValid('{ "hello": [], "world": {} }', true);
		isValid('{ "a": false, "b": true, "c": [ 7.4 ] }', true);
		isValid(
			'{ "lineComment": "//", "blockComment": ["/*", "*/"], "brackets": [ ["{", "}"], ["[", "]"], ["(", ")"] ] }',
			true,
		);
		isValid('{ "hello": [], "world": {} }', true);
		isValid('{ "hello": { "again": { "inside": 5 }, "world": 1 }}', true);
		isValid('{ "foo": /*hello*/true }', true);
		isInvalid('{ "": true }', 'warning');
	});

	it('parse: arrays', () => {
		isValid('[]', true);
		isValid('[ [],  [ [] ]]', true);
		isValid('[ 1, 2, 3 ]', true);
		isValid('[ { "a": null } ]', true);
	});

	it('parse: objects with errors', () => {
		isInvalid('{,}', 'warning', true);
		isValid('{ "foo": true, }', true);
		isInvalid('{ "bar": 8 "xoo": "foo" }', 'Expected "," or "}" instead of \'"\'', true);
		isInvalid('{ ,"bar": 8 }', 'Expected "}" instead of \'"\'', true, 2);
		isInvalid('{ ,"bar": 8, "foo" }', 'Expected "}" instead of \'"\'', true, 2);
		isInvalid('{ "bar": 8, "foo": }', 'Unexpected "}"', true);
		isInvalid('{ 8, "foo": 9 }', 'Expected \'"\' instead of "8"', true);
	});

	it('parse: array with errors', () => {
		isInvalid('[,]', 'warning', true);
		isInvalid('[ 1 2, 3 ]', 'Expected "," or "]" instead of "2"', true);
		isInvalid('[ ,1, 2, 3 ]', 'Expected "]" instead of "1"', true, 2);
		isInvalid('[ ,1, 2, 3, ]', 'Expected "]" instead of "1"', true, 2);
	});

	it('parse: errors', () => {
		isValid('', true);
		isInvalid('1,1', 'Syntax error', true);
	});

	it('parse: disallow comments', () => {
		isValid('[ 1, 2, null, "foo" ]');
		isValid('{ "hello": [], "world": {} }');
		isInvalid('{ "foo": /*comment*/ true }', 'Unexpected "/"');
	});

	it('parse: trailing comma', () => {
		isValid('{ "hello": [], }', true);
		isValid('{ "hello": [] }', true);
		isValid('{ "hello": [], "world": {}, }', true);
		isValid('{ "hello": [], "world": {} }', true);
		isValid('[ 1, 2, ]', true);
		isValid('[ 1, 2 ]', true);
		isValid('{ "hello": [], }', true);
		isValid('{ "hello": [], "world": {}, }', true);
		isValid('[ 1, 2, ]', true);
	});
});

describe('quick fix', () => {
	it('leading zeros', () => {
		hasSuggestions('001', {
			range: [0, 2],
			text: '',
			desc: 'Trim leading 0',
		});
		hasSuggestions('000', {
			range: [0, 2],
			text: '',
			desc: 'Trim leading 0',
		});
		hasSuggestions('-001', {
			range: [1, 3],
			text: '',
			desc: 'Trim leading 0',
		});
		hasSuggestions('-000.', {
			range: [1, 3],
			text: '',
			desc: 'Trim leading 0',
		});
	});
	it('non-decimal number', () => {
		hasSuggestions('0xA', {
			range: [0, 3],
			text: '10',
			desc: 'Convert to decimal',
		});
		hasSuggestions('0xA ', {
			range: [0, 3],
			text: '10',
			desc: 'Convert to decimal',
		});
		hasSuggestions('0x1_A', {
			range: [0, 5],
			text: '26',
			desc: 'Convert to decimal',
		});
		hasSuggestions('-0Xa', {
			range: [1, 4],
			text: '10',
			desc: 'Convert to decimal',
		});
		hasSuggestions('-0Xa ', {
			range: [1, 4],
			text: '10',
			desc: 'Convert to decimal',
		});
		hasSuggestions('-0x1_A', {
			range: [1, 6],
			text: '26',
			desc: 'Convert to decimal',
		});
		hasSuggestions('0b11', {
			range: [0, 4],
			text: '3',
			desc: 'Convert to decimal',
		});
		hasSuggestions('0b11 ', {
			range: [0, 4],
			text: '3',
			desc: 'Convert to decimal',
		});
		hasSuggestions('0b1_1', {
			range: [0, 5],
			text: '3',
			desc: 'Convert to decimal',
		});
		hasSuggestions('-0B11', {
			range: [1, 5],
			text: '3',
			desc: 'Convert to decimal',
		});
		hasSuggestions('-0B11 ', {
			range: [1, 5],
			text: '3',
			desc: 'Convert to decimal',
		});
		hasSuggestions('-0b1_1', {
			range: [1, 6],
			text: '3',
			desc: 'Convert to decimal',
		});
		hasSuggestions('0o11', {
			range: [0, 4],
			text: '9',
			desc: 'Convert to decimal',
		});
		hasSuggestions('0o11 ', {
			range: [0, 4],
			text: '9',
			desc: 'Convert to decimal',
		});
		hasSuggestions('0o1_1', {
			range: [0, 5],
			text: '9',
			desc: 'Convert to decimal',
		});
		hasSuggestions('-0O11', {
			range: [1, 5],
			text: '9',
			desc: 'Convert to decimal',
		});
		hasSuggestions('-0O11 ', {
			range: [1, 5],
			text: '9',
			desc: 'Convert to decimal',
		});
		hasSuggestions('-0o1_1', {
			range: [1, 6],
			text: '9',
			desc: 'Convert to decimal',
		});
		hasSuggestions('0x20000000000001', {
			range: [0, 16],
			text: '"0x20000000000001"',
			desc: 'Convert to string',
		});
		hasSuggestions('-0x20000000000001', {
			range: [0, 17],
			text: '"-0x20000000000001"',
			desc: 'Convert to string',
		});
		hasSuggestions('0x ', []);
		hasSuggestions('0B ', []);
		hasSuggestions('0o ', []);
		hasSuggestions('0b12', []);
		hasSuggestions('0O18', []);
	});
	it('leading decimal point', () => {
		hasSuggestions('-.1', {
			range: [1, 1],
			text: '0',
			desc: 'Prepend 0',
		});
		hasSuggestions('.1', {
			range: [0, 0],
			text: '0',
			desc: 'Prepend 0',
		});
	});
	it('plus sign', () => {
		hasSuggestions('+1', {
			range: [0, 1],
			text: '',
			desc: 'Remove plus sign',
		});
		hasSuggestions('+ 1', {
			range: [0, 2],
			text: '',
			desc: 'Remove plus sign',
		});
	});
	it('space between sign and number', () => {
		hasSuggestions('- 1', {
			range: [1, 2],
			text: '',
			desc: 'Remove whitespace',
		});
	});
	it('numeric separator', () => {
		hasSuggestions('1_000_000', {
			range: [1, 9],
			text: '000000',
			desc: 'Remove underscores',
		});
		hasSuggestions('-1_000_000', {
			range: [2, 10],
			text: '000000',
			desc: 'Remove underscores',
		});
		hasSuggestions('1_000.000_0', {
			range: [1, 5],
			text: '000',
			desc: 'Remove underscores',
		});
		hasSuggestions('-1_000.000_0', {
			range: [2, 6],
			text: '000',
			desc: 'Remove underscores',
		});
		hasSuggestions('1.000_000_0', {
			range: [5, 11],
			text: '0000',
			desc: 'Remove underscores',
		});
		hasSuggestions('-1.000_000_0', {
			range: [6, 12],
			text: '0000',
			desc: 'Remove underscores',
		});
		hasSuggestions('1._0', []);
		hasSuggestions('1e1_0', {
			range: [3, 5],
			text: '0',
			desc: 'Remove underscores',
		});
		hasSuggestions('1e+1_0', {
			range: [4, 6],
			text: '0',
			desc: 'Remove underscores',
		});
		hasSuggestions('1e-1_0', {
			range: [4, 6],
			text: '0',
			desc: 'Remove underscores',
		});
		hasSuggestions('1.1e1_0', {
			range: [5, 7],
			text: '0',
			desc: 'Remove underscores',
		});
		hasSuggestions('1.1e+1_0', {
			range: [6, 8],
			text: '0',
			desc: 'Remove underscores',
		});
		hasSuggestions('1.1e-1_0', {
			range: [6, 8],
			text: '0',
			desc: 'Remove underscores',
		});
		hasSuggestions('1e_1', []);
	});
	it('unsafe integer', () => {
		hasSuggestions('9007199254740992', {
			range: [0, 16],
			text: '"9007199254740992"',
			desc: 'Convert to string',
		}, 'warning');
		hasSuggestions('-9007199254740992', {
			range: [0, 17],
			text: '"-9007199254740992"',
			desc: 'Convert to string',
		}, 'warning');
	});
	it('redundant decimal point', () => {
		hasSuggestions('1.', [
			{
				range: [1, 2],
				text: '',
				desc: 'Remove decimal point',
			},
			{
				range: [2, 2],
				text: '0',
				desc: 'Append 0',
			},
		]);
		hasSuggestions('-1.', [
			{
				range: [2, 3],
				text: '',
				desc: 'Remove decimal point',
			},
			{
				range: [3, 3],
				text: '0',
				desc: 'Append 0',
			},
		]);
	});
	it('extra sign', () => {
		hasSuggestions('1e+-1', {
			range: [2, 3],
			text: '',
			desc: 'Remove first sign',
		});
		hasSuggestions('-1e-+1', {
			range: [3, 4],
			text: '',
			desc: 'Remove first sign',
		});
	});
	it('numeric overflow', () => {
		hasSuggestions('1e500', {
			range: [0, 5],
			text: '"1e500"',
			desc: 'Convert to string',
		}, 'warning');
		hasSuggestions('-1e500', {
			range: [0, 6],
			text: '"-1e500"',
			desc: 'Convert to string',
		}, 'warning');
	});
	it('bad unicode escape', () => {
		hasSuggestions(String.raw`"\u1a"`, [
			{
				range: [1, 1],
				text: '\\',
				desc: 'Escape backslash',
			},
			{
				range: [3, 3],
				text: '00',
				desc: 'Pad with 0',
			},
		]);
		hasSuggestions(String.raw`"\u"`, {
			range: [1, 1],
			text: '\\',
			desc: 'Escape backslash',
		});
		hasSuggestions(String.raw`"\u{11}"`, [
			{
				range: [1, 1],
				text: '\\',
				desc: 'Escape backslash',
			},
			{
				range: [1, 7],
				text: String.raw`\u0011`,
				desc: 'Convert to unicode',
			},
		]);
		hasSuggestions(String.raw`"\u{1F600}"`, [
			{
				range: [1, 1],
				text: '\\',
				desc: 'Escape backslash',
			},
			{
				range: [1, 10],
				text: String.raw`\ud83d\ude00`,
				desc: 'Convert to unicode',
			},
		]);
	});
	it('bad escaped character', () => {
		hasSuggestions(String.raw`"\z"`, {
			range: [1, 1],
			text: '\\',
			desc: 'Escape backslash',
		});
		hasSuggestions(String.raw`"\'"`, [
			{
				range: [1, 1],
				text: '\\',
				desc: 'Escape backslash',
			},
			{
				range: [1, 2],
				text: '',
				desc: 'Remove backslash',
			},
		]);
		hasSuggestions(String.raw`"\v"`, [
			{
				range: [1, 1],
				text: '\\',
				desc: 'Escape backslash',
			},
			{
				range: [2, 3],
				text: 'u000b',
				desc: 'Convert to unicode',
			},
		]);
		hasSuggestions(String.raw`"\0"`, [
			{
				range: [1, 1],
				text: '\\',
				desc: 'Escape backslash',
			},
			{
				range: [1, 3],
				text: String.raw`\u0000`,
				desc: 'Convert to unicode',
			},
		]);
		hasSuggestions(String.raw`"\019"`, [
			{
				range: [1, 1],
				text: '\\',
				desc: 'Escape backslash',
			},
			{
				range: [1, 4],
				text: String.raw`\u0001`,
				desc: 'Convert to unicode',
			},
		]);
		hasSuggestions(String.raw`"\077"`, [
			{
				range: [1, 1],
				text: '\\',
				desc: 'Escape backslash',
			},
			{
				range: [1, 5],
				text: String.raw`\u003f`,
				desc: 'Convert to unicode',
			},
		]);
		hasSuggestions(String.raw`"\x0f"`, [
			{
				range: [1, 1],
				text: '\\',
				desc: 'Escape backslash',
			},
			{
				range: [2, 3],
				text: 'u00',
				desc: 'Convert to unicode',
			},
		]);
	});
	it('control character', () => {
		hasSuggestions('"a\n', [
			{
				range: [2, 3],
				text: String.raw`\n`,
				desc: 'Escape control char',
			},
			{
				range: [2, 2],
				text: '"',
				desc: 'Close string',
			},
		]);
		hasSuggestions('"a\r\n', [
			{
				range: [2, 4],
				text: String.raw`\r\n`,
				desc: 'Escape control char',
			},
			{
				range: [2, 2],
				text: '"',
				desc: 'Close string',
			},
		]);
		hasSuggestions('"a\r', [
			{
				range: [2, 3],
				text: String.raw`\r`,
				desc: 'Escape control char',
			},
			{
				range: [2, 3],
				text: '',
				desc: 'Remove control char',
			},
		]);
		hasSuggestions('"a\t', {
			range: [2, 3],
			text: String.raw`\t`,
			desc: 'Escape control char',
		});
		hasSuggestions('"a\0', [
			{
				range: [2, 3],
				text: String.raw`\u0000`,
				desc: 'Escape control char',
			},
			{
				range: [2, 3],
				text: '',
				desc: 'Remove control char',
			},
		]);
	});
	it('unquoted key', () => {
		hasSuggestions(String.raw`{'key\n': 1}`, {
			range: [1, 8],
			text: String.raw`"key\n"`,
			desc: 'Use double quotes',
		});
		hasSuggestions(`{'"': 1}`, {
			range: [1, 4],
			text: String.raw`"\""`,
			desc: 'Use double quotes',
		});
		hasSuggestions(String.raw`{'\"': 1}`, []);
		hasSuggestions(String.raw`{'\'': 1}`, []);
		hasSuggestions("{'key'}", []);
		hasSuggestions('{key: 1}', {
			range: [1, 4],
			text: '"key"',
			desc: 'Use double quotes',
		});
		hasSuggestions('{key}', []);
	});
	it('unclosed string', () => {
		hasSuggestions('"abc', {
			range: [4, 4],
			text: '"',
			desc: 'Close string',
		});
	});
	it('unclosed block comment', () => {
		hasSuggestions('/* comment', {
			range: [10, 10],
			text: '*/',
			desc: 'Close comment',
		}, 'error', true);
	});
	it('wrong case', () => {
		hasSuggestions('tRue', {
			range: [0, 4],
			text: 'true',
			desc: 'Use lowercase',
		});
		hasSuggestions('falsE', {
			range: [0, 5],
			text: 'false',
			desc: 'Use lowercase',
		});
		hasSuggestions('Null', {
			range: [0, 4],
			text: 'null',
			desc: 'Use lowercase',
		});
		hasSuggestions('Null$', []);
	});
	it('undefined', () => {
		hasSuggestions('undefined', {
			range: [0, 9],
			text: 'null',
			desc: 'Use null',
		});
		hasSuggestions('NaN', {
			range: [0, 3],
			text: 'null',
			desc: 'Use null',
		});
		hasSuggestions('Infinity', {
			range: [0, 8],
			text: 'null',
			desc: 'Use null',
		});
		hasSuggestions('-Infinity', {
			range: [0, 9],
			text: 'null',
			desc: 'Use null',
		});
		hasSuggestions('InfinityValue', []);
		hasSuggestions('-InfinityValue', []);
		hasSuggestions('Infinity$', []);
		hasSuggestions('-Infinity$', []);
	});
	it('trailing comma', () => {
		hasSuggestions('[,]', [
			{
				range: [1, 2],
				text: '',
				desc: 'Remove comma',
			},
			{
				range: [1, 1],
				text: 'null',
				desc: 'Insert null',
			},
		], 'warning', true);
		hasSuggestions('[1,]', {
			range: [2, 3],
			text: '',
			desc: 'Remove comma',
		});
		hasSuggestions('[1,,2]', [
			{
				range: [3, 4],
				text: '',
				desc: 'Remove comma',
			},
			{
				range: [3, 3],
				text: 'null',
				desc: 'Insert null',
			},
		]);
		hasSuggestions('{,}', {
			range: [1, 2],
			text: '',
			desc: 'Remove comma',
		}, 'warning', true);
		hasSuggestions('{"key":1,}', {
			range: [8, 9],
			text: '',
			desc: 'Remove comma',
		});
	});
	it('missing colon', () => {
		hasSuggestions('{"key" 1}', {
			range: [6, 6],
			text: ':',
			desc: 'Insert colon',
		});
	});
	it('missing comma', () => {
		hasSuggestions('[1 []]', {
			range: [2, 2],
			text: ',',
			desc: 'Insert comma',
		});
		hasSuggestions('[1 {}]', {
			range: [2, 2],
			text: ',',
			desc: 'Insert comma',
		});
		hasSuggestions('[1 ""]', {
			range: [2, 2],
			text: ',',
			desc: 'Insert comma',
		});
		hasSuggestions('[1 2]', {
			range: [2, 2],
			text: ',',
			desc: 'Insert comma',
		});
		hasSuggestions('[1 -1]', {
			range: [2, 2],
			text: ',',
			desc: 'Insert comma',
		});
		hasSuggestions('[1 true]', {
			range: [2, 2],
			text: ',',
			desc: 'Insert comma',
		});
		hasSuggestions('[1 false]', {
			range: [2, 2],
			text: ',',
			desc: 'Insert comma',
		});
		hasSuggestions('[1 null]', {
			range: [2, 2],
			text: ',',
			desc: 'Insert comma',
		});
		hasSuggestions('[1 falsehood]', []);
		hasSuggestions('[1 false$]', []);
		hasSuggestions('{"1":1 "2":2}', {
			range: [6, 6],
			text: ',',
			desc: 'Insert comma',
		});
	});
	it('unterminated array', () => {
		hasSuggestions('[1 ', {
			range: [3, 3],
			text: ']',
			desc: 'Close array',
		});
		hasSuggestions('[ ', {
			range: [2, 2],
			text: ']',
			desc: 'Close array',
		});
		hasSuggestions('[1, ', {
			range: [2, 4],
			text: ']',
			desc: 'Close array',
		});
		hasSuggestions('[1, ', {
			range: [4, 4],
			text: ']',
			desc: 'Close array',
		}, 'error', true);
		hasSuggestions('[1 //', {
			range: [5, 5],
			text: '\n]',
			desc: 'Close array',
		}, 'error', true);
		hasSuggestions('[1, //', {
			range: [6, 6],
			text: '\n]',
			desc: 'Close array',
		}, 'error', true);
		hasSuggestions('[ //', {
			range: [4, 4],
			text: '\n]',
			desc: 'Close array',
		}, 'error', true);
	});
	it('unterminated object', () => {
		hasSuggestions('{"a": 1 ', {
			range: [8, 8],
			text: '}',
			desc: 'Close object',
		});
		hasSuggestions('{ ', {
			range: [2, 2],
			text: '}',
			desc: 'Close object',
		});
		hasSuggestions('{"key": "value", ', {
			range: [15, 17],
			text: '}',
			desc: 'Close object',
		});
		hasSuggestions('{"key": "value", ', {
			range: [17, 17],
			text: '}',
			desc: 'Close object',
		}, 'error', true);
		hasSuggestions('{"a": 1 //', {
			range: [10, 10],
			text: '\n}',
			desc: 'Close object',
		}, 'error', true);
		hasSuggestions('{"a": 1, //', {
			range: [11, 11],
			text: '\n}',
			desc: 'Close object',
		}, 'error', true);
		hasSuggestions('{ //', {
			range: [4, 4],
			text: '\n}',
			desc: 'Close object',
		}, 'error', true);
		hasSuggestions('{"a":', []);
		hasSuggestions('{"a": //', [], 'error', true);
	});
	it('single quotes', () => {
		hasSuggestions(String.raw`'string\n'`, {
			range: [0, 10],
			text: String.raw`"string\n"`,
			desc: 'Use double quotes',
		});
		hasSuggestions(`'"'`, {
			range: [0, 3],
			text: String.raw`"\""`,
			desc: 'Use double quotes',
		});
		hasSuggestions(String.raw`'\"'`, []);
		hasSuggestions(String.raw`'\''`, []);
		hasSuggestions("'string", []);
	});
	it('comment', () => {
		hasSuggestions('// comment\n', {
			range: [0, 10],
			text: '',
			desc: 'Remove comment',
		});
		hasSuggestions('// comment\r', {
			range: [0, 10],
			text: '',
			desc: 'Remove comment',
		});
		hasSuggestions('// comment', {
			range: [0, 10],
			text: '',
			desc: 'Remove comment',
		});
		hasSuggestions('/*\ncomment\n*/\n', {
			range: [0, 13],
			text: ' ',
			desc: 'Remove comment',
		});
		hasSuggestions('/*\ncomment', {
			range: [0, 10],
			text: '',
			desc: 'Remove comment',
		});
		hasSuggestions('0 // comment\n', {
			range: [2, 12],
			text: '',
			desc: 'Remove comment',
		});
		hasSuggestions('0 // comment\r', {
			range: [2, 12],
			text: '',
			desc: 'Remove comment',
		});
		hasSuggestions('0 // comment', {
			range: [2, 12],
			text: '',
			desc: 'Remove comment',
		});
		hasSuggestions('0\n/*\ncomment\n*/\n', {
			range: [2, 15],
			text: ' ',
			desc: 'Remove comment',
		});
		hasSuggestions('0\n/*\ncomment', {
			range: [2, 12],
			text: '',
			desc: 'Remove comment',
		});
	});
});
