import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'fs';
import { resolve } from 'path';

const targetArg = process.argv[2] || process.env.OON_VAULT_PLUGIN_DIR;
const target = targetArg || readTargetFile();

function readTargetFile() {
	if (!existsSync('.deploy-target')) return null;
	return readFileSync('.deploy-target', 'utf8').trim();
}

if (!target) {
	console.error(
		'No deploy target.\n' +
		'Usage: npm run deploy -- "<vault>/.obsidian/plugins/object-oriented-notes"\n' +
		'Or set OON_VAULT_PLUGIN_DIR, or create a .deploy-target file with the path (gitignored).'
	);
	process.exit(1);
}

mkdirSync(target, { recursive: true });
for (const file of ['main.js', 'manifest.json', 'styles.css']) {
	copyFileSync(resolve(file), resolve(target, file));
}
console.log(`Deployed main.js, manifest.json, styles.css to ${target}`);
