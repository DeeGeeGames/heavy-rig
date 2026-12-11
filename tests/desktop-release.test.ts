import { describe, expect, test } from 'bun:test';
import { gameAssetPath } from '../desktop/game-url';
import { steamBuildConfig } from '../scripts/steampipe-config';

describe('desktop asset origin', function () {
	test('serves relative runtime assets without treating query strings as paths', function () {
		expect(gameAssetPath('heavy-rig://game/')).toBe('index.html');
		expect(gameAssetPath('heavy-rig://game/assets/model%20preview.glb?v=2')).toBe('assets/model preview.glb');
	});

	test('rejects other origins, invalid escapes, and decoded traversal on both platforms', function () {
		for (const url of [
			'https://game/index.html',
			'heavy-rig://game:123/index.html',
			'heavy-rig://someone@game/index.html',
			'heavy-rig://other/index.html',
			'heavy-rig://game/%ZZ',
			'heavy-rig://game/assets/..%2f..%2fmain.cjs',
			'heavy-rig://game/assets/..%5cmain.cjs',
			'heavy-rig://game/C%3a/Windows',
		]) expect(gameAssetPath(url)).toBeUndefined();
	});
});

describe('SteamPipe preparation', function () {
	test('maps only the two unpacked depots and never assigns a live branch', function () {
		const preview = steamBuildConfig('1000', '1001', '1002');
		const upload = steamBuildConfig('1000', '1001', '1002', '--upload');
		expect(preview.body).toContain('"Preview" "1"');
		expect(upload.body).toContain('"Preview" "0"');
		expect(upload.file).not.toBe(preview.file);
		for (const build of [preview, upload]) {
			expect(build.body).not.toContain('SetLive');
			expect(build.body).toMatch(/"1001"\s*\{\s*"FileMapping"\s*\{\s*"LocalPath" "heavy-rig-win32-x64\/\*"/);
			expect(build.body).toMatch(/"1002"\s*\{\s*"FileMapping"\s*\{\s*"LocalPath" "heavy-rig-linux-x64\/\*"/);
		}
	});

	test('rejects ambiguous depot IDs and unexpected upload options', function () {
		expect(function () { steamBuildConfig('1000', '1001', '1001'); }).toThrow('distinct Steamworks IDs');
		expect(function () { steamBuildConfig('1000', '1001', '0'); }).toThrow('distinct Steamworks IDs');
		expect(function () { steamBuildConfig('1000', '1001', '1002', 'default'); }).toThrow('distinct Steamworks IDs');
	});

	test('only the explicit CI mode can set the fixed internal test branch live', function () {
		const revision = '0123456789abcdef0123456789abcdef01234567';
		const build = steamBuildConfig('1000', '1001', '1002', '--internal-test', revision);
		expect(build.file).toBe('app_1000_internal_test.vdf');
		expect(build.body).toContain('"Preview" "0"');
		expect(build.body).toContain('"SetLive" "internal-test"');
		expect(build.body).toContain(revision);
		expect(function () { steamBuildConfig('1000', '1001', '1002', '--internal-test', 'master'); }).toThrow('full GITHUB_SHA');
	});

	test('demo upload never assigns default and can only set the private demo branch live', function () {
		const revision = '0123456789abcdef0123456789abcdef01234567';
		const paid = ['1000', '1001', '1002'] as const;
		const upload = steamBuildConfig('2000', '2001', '2002', '--demo-upload', revision, paid);
		const privateBuild = steamBuildConfig('2000', '2001', '2002', '--demo-private', revision, paid);
		expect(upload.body).not.toContain('SetLive');
		expect(privateBuild.body.match(/"SetLive"[^\n]*/g)).toEqual(['"SetLive" "demo-private"']);
		for (const build of [upload, privateBuild]) {
			expect(build.body).toContain('"AppID" "2000"');
			expect(build.body).toContain(`"Desc" "Heavy Rig Demo ${revision}"`);
			expect(build.body).toMatch(/"2001"\s*\{\s*"FileMapping"\s*\{\s*"LocalPath" "heavy-rig-win32-x64\/\*"/);
			expect(build.body).toMatch(/"2002"\s*\{\s*"FileMapping"\s*\{\s*"LocalPath" "heavy-rig-linux-x64\/\*"/);
		}
	});

	test('demo preparation fails closed for missing targets, paid app or depot overlap, and mutable source', function () {
		const revision = '0123456789abcdef0123456789abcdef01234567';
		const paid = ['1000', '1001', '1002'] as const;
		expect(function () { steamBuildConfig('2000', '2001', undefined, '--demo-upload', revision, paid); }).toThrow();
		expect(function () { steamBuildConfig('2000', '2001', '2002', '--demo-upload', revision); }).toThrow('do not overlap');
		expect(function () { steamBuildConfig('1000', '2001', '2002', '--demo-upload', revision, paid); }).toThrow('do not overlap');
		expect(function () { steamBuildConfig('2000', '1002', '2002', '--demo-private', revision, paid); }).toThrow('do not overlap');
		expect(function () { steamBuildConfig('2000', '2001', '2002', '--demo-private', 'master', paid); }).toThrow('full STEAM_SOURCE_REVISION');
	});
});
