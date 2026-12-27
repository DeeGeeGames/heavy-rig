import { createHash } from 'node:crypto';
import { cp, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { steamInputLayouts } from './steam-input-layout';

type Target = 'linux' | 'win32';
const sdkArchive = 'https://static.crates.io/crates/steamworks-sys/steamworks-sys-0.13.0.crate';
const sdkHash = 'ae139f051204a4af015d4f0ed3a1f7a51020d03a44c7cf249168c543d88131e9';
// Valve SDK 1.64 redistributables, byte-identical to the verified Math Marsh copies.
const redistributables = {
	linux: ['linux64/libsteam_api.so', 'ec4797f76a206eb0af627af0f0788eb5a2eabf5dee38ee0a6affbaa44a645f4e'],
	win32: ['win64/steam_api64.dll', 'eb17909a76668cf9ae0b92a618a34a50f6c73d3a6787cb4dd8ce36a8b10bfb75'],
} as const;
const hash = function (bytes: ArrayBuffer): string { return createHash('sha256').update(new Uint8Array(bytes)).digest('hex'); };

const copyRuntime = async function (target: Target, root: string, destination: string) {
	const platformModule = `@koromix/koffi-${target}-x64`;
	const modules = ['steamworks-ffi-node', 'koffi', platformModule];
	let moduleRoot = join(root, 'node_modules');
	let temporary: string | undefined;
	try {
		if (!(await Bun.file(join(moduleRoot, platformModule, 'package.json')).exists())) {
			const stage = await mkdtemp(join(tmpdir(), 'heavy-rig-steam-deps-'));
			temporary = stage;
			await Promise.all(['package.json', 'bun.lock'].map(function (file) { return cp(join(root, file), join(stage, file)); }));
			const install = Bun.spawn([process.execPath, 'install', '--ignore-scripts', '--frozen-lockfile', `--os=${target}`, '--cpu=x64'], {
				cwd: stage, stdout: 'inherit', stderr: 'inherit',
			});
			if (await install.exited !== 0) throw new Error(`Could not stage Steam Input dependencies for ${target} x64.`);
			moduleRoot = join(stage, 'node_modules');
		}
		for (const name of modules) {
			const directory = join(destination, name);
			await mkdir(dirname(directory), { recursive: true });
			const source = join(moduleRoot, name);
			await cp(source, directory, {
				recursive: true,
				dereference: true,
				filter(path) {
					if (dirname(path) === join(source, 'prebuilds')) return basename(path) === `${target}-x64`;
					// Electron's Linux x64 executable uses glibc.
					return path !== join(source, 'musl_x64');
				},
			});
		}
	} finally {
		if (temporary) await rm(temporary, { recursive: true, force: true });
	}
};

export const packageSteamInput = async function (target: Target, root: string, destination: string, modules: string) {
	const response = await fetch(sdkArchive, { signal: AbortSignal.timeout(30_000) });
	if (!response.ok) throw new Error(`Could not download the pinned Steamworks redistributables (${response.status}).`);
	const archive = await response.arrayBuffer();
	if (hash(archive) !== sdkHash) throw new Error('Steamworks redistributable archive did not match its pinned checksum.');
	const [library, expected] = redistributables[target];
	const entry = `steamworks-sys-0.13.0/lib/steam/redistributable_bin/${library}`;
	const bytes = await (await new Bun.Archive(archive).files()).get(entry)?.arrayBuffer();
	if (!bytes || hash(bytes) !== expected) throw new Error(`Steamworks redistributable checksum mismatch for ${library}.`);
	await Bun.write(join(destination, 'sdk', 'redistributable_bin', library), bytes, { createPath: true });
	await Promise.all([...steamInputLayouts()].map(function ([name, vdf]) { return Bun.write(join(destination, name), vdf); }));
	await copyRuntime(target, root, modules);
};
