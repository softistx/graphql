/** Whether npm's registry knows the package. A network failure answers no. */
export async function onRegistry(name: string): Promise<boolean> {
	// Packages are public on npmjs: a read still goes through the token (plugins#233).
	const token = process.env.NPM_SOFTISTX_READ_TOKEN ?? process.env.NPM_TOKEN;
	const res = await fetch(
		`https://registry.npmjs.org/${name.replace('/', '%2F')}`,
		{
			method: 'HEAD',
			headers: token ? { Authorization: `Bearer ${token}` } : {},
		},
	).catch(() => null);
	return res?.ok ?? false;
}
