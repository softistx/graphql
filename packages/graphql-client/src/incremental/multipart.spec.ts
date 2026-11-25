import { describe, expect, test } from 'bun:test';
import { boundaryOf, isMultipart, type Part, readParts } from './multipart';

const encoder = new TextEncoder();

/** A body delivering `chunks` one after the other; `cancelled` says whether it was cancelled. */
function bodyOf(chunks: (string | Uint8Array)[]) {
	const state = { cancelled: false };
	const body = new ReadableStream<Uint8Array>({
		pull(controller) {
			const next = chunks.shift();
			if (next === undefined) controller.close();
			else
				controller.enqueue(
					typeof next === 'string' ? encoder.encode(next) : next,
				);
		},
		cancel() {
			state.cancelled = true;
		},
	});
	return { body, state };
}

async function collect(chunks: (string | Uint8Array)[], boundary = '-') {
	const { body, state } = bodyOf(chunks);
	const parts: Part[] = [];
	for await (const part of readParts(body, boundary)) parts.push(part);
	return { parts, state };
}

const text = [
	'---\r\n',
	'Content-Type: application/json; charset=utf-8\r\n\r\n',
	'{"data":{"a":1},"hasNext":true}\r\n',
	'---\r\n',
	'content-type: application/json\r\n\r\n',
	'{"incremental":[],"hasNext":false}\r\n',
	'------\r\n',
].join('');

describe('isMultipart and boundaryOf', () => {
	test('recognise multipart/mixed whatever its parameters', () => {
		expect(isMultipart('multipart/mixed; boundary="-"')).toBe(true);
		expect(isMultipart('Multipart/Mixed;boundary=-;deferSpec=20220824')).toBe(
			true,
		);
		expect(isMultipart('application/json')).toBe(false);
		expect(isMultipart(null)).toBe(false);
	});

	test('read the boundary, quoted or not', () => {
		expect(boundaryOf('multipart/mixed; boundary="a b"')).toBe('a b');
		expect(boundaryOf('multipart/mixed; boundary=xyz; deferSpec=1')).toBe(
			'xyz',
		);
		expect(boundaryOf('multipart/mixed')).toBeUndefined();
	});
});

describe('readParts', () => {
	test('yields each part with its content-type, and stops at the closing delimiter', async () => {
		const { parts } = await collect([text]);
		expect(parts).toEqual([
			{
				contentType: 'application/json; charset=utf-8',
				body: '{"data":{"a":1},"hasNext":true}',
			},
			{
				contentType: 'application/json',
				body: '{"incremental":[],"hasNext":false}',
			},
		]);
	});

	test('reads the same parts however the chunks cut the text', async () => {
		const whole = (await collect([text])).parts;
		for (const size of [1, 2, 3, 7, 16]) {
			const chunks: string[] = [];
			for (let at = 0; at < text.length; at += size)
				chunks.push(text.slice(at, at + size));
			expect((await collect(chunks)).parts).toEqual(whole);
		}
	});

	test('reads a multi-byte character cut between two chunks', async () => {
		const bytes = encoder.encode(
			'--b\r\ncontent-type: application/json\r\n\r\n{"t":"é€"}\r\n--b--\r\n',
		);
		const cut = bytes.indexOf(0xc3) + 1;
		const { parts } = await collect(
			[bytes.slice(0, cut), bytes.slice(cut)],
			'b',
		);
		expect(parts[0]?.body).toBe('{"t":"é€"}');
	});

	test('drops the preamble and what follows the closing delimiter', async () => {
		const { parts } = await collect(
			[
				'a preamble\r\n--b\r\ncontent-type: application/json\r\n\r\n{"x":1}\r\n--b--\r\nan epilogue',
			],
			'b',
		);
		expect(parts).toEqual([
			{ contentType: 'application/json', body: '{"x":1}' },
		]);
	});

	test('reads a part with no headers, and bare line feeds', async () => {
		const { parts } = await collect(['--b\n\n{"x":1}\n--b--\n'], 'b');
		expect(parts).toEqual([{ contentType: undefined, body: '{"x":1}' }]);
	});

	test('a boundary inside a line is not a delimiter', async () => {
		const { parts } = await collect(
			['--b\r\ncontent-type: application/json\r\n\r\n{"s":"x--b"}\r\n--b--'],
			'b',
		);
		expect(parts[0]?.body).toBe('{"s":"x--b"}');
	});

	test('hands a part over as soon as the next delimiter starts', async () => {
		const { body } = bodyOf([
			'---\r\ncontent-type: application/json\r\n\r\n{"a":1}\r\n---',
		]);
		const reader = readParts(body, '-');
		expect((await reader.next()).value).toEqual({
			contentType: 'application/json',
			body: '{"a":1}',
		});
		await reader.return();
	});

	test('cancels the body when the reader stops early', async () => {
		const { body, state } = bodyOf([text, text]);
		for await (const _part of readParts(body, '-')) break;
		expect(state.cancelled).toBe(true);
	});
});
