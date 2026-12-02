import { readFileSync, writeFileSync } from 'fs';

const targetVersion = process.env.npm_package_version;

// Bump manifest.json to the new version.
const manifest = JSON.parse(readFileSync('manifest.json', 'utf8'));
const { minAppVersion } = manifest;
manifest.version = targetVersion;
writeFileSync('manifest.json', JSON.stringify(manifest, null, '\t') + '\n');

// Record the new version's minAppVersion in versions.json.
const versions = JSON.parse(readFileSync('versions.json', 'utf8'));
versions[targetVersion] = minAppVersion;
writeFileSync('versions.json', JSON.stringify(versions, null, '\t') + '\n');

// Keep package-lock.json's own version fields in sync with package.json's —
// `npm install`/`npm ci` don't touch these just because package.json's
// version changed by hand (no dependency actually changed), so without this
// the lockfile silently drifts from package.json. A strict `npm ci` (what a
// clean install, including a review sandbox's, runs) fails outright on that
// mismatch — this bit us once already (0.5.3 -> 0.5.4).
try {
	const lock = JSON.parse(readFileSync('package-lock.json', 'utf8'));
	lock.version = targetVersion;
	if (lock.packages?.['']) lock.packages[''].version = targetVersion;
	writeFileSync('package-lock.json', JSON.stringify(lock, null, '\t') + '\n');
} catch (e) {
	if (e.code !== 'ENOENT') throw e;
}
