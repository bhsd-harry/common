import config, {browser, browserES10, reDoS, getOxlintConfig} from '@bhsd/code-standard';

const oxlintConfig = getOxlintConfig([
	...config,
	...reDoS,
	browser,
	{
		rules: {
			'unicorn/prefer-string-replace-all': 0,
		},
	},
	{
		files: ['src/*.ts'],
		rules: browserES10.rules,
	},
]);

export default oxlintConfig;
